import Doctor from "../models/doctorModel";
import Deductions from "../models/deductionSchema";
import Prescription from "../models/prescriptionSchema";
import { PRESCRIPTION_SOURCE } from "./prescriptionStatus";

export const DEFAULT_MANUAL_PRESCRIPTION_CHARGE = 30;

export async function manualPrescriptionEligibility({ doctorId, prescription }) {
  const doctor = await Doctor.findById(doctorId).select("doctorType").lean();
  if (!doctor) throw new Error("Doctor account was not found.");
  const deduction = await Deductions.findOne({}).sort({ _id: -1 }).lean();
  const amount = Number.isFinite(Number(deduction?.manualPrescriptionCharge))
    ? Number(deduction.manualPrescriptionCharge)
    : DEFAULT_MANUAL_PRESCRIPTION_CHARGE;
  const eligible = prescription?.source === PRESCRIPTION_SOURCE.manual && doctor.doctorType !== "Company";
  return {
    eligible,
    charged: Boolean(prescription?.manualPrescriptionChargedAt),
    amount,
  };
}

// The chargedAt:null predicate is the idempotency key: concurrent requests can
// race, but only one can stamp the prescription.
export async function chargeManualPrescription({ doctorId, prescriptionId, action }) {
  const prescription = await Prescription.findOne({ _id: prescriptionId, doctorId }).lean();
  if (!prescription) throw new Error("Prescription not found.");
  const eligibility = await manualPrescriptionEligibility({ doctorId, prescription });
  if (!eligibility.eligible || eligibility.charged) return { ...eligibility, applied: false };
  const chargedAt = new Date();
  const updated = await Prescription.findOneAndUpdate(
    {
      _id: prescriptionId,
      doctorId,
      source: PRESCRIPTION_SOURCE.manual,
      manualPrescriptionChargedAt: { $exists: false },
    },
    {
      $set: {
        manualPrescriptionCharge: eligibility.amount,
        manualPrescriptionChargedAt: chargedAt,
        manualPrescriptionChargeAction: action,
        updatedAt: chargedAt,
      },
      $push: { history: { action: "manual_charge", at: chargedAt, note: `${action}:₹${eligibility.amount}` } },
    },
    { new: true },
  ).lean();
  return { ...eligibility, applied: Boolean(updated), charged: true };
}
