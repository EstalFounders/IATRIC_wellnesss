#!/usr/bin/env node
/**
 * Copies `servicesoffereds` rows that exist in production (IATRIC) but not in
 * staging (IATRIC_test).
 *
 * Nothing in the app references these documents by `_id`: appointments and lab
 * bookings store the service as a *name* string, invoice billing matches
 * `servicesoffereds.name` (src/lib/invoice/billing.js) and the payment fallback
 * matches by name regex (pages/api/payment/create-order.js). Copying the prod
 * documents verbatim - `_id` included - is therefore safe and keeps the two
 * databases in parity.
 *
 * Insert-only and idempotent: existing staging rows (including staging-only ones
 * such as `Nutritionist` and `Healthcamp`) are never updated or deleted, and a
 * second run reports nothing to insert.
 *
 * Matching:
 *   1. exact normalised name (trim, lower-case, collapsed whitespace) -> exists
 *   2. same canonical key (src/customUtils/serviceKeys.js) under a different
 *      spelling -> reported as a possible duplicate and SKIPPED, so one
 *      speciality never becomes two rows
 *
 *   node scripts/copyServiceOffered.js                     (dry run, IATRIC -> IATRIC_test)
 *   node scripts/copyServiceOffered.js --apply
 *   node scripts/copyServiceOffered.js --help
 */

const fs = require("fs");
const path = require("path");
const { pathToFileURL } = require("url");
const { MongoClient } = require("mongodb");

const COLLECTION = "servicesoffereds";
const ALLOWED_SOURCE_DB = "IATRIC";
const ALLOWED_TARGET_DB = "IATRIC_test";

const USAGE = `Usage: node scripts/copyServiceOffered.js [options]

  --apply            write the missing rows (dry-run when omitted)
  -h, --help         show this help

  Source is .env.production (IATRIC), target is .env (IATRIC_test). Any other
  database name aborts the run.
`;

function parseArgs(argv) {
  const options = { apply: false, help: false };
  for (const arg of argv) {
    if (arg === "--apply") options.apply = true;
    else if (arg === "--help" || arg === "-h") options.help = true;
    else {
      console.error(`Unknown option: ${arg}\n`);
      console.error(USAGE);
      process.exit(1);
    }
  }
  return options;
}

/** Parse an env file into a plain map (does not touch process.env). */
function readEnvFile(file) {
  const values = {};
  if (!fs.existsSync(file)) return values;
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const match = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (!match) continue;
    let value = match[2].trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    values[match[1]] = value;
  }
  return values;
}

const dbNameOf = (uri) => {
  const match = /^mongodb(?:\+srv)?:\/\/[^/]+\/([^/?]+)/.exec(uri || "");
  return match ? decodeURIComponent(match[1]) : "";
};

const normaliseName = (value) =>
  String(value ?? "").trim().toLowerCase().replace(/\s+/g, " ");

// Production spells the nutrition speciality "Dietitian & Nutritionist" while
// staging publishes it as "Nutritionist" (the documented 12th SUB row). They are
// one speciality, so the prod row is reported and skipped instead of creating a
// second department tab. Keys and values are normalised names.
const EQUIVALENT_NAMES = {
  "dietitian & nutritionist": "nutritionist",
  "dietitian and nutritionist": "nutritionist",
};

async function loadCanonicalKey() {
  const modulePath = path.resolve(
    __dirname,
    "..",
    "src",
    "customUtils",
    "serviceKeys.js"
  );
  const serviceKeys = await import(pathToFileURL(modulePath).href);
  return serviceKeys.canonicalServiceKey;
}

const describe = (doc) => ({
  name: doc.name,
  categoryType: doc.categoryType,
  isActive: doc.isActive,
  fee: doc.fee,
});

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    console.log(USAGE);
    return;
  }

  const root = path.resolve(__dirname, "..");
  const sourceEnv = readEnvFile(path.join(root, ".env.production"));
  const targetEnv = readEnvFile(path.join(root, ".env"));
  const sourceUri = process.env.SOURCE_MONGO_URI || sourceEnv.MONGO_URI;
  const targetUri = process.env.TARGET_MONGO_URI || targetEnv.MONGO_URI;

  if (!sourceUri || !targetUri) {
    console.error("Missing MONGO_URI in .env.production (source) or .env (target).");
    process.exit(1);
  }

  const sourceDb = dbNameOf(sourceUri);
  const targetDb = dbNameOf(targetUri);
  if (sourceDb !== ALLOWED_SOURCE_DB || targetDb !== ALLOWED_TARGET_DB) {
    console.error(
      `Refusing to run: source is "${sourceDb || "?"}", target is "${targetDb || "?"}". ` +
        `Expected ${ALLOWED_SOURCE_DB} -> ${ALLOWED_TARGET_DB}.`
    );
    process.exit(1);
  }

  console.log(
    `Copy ${COLLECTION}: ${sourceDb} -> ${targetDb} - ${
      options.apply ? "APPLY" : "DRY RUN"
    }`
  );

  const canonicalServiceKey = await loadCanonicalKey();
  const sourceClient = new MongoClient(sourceUri);
  const targetClient = new MongoClient(targetUri);

  try {
    await sourceClient.connect();
    await targetClient.connect();
    const source = sourceClient.db(sourceDb).collection(COLLECTION);
    const target = targetClient.db(targetDb).collection(COLLECTION);

    const sourceDocs = await source.find({}).toArray();
    const targetDocs = await target
      .find({}, { projection: { name: 1 } })
      .toArray();

    const targetByName = new Map();
    const targetByKey = new Map();
    for (const doc of targetDocs) {
      const name = normaliseName(doc.name);
      targetByName.set(name, doc);
      const equivalent = EQUIVALENT_NAMES[name];
      if (equivalent && !targetByName.has(equivalent)) {
        targetByName.set(equivalent, doc);
      }
      const key = canonicalServiceKey(doc.name);
      if (key && !targetByKey.has(key)) targetByKey.set(key, doc);
    }

    const missing = [];
    const present = [];
    const possibleDuplicates = [];
    const seenSourceNames = new Map();

    for (const doc of sourceDocs) {
      const name = normaliseName(doc.name);
      if (seenSourceNames.has(name)) {
        console.log(
          `  ! source has two rows named "${doc.name}" (ids ${seenSourceNames.get(
            name
          )} / ${doc._id}) - both are considered`
        );
      } else {
        seenSourceNames.set(name, String(doc._id));
      }

      if (targetByName.has(name)) {
        present.push(doc);
        continue;
      }

      const equivalent = EQUIVALENT_NAMES[name];
      if (equivalent && targetByName.has(equivalent)) {
        possibleDuplicates.push({ source: doc, target: targetByName.get(equivalent) });
        continue;
      }

      const key = canonicalServiceKey(doc.name);
      if (key && targetByKey.has(key)) {
        possibleDuplicates.push({ source: doc, target: targetByKey.get(key) });
        continue;
      }

      missing.push(doc);
    }

    console.log(`\nSource rows: ${sourceDocs.length}`);
    console.log(`Target rows: ${targetDocs.length}`);
    console.log(`  already present (same name): ${present.length}`);
    console.log(`  possible duplicates (same key): ${possibleDuplicates.length}`);
    console.log(`  missing: ${missing.length}`);

    if (possibleDuplicates.length) {
      console.log("\nPossible duplicates - SKIPPED (review by hand):");
      for (const { source: s, target: t } of possibleDuplicates) {
        console.log(
          `  prod "${s.name}" [${s.categoryType}] vs test "${t.name}" [${t._id}]`
        );
      }
    }

    if (missing.length) {
      console.log("\nRows to insert:");
      for (const doc of missing) {
        console.log(
          `  ${String(doc.name).padEnd(32)} ${String(
            doc.categoryType || "MAJOR"
          ).padEnd(5)} active=${doc.isActive !== false} fee=${
            doc.fee === undefined ? "-" : doc.fee
          }`
        );
      }
    }

    if (!options.apply) {
      console.log("\nDry run - nothing was written. Re-run with --apply to commit.");
      return;
    }

    if (!missing.length) {
      console.log("\nNothing to insert.");
      return;
    }

    const backupPath = `/tmp/serviceoffered-copy-${Date.now()}.json`;
    fs.writeFileSync(
      backupPath,
      JSON.stringify(
        missing.map((doc) => ({ _id: String(doc._id), name: doc.name })),
        null,
        2
      )
    );
    console.log(`\nBackup of inserted ids: ${backupPath}`);

    let inserted = 0;
    const failures = [];
    try {
      const result = await target.insertMany(missing, { ordered: false });
      inserted = result.insertedCount;
    } catch (error) {
      inserted = error.result?.insertedCount ?? 0;
      for (const writeError of error.writeErrors || []) {
        failures.push({
          name: missing[writeError.index]?.name,
          message: writeError.errmsg || writeError.message,
        });
      }
      if (!error.writeErrors && !error.result) throw error;
    }

    console.log(`Inserted: ${inserted}`);
    if (failures.length) {
      console.log(`Failed:   ${failures.length}`);
      for (const failure of failures) {
        console.log(`  ${failure.name}: ${failure.message}`);
      }
    }

    const afterCount = await target.countDocuments({});
    console.log(`Target rows after: ${afterCount}`);
  } finally {
    await sourceClient.close();
    await targetClient.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
