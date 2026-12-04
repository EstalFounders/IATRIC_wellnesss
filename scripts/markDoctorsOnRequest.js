#!/usr/bin/env node

const fs = require("fs");
const path = require("path");
const mongoose = require("mongoose");

const TARGET_NAMES = [
  "Dr. Rahul Sethia",
  "Dr. Dimple Kandhari Ahluwalia",
  "Dr. Puneet Ahluwalia",
];

const USAGE = `Usage: node scripts/markDoctorsOnRequest.js --env=production [--apply]

Dry run is the default. --apply writes only onRequest: true to explicit price: 0
consultation entries for the three exact target names.
`;

const normalizeName = (value) =>
  String(value || "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();

function loadEnvFile(file) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const match = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (!match || process.env[match[1]] !== undefined) continue;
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

function parseArgs(argv) {
  const options = { apply: false, env: "" };
  for (const arg of argv) {
    if (arg === "--apply") options.apply = true;
    else if (arg.startsWith("--env=")) options.env = arg.slice(6);
    else if (arg === "--help" || arg === "-h") {
      console.log(USAGE);
      process.exit(0);
    } else {
      console.error(`Unknown option: ${arg}\n${USAGE}`);
      process.exit(1);
    }
  }
  if (options.env !== "production") {
    console.error(`Refusing to run without --env=production.\n${USAGE}`);
    process.exit(1);
  }
  return options;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  loadEnvFile(path.resolve(__dirname, "..", ".env.production"));
  const uri = process.env.MONGO_URI;
  if (!uri) throw new Error("No MONGO_URI in .env.production");

  await mongoose.connect(uri, { autoIndex: false });
  const doctors = mongoose.connection.collection("doctors");
  const targetKeys = TARGET_NAMES.map(normalizeName);
  const matches = await doctors
    .find({ name: { $in: TARGET_NAMES } }, { projection: { name: 1, consultationType: 1 } })
    .toArray();

  const grouped = new Map(targetKeys.map((key) => [key, []]));
  for (const doctor of matches) {
    const key = normalizeName(doctor.name);
    if (grouped.has(key)) grouped.get(key).push(doctor);
  }

  for (const target of TARGET_NAMES) {
    const found = grouped.get(normalizeName(target));
    if (!found || found.length !== 1) {
      throw new Error(
        `${target}: expected exactly one exact-name match, found ${found?.length || 0}`
      );
    }
  }

  let candidates = 0;
  for (const target of TARGET_NAMES) {
    const doctor = grouped.get(normalizeName(target))[0];
    const entries = Array.isArray(doctor.consultationType)
      ? doctor.consultationType
      : [];
    const zeroEntries = entries.filter(
      (entry) =>
        entry &&
        typeof entry === "object" &&
        typeof entry.price === "number" &&
        entry.price === 0 &&
        entry.onRequest !== true
    );
    candidates += zeroEntries.length;
    console.log(`${doctor._id} ${doctor.name}: ${zeroEntries.length} candidate(s)`);
    zeroEntries.forEach((entry) => console.log(`  ${entry.name}: price 0 -> On request`));
  }

  if (!options.apply) {
    console.log(`\nDry run: ${candidates} consultation entr${candidates === 1 ? "y" : "ies"} would change.`);
    return;
  }

  let modified = 0;
  for (const target of TARGET_NAMES) {
    const doctor = grouped.get(normalizeName(target))[0];
    const consultationType = doctor.consultationType.map((entry) =>
      entry &&
      typeof entry === "object" &&
      typeof entry.price === "number" &&
      entry.price === 0 &&
      entry.onRequest !== true
        ? { ...entry, onRequest: true }
        : entry
    );
    const result = await doctors.updateOne(
      { _id: doctor._id },
      { $set: { consultationType } }
    );
    modified += result.modifiedCount;
  }
  console.log(`Applied: ${modified} doctor document(s); ${candidates} consultation entr${candidates === 1 ? "y" : "ies"} marked.`);
}

main()
  .catch((error) => {
    console.error(error.message || error);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
