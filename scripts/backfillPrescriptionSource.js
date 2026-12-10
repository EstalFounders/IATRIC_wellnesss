#!/usr/bin/env node
/**
 * Backfills `source` on prescriptions written before the field existed.
 *
 * The prescription history screen has to say, honestly, whether a sheet belongs
 * to a patient who booked a consultation on the website or to one the doctor
 * typed in himself. Rows written by the old editor have no `source` at all, and
 * - worse - the ones typed by hand were stamped with a fabricated
 * `new mongoose.Types.ObjectId()` as `appointmentId`, so a naive reader calls
 * every one of them "From booking".
 *
 * This script decides from evidence, not from the stored id:
 *   - `appointmentId` that resolves to a real appointment -> `source: "booking"`
 *   - no `appointmentId`, or one that points at nothing    -> `source: "manual"`,
 *     and the dead id is moved to `legacyAppointmentId` (kept for the audit
 *     trail, with a `history` note) so nothing keeps pretending a booking exists.
 *
 * Additive and idempotent: a second run reports nothing to do, and no other
 * field is written.
 *
 *   node scripts/backfillPrescriptionSource.js                           (dry run, .env -> IATRIC_test)
 *   node scripts/backfillPrescriptionSource.js --apply
 *   node scripts/backfillPrescriptionSource.js --env=production           (dry run, IATRIC)
 *   node scripts/backfillPrescriptionSource.js --env=production --apply
 */

const fs = require("fs");
const path = require("path");
const mongoose = require("mongoose");

const USAGE = `Usage: node scripts/backfillPrescriptionSource.js [options]

  --apply            write the updates (dry-run when omitted)
  --env=production   load .env.production (IATRIC) instead of .env (IATRIC_test)
  -h, --help         show this help
`;

function parseArgs(argv) {
  const options = { apply: false, env: "development", help: false };
  for (const arg of argv) {
    if (arg === "--apply") options.apply = true;
    else if (arg === "--help" || arg === "-h") options.help = true;
    else if (arg.startsWith("--env=")) options.env = arg.slice("--env=".length);
    else {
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

const label = (doc) =>
  `${String(doc.patientName || "(no name)").slice(0, 28)} [${doc._id}]`;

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

  const uri = process.env.MONGO_URI;
  if (!uri) {
    console.error(`No MONGO_URI in ${envFile}`);
    process.exit(1);
  }

  const dbName = (uri.match(/\/([^/?]+)(?:\?|$)/) || [])[1] || "unknown";
  console.log(
    `Target: ${dbName} (${options.env}) - ${options.apply ? "APPLY" : "DRY RUN"}`
  );

  await mongoose.connect(uri, { autoIndex: false });
  const prescriptions = mongoose.connection.collection("prescriptions");
  const appointments = mongoose.connection.collection("appointments");

  const docs = await prescriptions.find({}).toArray();

  // Resolve every referenced appointment in one query, so the decision is made
  // against what really exists instead of against the stored id.
  const linkedIds = docs
    .map((doc) => doc.appointmentId)
    .filter((value) => value && mongoose.Types.ObjectId.isValid(value))
    .map((value) => new mongoose.Types.ObjectId(String(value)));
  const existingIds = new Set(
    linkedIds.length
      ? (
          await appointments
            .find({ _id: { $in: linkedIds } }, { projection: { _id: 1 } })
            .toArray()
        ).map((appointment) => String(appointment._id))
      : []
  );

  const alreadyCorrect = [];
  const toBooking = [];
  const toManual = [];

  for (const doc of docs) {
    const linked = doc.appointmentId ? String(doc.appointmentId) : "";
    const isBooking = Boolean(linked) && existingIds.has(linked);
    const wanted = isBooking ? "booking" : "manual";

    if (doc.source === wanted && (isBooking || !linked)) {
      alreadyCorrect.push(doc);
    } else if (isBooking) {
      toBooking.push(doc);
    } else {
      toManual.push({
        doc,
        deadLink: linked && !existingIds.has(linked) ? linked : "",
      });
    }
  }

  console.log(`Prescriptions scanned: ${docs.length}`);
  console.log(`  already correct:      ${alreadyCorrect.length}`);
  console.log(`  set to booking:       ${toBooking.length}`);
  console.log(`  set to manual:        ${toManual.length}`);
  console.log(
    `  dead ids to drop:     ${toManual.filter((entry) => entry.deadLink).length}`
  );

  if (toBooking.length) {
    console.log("\nWebsite bookings (kept, labelled):");
    for (const doc of toBooking) console.log(`  ${label(doc)}`);
  }
  if (toManual.length) {
    console.log("\nSelf-created (no real booking behind the sheet):");
    for (const { doc, deadLink } of toManual) {
      console.log(`  ${label(doc)}${deadLink ? `  <- dead ${deadLink}` : ""}`);
    }
  }

  if (!options.apply) {
    console.log("\nDry run - nothing was written. Re-run with --apply to commit.");
    await mongoose.disconnect();
    return;
  }

  if (!toBooking.length && !toManual.length) {
    console.log("\nNothing to update.");
    await mongoose.disconnect();
    return;
  }

  const now = new Date();
  const operations = [
    ...toBooking.map((doc) => ({
      updateOne: {
        filter: { _id: doc._id },
        update: { $set: { source: "booking" } },
      },
    })),
    ...toManual.map(({ doc, deadLink }) => ({
      updateOne: {
        filter: { _id: doc._id },
        update: {
          $set: {
            source: "manual",
            ...(deadLink ? { legacyAppointmentId: deadLink } : {}),
          },
          ...(deadLink ? { $unset: { appointmentId: "" } } : {}),
          $push: {
            history: {
              action: "source-fix",
              at: now,
              note: deadLink
                ? `source:manual (stored appointmentId ${deadLink} pointed at no appointment)`
                : "source:manual (typed in the panel - no booking behind it)",
            },
          },
        },
      },
    })),
  ];

  const result = await prescriptions.bulkWrite(operations, { ordered: false });
  console.log(
    `\nApplied: ${result.modifiedCount} modified, ${result.matchedCount} matched.`
  );
  await mongoose.disconnect();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
