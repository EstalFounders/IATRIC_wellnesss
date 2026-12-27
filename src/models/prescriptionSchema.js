import mongoose from "mongoose";

const prescriptionMedicineSchema = new mongoose.Schema({
  medicineName: { type: String, required: true },
  dosage: { type: String, required: true },
  frequency: { type: String, required: true },
  duration: { type: String, required: true },
  notes: { type: String },
  quantity: { type: Number },
}, { _id: false });

const prescribedTestsSchema = new mongoose.Schema({
  testName: { type: Array, required: true },
  instructions: { type: String },
}, { _id: false });

// One row is one prescription the doctor produced, whether it came out of a
// booked consultation (`source: "booking"` + a real `appointmentId`) or was made
// by hand for a walk-in patient (`source: "manual"`, no appointment link).
//
// `status` drives the edit lock in the panel (see src/lib/prescriptionStatus.js):
// a prescription may be edited while it is draft/signed, and is frozen for good
// once it is `sent` (the patient holds a copy).
const prescriptionSchema = new mongoose.Schema({
  appointmentId: { type: mongoose.Schema.Types.ObjectId, ref: "Appointment", required: false },

  // "system_booking" | "manual". `booking` remains valid for legacy rows.
  source: { type: String, enum: ["booking", "system_booking", "manual"], default: "system_booking" },
  manualPrescriptionCharge: { type: Number, default: 0 },
  manualPrescriptionChargedAt: { type: Date },
  manualPrescriptionChargeAction: { type: String },
  // Audit only: the dead `appointmentId` an old hand-typed row carried before it
  // was cleared (see scripts/backfillPrescriptionSource.js). Never read by the app.
  legacyAppointmentId: { type: String },
  // "draft" | "signed" | "sent"; legacy rows fall back to `prescriptionPdfUrl`.
  status: { type: String, enum: ["draft", "signed", "sent"], default: "draft" },
  signedAt: { type: Date },
  sentAt: { type: Date },
  lastSentAt: { type: Date },
  sentTo: { type: String },
  sendCount: { type: Number, default: 0 },
  // Audit trail of what happened to this prescription, newest last.
  history: [
    {
      _id: false,
      action: { type: String },
      at: { type: Date, default: Date.now },
      pdfUrl: { type: String },
      note: { type: String },
    },
  ],

  doctorId: { type: mongoose.Schema.Types.ObjectId, ref: "Doctor", required: true },
  doctorName: { type: String, required: true },
  doctorEmail: { type: String },
  doctorPhone: { type: String },
  doctorRegistrationNo: { type: String },
  doctorSpeciality: { type: String },
  doctorExpertise: { type: String },
  doctorDegree: { type: String },
  doctorStampUrl: { type: String },
  doctorSignatureUrl: { type: String },

  patientId: { type: mongoose.Schema.Types.ObjectId, required: false },
  patientName: { type: String, required: true },
  patientAge: { type: Number },
  patientGender: { type: String },
  patientPhone: { type: String },
  patientEmail: { type: String },
  patientAddress: { type: String },

  chiefComplaints: [{ type: String }],
  diagnosis: { type: String },
  medicalHistory: [{ type: String }],
  allergies: [{ type: String }],
  knownCases: { type: String },
  underTreatmentSince: { type: String },
  lastHealthTest: { type: String },

  medicines: [prescriptionMedicineSchema],
  tests: [prescribedTestsSchema],

  advice: { type: String },
  // Rich-text copies of the two editor boxes (what the sheet prints), kept next
  // to the plain `advice` / `notes` mirrors so a reloaded draft prints the same.
  advicesHtml: { type: String },
  notesHtml: { type: String },
  followUpDate: { type: Date },
  notes: { type: String },

  prescriptionPdfUrl: { type: String },

  // The editor's exact form snapshot (incl. `medicineInfo[]`), so editing a
  // draft reopens it byte-for-byte instead of trying to re-derive the form from
  // the normalised columns above.
  formData: { type: mongoose.Schema.Types.Mixed },

  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
});

// The prescription history page reads one doctor's rows newest first.
prescriptionSchema.index({ doctorId: 1, createdAt: -1 });
prescriptionSchema.index({ doctorId: 1, status: 1 });

const Prescription = mongoose.models.Prescription || mongoose.model("Prescription", prescriptionSchema);

export default Prescription;
