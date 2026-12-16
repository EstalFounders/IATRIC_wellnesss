// Single source of truth for the TDS numbers of the SuperAdmin
// "Doctor earnings & TDS" panel (/superAdmin/doctorTds).
//
// The rule comes from "TDS Calculation for panel doctors section 393(1)":
//   - Section 393(1) - Professional Fees, Medical Consultation
//   - 10% of the **whole** cumulative fee once the cumulative fee for the tax
//     year crosses the threshold (not 10% of the excess)
//   - threshold applies once per doctor per Indian financial year (1 Apr - 31 Mar)
//   - TDS is deducted at the earlier of credit or payment, and only the
//     increment over TDS already deducted that year is deducted again
//
// Like src/constants/invoice.js this is plain JS and imported from both the
// server route and the client panel - never hardcode "393(1)", 10 or 50000
// anywhere else. `src/constant.js` re-exports them as `TDS_*`.
//
// The arithmetic itself lives in src/lib/tds/doctorTds.js; this file holds only
// the statutory inputs and the display copy.

/** Section of the Income-tax Act the deduction is made under. */
export const TDS_SECTION = "393(1)";

/** Nature of payment printed next to the section (PDF wording). */
export const TDS_NATURE = "Professional Fees, Medical Consultation";

/** Rate in percent of the cumulative fee once the threshold is crossed. */
export const TDS_RATE = 10;

/** Threshold in rupees, per doctor per financial year. Strictly greater. */
export const TDS_THRESHOLD = 50000;

/** First month of the Indian financial year (1 = January, so 4 = April). */
export const TDS_FY_START_MONTH = 4;

/**
 * Period of the report, per doctor row:
 *  - totalLiability   : derived TDS up to the end of the selected period
 *  - alreadyDeducted  : derived TDS for consultations before the period start
 *  - balancePayable   : derived TDS inside the period (what is settled now)
 * The "Balance payable" column is only meaningful for a single month, which is
 * why the panel defaults to the current calendar month instead of the whole FY.
 */
export const TDS_STATUS = {
  ok: "OK",
  incomplete: "INCOMPLETE",
};

/**
 * Why a doctor's TDS could not be computed. Rendered as the status tooltip and
 * exported verbatim in the CSV, so the reason is never lost.
 */
export const TDS_INCOMPLETE_REASON = {
  noPan: "PAN missing",
  noShare: "Doctor share not set",
  noDate: "Payment date missing",
};

/** Month names for the panel's month picker, indexed by month number - 1. */
export const TDS_MONTH_LABELS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** Value of the month picker that means "the whole financial year". */
export const TDS_WHOLE_FY = "FY";

/**
 * Months of a financial year in calendar order (Apr..Mar), used by the picker
 * so the list reads like the Indian tax year instead of Jan..Dec.
 */
export const financialYearMonths = (startMonth = TDS_FY_START_MONTH) =>
  Array.from({ length: 12 }, (_, index) => ((startMonth - 1 + index) % 12) + 1);
