// doctorTds.js - the TDS arithmetic of the SuperAdmin
// "Doctor earnings & TDS" panel (/superAdmin/doctorTds).
//
// Pure functions only: no Mongoose, no Next.js, no fetch. The API route
// (pages/api/superAdmin/doctorTds.js), the panel and the CSV export all call
// into this file, so the screen and the downloaded file can never disagree.
//
// ── The statutory rule (Section 393(1), see src/constants/tds.js) ──────────
// TDS is 10% of the WHOLE cumulative fee for the financial year once that
// cumulative fee crosses ₹50,000 - not 10% of the excess. Each deduction only
// takes the increment over TDS already deducted in the same year, so the total
// never double-deducts.
//
//   ₹10,000/month -> Apr..Aug cumulative ₹50,000 -> ₹0
//                    Sep cumulative ₹60,000 -> ₹6,000   (whole 10%, not ₹1,000)
//                    Oct cumulative ₹70,000 -> ₹1,000   (increment only)
//
// ── Money ─────────────────────────────────────────────────────────────────
// Everything is accumulated in integer paise and converted back to rupees with
// two decimals only at the boundary (`fromPaise`). Rupee floats would drift
// across a year of consultations: src/utils/consultationFee.js#doctorNetAmount
// is the cautionary example - it rounds rupees with Math.round and therefore
// loses paise.
//
// ── Period semantics ──────────────────────────────────────────────────────
// The incremental TDS of a row is a property of the WHOLE financial year: the
// September row carries ₹6,000 only because April..August came first. So the
// full FY is always computed first (computeDoctorTds) and only then sliced into
// `alreadyDeducted` (rows before the period) and `balancePayable` (rows inside
// it). Computing TDS month-by-month would lose the threshold crossing.

import {
  TDS_RATE,
  TDS_THRESHOLD,
  TDS_FY_START_MONTH,
  TDS_STATUS,
  TDS_INCOMPLETE_REASON,
} from "../../constants/tds";

const PAISE = 100;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

// Half-up rounding of a paise quantity to a whole paisa.
//
// `Math.round(1.005 * 100)` is 100, not 101, because 1.005 is really
// 1.00499999... in binary - a fee of collected × share / 100 lands on such
// values all the time. Rounding through 12 significant digits first removes the
// representation error and keeps the money arithmetic honest.
const roundPaise = (paise) => {
  const value = Number(paise);
  if (!Number.isFinite(value)) return 0;
  return Math.round(Number(value.toPrecision(12))) || 0;
};

/** Rupees (possibly fractional) -> integer paise. */
const toPaise = (rupees) => roundPaise(Number(rupees) * PAISE);

/** Integer paise -> rupees with at most two decimals (never NaN, never -0). */
const fromPaise = (paise) => roundPaise(paise) / PAISE;

/** Round rupees to two decimals. */
export const round2 = (value) => {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return 0;
  return roundPaise(numeric * PAISE) / PAISE;
};

const toDate = (value) => {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (value === null || value === undefined || value === "") return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

// ── Doctor share ──────────────────────────────────────────────────────────

/**
 * The doctor's share as a number in (0, 100], or null when the stored value
 * cannot be trusted.
 *
 * A share of 0 is the mongoose default on Doctor (doctorModel.js) - legacy or
 * API-created doctors really do carry it - and must NOT be read as "100%".
 * >100 is only reachable by a direct DB edit, but the panel is a money report,
 * so it is rejected too instead of inflating a liability.
 */
export const normaliseShare = (doctorShare) => {
  const share = Number(doctorShare);
  if (!Number.isFinite(share) || share <= 0 || share > 100) return null;
  return share;
};

/**
 * The fee actually credited to the doctor: collected money × share.
 * `incomplete: true` means the share is unusable, so fee is 0 and the caller
 * must not compute TDS on it.
 */
export const deriveDoctorFee = (collected, doctorShare) => {
  const share = normaliseShare(doctorShare);
  if (share === null) return { fee: 0, incomplete: true, share: null };

  const amount = Number(collected);
  const safeCollected = Number.isFinite(amount) && amount > 0 ? amount : 0;
  return {
    fee: round2((safeCollected * share) / 100),
    incomplete: false,
    share,
  };
};

// ── Financial year + period ───────────────────────────────────────────────

/**
 * "2025-26" for any date in 1 Apr 2025 - 31 Mar 2026. Returns "" for an
 * unparseable date.
 */
export const financialYearOf = (value) => {
  const date = toDate(value);
  if (!date) return "";

  const year = date.getFullYear();
  const startYear =
    date.getMonth() + 1 >= TDS_FY_START_MONTH ? year : year - 1;
  return financialYearLabel(startYear);
};

/** 2025 -> "2025-26". */
export const financialYearLabel = (startYear) => {
  const year = Number(startYear);
  if (!Number.isInteger(year)) return "";
  const next = String((year + 1) % 100).padStart(2, "0");
  return `${year}-${next}`;
};

/** The start year of an FY label, or null when it is not a valid label. */
export const financialYearStartYear = (fy) => {
  const match = String(fy || "").trim().match(/^(\d{4})(?:-(\d{2}|\d{4}))?$/);
  if (!match) return null;

  const year = Number(match[1]);
  if (!match[2]) return year;

  const expected = (year + 1) % 100;
  const end = Number(match[2]);
  const endMatches =
    match[2].length === 2 ? end === expected : end === year + 1;
  return endMatches ? year : null;
};

export const isValidFinancialYear = (fy) => financialYearStartYear(fy) !== null;

/**
 * { start, end } of an FY as local Dates: 1 Apr 00:00:00.000 ->
 * 31 Mar 23:59:59.999. Local time on purpose - the panel is read in IST and
 * the same server client renders the dates.
 */
export const financialYearRange = (fy) => {
  const startYear = financialYearStartYear(fy);
  if (startYear === null) return null;

  return {
    start: new Date(startYear, TDS_FY_START_MONTH - 1, 1, 0, 0, 0, 0),
    end: new Date(startYear + 1, TDS_FY_START_MONTH - 1, 0, 23, 59, 59, 999),
  };
};

export const isValidMonth = (month) => {
  if (month === null || month === undefined || month === "") return false;
  const numeric = Number(month);
  return Number.isInteger(numeric) && numeric >= 1 && numeric <= 12;
};

/**
 * Calendar year that a month of a financial year falls in: Apr..Dec are the FY
 * start year, Jan..Mar the next one.
 */
const yearOfMonthInFy = (startYear, month) =>
  month >= TDS_FY_START_MONTH ? startYear : startYear + 1;

/**
 * { start, end } of the report period. No month = the whole FY.
 * A month is 1-12 (calendar numbering, so 4 is April).
 */
export const periodRange = (fy, month) => {
  const fyRange = financialYearRange(fy);
  if (!fyRange) return null;

  if (!isValidMonth(month)) {
    return { start: fyRange.start, end: fyRange.end, month: null };
  }

  const startYear = financialYearStartYear(fy);
  const calendarMonth = Number(month);
  const year = yearOfMonthInFy(startYear, calendarMonth);
  const start = new Date(year, calendarMonth - 1, 1, 0, 0, 0, 0);
  // Day 0 of the next month = last day of this one.
  const end = new Date(year, calendarMonth, 0, 23, 59, 59, 999);

  return { start, end, month: calendarMonth };
};

/**
 * FY labels for the picker: the current one first, then previous ones.
 * `options.count` is capped at 10 to keep the dropdown sane.
 */
export const financialYearOptions = (options = {}) => {
  const { date = new Date(), count = 4 } = options;
  const current = financialYearOf(date);
  if (!current) return [];

  const startYear = financialYearStartYear(current);
  const total = Math.max(1, Math.min(10, Number(count) || 4));

  return Array.from({ length: total }, (_, index) =>
    financialYearLabel(startYear - index)
  );
};

// ── Core computation ──────────────────────────────────────────────────────

/**
 * Deterministic order: payment date, then the row id as a string.
 *
 * Same-day consultations would otherwise be attributed in whatever order Mongo
 * returned them, which changes which of them crosses the threshold and therefore
 * which row carries the 10% deduction.
 */
const sortRows = (rows) =>
  [...rows].sort((a, b) => {
    const aTime = a.paidAt ? a.paidAt.getTime() : 0;
    const bTime = b.paidAt ? b.paidAt.getTime() : 0;
    if (aTime !== bTime) return aTime - bTime;
    return String(a._id || a.appointmentId || "").localeCompare(
      String(b._id || b.appointmentId || "")
    );
  });

/**
 * Walk one doctor's dated rows of the FY and derive the incremental TDS of
 * every row.
 *
 * @param {Array<{ _id?: any, paidAt: Date, fee: number }>} rows
 *        `fee` is the doctor's share in rupees (deriveDoctorFee).
 * @param {{ rate?: number, threshold?: number }} options
 * @returns {{
 *   entries: Array<object>,
 *   totalFee: number,
 *   totalLiability: number,
 *   totalDeducted: number,
 * }}
 */
export const computeDoctorTds = (rows, options = {}) => {
  const rate = Number.isFinite(Number(options.rate))
    ? Number(options.rate)
    : TDS_RATE;
  const threshold = Number.isFinite(Number(options.threshold))
    ? Number(options.threshold)
    : TDS_THRESHOLD;
  const thresholdPaise = toPaise(threshold);

  let cumulativePaise = 0;
  let deductedPaise = 0;

  const entries = sortRows(rows).map((row) => {
    const feePaise = toPaise(Math.max(0, Number(row.fee) || 0));
    cumulativePaise += feePaise;

    // 10% of the whole cumulative fee once it is STRICTLY above the threshold.
    const liabilityPaise =
      cumulativePaise > thresholdPaise
        ? roundPaise((cumulativePaise * rate) / 100)
        : 0;

    const thisRowPaise = Math.max(0, liabilityPaise - deductedPaise);
    deductedPaise = liabilityPaise;

    return {
      ...row,
      fee: fromPaise(feePaise),
      cumulativeFee: fromPaise(cumulativePaise),
      totalLiability: fromPaise(liabilityPaise),
      tdsDeducted: fromPaise(thisRowPaise),
      runningTds: fromPaise(deductedPaise),
    };
  });

  return {
    entries,
    totalFee: fromPaise(cumulativePaise),
    totalLiability: fromPaise(deductedPaise),
    totalDeducted: fromPaise(deductedPaise),
  };
};

/**
 * The nine report columns of one doctor row.
 *
 * `rows` is every paid consultation of the DOCTOR'S FY with a usable date; the
 * split into already-deducted / balance-payable happens here, after the whole
 * FY has been walked, so the threshold crossing is always correct.
 *
 * Incomplete doctors (no PAN, no usable share, appointment without a date) still
 * report their consultation count and fees, but every TDS number is null and
 * `status` is INCOMPLETE - TDS is never estimated on a doctor whose PAN is not
 * on file.
 */
export const summariseDoctor = (options = {}) => {
  const {
    doctorId,
    name = "",
    isActive = true,
    doctorShare,
    hasPan = false,
    hasPanCard = false,
    rows = [],
    periodStart,
    periodEnd,
    rate = TDS_RATE,
    threshold = TDS_THRESHOLD,
    missingDateCount = 0,
  } = options;

  const share = normaliseShare(doctorShare);
  const reasons = [];
  if (!hasPan) reasons.push(TDS_INCOMPLETE_REASON.noPan);
  if (share === null) reasons.push(TDS_INCOMPLETE_REASON.noShare);
  if (missingDateCount > 0) reasons.push(TDS_INCOMPLETE_REASON.noDate);

  const incomplete = reasons.length > 0;

  const datedRows = rows
    .map((row) => ({ ...row, paidAt: toDate(row.paidAt) }))
    .filter((row) => row.paidAt);

  const feeRows = datedRows.map((row) => {
    const { fee } = deriveDoctorFee(row.collected, doctorShare);
    return { ...row, fee };
  });

  const { entries } = computeDoctorTds(feeRows, { rate, threshold });

  const startTime = toDate(periodStart)?.getTime() ?? -Infinity;
  const endTime = toDate(periodEnd)?.getTime() ?? Infinity;

  let consultations = 0;
  let totalFee = 0;
  let collectedTotal = 0;
  let totalLiability = 0;
  let alreadyDeducted = 0;
  let balancePayable = 0;

  entries.forEach((entry) => {
    const time = entry.paidAt.getTime();
    if (time > endTime) return;

    consultations += 1;
    totalFee += toPaise(entry.fee);
    collectedTotal += toPaise(entry.collected);

    if (incomplete) return;

    totalLiability = toPaise(entry.runningTds);
    if (time < startTime) alreadyDeducted += toPaise(entry.tdsDeducted);
    else balancePayable += toPaise(entry.tdsDeducted);
  });

  const cumulativeFee = fromPaise(totalFee);

  // The doctor's fee cannot be derived without a usable share, so printing
  // ₹0.00 would read as "this doctor earned nothing". The gross actually
  // collected is real data though, so the row reports it alongside the "—".
  const shareUsable = share !== null;

  let thresholdStatus = "";
  if (!incomplete) {
    thresholdStatus =
      cumulativeFee > threshold
        ? "CROSSED"
        : "BELOW";
  }

  return {
    doctorId: String(doctorId || ""),
    name,
    isActive,
    doctorShare: share,
    panOnFile: Boolean(hasPan),
    panCardOnFile: Boolean(hasPanCard),
    consultations,
    collectedFee: fromPaise(collectedTotal),
    totalFee: shareUsable ? cumulativeFee : null,
    cumulativeFee: shareUsable ? cumulativeFee : null,
    thresholdStatus,
    totalLiability: incomplete ? null : fromPaise(totalLiability),
    alreadyDeducted: incomplete ? null : fromPaise(alreadyDeducted),
    balancePayable: incomplete ? null : fromPaise(balancePayable),
    status: incomplete ? TDS_STATUS.incomplete : TDS_STATUS.ok,
    incompleteReasons: reasons,
    incompleteReason: reasons.join("; "),
  };
};

/**
 * Drill-down rows for one doctor: every consultation up to the period end with
 * the cumulative fee and the TDS attributed to that step. Same source as the
 * summary, so the drawer totals cannot drift from the row.
 *
 * Each row also carries a masked mobile (last 4 digits only) and the ids the
 * panel prints; nothing here is personal data beyond what the panel already
 * shows.
 */
export const doctorDrilldown = (options = {}) => {
  const {
    rows = [],
    doctorShare,
    periodEnd,
    rate = TDS_RATE,
    threshold = TDS_THRESHOLD,
  } = options;

  const feeRows = rows
    .map((row) => ({ ...row, paidAt: toDate(row.paidAt) }))
    .filter((row) => row.paidAt)
    .map((row) => {
      const { fee } = deriveDoctorFee(row.collected, doctorShare);
      return { ...row, fee };
    });

  const endTime = toDate(periodEnd)?.getTime() ?? Infinity;
  const { entries } = computeDoctorTds(feeRows, { rate, threshold });
  const share = normaliseShare(doctorShare);

  return entries
    .filter((entry) => entry.paidAt.getTime() <= endTime)
    .map((entry) => ({
      appointmentId: String(entry.appointmentId || entry._id || ""),
      _id: String(entry._id || ""),
      paidAt: entry.paidAt,
      appointmentTime: entry.appointmentTime ? toDate(entry.appointmentTime) : null,
      patientMobile: maskMobile(entry.patientMobile),
      collected: round2(entry.collected),
      doctorShare: share,
      // Without a usable share the fee is unknown, not zero - print "—" instead
      // of ₹0.00 so a missing doctorShare cannot look like "earned nothing".
      fee: share === null ? null : entry.fee,
      cumulativeFee: share === null ? null : entry.cumulativeFee,
      totalLiability: entry.totalLiability,
      tdsDeducted: entry.tdsDeducted,
      runningTds: entry.runningTds,
    }));
};

/** Last four digits only, e.g. "•••• 3210". */
export const maskMobile = (value) => {
  const digits = String(value ?? "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.length <= 4) return digits;
  return `•••• ${digits.slice(-4)}`;
};

// ── CSV ───────────────────────────────────────────────────────────────────

/**
 * Columns of the export, in table order, followed by the incomplete reason.
 * `key` reads the summary field, `label` is the header cell.
 */
export const TDS_CSV_COLUMNS = [
  { key: "name", label: "Doctor" },
  { key: "panOnFile", label: "PAN on file" },
  { key: "consultations", label: "Consultations" },
  { key: "collectedFee", label: "Collected" },
  { key: "totalFee", label: "Total Fees" },
  { key: "cumulativeFee", label: "Cumulative Fees" },
  { key: "thresholdLabel", label: "Threshold Status" },
  { key: "totalLiability", label: "Total TDS Liability" },
  { key: "alreadyDeducted", label: "TDS Already Deducted" },
  { key: "balancePayable", label: "Balance TDS Payable" },
  { key: "status", label: "Status" },
  { key: "incompleteReason", label: "Incomplete reason" },
];

const csvCell = (value) => {
  const text = value === null || value === undefined ? "" : String(value);
  if (!/[",\r\n]/.test(text)) return text;
  return `"${text.replace(/"/g, '""')}"`;
};

export const thresholdLabel = (summary) => {
  if (!summary || summary.status === TDS_STATUS.incomplete) return "—";
  return summary.thresholdStatus === "CROSSED" ? "Crossed" : "Below";
};

/** Rows (arrays, header included) of the export. */
export const csvRows = (summaries = []) => {
  const header = TDS_CSV_COLUMNS.map((column) => column.label);
  const body = summaries.map((summary) => {
    const extended = {
      ...summary,
      thresholdLabel: thresholdLabel(summary),
      panOnFile: summary.panOnFile ? "Yes" : "No",
    };
    return TDS_CSV_COLUMNS.map((column) => csvCell(extended[column.key]));
  });
  return [header, ...body];
};

/**
 * The CSV text. CRLF line endings and a UTF-8 BOM-friendly caller
 * (the panel prepends "\uFEFF" when downloading so Excel reads ₹ correctly).
 */
export const toCsv = (summaries = []) =>
  csvRows(summaries)
    .map((row) => row.join(","))
    .join("\r\n");

/** Shared date formatting for the panel + drill-down (IST-agnostic, local). */
export const formatDate = (value) => {
  const date = toDate(value);
  if (!date) return "—";
  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  return `${day}-${month}-${date.getFullYear()}`;
};

/** Number of whole days between two dates (used by tests / period copy). */
export const daysBetween = (from, to) => {
  const a = toDate(from);
  const b = toDate(to);
  if (!a || !b) return 0;
  return Math.round((b.getTime() - a.getTime()) / MS_PER_DAY);
};
