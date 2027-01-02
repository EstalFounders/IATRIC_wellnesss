import mongoose from "mongoose";
import { decryptBankDetails, encryptBankDetails } from "../../src/customUtils/bankCrypto";
import { validateBankDetails, validateEncryptedBankDetails } from "../../src/customUtils/bankDetails";
import DoctorBankDetails from "../../src/models/DoctorBankDetails";
import { dbConnect } from "../../src/lib/db";
import { getAuthUser } from "../../src/lib/requireLogAuth";
import multiparty from "multiparty";
import { storage } from "../../lib/firebase";
import { getDownloadURL, ref, uploadBytes } from "firebase/storage";
import { panCard_img_path } from "../../src/constant";
import { v4 as uuidv4 } from "uuid";
import fs from "fs";

const BANK_FIELDS = [
  "panNumber",
  "accountHolderName",
  "accountNumber",
  "ifscCode",
  "bankName",
  "branchName",
];

const doctorIdOf = (user) => {
  if (!user || user.fname) return "";
  const id = user._id || user.id;
  return id && mongoose.Types.ObjectId.isValid(id) ? String(id) : "";
};

const isSuperAdmin = (user) => Boolean(user?.fname && !doctorIdOf(user));

const authorizeDoctorRecord = (user, doctorId) => {
  if (isSuperAdmin(user)) return true;
  return Boolean(doctorIdOf(user) && doctorIdOf(user) === String(doctorId));
};

const errorResponse = (res, status, message) =>
  res.status(status).json({ success: false, message });

export default async function handler(req, res) {
  if (!["GET", "POST", "PUT"].includes(req.method)) {
    res.setHeader("Allow", "GET, POST, PUT");
    return errorResponse(res, 405, "Method not allowed");
  }

  const user = await getAuthUser(req);
  if (!user) return errorResponse(res, 401, "Authentication required");

  let inputDoctorId = String(
    req.method === "GET" ? req.query.doctorId || "" : req.query.doctorId || req.body?.doctorId || ""
  ).trim();
  let parsedBody = req.body;
  let panCardFile = null;
  if (req.method === "POST" && req.headers["content-type"]?.includes("multipart/form-data")) {
    try {
      const form = new multiparty.Form();
      const { fields, files } = await new Promise((resolve, reject) =>
        form.parse(req, (error, parsedFields, parsedFiles) =>
          error ? reject(error) : resolve({ fields: parsedFields, files: parsedFiles })
        )
      );
      inputDoctorId = String(fields.doctorId?.[0] || req.query.doctorId || "").trim();
      panCardFile = files.panCard?.[0] || null;
      parsedBody = { doctorId: inputDoctorId };
    } catch (error) {
      return errorResponse(res, 400, "Could not parse PAN card upload");
    }
  }
  if (!mongoose.Types.ObjectId.isValid(inputDoctorId)) {
    return errorResponse(res, 400, "A valid doctorId is required");
  }
  if (!authorizeDoctorRecord(user, inputDoctorId)) {
    return errorResponse(res, 403, "You are not authorized to access these banking details");
  }

  try {
    await dbConnect();

    if (req.method === "GET") {
      const record = await DoctorBankDetails.findOne({ doctorId: inputDoctorId }).lean();
      if (!record) return res.status(200).json({ success: true, found: false, details: null });

      const details = decryptBankDetails(record);
      return res.status(200).json({
        success: true,
        found: true,
        details: { ...details, doctorId: String(record.doctorId), panCardUrl: record.panCardUrl || "" },
      });
    }

    if (req.method === "POST" && panCardFile) {
      const extension = String(panCardFile.originalFilename || "").match(/\.[a-z0-9]+$/i)?.[0] || ".bin";
      const panCardRef = ref(storage, `${panCard_img_path}/${inputDoctorId}-${uuidv4()}${extension}`);
      await uploadBytes(panCardRef, await fs.promises.readFile(panCardFile.path), {
        contentType: panCardFile.headers?.["content-type"] || "application/octet-stream",
      });
      const panCardUrl = await getDownloadURL(panCardRef);
      await DoctorBankDetails.findOneAndUpdate(
        { doctorId: new mongoose.Types.ObjectId(inputDoctorId) },
        { $set: { doctorId: new mongoose.Types.ObjectId(inputDoctorId), panCardUrl } },
        { upsert: true, new: true, setDefaultsOnInsert: true }
      );
      return res.status(200).json({ success: true, panCardUrl });
    }
    if (req.method === "POST") {
      return errorResponse(res, 400, "PAN card file is required for POST");
    }

    const input = parsedBody?.details || parsedBody || {};
    const isPlaintextRequest = parsedBody?.plaintext === true;
    if (isPlaintextRequest) {
      const plainErrors = validateBankDetails(input);
      if (Object.keys(plainErrors).length > 0) {
        return res.status(400).json({ success: false, message: "Banking payload is invalid", fields: plainErrors });
      }
      // Only the bank fields themselves are accepted from the client. Any identity
      // or passthrough key (`doctorId`, and anything else a caller may have
      // hydrated from a previous GET) is dropped here, so it can never be spread
      // over the resolved `doctorId` below. Identity comes from `inputDoctorId`,
      // which was already validated and authorised above.
      const plainFields = {};
      for (const field of BANK_FIELDS) {
        if (input[field] !== undefined) plainFields[field] = input[field];
      }
      if (input.panCardUrl !== undefined) plainFields.panCardUrl = input.panCardUrl;

      const encryptedPlaintext = encryptBankDetails(plainFields);
      const record = await DoctorBankDetails.findOneAndUpdate(
        { doctorId: new mongoose.Types.ObjectId(inputDoctorId) },
        { $set: { doctorId: new mongoose.Types.ObjectId(inputDoctorId), ...encryptedPlaintext, panCardUrl: String(input.panCardUrl || "").trim() } },
        { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
      ).lean();
      return res.status(200).json({ success: true, doctorId: String(record.doctorId), updatedAt: record.updatedAt });
    }
    const encrypted = {};
    for (const field of BANK_FIELDS) {
      if (Object.prototype.hasOwnProperty.call(input, field)) {
        encrypted[field] = input[field];
      }
    }

    const validation = validateEncryptedBankDetails(encrypted);
    if (Object.keys(validation.errors).length > 0) {
      return res.status(400).json({
        success: false,
        message: "Banking payload is invalid",
        fields: validation.errors,
      });
    }
    if (!validation.present) {
      return errorResponse(res, 400, "At least one encrypted banking field is required");
    }

    // Validate ciphertext envelopes and key availability before persisting.
    // Authenticated decryption proves each envelope is valid under the server key.
    decryptBankDetails(encrypted);
    const update = {
      ...encrypted,
      doctorId: new mongoose.Types.ObjectId(inputDoctorId),
    };
    if (Object.prototype.hasOwnProperty.call(input, "panCardUrl")) {
      update.panCardUrl = String(input.panCardUrl || "").trim();
    }

    const record = await DoctorBankDetails.findOneAndUpdate(
      { doctorId: update.doctorId },
      { $set: update },
      { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
    ).lean();

    return res.status(200).json({
      success: true,
      doctorId: String(record.doctorId),
      updatedAt: record.updatedAt,
    });
  } catch (error) {
    console.error("doctorBankDetails API:", error.message);
    if (error.message?.includes("BANK_ENCRYPTION_KEY")) {
      return errorResponse(res, 503, "Banking encryption is not configured");
    }
    if (error.message?.includes("encrypted envelope")) {
      return errorResponse(res, 400, "Banking fields must use a valid encrypted envelope");
    }
    return errorResponse(res, 500, "Could not access banking details");
  }
}
