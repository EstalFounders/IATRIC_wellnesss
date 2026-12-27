// src/lib/prescriptionStatus.js
// One source of truth for "what state is this prescription in". Shared by the
// two server write paths (pages/api/prescription.js +
// pages/api/registerDoc/prescriptions.js) and by the panel screens
// (prescriptionComp.js + PrescriptionHistoryComp.js), so the edit lock can never
// disagree between client and server.
//
//   draft  - saved, editable, the patient has no copy
//   signed - the doctor's signature + stamp are on the sheet, still editable
//            (nothing was delivered: see pages/api/prescription.js#markDelivery)
//   sent   - the patient received a copy -> LOCKED, never editable again
//
// Legacy rows were all written by the send endpoint, so a document without a
// `status` but with a PDF / `sentAt` is read as "sent" (the safe side of the
// lock: an old record must not become editable just because it predates the
// field).

export const PRESCRIPTION_STATUS = {
  draft: "draft",
  signed: "signed",
  sent: "sent",
};

export const PRESCRIPTION_SOURCE = {
  booking: "system_booking",
  system_booking: "system_booking",
  manual: "manual",
};

// What the panel prints on the source pill. `booking` = the patient booked a
// consultation on the website and the sheet is tied to that appointment;
// `manual` = the doctor typed the patient in himself (walk-in), so no booking
// exists anywhere. A stored `appointmentId` alone proves nothing - the old
// editor filled it with a fabricated ObjectId - so readers resolve the link
// before trusting it (see prescriptionSource below).
export const PRESCRIPTION_SOURCE_LABELS = {
  [PRESCRIPTION_SOURCE.booking]: "Website booking",
  [PRESCRIPTION_SOURCE.manual]: "Self-created",
};

/**
 * The source to *show* for a stored prescription.
 * @param {object} prescription      the stored row
 * @param {boolean|undefined} hasAppointment  `true` when the linked appointment
 *   really exists. `undefined` = link not checked, trust the stored value.
 */
export function prescriptionSource(prescription, hasAppointment) {
  if (hasAppointment === false) return PRESCRIPTION_SOURCE.manual;
  const stored = prescription?.source;
  if (stored === PRESCRIPTION_SOURCE.manual) return stored;
  if (stored === "booking" || stored === PRESCRIPTION_SOURCE.system_booking) {
    return PRESCRIPTION_SOURCE.system_booking;
  }
  // No stored source (rows written before the field existed): fall back to the
  // link, which the caller has already resolved when it could.
  return hasAppointment || prescription?.appointmentId
    ? PRESCRIPTION_SOURCE.system_booking
    : PRESCRIPTION_SOURCE.manual;
}

// Machine-readable reason the API answers with 409 when an edit is attempted.
export const PRESCRIPTION_LOCKED_ERROR = "PRESCRIPTION_LOCKED";

export const PRESCRIPTION_STATUS_LABELS = {
  [PRESCRIPTION_STATUS.draft]: "Draft",
  [PRESCRIPTION_STATUS.signed]: "Signed - not sent",
  [PRESCRIPTION_STATUS.sent]: "Sent - locked",
};

/** Stored status with legacy rows normalised (see the header comment). */
export function prescriptionStatus(prescription) {
  const stored = String(prescription?.status || "").toLowerCase();
  if (Object.values(PRESCRIPTION_STATUS).includes(stored)) return stored;
  if (prescription?.sentAt || prescription?.prescriptionPdfUrl) {
    return PRESCRIPTION_STATUS.sent;
  }
  return PRESCRIPTION_STATUS.draft;
}

/** `true` once the patient has a copy - the only state that forbids edits. */
export const isPrescriptionLocked = (prescription) =>
  prescriptionStatus(prescription) === PRESCRIPTION_STATUS.sent;

/**
 * The same five checks the editor's action bar renders. Returns the list of
 * still-missing pieces, so an empty array means "complete".
 */
export function incompleteReasons(prescription) {
  const form = prescription?.formData || {};
  const medicines = Array.isArray(form.medicineInfo)
    ? form.medicineInfo
    : Array.isArray(prescription?.medicines)
      ? prescription.medicines
      : [];
  const chiefComplaints =
    form.cheifCompalaints ??
    (Array.isArray(prescription?.chiefComplaints)
      ? prescription.chiefComplaints.join(", ")
      : prescription?.chiefComplaints) ??
    prescription?.diagnosis;

  const reasons = [];
  if (
    !String(form.patientName || prescription?.patientName || "").trim()
  ) {
    reasons.push("Patient name");
  }
  if (!String(form.age ?? prescription?.patientAge ?? "").trim()) {
    reasons.push("Age");
  }
  if (!String(chiefComplaints ?? "").trim()) reasons.push("Chief complaints");
  if (!medicines.some((medicine) => String(medicine?.medicineName || "").trim())) {
    reasons.push("At least one medicine");
  }
  if (!prescription?.signedAt) reasons.push("Signature");
  return reasons;
}

export const isPrescriptionIncomplete = (prescription) =>
  incompleteReasons(prescription).length > 0;

/**
 * A sent prescription whose follow-up date has arrived (or passed). Compared
 * against the end of today so a date-only value stored at midnight still counts
 * as "due today" - never `toISOString().split("T")[0]`, which is the UTC day.
 */
export function isFollowUpDue(prescription, now = new Date()) {
  if (!isPrescriptionLocked(prescription)) return false;
  const followUp = prescription?.followUpDate;
  if (!followUp) return false;
  const due = new Date(followUp);
  if (Number.isNaN(due.getTime())) return false;
  const endOfToday = new Date(now);
  endOfToday.setHours(23, 59, 59, 999);
  return due <= endOfToday;
}
