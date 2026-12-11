// serviceProviderAgreement.js
// The Service Provider Onboarding Agreement, held as data.
//
// The source of truth is the signed PDF issued by the company
// (`Service_Provider_Onboarding_Agreement_HealthPath.pdf`). The clause text
// below is a verbatim transcription of it - page by page, in the same order,
// with the same numbering - so the panel, the print view and the PDF download
// all render one single copy of the agreement. Editing a clause is editing this
// file only; nothing else in the app holds agreement text.
//
// Two things are NOT static:
//   1. the identity block (effective date / provider name) is filled from the
//      doctor document, and
//   2. Schedule 1's commission split follows the provider's recorded
//      `doctorShare` (70/30 - the rate the agreement itself names - when the
//      record carries no share), and its service rows come from the provider's
//      `consultationType` prices.
// `buildAgreementFields()` does that filling; the renderer only prints it.
//
// Bumping AGREEMENT_VERSION re-asks every provider to accept: acceptance is
// stored per version on the doctor document (`agreementVersion`).
import {
  company_registrated_name,
  company_website,
  staff_support_email,
  staff_support_no,
} from "../../../../constant";
import { toConsultationTypeEntries } from "../../../../utils/consultationFee";
import { doctorDisplayName } from "../../../../utils/doctorName";
import { deriveProviderRole } from "../../../../utils/providerRole";

/** Stored on the doctor document with every acceptance. */
export const AGREEMENT_VERSION = "2026-01";

/** The share the agreement's own text names (§5 and Schedule 1). */
export const DEFAULT_PROVIDER_SHARE = 70;

/** Letterhead + the company side of the signature block. */
export const AGREEMENT_ISSUER = {
  // The entity name exactly as the issued agreement prints it (the registered
  // name in `company_registrated_name` is the same entity, lower-cased).
  name: "TTANSHE HEALTH PATH PRIVATE LIMITED",
  registeredName: company_registrated_name,
  website: company_website,
  email: staff_support_email,
  phone: staff_support_no,
  signatory: "Mrs. Geeta",
  signatoryTitle: "Authorized Signatory",
};

/**
 * §1 - §9 of the agreement. Each clause keeps its bold lead (`lead`) and its
 * body (`text`); `{providerShare}` / `{healthPathShare}` are replaced by
 * `buildAgreementSections()` so the split can never contradict Schedule 1.
 */
export const AGREEMENT_SECTIONS = [
  {
    number: 1,
    title: "NATURE OF ENGAGEMENT",
    clauses: [
      {
        lead: "Independent Contractor",
        text:
          "The Service Provider is engaged strictly as an independent professional service provider (e.g., Doctor, Nurse, Nutritionist, Dietitian, or Allied Healthcare Professional) and not as an employee, partner, or agent of HealthPath.",
      },
      {
        lead: "Non-Exhaustive Volume",
        text:
          "HealthPath does not guarantee any minimum client/patient volume, appointments, or earnings. Platform visibility, search ranking, and booking allocation are managed at HealthPath\u2019s sole discretion.",
      },
    ],
  },
  {
    number: 2,
    title: "SERVICE PROVIDER\u2019S REPRESENTATIONS & OBLIGATIONS",
    clauses: [
      {
        lead: "Valid Credentials & Qualifications",
        text:
          "The Service Provider warrants that they possess valid, un-suspended qualifications, degrees, or certifications required for their professional role (e.g., registration with the National Medical Commission (NMC), Indian Nursing Council / State Nursing Council, Indian Dietetic Association / relevant statutory body, or equivalent professional authority) and shall maintain active registration/licensure throughout the term of this Agreement.",
      },
      {
        lead: "Professional Standards & Code of Ethics",
        text:
          "The Service Provider shall exercise independent professional judgment, adhere to standard professional ethics, and strictly conduct all professional duties, digital interactions, and personal/social media profiles under applicable professional guidelines, statutory standards, and the Constitution of India.",
      },
      {
        lead: "Prohibition of Circumvention",
        text:
          "The Service Provider shall not solicit, encourage, or induce clients/patients met through HealthPath to bypass the platform, cancel appointments, or conduct private transactions to avoid platform commissions.",
      },
      {
        lead: "Account Security",
        text:
          "Login credentials are strictly personal. The Service Provider shall not permit any third party or unregistered individual to access their account or provide consultations/services under their profile.",
      },
    ],
  },
  {
    number: 3,
    title: "PLATFORM CONSULTATION WORKFLOW & VIRTUAL / ONSITE SERVICES",
    clauses: [
      {
        lead: "Secure Link-Based Consultations",
        text:
          "All virtual consultations and digital interactions facilitated through HealthPath shall be conducted strictly through official, secure virtual consultation links generated, hosted, or authorized by the platform dashboard. The Service Provider shall not initiate, redirect, or conduct virtual sessions through unverified external channels.",
      },
      {
        lead: "Adherence to Practice Guidelines",
        text:
          "All virtual audio, video, or chat consultations must strictly comply with applicable clinical, nursing, dietic, and telemedicine/tele-health practice guidelines issued by relevant government ministries or regulatory bodies (including MoHFW and NMC/Nursing Council guidelines).",
      },
      {
        lead: "Mandatory Call Recording & Storage",
        text:
          "The Service Provider expressly acknowledges and agrees that all audio and video consultations conducted via the HealthPath platform shall be digitally recorded and stored securely by the Company. These recordings may be accessed, reviewed, or retrieved by HealthPath for quality assurance, platform safety, compliance monitoring, or use in defense of future medico-legal cases, consumer disputes, or regulatory investigations.",
      },
    ],
  },
  {
    number: 4,
    title: "CONFIDENTIALITY OF CONTACT DETAILS",
    clauses: [
      {
        lead: "Mutual Contact Privacy",
        text:
          "Both the client/patient\u2019s contact information and the Service Provider\u2019s personal contact details (such as direct phone numbers, personal email addresses, and residential/private clinic/office details outside the platform framework) shall remain strictly confidential.",
      },
      {
        lead: "Restriction on Direct Contact",
        text:
          "Neither party shall misuse, share, or directly contact the other outside the designated secure communication channels of HealthPath for purposes intended to bypass platform infrastructure.",
      },
    ],
  },
  {
    number: 5,
    title: "FEES, COMMISSIONS, AND PAYMENT SETTLEMENTS",
    clauses: [
      {
        lead: "Dynamic Service Provider Fees",
        text:
          "Service fees for all consultations and care plans (e.g., consultation, nursing care, meal planning, follow-ups) shall be independently determined and set by the Service Provider via their platform profile.",
      },
      {
        lead: "Commission Split",
        text:
          "For every consultation, service, or care package rendered through HealthPath, the revenue split shall be {providerShare}% to the Service Provider and {healthPathShare}% commission/fee retained by HealthPath.",
      },
      {
        lead: "Monthly Payment Cycle",
        text:
          "All accumulated earnings and net payouts due to the Service Provider shall be processed and settled on or before the 15th day of every calendar month for the preceding billing cycle, subject to verification and reconciliation.",
      },
      {
        lead: "Statutory TDS & Taxes",
        text:
          "HealthPath shall deduct Tax at Source (TDS) and any other statutory levies from the Service Provider payout as mandated under Indian tax laws. All other personal income tax liabilities remain the sole responsibility of the Service Provider.",
      },
      {
        lead: "Refunds & Adjustments",
        text:
          "HealthPath reserves the right to adjust or claw back payouts in the event of genuine client/patient refunds, chargebacks, or platform cancellations resulting from service disputes.",
      },
    ],
  },
  {
    number: 6,
    title: "DATA PROTECTION & PRIVACY",
    clauses: [
      {
        lead: "Data Handling",
        text:
          "The Service Provider shall handle all client/patient health records, nursing logs, dietary charts, video/audio logs, and personal data strictly in accordance with applicable Indian data privacy regulations (including the Digital Personal Data Protection Act) and use data solely for providing necessary care.",
      },
      {
        lead: "Confidentiality",
        text:
          "Business data, pricing models, internal communications, consultation recordings, and proprietary workflows of HealthPath shall remain confidential and survive the termination of this Agreement.",
      },
    ],
  },
  {
    number: 7,
    title: "INDEMNIFICATION & LIABILITY",
    clauses: [
      {
        lead: "Service Provider Indemnity",
        text:
          "The Service Provider agrees to indemnify, defend, and hold harmless HealthPath, its directors, and employees from any claims, damages, liabilities, or legal costs arising from:",
        items: [
          "Professional negligence, malpractice, incorrect diagnosis, nursing error, or improper dietary advice/plan;",
          "Breach of any applicable laws, statutory council guidelines, or professional protocols (including digital/social media conduct violations);",
          "Unauthorized data disclosure or patient privacy breaches caused by the Service Provider;",
          "Direct patient bypass or violation of platform rules.",
        ],
      },
      {
        lead: "Limitation of Liability",
        text:
          "HealthPath\u2019s aggregate liability under this Agreement shall be strictly capped at the total platform commission fees retained by HealthPath in respect of the specific Service Provider over the preceding 3 (three) months.",
      },
    ],
  },
  {
    number: 8,
    title: "TERM, SUSPENSION, AND TERMINATION",
    clauses: [
      {
        lead: "Term",
        text:
          "This Agreement is valid from the Effective Date until terminated by either party and is renewable by mutual consent for any changes if required.",
      },
      {
        lead: "Termination Without Cause",
        text:
          "Either party may terminate this Agreement by providing prior written notice.",
      },
      {
        lead: "Immediate Termination/Suspension",
        text:
          "HealthPath may immediately suspend or terminate the Service Provider\u2019s access without notice in cases of fraudulent credentials, severe client safety complaints, regulatory license cancellation, professional misconduct, platform misuse, or violations of professional guidelines.",
      },
    ],
  },
  {
    number: 9,
    title: "GOVERNING LAW AND DISPUTE RESOLUTION",
    clauses: [
      {
        lead: "Governing Law",
        text:
          "This Agreement shall be governed by and construed in accordance with the laws of India.",
      },
      {
        lead: "Dispute Resolution",
        text:
          "Any unresolved disputes shall be referred to arbitration under the Arbitration and Conciliation Act, 1996, handled by a sole arbitrator. The seat and venue of arbitration shall be New Delhi / Gurgaon, and proceedings shall be conducted in English. Courts at this location shall possess exclusive jurisdiction.",
      },
    ],
  },
];

/** Schedule 1 - everything except the provider-specific rows. */
export const AGREEMENT_SCHEDULE = {
  title: "SCHEDULE 1: COMMERCIAL STRUCTURE & SERVICES",
  locationLabel: "Primary Location / Base City",
  roleLabel: "Role / Category",
  roleOptions: [
    { key: "doctor", label: "Doctor" },
    { key: "nurse", label: "Nurse" },
    { key: "nutritionist", label: "Nutritionist / Dietitian" },
    { key: "allied", label: "Allied Health" },
  ],
  servicesLabel: "Services Covered",
  servicesCovered:
    "General consultations, specialist care, diet/nutrition plans, nursing home visits, follow-ups, and secure link-based audio/video virtual sessions, home visits, or clinic visits.",
  tableColumns: ["Service Type", "Patient/Client Price", "Provider Share", "HealthPath Fee"],
  tableNote: "Set by Provider",
  // The issued agreement prints five service lines, so five is the floor: a
  // provider with fewer configured services prints blank lines, never a
  // shorter table.
  maxServiceRows: 5,
  followUpLabel: "Follow-up Policy",
  followUp:
    "1 follow-up consultation / query is free within 48 hours of consultation for all clients/patients for the same or related issue.",
  settlementLabel: "Payment Settlement Cycle",
  settlement:
    "Processed and credited on or before the 15th day of every month for the preceding billing cycle.",
  taxLabel: "Tax Deductions",
  taxDeductions:
    "TDS and statutory taxes deducted as applicable under Indian Income Tax law.",
};

/** The signature block's fixed copy. */
export const AGREEMENT_SIGNATURE = {
  title: "SIGNATURES",
  companyHeading: "FOR",
  companyLabel: "Authorized Signatory",
  nameLabel: "Name",
  roleLabel: "Professional Role",
  roleOptions: "[ Doctor / Nurse / Nutritionist / Other ]",
  registrationLabel: "Registration / License No",
  councilLabel: "Council / Issuing Authority",
  signatureLabel: "Signature",
  dateLabel: "Date",
  acceptanceNote: "Accepted electronically",
};

/* ── Formatting ──────────────────────────────────────────────────────────── */

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

const ordinal = (day) => {
  if (day % 100 >= 11 && day % 100 <= 13) return `${day}th`;
  if (day % 10 === 1) return `${day}st`;
  if (day % 10 === 2) return `${day}nd`;
  if (day % 10 === 3) return `${day}rd`;
  return `${day}th`;
};

/** "23rd October 2026" - the date style the issued agreement prints. */
export function formatAgreementDate(value) {
  if (!value) return "";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return `${ordinal(date.getDate())} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`;
}

/** "23rd October 2026, 4:05 pm" - used for the acceptance record. */
export function formatAgreementDateTime(value) {
  if (!value) return "";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const time = date.toLocaleTimeString("en-IN", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
  return `${formatAgreementDate(date)}, ${time}`;
}

/* ── Provider-specific filling ───────────────────────────────────────────── */

/**
 * The provider's recorded share, or the agreement's own 70% when the record
 * carries no usable value (`doctorShare` defaults to 0 on the schema).
 */
export function resolveProviderShare(provider) {
  const share = Number(provider?.doctorShare);
  if (!Number.isFinite(share) || share <= 0 || share > 100) {
    return DEFAULT_PROVIDER_SHARE;
  }
  return share;
}

const resolveText = (text, tokens) =>
  String(text || "").replace(/\{(\w+)\}/g, (match, key) =>
    tokens[key] === undefined ? match : tokens[key]
  );

/**
 * §1 - §9 with the commission split filled in, so the body can never disagree
 * with Schedule 1.
 */
export function buildAgreementSections({ providerShare, healthPathShare }) {
  const tokens = { providerShare, healthPathShare };
  return AGREEMENT_SECTIONS.map((section) => ({
    ...section,
    clauses: section.clauses.map((clause) => ({
      ...clause,
      text: resolveText(clause.text, tokens),
      items: clause.items
        ? clause.items.map((item) => resolveText(item, tokens))
        : undefined,
    })),
  }));
}

/** "Mumbai, Maharashtra" from the doctor `location` sub-document. */
const formatBaseCity = (provider) => {
  const city = String(provider?.location?.city || "").trim();
  const state = String(provider?.location?.state || "").trim();
  if (city && state && city.toLowerCase() !== state.toLowerCase()) {
    return `${city}, ${state}`;
  }
  return city || state;
};

/**
 * Schedule 1's service lines from the provider's `consultationType` prices.
 * A row is `{ name, price, onRequest }`; `price` is null for "on request".
 */
export function buildServiceRows(provider) {
  return toConsultationTypeEntries(provider?.consultationType)
    .filter((entry) => entry.price !== null || entry.onRequest)
    .slice(0, AGREEMENT_SCHEDULE.maxServiceRows)
    .map((entry) => ({
      name: entry.name,
      price: entry.price,
      onRequest: entry.onRequest === true,
    }));
}

/**
 * Everything the sheet prints that is specific to one provider.
 *
 * `acceptance` is the stored acceptance (`agreementAcceptedAt`,
 * `agreementAcceptedName`); a provider who has not signed yet still gets a
 * complete, printable document - only the signature line stays blank.
 */
export function buildAgreementFields(provider, { acceptance } = {}) {
  const acceptedAt = acceptance?.acceptedAt || acceptance?.agreementAcceptedAt || null;
  const providerShare = resolveProviderShare(provider);
  const { role, categories } = deriveProviderRole(provider);

  return {
    version: acceptance?.version || acceptance?.agreementVersion || AGREEMENT_VERSION,
    providerId: provider?._id || provider?.id || "",
    providerName: doctorDisplayName(provider?.name) || "",
    role,
    roleCategories: categories,
    registrationNo: String(provider?.doctorRegistrationNo || "").trim(),
    email: String(provider?.email || "").trim(),
    mobileNumber: provider?.mobileNumber ? String(provider.mobileNumber) : "",
    // The issuing council is not stored on the provider record, so the line is
    // left for it to be written in.
    council: String(provider?.registrationCouncil || "").trim(),
    baseCity: formatBaseCity(provider),
    // "Effective Date" = the date the provider's account was registered with
    // HealthPath, which is what `joiningDate` holds (it defaults to the moment
    // the doctor document was created). Older records without it fall back to
    // the acceptance date, then to today.
    effectiveDate:
      formatAgreementDate(provider?.joiningDate) ||
      formatAgreementDate(acceptedAt) ||
      formatAgreementDate(new Date()),
    providerShare,
    healthPathShare: 100 - providerShare,
    serviceRows: buildServiceRows(provider),
    acceptedAt: acceptedAt ? new Date(acceptedAt).toISOString() : "",
    acceptedOn: formatAgreementDate(acceptedAt),
    acceptedOnFull: formatAgreementDateTime(acceptedAt),
    acceptedName: String(
      acceptance?.acceptedName || acceptance?.agreementAcceptedName || ""
    ).trim(),
  };
}

export default buildAgreementFields;
