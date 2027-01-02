import crypto from "crypto";

const ALGORITHM = "aes-256-gcm";
const ENVELOPE_VERSION = "v1";
const BANK_FIELDS = [
  "panNumber",
  "accountHolderName",
  "accountNumber",
  "ifscCode",
  "bankName",
  "branchName",
];

export const normalizeBankDetails = (details = {}) => ({
  panNumber: String(details.panNumber ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 10),
  accountHolderName: String(details.accountHolderName ?? "").trim(),
  accountNumber: String(details.accountNumber ?? "").replace(/\D/g, "").slice(0, 18),
  ifscCode: String(details.ifscCode ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 11),
  bankName: String(details.bankName ?? "").trim(),
  branchName: String(details.branchName ?? "").trim(),
});

const getEncryptionKey = () => {
  const secret = typeof window === "undefined" ? process.env.BANK_ENCRYPTION_KEY : "";
  if (!secret) {
    throw new Error("BANK_ENCRYPTION_KEY must be configured to access banking details");
  }

  // Accept a 32-byte hex/base64 key; hash passphrases to the required AES-256 size.
  if (/^[a-f\d]{64}$/i.test(secret)) return Buffer.from(secret, "hex");
  const decoded = Buffer.from(secret, "base64");
  if (decoded.length === 32 && decoded.toString("base64") === secret) return decoded;
  return crypto.createHash("sha256").update(secret, "utf8").digest();
};

const encode = (buffer) => buffer.toString("base64url");
const decode = (value) => Buffer.from(value, "base64url");

const isEncrypted = (value) =>
  typeof value === "string" && /^v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(value);

export function encryptBankValue(value) {
  if (value === "" || value === null || value === undefined) return "";
  if (typeof value !== "string") throw new TypeError("Banking values must be strings");
  if (isEncrypted(value)) return value;

  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGORITHM, getEncryptionKey(), iv);
  const ciphertext = Buffer.concat([
    cipher.update(value, "utf8"),
    cipher.final(),
  ]);
  return `${ENVELOPE_VERSION}.${encode(iv)}.${encode(cipher.getAuthTag())}.${encode(ciphertext)}`;
}

export function decryptBankValue(value) {
  if (!value) return "";
  if (!isEncrypted(value)) throw new Error("Banking value is not a supported encrypted envelope");

  const [, encodedIv, encodedTag, encodedCiphertext] = value.split(".");
  const decipher = crypto.createDecipheriv(ALGORITHM, getEncryptionKey(), decode(encodedIv));
  decipher.setAuthTag(decode(encodedTag));
  return Buffer.concat([
    decipher.update(decode(encodedCiphertext)),
    decipher.final(),
  ]).toString("utf8");
}

export function encryptBankDetails(plainObj = {}) {
  const normalized = normalizeBankDetails(plainObj);
  const encrypted = {};
  for (const field of BANK_FIELDS) {
    if (plainObj[field] !== undefined) encrypted[field] = encryptBankValue(normalized[field]);
  }
  if (plainObj.panCardUrl !== undefined) encrypted.panCardUrl = plainObj.panCardUrl;
  // `doctorId` is deliberately NOT passed through. It is the record identity, not a
  // bank value; the API resolves it from the authorised request parameter. Echoing
  // it here made a client-hydrated `doctorId` (from a previous GET) part of the
  // value object, which the write path then had to defend against.
  return encrypted;
}

export function decryptBankDetails(encryptedObj = {}) {
  const plain = {};
  for (const field of BANK_FIELDS) {
    if (encryptedObj[field] !== undefined) plain[field] = decryptBankValue(encryptedObj[field]);
  }
  if (encryptedObj.panCardUrl !== undefined) plain.panCardUrl = encryptedObj.panCardUrl;
  if (encryptedObj.doctorId !== undefined) plain.doctorId = encryptedObj.doctorId;
  return plain;
}
