// doctorWriteGuards.js
// Fields on the Doctor document that only their owning route may write.
//
// The onboarding-agreement acceptance (`agreement*`) is recorded by
// POST /api/registerDoc/acceptAgreement from the provider's own session - that
// route is the signature. Everywhere else the fields are stripped before the
// document is touched, otherwise:
//   * POST/PUT /api/addDoctor  (super-admin Add/Edit Doctor) could back-date or
//     forge a signature, and
//   * POST /api/registerDoc/doctorUpdateReq (doctor profile change request)
//     could smuggle an acceptance into `updatedFields`, which the approving PUT
//     would then write straight onto the doctor document.
export const SERVER_ONLY_DOCTOR_FIELDS = [
  "agreementVersion",
  "agreementAcceptedAt",
  "agreementAcceptedName",
  "agreementAcceptanceIp",
];

/** A copy of `fields` without any server-only key (never mutates the input). */
export function stripServerOnlyDoctorFields(fields) {
  const source = fields && typeof fields === "object" ? fields : {};
  const cleaned = Array.isArray(source) ? [...source] : { ...source };
  for (const field of SERVER_ONLY_DOCTOR_FIELDS) delete cleaned[field];
  return cleaned;
}

export default stripServerOnlyDoctorFields;
