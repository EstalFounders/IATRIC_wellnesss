#!/usr/bin/env node
/**
 * Append every doctor / nursing-staff record from Mongo that is missing from the
 * admin "doctor_details" Google Sheet (gid 0).
 *
 *   node scripts/appendMissingDoctorsToSheet.js                            (dry run, .env)
 *   node scripts/appendMissingDoctorsToSheet.js --apply                     (write, .env)
 *   node scripts/appendMissingDoctorsToSheet.js --env=production            (dry run, IATRIC)
 *   node scripts/appendMissingDoctorsToSheet.js --env=production --apply    (write, IATRIC)
 *
 * WHY THIS EXISTS (and why scripts/syncDoctorDetailsSheet.js cannot be reused):
 * that script calls `sheet.loadHeaderRow()` and assumes the doctor name is
 * column A. This tab has **no header row** - its first row is a doctor - and the
 * real layout is:
 *
 *   A  header-less, holds social-media notes ("post", "reel")  -> never written
 *   B  Doctor name
 *   C  Speciality
 *   D  Qualifications / degree
 *   E  Profile picture URL
 *   F  sometimes a second picture URL                           -> never written
 *
 * google-spreadsheet's `getRows()` skips the row it takes to be the header (so
 * a real doctor disappears) and `addRow()` appends relative to that header. The
 * Sheets REST API is therefore used directly with explicit A1 ranges.
 *
 * Rules:
 *   - MATCH on a normalised name from column B (lowercase, no "Dr."/"Dt.",
 *     punctuation and spaces removed), so "Dr Ashima Narula",
 *     "Dr.Ashima Narula " and "Dr.Ashima Narula." are one person;
 *   - only rows appended by this run are written, and only columns B..E: every
 *     existing row is left exactly as it is, column A and column F are untouched;
 *   - records already present are counted as matched and skipped.
 *
 * The database is opened READ-ONLY: the only Mongo call is a `find` with a
 * projection, so no production document can be created, updated or deleted.
 * ".env.production" holds the production IATRIC URI; ".env" is IATRIC_test.
 */

const fs = require("fs");
const path = require("path");
const mongoose = require("mongoose");

const SPREADSHEET_ID = "10stn51J9AnTj0BK3sbRIcAwZaEX4lJhmUKBVsV_55xM";
const SHEET_TITLE = "Doctor Details";

// 1-based column letters written by an append. A and F are deliberately absent.
const WRITE_RANGE = "B:E";
const READ_RANGE = "A:F";

const COL_NAME = 1; // B
const COL_SPECIALITY = 2; // C
const COL_QUALIFICATIONS = 3; // D
const COL_PHOTO = 4; // E

const USAGE = `Usage: node scripts/appendMissingDoctorsToSheet.js [options]

  --apply              write to the sheet (dry-run when omitted)
  --env=production     load .env.production (IATRIC) instead of .env (IATRIC_test)
  --only=doctors|staff append only doctors or only nursing staff
  -h, --help           show this help
`;

function parseArgs(argv) {
  const options = { apply: false, env: "development", only: "all", help: false };
  for (const arg of argv) {
    if (arg === "--apply") options.apply = true;
    else if (arg === "--help" || arg === "-h") options.help = true;
    else if (arg.startsWith("--env=")) options.env = arg.slice("--env=".length);
    else if (arg.startsWith("--only=")) {
      const only = arg.slice("--only=".length);
      if (!["doctors", "staff", "all"].includes(only)) {
        console.error(`Unknown --only value: ${only}\n`);
        console.error(USAGE);
        process.exit(1);
      }
      options.only = only;
    } else {
      console.error(`Unknown option: ${arg}\n`);
      console.error(USAGE);
      process.exit(1);
    }
  }
  return options;
}

function loadEnvFile(file) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const match = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (!match) continue;
    if (process.env[match[1]] !== undefined) continue;
    let value = match[2].trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    process.env[match[1]] = value;
  }
}

/** A trailing " (comment)" after the URI must not reach mongoose. */
function cleanMongoUri(raw) {
  return String(raw || "")
    .trim()
    .replace(/^["']|["']$/g, "")
    .replace(/\s*\(.*$/, "")
    .trim();
}

/** "Dr.Ashima Narula " -> "ashimanarula"; "Dt Pulkita lal" -> "pulkitalal". */
function nameKey(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/(^|\s)(dr|dt)\.?/g, " ")
    .replace(/[^a-z0-9]+/g, "");
}

function cleanText(value) {
  return String(value === undefined || value === null ? "" : value)
    .replace(/\s+/g, " ")
    .trim();
}

function serviceNames(doctor) {
  return (Array.isArray(doctor.serviceOffered) ? doctor.serviceOffered : [])
    .map((service) =>
      typeof service === "string" ? service : String(service?.name || "")
    )
    .map((service) => service.trim())
    .filter(Boolean);
}

function doctorPayload(doctor) {
  return {
    kind: "doctor",
    name: cleanText(doctor.name),
    speciality: serviceNames(doctor).join(", "),
    qualifications: (Array.isArray(doctor.educationTraining)
      ? doctor.educationTraining
      : []
    )
      .map((item) => cleanText(item))
      .filter(Boolean)
      .join(", "),
    photo: cleanText(doctor.profilePictureUrl),
  };
}

function staffPayload(staff) {
  return {
    kind: "staff",
    name: cleanText(staff.name),
    speciality: cleanText(staff.jobTitle),
    qualifications: cleanText(staff.education),
    photo: cleanText(staff.profilePictureUrl),
  };
}

function resolveSheetAuth() {
  const key = process.env.FIREBASE_PRIVATE_KEY;
  const email = process.env.FIREBASE_CLIENT_EMAIL;
  if (key && email) {
    return {
      email,
      key: key.includes("\\n") ? key.replace(/\\n/g, "\n") : key,
      source: "env (FIREBASE_CLIENT_EMAIL)",
    };
  }

  const keyFile = path.resolve(__dirname, "..", "serviceAccountKey.json");
  if (fs.existsSync(keyFile)) {
    const serviceAccount = JSON.parse(fs.readFileSync(keyFile, "utf8"));
    return {
      email: serviceAccount.client_email,
      key: serviceAccount.private_key,
      source: "serviceAccountKey.json (revoked key - may fail)",
    };
  }

  throw new Error(
    "No Google service account credentials: set FIREBASE_CLIENT_EMAIL and FIREBASE_PRIVATE_KEY"
  );
}

const SHEETS_API = "https://sheets.googleapis.com/v4/spreadsheets";

async function sheetsRequest(accessToken, url, init = {}) {
  const response = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
      ...(init.headers || {}),
    },
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const message = body?.error?.message || `HTTP ${response.status}`;
    throw new Error(`Sheets API: ${message}`);
  }
  return body;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    console.log(USAGE);
    return;
  }

  const envFile =
    options.env === "production"
      ? path.resolve(__dirname, "..", ".env.production")
      : path.resolve(__dirname, "..", ".env");
  loadEnvFile(envFile);

  const uri = cleanMongoUri(process.env.MONGO_URI);
  if (!uri) {
    console.error(`No MONGO_URI in ${envFile}`);
    process.exit(1);
  }
  const dbName = (uri.match(/\/([^/?]+)(?:\?|$)/) || [])[1] || "unknown";

  console.log(
    `Sheet:  ${SPREADSHEET_ID} / "${SHEET_TITLE}"` +
      `\nDB:     ${dbName} (${options.env})` +
      `\nMode:   ${options.apply ? "APPLY" : "DRY RUN"} (only=${options.only})`
  );

  const credentials = resolveSheetAuth();
  const { JWT } = await import("google-auth-library");
  const jwt = new JWT({
    email: credentials.email,
    key: credentials.key,
    scopes: ["https://www.googleapis.com/auth/spreadsheets"],
  });
  const { access_token: accessToken } = await jwt.authorize();
  console.log(`Auth:   ${credentials.source}`);

  // ── Read-only load of the roster ────────────────────────────────────────
  await mongoose.connect(uri, { autoIndex: false });
  const db = mongoose.connection.db;
  const payloads = [];

  if (options.only !== "staff") {
    const doctors = await db
      .collection("doctors")
      .find(
        {},
        {
          projection: {
            name: 1,
            serviceOffered: 1,
            educationTraining: 1,
            profilePictureUrl: 1,
          },
        }
      )
      .toArray();
    payloads.push(...doctors.map(doctorPayload));
  }
  if (options.only !== "doctors") {
    const staff = await db
      .collection("staffs")
      .find(
        {},
        {
          projection: { name: 1, jobTitle: 1, education: 1, profilePictureUrl: 1 },
        }
      )
      .toArray();
    payloads.push(...staff.map(staffPayload));
  }
  await mongoose.disconnect();

  const sourceByKey = new Map();
  for (const payload of payloads) {
    const key = nameKey(payload.name);
    if (!key) continue;
    if (sourceByKey.has(key)) {
      console.log(
        `WARN duplicate source name, keeping first: ${payload.name} / ${sourceByKey.get(key).name}`
      );
      continue;
    }
    sourceByKey.set(key, { key, payload });
  }

  // ── Existing rows, matched on column B ──────────────────────────────────
  const readUrl =
    `${SHEETS_API}/${SPREADSHEET_ID}/values/` +
    encodeURIComponent(`${SHEET_TITLE}!${READ_RANGE}`) +
    "?majorDimension=ROWS";
  const existing = await sheetsRequest(accessToken, readUrl);
  const sheetRows = Array.isArray(existing.values) ? existing.values : [];

  const rowByKey = new Map();
  sheetRows.forEach((cells, index) => {
    const name = cleanText(cells?.[COL_NAME]);
    const key = nameKey(name);
    // A row can hold only a social-media note in column A; that yields no key
    // and must not be read as an unnamed doctor.
    if (key && !rowByKey.has(key)) rowByKey.set(key, index + 1);
  });

  const matched = [];
  const toAppend = [];
  for (const { key, payload } of sourceByKey.values()) {
    if (rowByKey.has(key)) matched.push({ ...payload, row: rowByKey.get(key) });
    else toAppend.push(payload);
  }

  const skipped = [];
  sheetRows.forEach((cells, index) => {
    const name = cleanText(cells?.[COL_NAME]);
    const key = nameKey(name);
    if (!key) return;
    if (sourceByKey.has(key)) return;
    skipped.push(`row ${index + 1} ${JSON.stringify(name)}`);
  });

  if (skipped.length) {
    console.log("\nKEEP (in the sheet, no matching DB record - left untouched):");
    for (const item of skipped) console.log(`  ${item}`);
  }

  for (const payload of toAppend) {
    console.log(`APPEND ${payload.name} (${payload.kind}): ${payload.speciality}`);
  }

  if (options.apply && toAppend.length > 0) {
    // One append call for the whole batch: values are appended after the last
    // row that has data in B:E, and the range starts at B so column A stays
    // empty and column F is never written.
    const appendUrl =
      `${SHEETS_API}/${SPREADSHEET_ID}/values/` +
      encodeURIComponent(`${SHEET_TITLE}!${WRITE_RANGE}`) +
      ":append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS" +
      "&includeValuesInResponse=true";
    const result = await sheetsRequest(accessToken, appendUrl, {
      method: "POST",
      body: JSON.stringify({
        majorDimension: "ROWS",
        values: toAppend.map((payload) => [
          payload.name,
          payload.speciality,
          payload.qualifications,
          payload.photo,
        ]),
      }),
    });
    console.log(
      `\nAppended ${toAppend.length} row(s) to ${result?.updates?.updatedRange || `${SHEET_TITLE}!${WRITE_RANGE}`}`
    );
  }

  console.log(
    `\nSource records:    ${sourceByKey.size}` +
      `\n  already in sheet: ${matched.length}` +
      `\n  to append:        ${toAppend.length}` +
      `\n  kept (no DB):     ${skipped.length}`
  );
  if (!options.apply) {
    console.log("\nDry run - nothing was written. Re-run with --apply to commit.");
  }
}

main().catch((error) => {
  console.error("\nFAILED:", error.message);
  process.exit(1);
});
