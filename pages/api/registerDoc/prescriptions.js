// pages/api/registerDoc/prescriptions.js
//
// Everything the doctor panel's "Prescriptions" screen needs, and the only way
// it writes: the list, the single record that the editor reopens, draft saves
// and the sign / send stamps.
//
// The edit lock lives here, not in the UI: once a prescription is `sent` the
// patient holds a copy, so every content write for that row is refused with 409
// + `PRESCRIPTION_LOCKED` even if a stale tab or a hand-made request asks for it.
// See src/lib/prescriptionStatus.js for the state machine.
import mongoose from "mongoose";
import { dbConnect } from "../../../src/lib/db";
import Appointment from "../../../src/models/appointmentSchema";
import Prescription from "../../../src/models/prescriptionSchema";
import Doctor from "../../../src/models/doctorModel";
import { manualPrescriptionEligibility, chargeManualPrescription } from "../../../src/lib/prescriptionBilling";
import { appointment_status } from "../../../src/constant";
import {
  PRESCRIPTION_LOCKED_ERROR,
  PRESCRIPTION_SOURCE,
  PRESCRIPTION_STATUS,
  incompleteReasons,
  isPrescriptionLocked,
  isFollowUpDue,
  prescriptionSource,
  prescriptionStatus,
} from "../../../src/lib/prescriptionStatus";
import { logErrorToGoogleSheet } from "../helper";

// The panel shows one doctor's history; a single doctor never has thousands of
// prescriptions, so the list is read in one go and the tabs filter it in memory
// (fresh counts on every tab switch would be three more round trips each time).
const LIST_LIMIT = 400;

const text = (value) =>
  value === undefined || value === null ? "" : String(value).trim();
const asList = (value) =>
  (Array.isArray(value) ? value : [value]).map(text).filter(Boolean);
const validId = (value) => value && mongoose.Types.ObjectId.isValid(value);

// The form snapshot the editor posts. Kept as-is (Mixed column) so reopening a
// draft restores every field the doctor typed, including the medicine rows.
const normaliseForm = (form) =>
  form && typeof form === "object" && !Array.isArray(form) ? form : {};

/**
 * Mirror the editor payload into the normalised columns the rest of the system
 * reads (appointment/patient screens, receipts, legacy consumers). `formData`
 * stays the source of truth for the editor itself.
 */
function contentColumns(form, fallbackPatientName) {
  const medicines = Array.isArray(form.medicineInfo) ? form.medicineInfo : [];
  const tests = asList(form.testAdvices);

  const columns = {
    doctorName: text(form.doctorName),
    doctorPhone: text(form.doctorMobNo),
    doctorRegistrationNo: text(form.doctorRegNo),
    doctorSpeciality: text(form.doctorSepecialization),
    doctorExpertise: text(form.doctorExpertise),
    doctorDegree: text(form.doctorDegree),
    doctorStampUrl: text(form.doctorStampUrl),
    doctorSignatureUrl: text(form.doctorSignatureUrl),

    patientName: text(form.patientName) || text(fallbackPatientName),
    patientGender: text(form.gender),
    patientPhone: text(form.patientNo),
    patientAddress: text(form.patientAddress),

    chiefComplaints: asList(form.cheifCompalaints),
    diagnosis: text(form.provisionalDiagnosis),
    medicalHistory: asList(form.knownCases),
    allergies: asList(form.anyDrugAllergy),
    knownCases: text(form.knownCases),
    underTreatmentSince: text(form.underTreatmentSince),
    lastHealthTest: text(form.lastHealthTest),

    medicines: medicines
      .filter((medicine) => text(medicine?.medicineName))
      .map((medicine) => ({
        medicineName: text(medicine.medicineName),
        dosage:
          [text(medicine.dosage), text(medicine.unit)].filter(Boolean).join(" ") ||
          "NA",
        frequency:
          [
            text(medicine.noOfTimes) && `${text(medicine.noOfTimes)} times daily`,
            text(medicine.medicationSchedule),
            text(medicine.time),
          ]
            .filter(Boolean)
            .join(" ") ||
          text(medicine.frequency) ||
          "NA",
        duration: text(medicine.days) ? `${text(medicine.days)} days` : "NA",
        notes: text(medicine.medicineGeneric),
      })),
    tests: tests.length ? [{ testName: tests }] : [],

    advice: text(form.advices),
    advicesHtml: text(form.advicesHtml),
    notes: text(form.notes),
    notesHtml: text(form.notesHtml),

    updatedAt: new Date(),
  };

  const age = Number(form.age);
  if (Number.isFinite(age) && text(form.age)) columns.patientAge = age;

  const followUpDate = form.followUpDate ? new Date(form.followUpDate) : null;
  if (followUpDate && !Number.isNaN(followUpDate.getTime())) {
    columns.followUpDate = followUpDate;
  }

  return columns;
}

/** One row for the history list - small on purpose, the editor loads the rest. */
function listRow(doc, hasAppointment) {
  const status = prescriptionStatus(doc);
  const locked = status === PRESCRIPTION_STATUS.sent;
  // A sent row is frozen, so "still missing age / signature" is no longer work
  // the doctor can do - it is only meaningful while the record is editable.
  const reasons = locked ? [] : incompleteReasons(doc);

  return {
    _id: String(doc._id),
    appointmentId: doc.appointmentId ? String(doc.appointmentId) : null,
    // Two kinds of prescription, and the difference matters: one exists because
    // the patient booked on the website, the other the doctor typed in himself.
    // The stored link is resolved by the caller first (see `loadList`), because
    // the old editor stamped hand-typed patients with a fabricated ObjectId.
    source: prescriptionSource(doc, hasAppointment),
    hasAppointment: Boolean(hasAppointment),
    status,
    locked,
    allowEdit: !locked,
    patientName: doc.patientName || "",
    patientAge: doc.patientAge ?? null,
    patientGender: doc.patientGender || "",
    patientPhone: doc.patientPhone || "",
    doctorName: doc.doctorName || "",
    chiefComplaints: Array.isArray(doc.chiefComplaints)
      ? doc.chiefComplaints
      : [],
    diagnosis: doc.diagnosis || "",
    medicines: (Array.isArray(doc.medicines) ? doc.medicines : [])
      .slice(0, 6)
      .map((medicine) => ({
        medicineName: medicine?.medicineName || "",
        dosage: medicine?.dosage || "",
        duration: medicine?.duration || "",
      })),
    medicineCount: Array.isArray(doc.medicines) ? doc.medicines.length : 0,
    incomplete: reasons.length > 0,
    incompleteReasons: reasons,
    followUpDate: doc.followUpDate || null,
    followUpDue: isFollowUpDue({ ...doc, status }),
    prescriptionPdfUrl: doc.prescriptionPdfUrl || "",
    createdAt: doc.createdAt || null,
    updatedAt: doc.updatedAt || null,
    signedAt: doc.signedAt || null,
    // Legacy rows predate `sentAt` but are sent all the same (they were written
    // by the send endpoint) - show the creation date for those.
    sentAt: doc.sentAt || (locked ? doc.createdAt || null : null),
    sendCount: doc.sendCount || 0,
    manualPrescriptionCharge: doc.manualPrescriptionCharge || 0,
    manualPrescriptionChargedAt: doc.manualPrescriptionChargedAt || null,
    manualPrescriptionChargeAction: doc.manualPrescriptionChargeAction || "",
    manualChargeEligible: false,
  };
}

/** A booking that is over (or completed) but has no prescription at all yet. */
function notCreatedRow(appointment) {
  return {
    _id: `appointment:${appointment._id}`,
    appointmentId: String(appointment._id),
    source: PRESCRIPTION_SOURCE.booking,
    status: "not_created",
    locked: false,
    allowEdit: true,
    patientName: appointment.name || "",
    patientAge: null,
    patientGender: "",
    patientPhone: appointment.patientMobNo ? String(appointment.patientMobNo) : "",
    doctorName: "",
    chiefComplaints: appointment.symptoms ? [appointment.symptoms] : [],
    diagnosis: "",
    medicines: [],
    medicineCount: 0,
    incomplete: true,
    incompleteReasons: ["Prescription not created"],
    followUpDate: null,
    followUpDue: false,
    prescriptionPdfUrl: "",
    appointmentTime: appointment.appointmentTime || null,
    appointmentStatus: appointment.status || "",
    consultationType: appointment.consultationType || "",
    createdAt: appointment.appointmentTime || null,
    updatedAt: null,
    signedAt: null,
    sentAt: null,
    sendCount: 0,
  };
}

const matchesQuery = (row, query) => {
  if (!query) return true;
  const needle = query.toLowerCase();
  return [row.patientName, row.patientPhone, row.diagnosis, row.doctorName]
    .filter(Boolean)
    .some((value) => String(value).toLowerCase().includes(needle));
};

async function loadList(doctorId, query) {
  const [documents, appointments] = await Promise.all([
    Prescription.find({ doctorId })
      .sort({ createdAt: -1 })
      .limit(LIST_LIMIT)
      .lean(),
    Appointment.find({
      doctorId,
      status: { $ne: appointment_status.cancelled },
      // Past consultations only - a booking that has not happened yet is not a
      // prescription anybody is waiting for.
      $or: [
        { appointmentTime: { $lte: new Date() } },
        { status: appointment_status.completed },
      ],
    })
      .sort({ appointmentTime: -1 })
      .limit(LIST_LIMIT)
      .select("name patientMobNo appointmentTime status consultationType symptoms")
      .lean(),
  ]);

  // A stored `appointmentId` is not proof of a booking - the old editor stamped
  // hand-typed (walk-in) patients with a fabricated ObjectId - so the links are
  // resolved once here and the source pill is derived from what really exists.
  const linkedIds = documents
    .map((doc) => doc.appointmentId)
    .filter((value) => validId(value));
  const linkedAppointmentIds = linkedIds.length
    ? new Set(
        (
          await Appointment.find({ _id: { $in: linkedIds } })
            .select("_id")
            .lean()
        ).map((appointment) => String(appointment._id)),
      )
    : new Set();

  const rows = documents.map((doc) =>
    listRow(
      doc,
      doc.appointmentId ? linkedAppointmentIds.has(String(doc.appointmentId)) : false,
    ),
  );
  const doctor = await Doctor.findById(doctorId).select("doctorType").lean();
  const deduction = await manualPrescriptionEligibility({ doctorId, prescription: { source: PRESCRIPTION_SOURCE.manual } });
  rows.forEach((row) => {
    row.manualChargeEligible = row.source === PRESCRIPTION_SOURCE.manual && doctor?.doctorType !== "Company";
    if (row.source === PRESCRIPTION_SOURCE.manual) row.manualPrescriptionCharge = deduction.amount;
  });

  // An appointment is only "not created" when nothing at all is stored for it:
  // a draft already counts as created (it shows up under Drafts instead).
  const coveredAppointmentIds = new Set(
    documents
      .map((doc) => (doc.appointmentId ? String(doc.appointmentId) : null))
      .filter(Boolean),
  );

  const notCreated = appointments
    .filter((appointment) => !coveredAppointmentIds.has(String(appointment._id)))
    .map(notCreatedRow);

  const count = (predicate) => rows.filter(predicate).length;

  return {
    prescriptions: rows.filter((row) => matchesQuery(row, query)),
    notCreated: notCreated.filter((row) => matchesQuery(row, query)),
    // Everything the tab badges show, computed from the unfiltered rows so a
    // search never changes how much work is outstanding.
    counts: {
      all: rows.length,
      draft: count((row) => row.status === PRESCRIPTION_STATUS.draft),
      signed: count((row) => row.status === PRESCRIPTION_STATUS.signed),
      sent: count((row) => row.status === PRESCRIPTION_STATUS.sent),
      incomplete: count((row) => !row.locked && row.incomplete),
      notCreated: notCreated.length,
      notSent: count((row) => !row.locked),
      followUpDue: count((row) => row.followUpDue),
      // Source split, for the "Website bookings / Self-created" filter chips.
      sourceBooking: count((row) => row.source === PRESCRIPTION_SOURCE.booking),
      sourceManual: count((row) => row.source === PRESCRIPTION_SOURCE.manual),
    },
    limit: LIST_LIMIT,
  };
}

/** Create or update one prescription. Returns a tagged result, never throws. */
async function savePrescription({ doctorId, payload }) {
  const { id, appointmentId, form, status } = payload;
  // The doctor edited a booked patient, so the row must lose its booking link.
  // Only an explicit flag detaches: a stale client that simply omits the id
  // keeps the stored booking (see sourcePatch below).
  const detachBooking = payload.detachBooking === true;
  const formData = normaliseForm(form);
  const columns = contentColumns(formData, payload.patientName);

  // `sent` is never granted through this endpoint: only the send path
  // (/api/prescription) can tell whether the patient really got the copy.
  const requestedStatus =
    status === PRESCRIPTION_STATUS.draft
      ? PRESCRIPTION_STATUS.draft
      : PRESCRIPTION_STATUS.signed;

  // Source is derived exclusively from a real platform appointment; never trust
  // the source field posted by an older or modified client.
  let bookingId = validId(appointmentId) ? String(appointmentId) : null;
  if (bookingId && !(await Appointment.exists({ _id: bookingId }))) {
    bookingId = null;
  }
  const isBooking = Boolean(bookingId);

  let existing = null;
  if (validId(id)) {
    existing = await Prescription.findOne({ _id: id, doctorId }).lean();
    if (!existing) return { notFound: true };
  } else if (bookingId) {
    // One prescription per consultation: reopening "Create prescription" for the
    // same booking edits the stored draft instead of piling up duplicates.
    existing = await Prescription.findOne({
      appointmentId: bookingId,
      doctorId,
    }).lean();
  }

  if (existing && isPrescriptionLocked(existing)) {
    return { locked: true, record: existing };
  }

  // The schema requires both names; answer with a 400 instead of a 500 when an
  // older client posts a form without them.
  if (!columns.patientName) {
    return { invalid: "The patient name is required." };
  }
  if (!columns.doctorName) {
    columns.doctorName = existing?.doctorName || "";
  }
  if (!columns.doctorName) {
    return { invalid: "The doctor details are missing from this session." };
  }

  // The source is stored, not inferred at read time: an updated row keeps its
  // label even when its booking is deleted later. A real booking is never
  // demoted to "manual" by a stale client that posts no appointmentId - only an
  // explicit `detachBooking` (the doctor edited a booked patient) demotes it.
  const existingPointsAtBooking =
    !detachBooking && existing?.appointmentId
      ? Boolean(await Appointment.exists({ _id: existing.appointmentId }))
      : false;
  const sourcePatch = isBooking
    ? { source: PRESCRIPTION_SOURCE.system_booking, appointmentId: bookingId }
    : existingPointsAtBooking
      ? {}
      : { source: PRESCRIPTION_SOURCE.manual };
  // A booking row carries `appointmentId`; a detached one has to drop it, or it
  // would still look (and charge) like a website booking on the next read.
  const detachPatch = detachBooking ? { $unset: { appointmentId: 1 } } : null;

  const base = {
    doctorId,
    formData,
    ...columns,
    ...sourcePatch,
    status: requestedStatus,
    ...(requestedStatus === PRESCRIPTION_STATUS.signed && !existing?.signedAt
      ? { signedAt: new Date() }
      : {}),
  };

  if (existing) {
    const updated = await Prescription.findOneAndUpdate(
      { _id: existing._id, doctorId },
      {
        $set: base,
        ...(detachPatch || {}),
        $push: {
          history: {
            action:
              requestedStatus === PRESCRIPTION_STATUS.signed
                ? "signed"
                : "edited",
            at: new Date(),
          },
        },
      },
      { new: true },
    ).lean();
    return {
      record: updated,
      hasAppointment: isBooking || existingPointsAtBooking,
    };
  }

  const created = await Prescription.create({
    ...base,
    // A hand-made prescription has no booking to point at - never invent an id
    // (`sourcePatch` above only carries an appointmentId it has verified).
    history: [
      {
        action: "created",
        at: new Date(),
        note: `source:${isBooking ? "system_booking" : "manual"}`,
      },
    ],
  });

  return { record: created.toObject(), hasAppointment: isBooking };
}

export default async function handler(req, res) {
  try {
    await dbConnect();
  } catch (error) {
    console.error("Prescription API - database connection failed:", error);
    return res.status(500).json({ error: "Database connection failed" });
  }

  const doctorId = req.query.doctorId || req.body?.doctorId;
  if (!validId(doctorId)) {
    return res.status(400).json({ error: "A valid doctorId is required" });
  }

  try {
    if (req.method === "GET") {
      // Full record for the editor (`?id=`), otherwise the history list.
      if (req.query.id) {
        if (!validId(req.query.id)) {
          return res.status(400).json({ error: "Invalid prescription id" });
        }
        const record = await Prescription.findOne({
          _id: req.query.id,
          doctorId,
        }).lean();
        if (!record) {
          return res.status(404).json({ error: "Prescription not found" });
        }
        // Same rule as the list: the source is only trusted against a booking
        // that really exists, so the editor's record bar cannot claim "website
        // booking" for a hand-typed patient.
        const hasAppointment = record.appointmentId
          ? Boolean(await Appointment.exists({ _id: record.appointmentId }))
          : false;
        return res.status(200).json({
          prescription: {
            ...record,
            _id: String(record._id),
            status: prescriptionStatus(record),
            locked: isPrescriptionLocked(record),
            source: prescriptionSource(record, hasAppointment),
            hasAppointment,
            ...(await manualPrescriptionEligibility({ doctorId, prescription: { ...record, source: prescriptionSource(record, hasAppointment) } })),
          },
        });
      }

      // `?appointmentId=` opens the prescription of one booking, or the booking
      // itself when no prescription exists yet ("Not created" -> Create).
      if (req.query.appointmentId) {
        if (!validId(req.query.appointmentId)) {
          return res.status(400).json({ error: "Invalid appointment id" });
        }
        const [record, appointment] = await Promise.all([
          Prescription.findOne({
            doctorId,
            appointmentId: req.query.appointmentId,
          }).lean(),
          Appointment.findOne({
            _id: req.query.appointmentId,
            doctorId,
          })
            .select("name patientMobNo symptoms appointmentTime status consultationType")
            .lean(),
        ]);
        return res.status(200).json({
          prescription: record
            ? {
                ...record,
                _id: String(record._id),
                status: prescriptionStatus(record),
                locked: isPrescriptionLocked(record),
                source: prescriptionSource(record, Boolean(appointment)),
                hasAppointment: Boolean(appointment),
              }
            : null,
          appointment: appointment || null,
        });
      }

      const list = await loadList(doctorId, text(req.query.q));
      return res.status(200).json(list);
    }

    if (req.method === "POST") {
      const saved = await savePrescription({
        doctorId,
        payload: req.body || {},
      });

      if (saved.notFound) {
        return res.status(404).json({ error: "Prescription not found" });
      }
      if (saved.invalid) {
        return res.status(400).json({ error: saved.invalid });
      }
      if (saved.locked) {
        // The UI hides Edit on sent rows; this is the real guarantee.
        return res.status(409).json({
          error: PRESCRIPTION_LOCKED_ERROR,
          message:
            "This prescription was already sent to the patient and can no longer be edited.",
          prescriptionId: String(saved.record._id),
        });
      }

      const responseSource = prescriptionSource(
        saved.record,
        Boolean(saved.hasAppointment),
      );
      const chargeState = await manualPrescriptionEligibility({
        doctorId,
        prescription: { ...saved.record, source: responseSource },
      });

      return res.status(200).json({
        prescription: {
          ...saved.record,
          _id: String(saved.record._id),
          status: prescriptionStatus(saved.record),
          locked: isPrescriptionLocked(saved.record),
          source: responseSource,
          hasAppointment: Boolean(saved.hasAppointment),
          manualPrescriptionCharge: chargeState.amount,
          manualPrescriptionChargedAt: saved.record.manualPrescriptionChargedAt || null,
          manualChargeEligible: chargeState.eligible,
        },
      });
    }

    if (req.method === "PATCH") {
      const action = text(req.query.action);
      const { id, pdfUrl } = req.body || {};
      if (!validId(id)) {
        return res
          .status(400)
          .json({ error: "A valid prescription id is required" });
      }

      const record = await Prescription.findOne({ _id: id, doctorId }).lean();
      if (!record) {
        return res.status(404).json({ error: "Prescription not found" });
      }

      const now = new Date();
      const update = { $set: { updatedAt: now } };

      if (action === "markSigned") {
        // A PDF may still be attached to a sent row (re-download), but stamping
        // a signature must never change the content of one.
        update.$set.signedAt = record.signedAt || now;
        if (text(pdfUrl)) update.$set.prescriptionPdfUrl = text(pdfUrl);
        if (!isPrescriptionLocked(record)) {
          update.$set.status = PRESCRIPTION_STATUS.signed;
        }
        update.$push = {
          history: { action: "signed", at: now, pdfUrl: text(pdfUrl) },
        };
      } else if (action === "markSent") {
        // Called once WhatsApp confirms delivery. `sentAt` is the *first*
        // delivery and is never overwritten - the lock and the "Sent" tab date
        // are both based on it.
        update.$set.status = PRESCRIPTION_STATUS.sent;
        update.$set.lastSentAt = now;
        update.$set.signedAt = record.signedAt || now;
        if (!record.sentAt) update.$set.sentAt = now;
        if (text(pdfUrl)) update.$set.prescriptionPdfUrl = text(pdfUrl);
        if (text(req.body?.sentTo)) update.$set.sentTo = text(req.body.sentTo);
        update.$inc = { sendCount: 1 };
        update.$push = {
          history: { action: "sent", at: now, pdfUrl: text(pdfUrl) },
        };
      } else {
        return res
          .status(400)
          .json({ error: "Unsupported action. Use markSigned or markSent." });
      }

      const updated = await Prescription.findOneAndUpdate(
        { _id: id, doctorId },
        update,
        { new: true },
      ).lean();

      if (text(pdfUrl)) {
        await chargeManualPrescription({ doctorId, prescriptionId: id, action: action === "markSent" ? "send" : "download" });
      }

      return res.status(200).json({
        prescription: {
          ...updated,
          _id: String(updated._id),
          status: prescriptionStatus(updated),
          locked: isPrescriptionLocked(updated),
        },
      });
    }

    res.setHeader("Allow", ["GET", "POST", "PATCH"]);
    return res.status(405).json({ error: "Method Not Allowed" });
  } catch (error) {
    console.error("Prescription API error:", error);
    await logErrorToGoogleSheet({
      apiName: "registerDoc/prescriptions",
      errorMessage: error.message || "Prescription request failed",
      errorCode: "500",
      stackTrace: error.stack,
      requestPayload: {
        method: req.method,
        doctorId,
        id: req.query.id || req.body?.id,
        action: req.query.action,
      },
    });
    return res.status(500).json({ error: "Internal Server Error" });
  }
}
