// format.js - the three display helpers shared by the /superAdmin/doctorTds
// table, its drill-down and the CSV notice. Presentation only; every number is
// computed in src/lib/tds/doctorTds.js.
//
// Money always prints two decimals and Indian digit grouping (₹1,00,000.00), so
// a paise amount never looks like a rounded rupee amount.

export const money = (value) => {
  if (value === null || value === undefined || value === "") return "—";
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return "—";
  return `₹${numeric.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
};

/** dd-mm-yyyy, or "—". Accepts an ISO string (the API sends ISO dates). */
export const dateLabel = (value) => {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  return `${day}-${month}-${date.getFullYear()}`;
};

/** Mongo ObjectIds are unreadable in full; the last 8 chars are enough. */
export const shortId = (value) => {
  const text = String(value || "");
  if (!text) return "—";
  return text.length > 8 ? `…${text.slice(-8)}` : text;
};
