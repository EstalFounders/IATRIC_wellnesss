// Server-only helper: the prices `/demo-5`'s "Healthpath pricing" table prints.
//
// Two things are read, both of which already exist in the live data:
//   1. the consultation *types* the admin panel manages (default fee + on/off),
//   2. the per-mode prices of the live doctors - `doctors.consultationType[]`,
//      exactly the numbers the doctor cards and the booking form charge. The
//      table shows the *cheapest* one per mode ("from ₹299").
// Read at build time in getStaticProps (ISR, 60s), so the amounts are part of
// the page payload and a visitor never sees a "Loading..." price cell. Never
// import this from a component - it pulls in mongoose.
import { dbConnect } from "./db";
import ConsultationFee from "../models/consultationFeeSchema";
import Doctor from "../models/doctorModel";
import { toFee, typeKeyFor } from "../utils/consultationFee";

/**
 * Open the URI on the connection THIS MODEL owns.
 * In a production build the model can end up bundled with its own copy of
 * mongoose, while dbConnect() connects a different copy in the same process -
 * the model's queries then fail with "buffering timed out". Opening
 * `Model.db` (the connection the model actually uses) is copy-agnostic
 * (same reasoning as src/api/marketing/helpers/seoServer.js).
 */
const ensureModelConnection = async (model) => {
  const connection = model.db;

  if (connection.readyState === 1) return connection;

  return connection.openUri(process.env.MONGO_URI, { autoIndex: true });
};

/**
 * Every consultation type - including the ones the panel has switched off - so
 * the caller can tell "switched off" apart from "no fee yet" - normalised to the
 * same shape and the same panel order the client fetch produces:
 *   { key, name, fee, isActive, sortOrder }
 */
const readTypeRows = async () => {
  await ensureModelConnection(ConsultationFee);

  const rows = await ConsultationFee.find().lean();

  return (Array.isArray(rows) ? rows : [])
    .map((item) => ({
      key: typeKeyFor(item.key || item.name),
      name: item.name,
      fee: toFee(item.fee),
      isActive: item.isActive !== false,
      sortOrder: Number(item.sortOrder) || 0,
    }))
    .sort((a, b) => a.sortOrder - b.sortOrder);
};

/**
 * Cheapest chargeable price per consultation mode across the active doctors:
 *   { audio: 299, video: 399, clinic: 700, home_visit: 979 }
 * ₹0 rows are skipped on purpose - a doctor who left the price at zero is
 * "not priced", not a free consultation, and advertising "Free audio call"
 * would be worse than showing the cheapest real fee.
 */
const readLowestFeeByMode = async () => {
  await ensureModelConnection(Doctor);

  const rows = await Doctor.aggregate([
    { $match: { isActive: { $ne: false } } },
    { $unwind: "$consultationType" },
    { $match: { "consultationType.price": { $gt: 0 } } },
    {
      $group: {
        _id: "$consultationType.name",
        fee: { $min: "$consultationType.price" },
      },
    },
  ]);

  const lowest = {};
  (Array.isArray(rows) ? rows : []).forEach((row) => {
    // The doctor documents carry the legacy vocabulary ("Audio", "Video",
    // "Clinic", "Home visit"); typeKeyFor maps it onto the stable keys.
    const key = typeKeyFor(row._id);
    const fee = toFee(row.fee);
    if (!key || fee === null || fee <= 0) return;
    lowest[key] = lowest[key] === undefined ? fee : Math.min(lowest[key], fee);
  });

  return lowest;
};

/**
 * getStaticProps payload for the price table:
 *   { types: [...], lowestByMode: { [typeKey]: fee } }
 * Each half fails open on its own: a missing DB must never break a page build,
 * and the component simply drops a mode it has no price for (it never advertises
 * an unpriced mode next to a live "Book Now" link).
 */
export const getConsultationPricing = async () => {
  try {
    await dbConnect();
  } catch (error) {
    console.error("consultationPricingServer.dbConnect:", error.message);
    return { types: [], lowestByMode: {} };
  }

  const [types, lowestByMode] = await Promise.all([
    readTypeRows().catch((error) => {
      console.error("consultationPricingServer.readTypeRows:", error.message);
      return [];
    }),
    readLowestFeeByMode().catch((error) => {
      console.error("consultationPricingServer.readLowestFeeByMode:", error.message);
      return {};
    }),
  ]);

  return { types, lowestByMode };
};

export default getConsultationPricing;
