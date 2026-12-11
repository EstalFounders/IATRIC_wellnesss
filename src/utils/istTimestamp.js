// src/utils/istTimestamp.js
// One way to render "now" in Indian Standard Time, independent of the host
// machine's timezone (the VPS runs UTC, a developer laptop does not).
//
// Every timestamp the app writes into a Google Sheet goes through here so the
// format cannot drift between sheets: `DD-MM-YYYY hh:mm:ss AM/PM IST`, e.g.
// `11-12-2026 07:07:00 PM IST`.
//
// `en-GB` is used for the *numeric* date/time parts (day before month, 24h
// clock), and `hour12` + `dayPeriod` are read back from `formatToParts` so the
// output does not depend on locale punctuation (`en-IN` renders `11/12/2026,
// 07:07:00 pm`). The timeZone option is what makes this IST, not the host clock.
export const IST_TIME_ZONE = "Asia/Kolkata";

const IST_PARTS_FORMATTER = new Intl.DateTimeFormat("en-GB", {
  timeZone: IST_TIME_ZONE,
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: true,
  hourCycle: "h12",
});

/**
 * Current time as `DD-MM-YYYY hh:mm:ss AM/PM IST` in Asia/Kolkata.
 *
 * @param {Date} [date] - instant to format (defaults to now)
 * @returns {string} e.g. `11-12-2026 07:07:00 PM IST`
 */
export const formatIstTimestamp = (date = new Date()) => {
  const parts = IST_PARTS_FORMATTER.formatToParts(date);
  const part = (type) => parts.find((entry) => entry.type === type)?.value || "";

  const day = part("day");
  const month = part("month");
  const year = part("year");
  const hour = part("hour");
  const minute = part("minute");
  const second = part("second");
  const dayPeriod = part("dayPeriod").toUpperCase();

  return `${day}-${month}-${year} ${hour}:${minute}:${second} ${dayPeriod} IST`;
};

export default formatIstTimestamp;
