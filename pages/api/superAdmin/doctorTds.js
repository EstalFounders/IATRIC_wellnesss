import mongoose from "mongoose";
import { dbConnect } from "../../../src/lib/db";
import Doctor from "../../../src/models/doctorModel";
import DoctorBankDetails from "../../../src/models/DoctorBankDetails";
import Appointment from "../../../src/models/appointmentSchema";
import Payment from "../../../src/models/paymentSchema";
import { payment_status } from "../../../src/constant";
import {
  TDS_RATE,
  TDS_SECTION,
  TDS_THRESHOLD,
  TDS_WHOLE_FY,
  TDS_STATUS,
} from "../../../src/constants/tds";
import {
  doctorDrilldown,
  financialYearOptions,
  financialYearRange,
  isValidFinancialYear,
  isValidMonth,
  periodRange,
  round2,
  summariseDoctor,
} from "../../../src/lib/tds/doctorTds";
import { logErrorToGoogleSheet } from "../helper";
import { doctorDisplayName } from "../../../src/utils/doctorName";

// The TDS report behind /superAdmin/doctorTds (Section 393(1)).
//
//   GET ?fy=2025-26[&month=9][&doctorId=<id>]
//     - without doctorId: one row per doctor plus totals and the list of
//       doctors whose TDS cannot be computed yet (missing PAN / share / date)
//     - with doctorId:   the per-consultation drill-down of that one doctor
//
// Everything is derived on read: there is no TDS ledger and no stored
// "already deducted" figure, so a corrected/refunded appointment recalculates
// the whole year correctly (see src/lib/tds/doctorTds.js).
//
// No route-level auth, like every other /api/superAdmin route - the page's
// <AuthenticatedComponent> is the gate.

const DEFAULT_FY_COUNT = 4;

// Money actually received for one appointment. Same chain as
// pages/api/registerDoc/doctorEarnings.js:
//   amountAfterOffer - what Cashfree captured (offers are applied at checkout,
//                      so the stored prices stay at the list price)
//   payment.amount   - fallback for older payments that were never reconciled
//   consultationprice - last resort
const collectedAmount = (appointment, payment) => {
  if (appointment.amountAfterOffer != null) {
    return Number(appointment.amountAfterOffer) || 0;
  }
  const paidAmount = Number(payment?.amount);
  if (Number.isFinite(paidAmount) && paidAmount > 0) return paidAmount;
  return Number(appointment.consultationprice) || 0;
};

// The payment that actually settled this appointment. `appointment.paymentId`
// is the canonical link, but older / manually settled bookings only carry
// `Payment.appointmentId`, so both maps are consulted.
const paidPaymentFor = (appointment, byId, byAppointmentId) => {
  const linked = appointment.paymentId
    ? byId.get(String(appointment.paymentId?._id || appointment.paymentId))
    : null;
  const linkedIsPaid = linked?.status === payment_status.PAID;

  const fallback = byAppointmentId.get(String(appointment._id));
  const fallbackIsPaid = fallback?.status === payment_status.PAID;

  if (linkedIsPaid && fallbackIsPaid) {
    // Two settled payments for one appointment (a re-try that also charged):
    // take the earlier one so the date used for the FY is the first credit.
    const linkedTime = new Date(linked.paidAt || 0).getTime() || Infinity;
    const fallbackTime = new Date(fallback.paidAt || 0).getTime() || Infinity;
    return linkedTime <= fallbackTime ? linked : fallback;
  }
  if (linkedIsPaid) return linked;
  if (fallbackIsPaid) return fallback;
  return null;
};

const parseQuery = (query) => {
  const requestedFy = String(query.fy || "").trim();
  const fy = requestedFy || financialYearOptions({ count: 1 })[0];

  if (!isValidFinancialYear(fy)) {
    return { error: `Invalid financial year "${requestedFy}"` };
  }

  // Absent or TDS_WHOLE_FY = the whole financial year; otherwise 1-12.
  const rawMonth = query.month;
  const wantsWholeFy =
    rawMonth === undefined ||
    rawMonth === null ||
    String(rawMonth).trim() === "" ||
    String(rawMonth).trim().toUpperCase() === TDS_WHOLE_FY;

  if (!wantsWholeFy && !isValidMonth(String(rawMonth).trim())) {
    return { error: `Invalid month "${rawMonth}" (expected 1-12 or ${TDS_WHOLE_FY})` };
  }

  const month = wantsWholeFy ? null : Number(String(rawMonth).trim());
  const period = periodRange(fy, month);
  if (!period) return { error: "Invalid period" };

  return { fy, month, period };
};

export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", ["GET"]);
    return res.status(405).json({ error: `Method ${req.method} not allowed` });
  }

  const parsed = parseQuery(req.query);
  if (parsed.error) return res.status(400).json({ error: parsed.error });

  const { fy, month, period } = parsed;
  const fyRange = financialYearRange(fy);
  const doctorId = String(req.query.doctorId || "").trim();

  if (doctorId && !mongoose.Types.ObjectId.isValid(doctorId)) {
    return res.status(400).json({ error: "Invalid doctorId" });
  }

  await dbConnect();

  try {
    // ── Read-only loads ──────────────────────────────────────────────────
    //
    // TDS follows the PAYMENT date, not the scheduled slot: a consultation
    // booked on 31 March and paid on 1 April belongs to the new tax year. So the
    // FY is applied to `payments.paidAt` first and the appointments are then
    // joined both ways - `appointment.paymentId` (canonical) and
    // `payment.appointmentId` (older / manually settled records) - instead of
    // filtering appointments by their booking time.
    const [doctors, bankDetails, paidPayments] = await Promise.all([
      Doctor.find({}, { name: 1, doctorShare: 1, isActive: 1 })
        .sort({ name: 1 })
        .lean(),
      DoctorBankDetails.find({}, { doctorId: 1, panNumber: 1, panCardUrl: 1 }).lean(),
      Payment.find({
        status: payment_status.PAID,
        // `paidAt` is written by paymentService.confirmAppointmentAfterPayment.
        // A legacy PAID payment without it falls back to `appointmentTime`
        // below, which is why those rows are loaded over the whole FY window.
        $or: [
          { paidAt: { $gte: fyRange.start, $lte: fyRange.end } },
          { paidAt: null },
        ],
      })
        .select("appointmentId amount status paidAt")
        .lean(),
    ]);

    const paymentAppointmentIds = paidPayments
      .map((payment) => payment.appointmentId)
      .filter(Boolean);

    // Every appointment linked to a candidate payment, through either field.
    const appointments = await Appointment.find({
      $or: [
        { _id: { $in: paymentAppointmentIds } },
        { paymentId: { $in: paidPayments.map((payment) => payment._id) } },
      ],
    })
      .select(
        "doctorId appointmentTime consultationprice amountAfterOffer paymentId patientMobNo"
      )
      .lean();

    const appointmentsById = new Map(
      appointments.map((appointment) => [String(appointment._id), appointment])
    );

    const paymentsById = new Map();
    const paymentsByAppointmentId = new Map();
    paidPayments.forEach((payment) => {
      paymentsById.set(String(payment._id), payment);

      const key = String(payment.appointmentId || "");
      if (!key) return;

      // Keep the earliest settled payment when an appointment was charged
      // twice. A payment without `paidAt` ranks after any dated one (it will be
      // dated from its appointment below, so it is never preferred blindly).
      const current = paymentsByAppointmentId.get(key);
      if (!current) {
        paymentsByAppointmentId.set(key, payment);
        return;
      }

      const currentTime = current.paidAt ? new Date(current.paidAt).getTime() : Infinity;
      const thisTime = payment.paidAt ? new Date(payment.paidAt).getTime() : Infinity;
      if (thisTime < currentTime) paymentsByAppointmentId.set(key, payment);
    });

    const panByDoctor = new Map();
    bankDetails.forEach((row) => {
      if (!row?.doctorId) return;
      panByDoctor.set(String(row.doctorId), {
        hasPan: String(row.panNumber || "").trim().length > 0,
        hasPanCard: String(row.panCardUrl || "").trim().length > 0,
      });
    });

    // ── One bucket of rows per doctor, only settled money ────────────────
    const rowsByDoctor = new Map();
    const missingDateByDoctor = new Map();

    appointments.forEach((appointment) => {
      const key = String(appointment.doctorId || "");
      if (!key) return;

      const payment = paidPaymentFor(appointment, paymentsById, paymentsByAppointmentId);
      // REFUNDED / REFUND_PENDING / unpaid / failed never count (same rule as
      // the doctor-facing earnings API).
      if (!payment || payment.status !== payment_status.PAID) return;

      const paidAt = payment.paidAt ? new Date(payment.paidAt) : new Date(appointment.appointmentTime);
      if (Number.isNaN(paidAt.getTime())) {
        missingDateByDoctor.set(key, (missingDateByDoctor.get(key) || 0) + 1);
        return;
      }

      // The query already restricts `paidAt` to the FY, but a legacy PAID
      // payment without one falls back to the booking time - enforce the tax
      // year on the date actually used so such a row belongs to exactly one FY.
      if (paidAt < fyRange.start || paidAt > fyRange.end) return;

      const bucket = rowsByDoctor.get(key) || [];
      bucket.push({
        _id: String(appointment._id),
        appointmentId: String(appointment._id),
        paidAt,
        appointmentTime: appointment.appointmentTime
          ? new Date(appointment.appointmentTime)
          : null,
        patientMobile: appointment.patientMobNo,
        collected: collectedAmount(appointment, payment),
      });
      rowsByDoctor.set(key, bucket);
    });

    // ── Drill-down: one doctor ───────────────────────────────────────────
    if (doctorId) {
      const doctor = doctors.find((row) => String(row._id) === doctorId);
      if (!doctor) {
        return res.status(404).json({ error: "Doctor not found" });
      }

      const pan = panByDoctor.get(doctorId) || { hasPan: false, hasPanCard: false };
      const rows = rowsByDoctor.get(doctorId) || [];
      const summary = summariseDoctor({
        doctorId,
        name: doctorDisplayName(doctor.name),
        isActive: doctor.isActive !== false,
        doctorShare: doctor.doctorShare,
        hasPan: pan.hasPan,
        hasPanCard: pan.hasPanCard,
        rows,
        periodStart: period.start,
        periodEnd: period.end,
        missingDateCount: missingDateByDoctor.get(doctorId) || 0,
      });

      const entries = doctorDrilldown({
        rows,
        doctorShare: doctor.doctorShare,
        periodEnd: period.end,
      }).map((entry) => ({ ...entry, paidAt: entry.paidAt.toISOString() }));

      return res.status(200).json({
        fy,
        period: describePeriod(fy, month, period),
        rate: TDS_RATE,
        threshold: TDS_THRESHOLD,
        section: TDS_SECTION,
        doctor: summary,
        entries,
      });
    }

    // ── List: every doctor + totals ──────────────────────────────────────
    const summaries = doctors.map((doctor) => {
      const key = String(doctor._id);
      const pan = panByDoctor.get(key) || { hasPan: false, hasPanCard: false };

      return {
        ...summariseDoctor({
          doctorId: key,
          name: doctorDisplayName(doctor.name),
          isActive: doctor.isActive !== false,
          doctorShare: doctor.doctorShare,
          hasPan: pan.hasPan,
          hasPanCard: pan.hasPanCard,
          rows: rowsByDoctor.get(key) || [],
          periodStart: period.start,
          periodEnd: period.end,
          missingDateCount: missingDateByDoctor.get(key) || 0,
        }),
        _sortKey: key,
      };
    });

    // Balance payable first (largest liability at the top), then name. Sorting
    // here and not in the browser keeps the first paint identical to a refresh.
    summaries.sort(
      (a, b) =>
        (b.balancePayable ?? -1) - (a.balancePayable ?? -1) ||
        String(a.name || "").localeCompare(String(b.name || "")) ||
        a._sortKey.localeCompare(b._sortKey)
    );

    const totals = summaries.reduce(
      (acc, row) => {
        acc.doctors += 1;
        acc.consultations += row.consultations || 0;
        acc.collectedFee = round2(acc.collectedFee + (row.collectedFee || 0));

        // The fee is real data whenever the share is usable, whether or not the
        // doctor has a PAN; only the TDS numbers are unknown in that case.
        if (row.totalFee !== null && row.totalFee !== undefined) {
          acc.totalFee = round2(acc.totalFee + row.totalFee);
        }

        if (row.status === TDS_STATUS.incomplete) {
          acc.incompleteDoctors += 1;
          acc.incompleteFee = round2(acc.incompleteFee + (row.totalFee || 0));
          return acc;
        }
        acc.totalLiability = round2(acc.totalLiability + (row.totalLiability || 0));
        acc.alreadyDeducted = round2(acc.alreadyDeducted + (row.alreadyDeducted || 0));
        acc.balancePayable = round2(acc.balancePayable + (row.balancePayable || 0));
        return acc;
      },
      {
        doctors: 0,
        consultations: 0,
        incompleteDoctors: 0,
        collectedFee: 0,
        totalFee: 0,
        totalLiability: 0,
        alreadyDeducted: 0,
        balancePayable: 0,
        incompleteFee: 0,
      }
    );

    return res.status(200).json({
      fy,
      fyOptions: financialYearOptions({ count: DEFAULT_FY_COUNT }),
      period: describePeriod(fy, month, period),
      rate: TDS_RATE,
      threshold: TDS_THRESHOLD,
      section: TDS_SECTION,
      doctors: summaries.map(({ _sortKey, ...row }) => row),
      totals,
      incompleteDoctors: summaries
        .filter((row) => row.status === TDS_STATUS.incomplete)
        .map(({ _sortKey, ...row }) => row),
    });
  } catch (error) {
    console.error("doctorTds API:", error);
    await logErrorToGoogleSheet({
      apiName: "doctorTds - GET",
      errorMessage: error.message || "Failed to build the TDS report",
      errorCode: "500",
      stackTrace: error.stack,
      requestPayload: { fy, month, doctorId: doctorId || null },
    });
    return res.status(500).json({ error: "Failed to build the TDS report" });
  }
}

// Serialised period for the panel: ISO bounds plus a readable label.
const describePeriod = (fy, month, period) => ({
  fy,
  month,
  label: month
    ? `${period.start.toLocaleString("en-IN", { month: "long" })} ${period.start.getFullYear()}`
    : `Whole FY ${fy}`,
  start: period.start.toISOString(),
  end: period.end.toISOString(),
});
