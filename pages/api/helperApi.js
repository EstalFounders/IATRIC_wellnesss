// pages/api/helperApi.js

import { dbConnect } from "../../src/lib/db";
import Prescription from "../../src/models/prescriptionSchema";
import Appointment from "../../src/models/appointmentSchema";
import mongoose from "mongoose"; 
import {
  PRESCRIPTION_LOCKED_ERROR,
  PRESCRIPTION_STATUS,
  isPrescriptionLocked,
} from "../../src/lib/prescriptionStatus";
import { logErrorToGoogleSheet } from "./helper";
import { syncDoctorDetailsSheet } from "../../src/lib/doctorSheetSync";
import { runInvoiceGeneration } from "../../src/lib/invoice/billing";


// --- sub-handlers ---

/**
 * Persist a signed prescription coming from the panel's Download path.
 *
 * Upserts instead of always inserting (the old code created a duplicate document
 * on every download) and honours the edit lock: once a prescription is `sent`
 * the patient holds a copy, so only the newest PDF link may be recorded.
 */
async function savePrescriptionRecord({
  prescriptionData,
  prescriptionId,
  appointmentId,
  formData,
  status,
  prescriptionPdfUrl,
}) {
  const validId = (value) => value && mongoose.Types.ObjectId.isValid(value);

  let existing = null;
  if (validId(prescriptionId)) {
    existing = await Prescription.findById(prescriptionId);
  } else if (validId(appointmentId)) {
    // One prescription per consultation - never a second row for the same booking.
    existing = await Prescription.findOne({ appointmentId });
  }

  const now = new Date();
  // This endpoint is only reached after the sheet was signed and downloaded, so
  // the record may never slip back to "draft" from here.
  const nextStatus =
    status === PRESCRIPTION_STATUS.draft
      ? PRESCRIPTION_STATUS.draft
      : PRESCRIPTION_STATUS.signed;
  const snapshot =
    formData && typeof formData === "object" && !Array.isArray(formData)
      ? { formData }
      : {};

  if (existing) {
    if (isPrescriptionLocked(existing)) {
      existing.prescriptionPdfUrl = prescriptionPdfUrl || existing.prescriptionPdfUrl;
      existing.lastSentAt = now;
      existing.updatedAt = now;
      await existing.save();
      return { record: existing, locked: true };
    }

    const defined = Object.fromEntries(
      Object.entries(prescriptionData).filter(([, value]) => value !== undefined),
    );
    Object.assign(existing, defined, snapshot, {
      status: nextStatus,
      signedAt: existing.signedAt || now,
      updatedAt: now,
    });
    existing.history.push({ action: "signed", at: now, pdfUrl: prescriptionPdfUrl });
    await existing.save();
    return { record: existing, locked: false };
  }

  const created = await Prescription.create({
    ...prescriptionData,
    ...snapshot,
    status: nextStatus,
    signedAt: now,
    source: prescriptionData.appointmentId ? "booking" : "manual",
    history: [{ action: "signed", at: now, pdfUrl: prescriptionPdfUrl }],
  });
  return { record: created, locked: false };
}

async function savePrescription(req, res) {
  try {
    await dbConnect();
    const {
      appointmentId,
      // The draft row this PDF belongs to (see pages/api/registerDoc/prescriptions.js).
      prescriptionId,
      status,
      formData,
      doctorId,
      doctorName,
      doctorEmail,
      doctorPhone,
      doctorRegistrationNo,
      doctorSpeciality,
      doctorStampUrl,
      doctorSignatureUrl,
      patientId,
      patientName,
      patientAge,
      patientGender,
      patientPhone,
      patientEmail,
      patientAddress,
      chiefComplaints,
      diagnosis,
      medicalHistory,
      allergies,
      medicines,
      tests,
      advice,
      followUpDate,
      notes,
      prescriptionPdfUrl,
    } = req.body;

    const prescriptionData = {
      doctorId,
      doctorName,
      doctorEmail,
      doctorPhone,
      doctorRegistrationNo,
      doctorSpeciality,
      doctorStampUrl,
      doctorSignatureUrl,
      patientName,
      patientAge,
      patientGender,
      patientPhone,
      patientEmail,
      patientAddress,
      chiefComplaints: chiefComplaints || [],
      diagnosis,
      medicalHistory: medicalHistory || [],
      allergies: allergies || [],
      advice,
      followUpDate,
      notes,
      prescriptionPdfUrl,
    };

    // Transform medicines array to match schema
    if (medicines && medicines.length > 0) {
      prescriptionData.medicines = medicines.map((med) => ({
        medicineName: med.medicineName || med.medicine || "",
        dosage: med.dosage || "",
        frequency: med.frequency || med.noOfTimes || "",
        duration: med.duration || med.days || "",
        notes: med.notes || "",
        quantity: med.quantity || med.qty || null,
      }));
    } else {
      prescriptionData.medicines = [];
    }

    // Transform tests array to match schema
    if (tests && tests.length > 0) {
      prescriptionData.tests = tests.map((test) => ({
        testName: Array.isArray(test.testName) ? test.testName : [test.testName || test.test || ""].filter(Boolean),
        instructions: test.instructions || "",
      }));
    } else {
      prescriptionData.tests = [];
    }

    // Only set doctorId if it's a valid ObjectId
    if (doctorId && mongoose.Types.ObjectId.isValid(doctorId)) {
      prescriptionData.doctorId = doctorId;
    }

    // Only set appointmentId if it's a valid ObjectId
    if (appointmentId && mongoose.Types.ObjectId.isValid(appointmentId)) {
      prescriptionData.appointmentId = appointmentId;
    }

    // Only set patientId if it's a valid ObjectId
    if (patientId && mongoose.Types.ObjectId.isValid(patientId)) {
      prescriptionData.patientId = patientId;
    }

    const { record, locked } = await savePrescriptionRecord({
      prescriptionData,
      prescriptionId,
      appointmentId,
      formData,
      status,
      prescriptionPdfUrl,
    });

    // Update appointment with prescription URL. The appointment status is NOT
    // touched here on purpose: a download/save means the doctor kept a copy, not
    // that the patient received it. Only the send flow (/api/prescription) marks
    // the consultation COMPLETED once WhatsApp delivery succeeded.
    if (appointmentId && mongoose.Types.ObjectId.isValid(appointmentId)) {
      await Appointment.findByIdAndUpdate(appointmentId, {
        prescriptionUrl: prescriptionPdfUrl,
      });
    }

    if (locked) {
      // The panel hides edits for a sent prescription; this is the server lock.
      return res.status(409).json({
        error: PRESCRIPTION_LOCKED_ERROR,
        message:
          "This prescription was already sent to the patient and can no longer be edited.",
        prescription: record,
      });
    }

    res.status(200).json({ success: true, prescription: record });
  } catch (error) {
    console.error("Error saving prescription:", error);
    await logErrorToGoogleSheet({
      apiName: "helperApi - savePrescription",
      errorMessage: error.message || "Failed to save prescription",
      errorCode: "500",
      stackTrace: error.stack,
      requestPayload: { appointmentId: req.body?.appointmentId, patientName: req.body?.patientName },
    });
    res.status(500).json({ error: "Internal server error", message: error.message });
  }
}

async function getPrescription(req, res) {
  try {
    await dbConnect();
    const { appointmentId } = req.query;

    if (!appointmentId) {
      return res.status(400).json({ error: "appointmentId is required" });
    }

    const prescription = await Prescription.findOne({ appointmentId });

    if (!prescription) {
      return res.status(404).json({ error: "Prescription not found" });
    }

    res.status(200).json({ prescription });
  } catch (error) {
    console.error("Error fetching prescription:", error);
    await logErrorToGoogleSheet({
      apiName: "helperApi - getPrescription",
      errorMessage: error.message || "Failed to get prescription",
      errorCode: "500",
      stackTrace: error.stack,
      requestPayload: { appointmentId: req.query?.appointmentId },
    });
    res.status(500).json({ error: "Internal server error", message: error.message });
  }
}

/**
 * POST /api/helperApi?action=syncDoctorSheet
 *
 * Append-only sync of the doctors + nursing-staff collections into the "Doctor
 * Details" sheet: reads the sheet headers + existing names, then appends every
 * doctor / staff member that is not there yet. Existing rows are never touched.
 * Called by the nightly cron `doctorSheetSync` (src/cron/jobs.js); `?dryRun=1`
 * reports without writing.
 */
async function syncDoctorSheet(req, res) {
  // Optional guard: enforced only when CRON_SECRET is set, so a deployment that
  // never sets it keeps working. The cron sends it (src/cron/scheduler.js).
  const secret = String(process.env.CRON_SECRET || "").trim();
  if (secret && String(req.headers["x-cron-secret"] || "").trim() !== secret) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  const dryRun = ["1", "true"].includes(
    String(req.query?.dryRun || "").toLowerCase()
  );

  try {
    const report = await syncDoctorDetailsSheet({ apply: !dryRun });
    console.log(
      "[SHEET] helperApi - syncDoctorSheet:",
      JSON.stringify({
        dryRun,
        sheetRows: report.sheetRows,
        dbDoctors: report.dbDoctors,
        dbStaff: report.dbStaff,
        matched: report.matched,
        appended: report.appended.length,
        appendedDoctors: report.appendedDoctors,
        appendedStaff: report.appendedStaff,
        failed: report.errors.length,
      })
    );
    res.status(200).json({ success: true, dryRun, ...report });
  } catch (error) {
    console.error("Error syncing doctor sheet:", error);
    await logErrorToGoogleSheet({
      apiName: "helperApi - syncDoctorSheet",
      errorMessage: error.message || "Failed to sync doctor sheet",
      errorCode: "500",
      stackTrace: error.stack,
      requestPayload: { dryRun },
    });
    res.status(500).json({ error: "Internal server error", message: error.message });
  }
}

/**
 * POST /api/helperApi?action=generateInvoices
 *
 * The midnight invoice run (cron job `invoiceGeneration`, src/cron/jobs.js):
 *   1. create one COMPLETED invoice per mobile number for every completed
 *      appointment / lab test that has no invoice yet (idempotent: the service
 *      gets `invoiceId` stamped, see src/lib/invoice/billing.js),
 *   2. store the invoice and its patient page link with whatsappStatus PENDING,
 *   3. WhatsApp the link, then write SENT / FAILED on the invoice row.
 * A failed WhatsApp never removes the invoice and never stops the loop.
 *
 * `?dryRun=1` reports what would be billed and neither writes nor sends.
 * `x-cron-secret` is enforced only when CRON_SECRET is set (same as the sheet
 * sync below).
 */
async function generateInvoices(req, res) {
  const secret = String(process.env.CRON_SECRET || "").trim();
  if (secret && String(req.headers["x-cron-secret"] || "").trim() !== secret) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  const dryRun = ["1", "true"].includes(
    String(req.query?.dryRun || "").toLowerCase()
  );

  // Prefer the origin of this request so the patient link is never localhost.
  const proto = String(req.headers["x-forwarded-proto"] || "https")
    .split(",")[0]
    .trim();
  const host = String(req.headers["x-forwarded-host"] || req.headers.host || "")
    .split(",")[0]
    .trim();

  try {
    await dbConnect();
    const report = await runInvoiceGeneration({
      apply: !dryRun,
      baseUrl: host ? `${proto}://${host}` : undefined,
    });

    console.log(
      "[INVOICE] helperApi - generateInvoices:",
      JSON.stringify({
        dryRun,
        billables: report.billables,
        drafts: report.drafts,
        created: report.created.length,
        failed: report.failed.length,
        delivered: report.delivered.length,
        deliveryFailed: report.deliveryFailed.length,
        needsReview: report.needsReview.length,
      })
    );

    res.status(200).json({ success: true, dryRun, ...report });
  } catch (error) {
    console.error("Error generating invoices:", error);
    await logErrorToGoogleSheet({
      apiName: "helperApi - generateInvoices",
      errorMessage: error.message || "Failed to generate invoices",
      errorCode: "500",
      stackTrace: error.stack,
      requestPayload: { dryRun },
    });
    res.status(500).json({ error: "Internal server error", message: error.message });
  }
}

// --- main handler (single default export) ---

export default async function handler(req, res) {
  const { action } = req.query;

  if (req.method === "POST" && action === "savePrescription") {
    return savePrescription(req, res);
  }

  if (req.method === "GET" && action === "getPrescription") {
    return getPrescription(req, res);
  }

  if (req.method === "POST" && action === "syncDoctorSheet") {
    return syncDoctorSheet(req, res);
  }

  if (req.method === "POST" && action === "generateInvoices") {
    return generateInvoices(req, res);
  }

  res.status(400).json({ error: "Invalid action or method" });
}