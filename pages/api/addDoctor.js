import { v4 as uuidv4 } from "uuid";
import multiparty from "multiparty";
import {
  certificate_img_path,
  doctorSignature_img_path,
  doctorStamp_img_path,
  panCard_img_path,
  profilePicture_img_path,
  storage_bucket_url,
} from "../../src/constant";
import { storage } from "../../lib/firebase";
import {
  deleteObject,
  getDownloadURL,
  ref,
  uploadBytes,
} from "firebase/storage";
import { dbConnect } from "../../src/lib/db";
import Doctor from "../../src/models/doctorModel";
import { parseEducationTraining } from "../../src/customUtils/educationTraining";
import { parseLanguages } from "../../src/customUtils/languages";
import { parseLocation } from "../../src/customUtils/indiaLocations";
import { parseWorkExperience } from "../../src/customUtils/workExperience";
import {
  BANK_TEXT_FIELDS,
  parseBankDetailsPayload,
} from "../../src/customUtils/bankDetails";
import { firstWeeklyRange, istClockToLegacyDate, normalizeWeeklyAvailability, validateWeeklyAvailability } from "../../src/customUtils/weeklyAvailability";
import { sendWhatsAppConfirmation } from "./lib/communication";
import { WHATSAPP_DOCTOR_CREDENTIALS_TEMPLATE } from "./utils/constants";
import { getDoctorCredentialsMessageBody } from "./utils/whatsappMessageBodies";
import { formatPhoneNumber } from "./utils/commonmethod";
import { getConfiguredAppUrl } from "../../src/lib/appOrigin";
import fs from "fs"; // Import the fs module
import {
  PNG_CONTENT_TYPE,
  PNG_EXTENSION,
  RequiredImageError,
  convertImageToPng,
  isUploadRejection,
} from "../../src/lib/convertImageToPng";
import bcrypt from "bcryptjs";
import { generateTempPassword } from "../../src/utils/generateTempPassword";
import Slot from "../../src/models/slots";
import {
  cleanupSlotsForDoctor,
  generateSlotsForDoctor,
  weeklyAvailabilitySignature,
} from "../../src/lib/slotGeneration";
import { logErrorToGoogleSheet } from "./helper";
import {
  DOCUMENT_EXTENSIONS,
  getFileExtension,
  isResizableImage,
} from "../../src/customUtils/imageUpload";
import {
  firebaseBucketName,
  firebaseStoragePathFromUrl,
} from "../../src/customUtils/firebaseStoragePath";
import { stripServerOnlyDoctorFields } from "../../src/lib/doctorWriteGuards";

// Global variable to store the database connection
let isConnected = false;

/**
 * Columns that no longer exist on the Doctor schema. They are stripped from both
 * the create (POST) and the update (PUT) payloads, so an older/cached client -
 * or a pending doctor-panel change request saved before the removal - cannot
 * write the dropped column back into MongoDB. The one-off cleanup of the
 * documents that already carry them lives in `scripts/removeDoctorDegree.js`.
 */
const REMOVED_DOCTOR_FIELDS = ["degree", "price", "servicePrices"];

/**
 * Fields only their owning route may write (the onboarding-agreement
 * acceptance); see src/lib/doctorWriteGuards.js.
 */
function stripRemovedDoctorFields(fields) {
  const cleaned = { ...fields };
  for (const field of REMOVED_DOCTOR_FIELDS) delete cleaned[field];
  return stripServerOnlyDoctorFields(cleaned);
}

/**
 * Firebase Storage deletes for the files a doctor no longer references
 * (a removed diploma/certificate, a replaced profile picture, the stamp or the
 * signature of a deleted doctor).
 *
 * Why the Admin SDK: uploads/deletes in this route use the public web SDK, so a
 * delete is only allowed when the Storage rules allow `delete` on that path. The
 * Admin SDK bypasses the rules entirely (it authenticates with the service
 * account from .env), which is what makes the cleanup reliable - a removed
 * certificate must not stay in the bucket because of a rules quirk. The web SDK
 * `deleteObject` stays as the fallback for environments without the service
 * account (local dev, previews).
 *
 * A stored field may hold a Firebase download URL, a gs:// reference or a bare
 * object path; `firebaseStoragePathFromUrl` resolves all three. Anything else
 * (a /public asset, an external link) is skipped - the object is not ours.
 */
const STORAGE_BUCKET_NAME =
  firebaseBucketName(storage_bucket_url) || "iatrichealthcare-998f5.appspot.com";

let adminBucketPromise = null;
function getAdminStorageBucket() {
  if (!adminBucketPromise) {
    adminBucketPromise = import("../../lib/firebaseAdmin")
      .then(({ default: admin }) => admin.storage().bucket(STORAGE_BUCKET_NAME))
      .catch((error) => {
        // No service account configured - allow a retry on the next request.
        adminBucketPromise = null;
        throw error;
      });
  }
  return adminBucketPromise;
}

/**
 * Delete one Storage object referenced by a stored URL. Never throws: the caller
 * is completing a DB write that has already succeeded, so a failed cleanup is
 * logged and reported (returns false) only.
 */
async function deleteStoredFirebaseObject(url, label = "file") {
  const path = firebaseStoragePathFromUrl(url);
  if (!path) return false; // not a Firebase object - nothing to delete

  try {
    const bucket = await getAdminStorageBucket();
    await bucket.file(path).delete({ ignoreNotFound: true });
    console.log(`Deleted ${label} from Storage: ${path}`);
    return true;
  } catch (adminError) {
    try {
      await deleteObject(ref(storage, url));
      console.log(`Deleted ${label} from Storage (web SDK): ${path}`);
      return true;
    } catch (error) {
      console.error(
        `Could not delete ${label} "${path}" from Storage:`,
        error.message,
        `(admin bucket unavailable: ${adminError.message})`
      );
      return false;
    }
  }
}

/**
 * Email and mobile number must be unique across doctors. The Doctor schema backs
 * them with unique indexes; the helpers below turn a clash into the friendly 409
 * the admin panel shows, and the `checkUnique` GET branch powers the on-blur check
 * of the Add Doctor form. The registration number is intentionally not checked -
 * it is an optional field a doctor can fill in later.
 */
const DUPLICATE_DOCTOR_MESSAGE =
  "A doctor with this email or mobile number already exists.";
const DUPLICATE_FIELD_MESSAGES = {
  email: "This email is already registered to another doctor",
  mobileNumber: "This mobile number is already registered to another doctor",
};

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function normaliseEmail(value) {
  return String(value ?? "").trim();
}

function normaliseRegistrationNo(value) {
  return String(value ?? "").trim();
}

/**
 * `mobileNumber` is stored as a Number, so it has to be compared numerically.
 * Accepts "+91 98765 43210" / "9876543210" and returns the numeric candidates
 * (every digit, plus the trailing 10 for numbers sent with a country code).
 */
function mobileNumberCandidates(value) {
  const digits = String(value ?? "").replace(/\D/g, "");
  if (!digits) return [];
  const candidates = new Set([Number(digits)]);
  if (digits.length > 10) candidates.add(Number(digits.slice(-10)));
  return [...candidates].filter((candidate) => Number.isFinite(candidate));
}

/**
 * One `{ field, query }` entry per identity value that was sent, so a clash can
 * be reported for the exact field the admin has to fix. Email is matched
 * case-insensitively (MongoDB indexes are case-sensitive); the mobile number is
 * compared numerically.
 */
function buildUniqueFilters({ email, mobileNumber } = {}) {
  const filters = [];
  const emailValue = normaliseEmail(email);
  if (emailValue) {
    filters.push({
      field: "email",
      query: { email: new RegExp(`^${escapeRegExp(emailValue)}$`, "i") },
    });
  }

  const mobileCandidates = mobileNumberCandidates(mobileNumber);
  if (mobileCandidates.length > 0) {
    filters.push({
      field: "mobileNumber",
      query: { mobileNumber: { $in: mobileCandidates } },
    });
  }

  return filters;
}

/**
 * Returns `[{ field, message }]` for every unique field another doctor already
 * holds. `excludeId` lets the PUT ignore the doctor that is being edited.
 */
async function findDuplicateDoctors(values, excludeId) {
  const duplicates = [];
  const excludeSelf =
    typeof excludeId === "string" && /^[0-9a-fA-F]{24}$/.test(excludeId)
      ? excludeId
      : null;

  for (const { field, query } of buildUniqueFilters(values)) {
    const search = { ...query };
    if (excludeSelf) search._id = { $ne: excludeSelf };

    const existing = await Doctor.findOne(search).select("_id").lean();
    if (existing) {
      duplicates.push({ field, message: DUPLICATE_FIELD_MESSAGES[field] });
    }
  }

  return duplicates;
}

/** 409 with the friendly message + the exact clashing field(s). */
function sendDuplicateResponse(res, duplicates) {
  const fields = duplicates.map((duplicate) => duplicate.field);
  return res.status(409).json({
    error: DUPLICATE_DOCTOR_MESSAGE,
    message: DUPLICATE_DOCTOR_MESSAGE,
    field: fields[0] || null,
    fields,
    duplicates,
  });
}

/**
 * Maps a mongoose write error onto a friendly client response and returns true
 * when it did. `E11000` is what a unique index throws when two requests race
 * past the pre-check; `ValidationError` is a required/format problem.
 */
function sendDoctorWriteError(res, error) {
  if (error?.code === 11000) {
    const field = Object.keys(error.keyPattern || {})[0] || null;
    sendDuplicateResponse(
      res,
      field
        ? [{ field, message: DUPLICATE_FIELD_MESSAGES[field] || DUPLICATE_DOCTOR_MESSAGE }]
        : []
    );
    return true;
  }

  if (error?.name === "ValidationError") {
    const message =
      Object.values(error.errors || {})
        .map((entry) => entry.message)
        .filter(Boolean)
        .join(" ") || "Please check the doctor details and try again.";
    res.status(400).json({ error: message, message });
    return true;
  }

  return false;
}

/**
 * Trims the identity fields before they reach mongoose, so " a@b.com " cannot
 * become a second account next to "a@b.com".
 */
function withNormalisedIdentityFields(doctorFields) {
  const cleaned = { ...doctorFields };

  if (cleaned.email !== undefined) cleaned.email = normaliseEmail(cleaned.email);
  if (cleaned.doctorRegistrationNo !== undefined) {
    cleaned.doctorRegistrationNo = normaliseRegistrationNo(
      cleaned.doctorRegistrationNo
    );
  }

  const mobileCandidates = mobileNumberCandidates(cleaned.mobileNumber);
  if (mobileCandidates.length > 0) cleaned.mobileNumber = mobileCandidates[0];

  return cleaned;
}

/**
 * Reads one multiparty upload and returns `{ buffer, contentType, extension }`
 * ready for Firebase Storage.
 *
 * Pictures (JPG/JPEG/PNG/WEBP/GIF/AVIF/TIFF/SVG) are converted to **PNG** by the
 * shared `convertImageToPng` helper (src/lib/convertImageToPng.js), so the stored
 * object is always `image/png` with a `.png` name whatever the browser sent.
 * Anything else - a PDF certificate, a scanned document - is uploaded exactly as
 * it was received: the forms allow any file type, so the upload path must never
 * assume an image. The document keeps its own extension (`.pdf` ...), because an
 * extension-less object cannot be told apart from a picture by the panels - that
 * is how a PDF once ended up as a profile picture nobody could see.
 *
 * A corrupt / unsupported picture throws `ImageConversionError`; `rejectBadUpload`
 * turns that into a friendly 400 for the form.
 */
async function prepareUpload(upload, size = 700) {
  const buffer = fs.readFileSync(upload.path);
  const declaredType = String(upload.headers?.["content-type"] || "").trim();

  if (!isResizableImage(upload)) {
    return {
      buffer,
      contentType: declaredType || "application/octet-stream",
      extension: documentExtension(upload.originalFilename || upload.path),
    };
  }

  // 700x700 cover = the shape the panels and the prescription already show; only
  // the encoding changes (every picture ends up as a PNG).
  const pngBuffer = await convertImageToPng(buffer, {
    width: size,
    height: size,
    fit: "cover",
  });

  return {
    buffer: pngBuffer,
    contentType: PNG_CONTENT_TYPE,
    extension: PNG_EXTENSION,
  };
}

/** `.PDF` -> `.pdf`; anything unexpected -> "" (never a guess from the name). */
function documentExtension(filename) {
  const extension = getFileExtension(filename);
  return DOCUMENT_EXTENSIONS.includes(extension) ? extension : "";
}

/**
 * The profile picture, the digital signature and the stamp are rendered inside an
 * `<img>` / `next/image` everywhere (doctor list, profile page, prescription), so a
 * document in one of those slots can never be shown. Certified PDFs are fine for
 * `diplomasCertificates`, which is why only these three are checked.
 *
 * Throws `RequiredImageError` (400) before anything is written to Storage.
 */
function assertImageUpload(upload, label) {
  if (!upload || isResizableImage(upload)) return;
  throw new RequiredImageError(label);
}

/**
 * Converts every uploaded picture ONCE, up front, and returns a Map keyed by the
 * multiparty file object. Doing it before anything is written to Storage means a
 * corrupt image is rejected before a single object is created - no half-saved
 * doctor and no orphan files to clean up.
 */
async function prepareUploads(uploads, size = 700) {
  const prepared = new Map();
  for (const upload of uploads) {
    if (!upload) continue;
    prepared.set(upload, await prepareUpload(upload, size));
  }
  return prepared;
}

/**
 * Answers a rejected upload (a corrupt picture, or a document in an image-only
 * slot) with the message the form shows the user. Returns true when it wrote the
 * response - the caller must then stop.
 */
function rejectBadUpload(res, error) {
  if (!isUploadRejection(error)) return false;

  console.error(
    `Rejected an uploaded file (${error.label || error.originalFormat || "unknown"}):`,
    error.cause?.message || error.message
  );
  res.status(error.statusCode || 400).json({ error: error.message });
  return true;
}

/**
 * Answers an invalid PAN / IFSC / account number with a 400 the Add Doctor
 * wizard shows on the offending field. `fields` keeps every per-field message,
 * `message` is the one line the dialog shows.
 */
function sendBankValidationError(res, errors) {
  res.status(400).json({
    error: Object.values(errors)[0],
    message: Object.values(errors)[0],
    fields: errors,
  });
  return true;
}

/**
 * Builds the doctor's `location` value from the multiparty fields. The Add
 * Doctor form now sends `locationState` + `locationCity`; the doctor-panel edit
 * form still sends a single `location` string. Returns null when the client
 * sent none of them, so the PUT can leave the stored value untouched.
 */
function parseLocationFields(fields) {
  if (fields.locationState !== undefined || fields.locationCity !== undefined) {
    return {
      state: String(fields.locationState?.[0] ?? "").trim(),
      city: String(fields.locationCity?.[0] ?? "").trim(),
    };
  }
  if (fields.location !== undefined) {
    return parseLocation(fields.location?.[0]);
  }
  return null;
}

/**
 * `consultationType` is now an array of `{ name, price }` entries, sent as one
 * JSON string form field. Accept both that and the legacy comma-joined string
 * ("Audio,Video"), normalising every entry to `{ name, price }` (price null when
 * absent). Always returns an array (possibly empty).
 */
function parseConsultationTypes(raw) {
  let value = raw;
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (trimmed.startsWith("[")) {
      try {
        value = JSON.parse(trimmed);
      } catch {
        value = trimmed.split(",");
      }
    } else {
      value = trimmed.split(",");
    }
  }

  if (!Array.isArray(value)) return [];

  return value
    .map((entry) => {
      if (typeof entry === "string") {
        const name = entry.trim();
        return name ? { name, price: null } : null;
      }
      const name = String(entry?.name || "").trim();
      if (!name) return null;
      const numeric = Number(entry?.price);
      const price = Number.isFinite(numeric) && numeric >= 0 ? numeric : null;
      const onRequest = entry?.onRequest === true;
      // Optional clinic details typed per consultation type in Add Doctor step
      // 3; stored only when provided so older payloads are unchanged.
      const clinicName = String(entry?.clinicName || "").trim();
      const clinicLocation = String(entry?.clinicLocation || "").trim();
      return {
        name,
        price: onRequest ? 0 : price,
        ...(onRequest ? { onRequest: true } : {}),
        ...(clinicName ? { clinicName } : {}),
        ...(clinicLocation ? { clinicLocation } : {}),
      };
    })
    .filter(Boolean);
}

function parseWeeklyAvailability(fields) {
  if (fields.weeklyAvailability === undefined) return { present: false };
  let parsed;
  try {
    parsed = JSON.parse(String(fields.weeklyAvailability[0] || ""));
  } catch {
    throw new Error("Weekly availability must be valid JSON.");
  }
  const error = validateWeeklyAvailability(parsed);
  if (error) throw new Error(error);
  return { present: true, value: normalizeWeeklyAvailability(parsed) };
}

function isWeeklyAvailabilityError(error) {
  return error?.message === "Weekly availability must be valid JSON." ||
    /must have|invalid time|overlapping|invalid or duplicate day|Select at least/.test(error?.message || "");
}

function availabilitySummary(value) {
  const first = firstWeeklyRange(value);
  if (!first) return {};
  return {
    slotStartTime: istClockToLegacyDate(first.startTime),
    slotEndTime: istClockToLegacyDate(first.endTime),
  };
}

export const config = {
  api: {
    bodyParser: false,
  },
};

export default async function handler(req, res) {
  console.log("handler calling for get");
  const db = await dbConnect(); // Ensure database connection is established before handling requests
  if (req.method === "POST") {
    try {
      const form = new multiparty.Form();
      form.parse(req, async function (err, fields, files) {
        console.log(fields, "files in api");
        if (err) {
          console.error("Error parsing form data:", err);
          res
            .status(500)
            .json({ error: "An error occurred while parsing form data." });
          return;
        }
        try {
          // Email and mobile number must be unique. Checked here for the friendly
          // 409; the unique indexes catch the race.
          const duplicateDoctors = await findDuplicateDoctors({
            email: fields.email?.[0],
            mobileNumber: fields.mobileNumber?.[0],
          });
          if (duplicateDoctors.length > 0) {
            sendDuplicateResponse(res, duplicateDoctors);
            return;
          }

          // Ensure files.profilePicture and files.diplomasCertificates, doctor stamp, doctor signature are defined
          const doctorSignatureFile =
            files.digitalSignature && files.digitalSignature[0];

          const profilePictureFile =
            files.profilePicture && files.profilePicture[0];

          const doctorStampFile = files.doctorStamp && files.doctorStamp[0];

          const diplomasCertificatesFiles = Object.keys(files)
            .filter((key) => key.startsWith("diplomasCertificates"))
            .map((key) => files[key][0]); // Assuming each field has only one file

          // PAN card scan (optional, step 4 of the Add Doctor wizard). A scan may
          // be a PDF, so it is stored exactly as uploaded - never passed through
          // the image converter.
          const panCardFile = files.panCard && files.panCard[0];

          // Banking details are optional, but a value that IS provided must be
          // well formed. Answered here, before a single object is written to
          // Storage, so a typo cannot leave orphan files behind.
          const bank = parseBankDetailsPayload(fields);
          if (bank.errors) {
            return sendBankValidationError(res, bank.errors);
          }

          // The picture, the signature and the stamp are always rendered inside an
          // `<img>`: a PDF in one of those slots can never be shown, so it is
          // refused here instead of being stored as an invisible "picture".
          assertImageUpload(profilePictureFile, "profile picture");
          assertImageUpload(doctorSignatureFile, "digital signature");
          assertImageUpload(doctorStampFile, "stamp");

          // Every uploaded picture is converted to PNG ONCE, here, before a single
          // object is written to Storage: a corrupt image fails the request with a
          // friendly 400 (see the catch below) instead of leaving half an upload.
          const preparedUploads = await prepareUploads([
            doctorSignatureFile,
            doctorStampFile,
            profilePictureFile,
            panCardFile,
            ...diplomasCertificatesFiles,
          ]);

          // Ensure files.profilePicture, doctor stamp, doctor signature are defined
          let profilePictureUrl, doctorStampUrl, doctorSignatureUrl;

          if (doctorSignatureFile) {
            const { buffer, contentType, extension } =
              preparedUploads.get(doctorSignatureFile);
            const doctorSignatureRef = ref(
              storage,
              `${doctorSignature_img_path}/${fields.name[0]}${uuidv4()}${extension}`
            );
            const metadata = {
              contentType,
            };
            await uploadBytes(doctorSignatureRef, buffer, metadata); // Upload the Buffer

            // Get profile picture download URL
            doctorSignatureUrl = await getDownloadURL(doctorSignatureRef);
          }

          // upload doctor stamp
          if (doctorStampFile) {
            const { buffer, contentType, extension } =
              preparedUploads.get(doctorStampFile);
            const doctorStampRef = ref(
              storage,
              `${doctorStamp_img_path}/${fields.name[0]}${uuidv4()}${extension}`
            );
            const metadata = {
              contentType,
            };
            await uploadBytes(doctorStampRef, buffer, metadata); // Upload the Buffer

            // Get profile picture download URL
            doctorStampUrl = await getDownloadURL(doctorStampRef);
          }

          // Upload profile picture
          if (profilePictureFile) {
            const { buffer, contentType, extension } =
              preparedUploads.get(profilePictureFile);
            const profilePictureRef = ref(
              storage,
              `${profilePicture_img_path}/${fields.name[0]}${uuidv4()}${extension}`
            );
            const metadata = {
              contentType,
            };
            await uploadBytes(profilePictureRef, buffer, metadata); // Upload the Buffer

            // Get profile picture download URL
            profilePictureUrl = await getDownloadURL(profilePictureRef);
          }

          // Upload diplomas/certificates - pictures become PNG, documents (PDF
          // scans, for instance) are stored exactly as uploaded.
          const diplomasCertificatesUrls = await Promise.all(
            diplomasCertificatesFiles.map(async (certificate, index) => {
              const { buffer, contentType, extension } =
                preparedUploads.get(certificate);
              const certificateRef = ref(
                storage,
                `${certificate_img_path}/${fields.name[0]}${uuidv4()}${extension}`
              );
              const metadata = {
                contentType,
              };
              await uploadBytes(certificateRef, buffer, metadata); // Upload the Buffer
              return getDownloadURL(certificateRef);
            })
          );

          // PAN card scan - uploaded as-is (a PDF scan is a valid PAN card).
          let panCardUrl;
          if (panCardFile) {
            const { buffer, contentType, extension } =
              preparedUploads.get(panCardFile);
            const panCardRef = ref(
              storage,
              `${panCard_img_path}/${fields.name[0]}${uuidv4()}${extension}`
            );
            await uploadBytes(panCardRef, buffer, { contentType });
            panCardUrl = await getDownloadURL(panCardRef);
          }

          // No password is collected on the form any more: every new doctor gets
          // an auto-generated temporary password, hashed, and it is sent to them
          // over WhatsApp below.
          const rawPassword = generateTempPassword();
          const hashedPassword = await bcrypt.hash(rawPassword, 10);

          const weekly = parseWeeklyAvailability(fields);
          const stringFields = Object.fromEntries(
            Object.entries(fields).map(([key, value]) => [
              key,
              value.toString(),
            ])
          );
          console.log(stringFields, "string fiels");
          const location = parseLocationFields(fields);
          delete stringFields.location;
          delete stringFields.locationState;
          delete stringFields.locationCity;
          delete stringFields.workExperience;
          // PAN / bank values are mapped onto `panNumber` + `bankDetails` below;
          // the flat multipart keys must not reach the document.
          for (const field of BANK_TEXT_FIELDS) delete stringFields[field];
          const addedDoctor = await Doctor.create({
            ...withNormalisedIdentityFields(
              stripRemovedDoctorFields(stringFields)
            ),
            location: location ?? { state: "", city: "" },
            // Repeatable field: `fields.educationTraining` is one entry per
            // appended form field, so it must not be taken from the
            // comma-joined `stringFields` spread.
            educationTraining: parseEducationTraining(fields.educationTraining),
            workExperience: parseWorkExperience(fields.workExperience),
            totalyearofexperience:
              Number(fields.totalyearofexperience?.[0]) || 0,
            // Repeatable field as well: one entry per appended `formData.append`
            // ("English", "Hindi"), never the comma-joined `stringFields` value.
            language: parseLanguages(fields.language),
            password: hashedPassword,
            profilePictureUrl,
            diplomasCertificatesUrls,
            doctorStampUrl,
            doctorSignatureUrl,
            // Statutory / payout details (wizard step 4). Optional: absent when the
            // admin skipped the step, written here when they filled it in.
            ...(bank.panNumber ? { panNumber: bank.panNumber } : {}),
            ...(bank.bankDetails ? { bankDetails: bank.bankDetails } : {}),
            ...(panCardUrl ? { panCardUrl } : {}),
            consultationType: parseConsultationTypes(
              fields.consultationType?.[0]
            ),
            serviceOffered: stringFields.serviceOffered
              ? stringFields.serviceOffered
                  .split(",")
                  .map((type) => type.trim())
              : [], // Convert to array & trim spaces
            ...(weekly.present ? { weeklyAvailability: weekly.value, ...availabilitySummary(weekly.value) } : {}),
          });

          console.log(addedDoctor._id, "Doctor Added");

          // Slots are what make the doctor bookable: the panel reads them from
          // `slots`, and nothing else generates them except the 00:00 cron, so
          // without this call a doctor added today has an empty calendar until
          // the next midnight run. Deliberately not awaited - the admin must not
          // wait for ~300 upserts, and a failure is repaired by the next cron.
          // `generateSlotsForDoctor` is idempotent, so this cannot duplicate rows
          // if the cron runs at the same time.
          generateSlotsForDoctor(addedDoctor).catch((slotError) => {
            console.error(
              `Slot generation failed for doctor ${addedDoctor._id}:`,
              slotError?.message || slotError
            );
          });

          // Send the doctor their login credentials over WhatsApp. Best-effort:
          // a delivery failure must never fail the doctor creation.
          try {
            const doctorUrl = `${getConfiguredAppUrl()}/registerDoc/login`;
            await sendWhatsAppConfirmation(
              formatPhoneNumber(String(addedDoctor.mobileNumber ?? "")),
              getDoctorCredentialsMessageBody({
                doctorName: addedDoctor.name,
                doctorUrl,
                mobileNumber: String(addedDoctor.mobileNumber ?? ""),
                tempPassword: rawPassword,
              }),
              WHATSAPP_DOCTOR_CREDENTIALS_TEMPLATE
            );
          } catch (notifyError) {
            console.error("Failed to send doctor credentials WhatsApp:", notifyError);
          }

          res.status(200).json({
            message: "Doctor Added successfully",
          });

          // Assuming the rest of your code to handle the response and database operations
        } catch (error) {
          console.error("Error uploading files:", error);
          if (isWeeklyAvailabilityError(error)) {
            return res.status(400).json({ error: error.message, message: error.message });
          }
          // Corrupt or unsupported picture (a truncated JPG, a PDF in the picture
          // slot, ...): answer with the reason so the form can show it.
          if (rejectBadUpload(res, error)) return;
          // Duplicate that raced past the pre-check, or a rejected document:
          // answer with the friendly message instead of a generic 500.
          if (sendDoctorWriteError(res, error)) return;
          await logErrorToGoogleSheet({
            apiName: "addDoctor - POST/formUpload",
            errorMessage: error.message || "File upload failed",
            errorCode: "500",
            stackTrace: error.stack,
          });
          res
            .status(500)
            .json({ error: "An error occurred while uploading files." });
        }
      });
    } catch (error) {
      console.error("Error parsing form data:", error);
      await logErrorToGoogleSheet({
        apiName: "addDoctor - POST/formParse",
        errorMessage: error.message || "Form parsing failed",
        errorCode: "500",
        stackTrace: error.stack,
      });
      res
        .status(500)
        .json({ error: "An error occurred while parsing form data." });
    }
  } else if (req.method === "GET") {
    console.log("get method calling");
    
    // Real-time uniqueness check for the Add Doctor form:
    //   GET /api/addDoctor?checkUnique=1&email=...&mobileNumber=...
    // Any combination of the three values may be sent; `excludeId` lets an edit
    // form ignore the doctor being edited.
    if (req.query?.checkUnique === "1" || req.query?.checkUnique === "true") {
      try {
        const duplicates = await findDuplicateDoctors(
          {
            email: req.query.email,
            mobileNumber: req.query.mobileNumber,
          },
          req.query.excludeId
        );

        return res.status(200).json({
          available: duplicates.length === 0,
          duplicates,
          fields: duplicates.map((duplicate) => duplicate.field),
          message: duplicates.length > 0 ? DUPLICATE_DOCTOR_MESSAGE : "",
        });
      } catch (err) {
        console.error("Error checking doctor uniqueness:", err);
        return res
          .status(500)
          .json({ error: "An error occurred while checking the doctor details." });
      }
    }

    try {
      const doctors = await Doctor.find();
      res.status(200).json(doctors);
    } catch (err) {
      console.error("Error fetching doctor data in server:", err);
      await logErrorToGoogleSheet({
        apiName: "addDoctor - GET",
        errorMessage: err.message || "Failed to fetch doctors",
        errorCode: "500",
        stackTrace: err.stack,
      });
      res
        .status(500)
        .json({ error: "An error occurred while fetching doctor data." });
    }
  } else if (req.method === "PUT") {
    try {
      const { id } = req.query;

      // Fetch the doctor by ID. `panCardUrl` is `select: false` (payout data must
      // never travel with the public listing), so it is opted into explicitly here
      // - otherwise a replaced PAN card could not be cleaned up.
      const existingDoctor = await Doctor.findById(id).select(
        "+panNumber +bankDetails +panCardUrl"
      );
      console.log(existingDoctor, "existing doctor");

      if (!existingDoctor) {
        return res.status(404).json({ message: "Doctor not found" });
      }

      const form = new multiparty.Form();
      form.parse(req, async function (err, fields, files) {
        if (err) {
          console.error("Error parsing form data:", err);
          return res
            .status(500)
            .json({ error: "An error occurred while parsing form data." });
        }
        console.log(files, "files");
        // Ensure files.profilePicture and files.diplomasCertificates are defined and arrays
        const profilePictureFile =
          files.profilePicture && files.profilePicture[0];
        const diplomasCertificatesFiles = Object.keys(files)
          .filter((key) => key.startsWith("diplomasCertificates"))
          .map((key) => files[key][0]); // Assuming each field has only one file
        const doctorSignatureFile =
          files.digitalSignature && files.digitalSignature[0];

        // PAN card scan: a newly picked file replaces the stored one.
        const panCardFile = files.panCard && files.panCard[0];

        // Banking details are optional (the doctor-panel approval PUT sends none),
        // but a provided value must be valid - answered before any upload.
        const bank = parseBankDetailsPayload(fields);
        if (bank.errors) {
          return sendBankValidationError(res, bank.errors);
        }

        // Every uploaded picture is converted to PNG ONCE, before anything is
        // written to Storage. `form.parse`'s callback has no outer error boundary
        // (an async throw would leave the request hanging), so the failure is
        // answered right here: 400 with the reason for a bad image (or a document
        // in the picture/signature slot), 500 otherwise.
        let preparedUploads;
        let weekly = { present: false };
        try {
          weekly = parseWeeklyAvailability(fields);
          assertImageUpload(profilePictureFile, "profile picture");
          assertImageUpload(doctorSignatureFile, "digital signature");
          preparedUploads = await prepareUploads([
            profilePictureFile,
            doctorSignatureFile,
            panCardFile,
            ...diplomasCertificatesFiles,
          ]);
        } catch (error) {
          console.error("Could not process the uploaded files:", error);
          if (isWeeklyAvailabilityError(error)) {
            return res.status(400).json({ error: error.message, message: error.message });
          }
          if (rejectBadUpload(res, error)) return;
          return res
            .status(500)
            .json({ error: "An error occurred while processing the uploaded files." });
        }

        console.log(profilePictureFile, "profile file");
        // Upload profile picture if a new one is provided
        let profilePictureUrl = existingDoctor.profilePictureUrl;
        if (profilePictureFile) {
          // Upload profile picture - always a PNG (see prepareUpload)
          const { buffer, contentType, extension } =
            preparedUploads.get(profilePictureFile);
          const profilePictureRef = ref(
            storage,
            `${profilePicture_img_path}/${fields.name[0]}${uuidv4()}${extension}`
          );
          const metadata = {
            contentType,
          };
          await uploadBytes(profilePictureRef, buffer, metadata); // Upload the Buffer

          // Get profile picture download URL
          profilePictureUrl = await getDownloadURL(profilePictureRef);
          console.log(profilePictureUrl, "profilePictureUrl");
        }

        // Digital signature: the edit form sends a newly picked file as the same
        // `digitalSignature` part the Add Doctor form uses, so the upload is
        // identical (any file type, pictures converted to PNG by `prepareUpload`).
        // Without a file the stored signature is kept - unless the client
        // explicitly sent `doctorSignatureUrl`, which is how the admin clears it
        // ("" - see submitDoctorUpdate). A doctor-panel approval PUT sends neither,
        // so the stored signature survives it untouched.
        let doctorSignatureUrl = existingDoctor.doctorSignatureUrl;
        if (doctorSignatureFile) {
          const { buffer, contentType, extension } =
            preparedUploads.get(doctorSignatureFile);
          const doctorSignatureRef = ref(
            storage,
            `${doctorSignature_img_path}/${
              fields.name?.[0] || existingDoctor.name || "doctor"
            }${uuidv4()}${extension}`
          );
          await uploadBytes(doctorSignatureRef, buffer, { contentType });
          doctorSignatureUrl = await getDownloadURL(doctorSignatureRef);
          console.log(doctorSignatureUrl, "doctorSignatureUrl");
        } else if (fields.doctorSignatureUrl !== undefined) {
          doctorSignatureUrl = String(fields.doctorSignatureUrl?.[0] ?? "").trim();
        }

        // Certificates: the edit forms send the certificates that are kept as
        // `diplomasCertificatesUrls[i]` text fields and every newly picked file as
        // a file part. New files are ADDED to the stored list (never replacing it)
        // - a doctor registered without certificates must be able to add them
        // later, and an admin adding one must not lose the ones already there.
        const keptCertificateUrls = Object.keys(fields)
          .filter((key) => key.startsWith("diplomasCertificatesUrls"))
          .sort()
          .flatMap((key) => fields[key] || [])
          .map((entry) => String(entry).trim())
          .filter(Boolean);
        const clientSentCertificateList = Object.keys(fields).some((key) =>
          key.startsWith("diplomasCertificatesUrls")
        );

        const uploadedCertificateUrls = [];
        for (const certificateFile of diplomasCertificatesFiles) {
          const { buffer, contentType, extension } =
            preparedUploads.get(certificateFile);
          const certificateRef = ref(
            storage,
            `${certificate_img_path}/${fields.name[0]}${uuidv4()}${extension}`
          );
          await uploadBytes(certificateRef, buffer, { contentType }); // Upload the Buffer
          uploadedCertificateUrls.push(await getDownloadURL(certificateRef));
        }

        // PAN card: kept when no new scan is picked; the replaced object is deleted
        // once the MongoDB write below succeeds.
        let panCardUrl = existingDoctor.panCardUrl;
        if (panCardFile) {
          const { buffer, contentType, extension } =
            preparedUploads.get(panCardFile);
          const panCardRef = ref(
            storage,
            `${panCard_img_path}/${
              fields.name?.[0] || existingDoctor.name || "doctor"
            }${uuidv4()}${extension}`
          );
          await uploadBytes(panCardRef, buffer, { contentType });
          panCardUrl = await getDownloadURL(panCardRef);
        }

        const diplomasCertificatesUrls =
          diplomasCertificatesFiles.length === 0 && !clientSentCertificateList
            ? // Nothing about the certificates was submitted (the doctor-panel
              // approval PUT, for instance): keep the stored list untouched.
              existingDoctor.diplomasCertificatesUrls
            : [
                ...(clientSentCertificateList
                  ? keptCertificateUrls
                  : existingDoctor.diplomasCertificatesUrls || []),
                ...uploadedCertificateUrls,
              ];
        console.log(diplomasCertificatesUrls, "diplomas");

        // Storage cleanup for the files this save removes (old photo, removed
        // certificates) runs AFTER the MongoDB write below succeeds: a rejected
        // save (duplicate email, validation) must never delete a file the stored
        // document still references.

        // Update doctor data in MongoDB
        const stringFields = Object.fromEntries(
          Object.entries(fields).map(([key, value]) => [key, value.toString()])
        );
        const location = parseLocationFields(fields);
        delete stringFields.location;
        delete stringFields.locationState;
        delete stringFields.locationCity;
        delete stringFields.workExperience;
        // PAN / bank values are mapped onto `panNumber` + `bankDetails` below, and
        // the flat keys must never reach the document.
        for (const field of BANK_TEXT_FIELDS) delete stringFields[field];
        // Certificate URLs are handled above (kept list + freshly uploaded files);
        // the raw `diplomasCertificatesUrls[i]` keys must not reach the document.
        Object.keys(stringFields)
          .filter((key) => key.startsWith("diplomasCertificatesUrls"))
          .forEach((key) => delete stringFields[key]);

        // Refuse only a blank email: it is required and unique (it is also the
        // doctor's login). Every other field - registration number, certificates,
        // overview... - may be blank on an older document and filled in here.
        if (fields.email !== undefined && !normaliseEmail(fields.email?.[0])) {
          return res
            .status(400)
            .json({ error: "Email is required", message: "Email is required" });
        }

        // Email and mobile number must stay unique - the doctor being edited is
        // excluded from the comparison.
        const duplicateDoctors = await findDuplicateDoctors(
          {
            email: fields.email?.[0],
            mobileNumber: fields.mobileNumber?.[0],
          },
          id
        );
        if (duplicateDoctors.length > 0) {
          return sendDuplicateResponse(res, duplicateDoctors);
        }

        // Update doctor data in MongoDB
        const updateData = {
          ...withNormalisedIdentityFields(stripRemovedDoctorFields(stringFields)),
          profilePictureUrl,
          diplomasCertificatesUrls,
          // Placed after the spread so the resolved value wins over the raw
          // `doctorSignatureUrl` text field this request may also carry.
          doctorSignatureUrl,
          consultationType: parseConsultationTypes(
            fields.consultationType?.[0]
          ),
        };

        if (weekly.present) {
          updateData.weeklyAvailability = weekly.value;
          Object.assign(updateData, availabilitySummary(weekly.value));
        }

        // Location - only touch it when the client sends it (the doctor-panel
        // approval PUT never sends it, so it must keep the stored value).
        if (location !== null) {
          updateData.location = location;
        }

        // Services offered - only touch it when the client sends the field
        if (stringFields.serviceOffered !== undefined) {
          updateData.serviceOffered = stringFields.serviceOffered
            .split(",")
            .map((service) => service.trim())
            .filter(Boolean); // Convert to array & trim spaces
        }

        // Education + training - repeatable field, so it also comes straight
        // from the raw multiparty values. Only touched when the client sends it:
        // a present-but-blank field clears the list, an absent one keeps the
        // stored value (the doctor-panel approval PUT never sends this field).
        if (fields.educationTraining !== undefined) {
          updateData.educationTraining = parseEducationTraining(
            fields.educationTraining
          );
        }

        // Languages - repeatable field like educationTraining, so it also comes
        // straight from the raw multiparty values. Only touched when the client
        // sends it: a present-but-blank field clears the list, an absent one
        // keeps the stored value (the doctor-panel approval PUT never sends it).
        if (fields.language !== undefined) {
          updateData.language = parseLanguages(fields.language);
        }

        // Work experience - repeatable field, so it also comes straight from the
        // raw multiparty values. Only touched when the client sends it (the
        // doctor-panel approval PUT never sends this field).
        if (fields.workExperience !== undefined) {
          updateData.workExperience = parseWorkExperience(fields.workExperience);
        }
        // Total years of experience (numeric). Only touched when the client
        // sends it; a blank value resets it to 0.
        if (fields.totalyearofexperience !== undefined) {
          updateData.totalyearofexperience =
            Number(fields.totalyearofexperience?.[0]) || 0;
        }

        // Statutory / payout details - only touched when the client sent them. The
        // doctor-panel approval PUT sends none, so the stored values survive it.
        if (bank.present) {
          updateData.panNumber = bank.panNumber;
          // An emptied step clears the sub-document instead of leaving it behind.
          updateData.bankDetails = bank.bankDetails || {};
        }
        if (panCardFile) {
          updateData.panCardUrl = panCardUrl;
        }
        // The generic field spread above would copy a submitted password into
        // the document as plain text. Hash a new password, or drop the field so
        // an edit without a password keeps the stored hash.
        const newPassword = fields.password?.[0];
        if (newPassword) {
          updateData.password = await bcrypt.hash(newPassword, 10);
        } else {
          delete updateData.password;
        }

        let updatedDoctor;
        try {
          updatedDoctor = await Doctor.findByIdAndUpdate(id, updateData, {
            new: true,
          });
        } catch (error) {
          // Unique index race / validation problem -> friendly message.
          if (sendDoctorWriteError(res, error)) return;
          throw error;
        }
        console.log(updatedDoctor, "updated doctor");

        // Reconcile the rows asynchronously so saving the profile does not wait
        // for hundreds of slot operations. Cleanup must precede generation: the
        // latter only inserts missing rows and cannot remove narrowed windows.
        const slotWindowChanged =
          weeklyAvailabilitySignature(existingDoctor) !==
          weeklyAvailabilitySignature(updatedDoctor);
        if (slotWindowChanged) {
          try {
            await cleanupSlotsForDoctor(updatedDoctor);
            await generateSlotsForDoctor(updatedDoctor);
          } catch (slotError) {
            console.error(
              `Slot cleanup/generation failed for doctor ${updatedDoctor._id}:`,
              slotError?.message || slotError
            );
            return res.status(500).json({
              error: "Doctor updated, but slots could not be synchronized.",
            });
          }
        }

        // The document is saved: now delete the Storage objects it no longer
        // references (never throws - a failed cleanup cannot undo the save).
        if (
          profilePictureFile &&
          existingDoctor.profilePictureUrl &&
          profilePictureUrl !== existingDoctor.profilePictureUrl
        ) {
          await deleteStoredFirebaseObject(
            existingDoctor.profilePictureUrl,
            "old profile picture"
          );
        }

        // A replaced signature: the previous Storage object is deleted only once
        // the new URL is stored (a cleared signature has no replacement to wait
        // for and its object is already unreferenced, so it is left alone).
        if (
          doctorSignatureFile &&
          existingDoctor.doctorSignatureUrl &&
          doctorSignatureUrl !== existingDoctor.doctorSignatureUrl
        ) {
          await deleteStoredFirebaseObject(
            existingDoctor.doctorSignatureUrl,
            "old doctor signature"
          );
        }

        // Certificates the admin removed: the stored URLs that are no longer in
        // the saved list. Adding a certificate never deletes the existing ones.
        for (const oldUrl of existingDoctor.diplomasCertificatesUrls || []) {
          if (diplomasCertificatesUrls.includes(oldUrl)) continue;
          await deleteStoredFirebaseObject(oldUrl, "removed certificate");
        }
        console.log("deleted removed diplomas");

        // A replaced PAN card: the old scan is unreferenced once the save above
        // succeeded, so it can be removed from Storage.
        if (
          panCardFile &&
          existingDoctor.panCardUrl &&
          panCardUrl !== existingDoctor.panCardUrl
        ) {
          await deleteStoredFirebaseObject(existingDoctor.panCardUrl, "old PAN card");
        }

        res.status(200).json({ success: true });
      });
        } catch (error) {
          console.error("Error updating doctor:", error);
          if (isWeeklyAvailabilityError(error)) {
            return res.status(400).json({ error: error.message, message: error.message });
          }
      if (rejectBadUpload(res, error)) return;
      if (sendDoctorWriteError(res, error)) return;
      await logErrorToGoogleSheet({
        apiName: "addDoctor - PUT",
        errorMessage: error.message || "Update doctor failed",
        errorCode: "500",
        stackTrace: error.stack,
        requestPayload: { id: req.query?.id },
      });
      res
        .status(500)
        .json({ error: "An error occurred while updating doctor." });
    }
  } else if (req.method === "DELETE") {
    const { id } = req.query;
    console.log(id, "id in server");
    try {
      // `panCardUrl` is `select: false`, so it must be opted into here or the
      // deleted doctor's PAN card would stay in the bucket forever.
      const doctor = await Doctor.findById(id).select("+panCardUrl");
      if (!doctor) {
        return res.status(404).json({ message: "Doctor not found" });
      }

      // Delete all slots associated with this doctor
      const slotsDeletionResult = await Slot.deleteMany({ doctorId: id });
      console.log(`Deleted ${slotsDeletionResult.deletedCount} slots.`);

      // Delete the doctor's entry from the database
      const result = await Doctor.deleteOne({ _id: id });

      if (result.deletedCount === 0) {
        return res.status(404).json({ message: "Doctor not found" });
      }

      // Delete the doctor's files from Google Storage. Awaited one by one (an
      // un-awaited `forEach(async …)` returned the response before the uploads
      // were removed, so serverless could terminate mid-cleanup).
      await deleteStoredFirebaseObject(doctor.profilePictureUrl, "profile picture");

      for (const url of doctor.diplomasCertificatesUrls || []) {
        await deleteStoredFirebaseObject(url, "certificate");
      }

      console.log("deleted diplomasCertificatesUrls diploamas");

      // Delete other associated files like doctor stamp and signature
      await deleteStoredFirebaseObject(doctor.doctorStampUrl, "doctor stamp");
      await deleteStoredFirebaseObject(
        doctor.doctorSignatureUrl,
        "doctor signature"
      );
      await deleteStoredFirebaseObject(doctor.panCardUrl, "PAN card");

      console.log("deleted old doctor signature");

      return res.status(200).json({ message: "Doctor deleted successfully" });
    } catch (error) {
      console.error(error);
      await logErrorToGoogleSheet({
        apiName: "addDoctor - DELETE",
        errorMessage: error.message || "Delete doctor failed",
        errorCode: "500",
        stackTrace: error.stack,
        requestPayload: { id: req.query?.id },
      });
      return res.status(500).json({ message: "Internal server error" });
    }
  } else {
    res.setHeader("Allow", ["DELETE"]);
    return res
      .status(405)
      .json({ message: `Method ${req.method} Not Allowed` });
  }
}
