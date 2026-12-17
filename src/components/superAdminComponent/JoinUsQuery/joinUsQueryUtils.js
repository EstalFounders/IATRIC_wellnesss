// joinUsQueryUtils.js - shared helpers for the super-admin "Join us
// applications" page (pages/superAdmin/joinUs.js).
//
// Presentation-only: the page reads GET /api/joinUsQuery, whose documents look
// like { _id, name, mobile_number, applying_for, message, createdAt, updatedAt }
// (src/models/joinus.js). `applying_for` is the free-text select value from the
// public form, so every helper normalises it case-insensitively against the
// four provider types instead of assuming exact casing.

export const PROVIDER_TYPES = ["Doctor", "Lab", "Pharmacy", "Help Desk"];

// Canonical label -> CSS-module key (JoinUsQueryTable maps it to a chip class).
export const PROVIDER_KEYS = {
  Doctor: "doctor",
  Lab: "lab",
  Pharmacy: "pharmacy",
  "Help Desk": "helpdesk",
};

const DAY_MS = 24 * 60 * 60 * 1000;

export const toText = (value) =>
  value === undefined || value === null ? "" : String(value).trim();

// First two initials of a name ("Ravi Kumar" -> "RK", "Priya" -> "PR", "" -> "U").
export const getInitials = (name) => {
  const parts = toText(name).split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "U";
  const initials =
    parts.length === 1
      ? parts[0].slice(0, 2)
      : `${parts[0][0]}${parts[parts.length - 1][0]}`;
  return initials.toUpperCase();
};

const toDate = (value) => {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

// "12 Jun 2025, 3:40 pm" - date AND time, because two applications can share a day.
export const formatDateTime = (value) => {
  const date = toDate(value);
  if (!date) return "—";
  return date.toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
};

// Local calendar day as YYYY-MM-DD, matching <input type="date"> values so the
// range filter is a plain string compare with no timezone maths.
export const dayKey = (value) => {
  const date = toDate(value);
  if (!date) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate()
  )}`;
};

// "2025-06-12" -> "12 Jun 2025" (built from parts so it never shifts a day in a
// negative-offset timezone the way new Date("2025-06-12") would).
export const formatDayKey = (key) => {
  const [year, month, day] = String(key).split("-").map(Number);
  if (!year || !month || !day) return key;
  return new Date(year, month - 1, day).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
};

// Received within the last 7 days (inclusive) - the "Last 7 days" tile.
export const isRecent = (value) => {
  const date = toDate(value);
  if (!date) return false;
  const diff = Date.now() - date.getTime();
  return diff >= 0 && diff <= 7 * DAY_MS;
};

// Canonical provider label ("Doctor" / "Lab" / "Pharmacy" / "Help Desk"), or ""
// when the field is blank or carries something the form no longer offers.
export const providerOf = (record) => {
  const raw = toText(record && record.applying_for).toLowerCase();
  if (!raw) return "";
  const match = PROVIDER_TYPES.find((label) => label.toLowerCase() === raw);
  return match || "";
};

export const providerKeyOf = (record) => PROVIDER_KEYS[providerOf(record)] || "";

// `mobile_number` is stored as a Number, so 9-digit leftovers and full
// +91-prefixed values both collapse to the last 10 digits for display; `tel:`
// dials the digits, `wa.me` needs the 91 country code.
export const phoneOf = (record) => {
  const digits = toText(record && record.mobile_number).replace(/\D/g, "");
  if (!digits) {
    return { value: "", href: "", waHref: "" };
  }
  const local = digits.length > 10 ? digits.slice(-10) : digits;
  return {
    value: local,
    href: `tel:${digits}`,
    waHref: `https://wa.me/${local.length === 10 ? `91${local}` : digits}`,
  };
};

// Everything a row prints, flattened for the search box.
export const searchText = (record) =>
  [
    record.name,
    record.mobile_number,
    record.applying_for,
    record.message,
    formatDateTime(record.createdAt),
  ]
    .map(toText)
    .join(" ")
    .toLowerCase();
