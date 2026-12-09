// POST /api/registerDoc/acceptAgreement
// GET  /api/registerDoc/acceptAgreement
//
// The Service Provider Onboarding Agreement is accepted once by the provider and
// that acceptance IS the signature - there is no drawn signature and no upload.
// This route is the only writer of the four `agreement*` fields on the doctor
// document (every other write path strips them, see src/lib/doctorWriteGuards),
// which is what makes an acceptance trustworthy:
//
//   * the identity comes from the NextAuth session (`getAuthUser`), never from
//     the request body, so a provider can only sign for themselves;
//   * the timestamp is the server clock, so it cannot be back-dated;
//   * the client's IP is stored alongside, so the signature can be evidenced;
//   * acceptance is bound to AGREEMENT_VERSION - changing the clause text and
//     bumping the version re-asks every provider to accept.
//
// GET returns the provider's status for the version this deployment serves, plus
// the provider summary the agreement sheet prints, so the contract page and the
// panel guard's pop-up read one source of truth instead of trusting whatever is
// in sessionStorage.
import { dbConnect } from "../../../src/lib/db";
import { getAuthUser } from "../../../src/lib/requireLogAuth";
import Doctor from "../../../src/models/doctorModel";
import { AGREEMENT_VERSION } from "../../../src/components/Common/DoctorProfile/agreement/serviceProviderAgreement";
import { logErrorToGoogleSheet } from "../helper";

/** The signed-in provider's doctor document, or null. */
async function currentProvider(req) {
  const user = await getAuthUser(req);
  if (!user) return null;
  const id = user._id || user.id;
  if (!id) return null;
  return Doctor.findById(id).select(
    [
      "name",
      "email",
      "mobileNumber",
      "doctorRegistrationNo",
      "location",
      "joiningDate",
      "doctorShare",
      "expertise",
      "consultationType",
      "serviceOffered",
      "educationTraining",
      "agreementVersion",
      "agreementAcceptedAt",
      "agreementAcceptedName",
    ].join(" ")
  );
}

const clientIp = (req) => {
  const forwarded = req.headers["x-forwarded-for"];
  const first = Array.isArray(forwarded) ? forwarded[0] : forwarded;
  const ip = String(first || "").split(",")[0].trim() || req.socket?.remoteAddress || "";
  // Node reports IPv4-mapped IPv6 ("::ffff:1.2.3.4"); store the plain address.
  return ip.replace(/^::ffff:/i, "");
};

/**
 * The status plus the provider summary the agreement sheet prints. GET answers
 * with both so the panel guard's pop-up can render the real document without
 * relying on a fat session cookie (the session only carries id/role/email).
 * `jobTitle` and the registration council are not stored on the record, so the
 * sheet leaves those lines blank - nothing here invents them.
 */
const statusPayload = (doctor) => ({
  success: true,
  currentVersion: AGREEMENT_VERSION,
  version: doctor.agreementVersion || "",
  accepted: Boolean(doctor.agreementVersion && doctor.agreementVersion === AGREEMENT_VERSION),
  acceptedAt: doctor.agreementAcceptedAt || null,
  acceptedName: doctor.agreementAcceptedName || "",
  provider: {
    _id: String(doctor._id),
    name: doctor.name || "",
    email: doctor.email || "",
    mobileNumber: doctor.mobileNumber || "",
    doctorRegistrationNo: doctor.doctorRegistrationNo || "",
    location: doctor.location || "",
    joiningDate: doctor.joiningDate || null,
    doctorShare: doctor.doctorShare ?? 0,
    expertise: doctor.expertise || "",
    consultationType: doctor.consultationType || [],
    serviceOffered: doctor.serviceOffered || [],
    educationTraining: doctor.educationTraining || [],
  },
});

export default async function handler(req, res) {
  await dbConnect();

  if (req.method !== "GET" && req.method !== "POST") {
    return res.status(405).json({ success: false, message: "Method not allowed" });
  }

  try {
    const doctor = await currentProvider(req);

    if (!doctor) {
      return res
        .status(403)
        .json({ success: false, message: "Sign in as a service provider to view the agreement." });
    }

    if (req.method === "GET") {
      return res.status(200).json(statusPayload(doctor));
    }

    // ── POST: sign ────────────────────────────────────────────────────────
    const version = String(req.body?.version || AGREEMENT_VERSION).trim();
    // The typed name is the visible signature line on the document; it is not an
    // identity check (that is the session above), so only a sane length is
    // enforced - a provider may type their name without the "Dr." title.
    const typedName = String(req.body?.acceptedName || "").trim();

    if (version !== AGREEMENT_VERSION) {
      return res.status(400).json({
        success: false,
        message:
          "This copy of the agreement is out of date. Reload the page and read the current version.",
        currentVersion: AGREEMENT_VERSION,
      });
    }

    if (typedName.length < 3) {
      return res
        .status(400)
        .json({ success: false, message: "Type your full name to sign the agreement." });
    }

    if (doctor.agreementVersion === AGREEMENT_VERSION) {
      return res.status(409).json({
        success: false,
        message: "You have already accepted this agreement.",
        acceptedAt: doctor.agreementAcceptedAt,
        acceptedName: doctor.agreementAcceptedName,
      });
    }

    doctor.agreementVersion = AGREEMENT_VERSION;
    doctor.agreementAcceptedAt = new Date();
    doctor.agreementAcceptedName = typedName;
    doctor.agreementAcceptanceIp = clientIp(req);
    await doctor.save();

    return res.status(200).json({
      success: true,
      message: "Agreement accepted.",
      ...statusPayload(doctor),
    });
  } catch (error) {
    console.error("Error recording the agreement acceptance:", error);
    await logErrorToGoogleSheet({
      apiName: "acceptAgreement",
      errorMessage: error.message || "Failed to record the agreement acceptance",
      errorCode: "500",
      stackTrace: error.stack,
      requestPayload: { method: req.method },
    });
    return res
      .status(500)
      .json({ success: false, message: "Could not record the acceptance. Please try again." });
  }
}
