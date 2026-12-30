// PrescriptionHistoryComp.js
//
// The doctor's prescription history: everything written (by hand or from a
// booking), what still needs attention and what is already with the patient.
//
// One rule from the API is reflected here: a prescription that was `sent` is
// locked. The UI only hides Edit and shows a tooltip - the server refuses the
// write as well (409 `PRESCRIPTION_LOCKED`), so a stale tab can't get around it.
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/router";
import {
  FaEdit,
  FaFilePdf,
  FaGlobe,
  FaPaperPlane,
  FaPen,
  FaPlus,
  FaSyncAlt,
  FaUserEdit,
} from "react-icons/fa";
import { doctor_info_local_storage } from "../../constant";
import { safeJsonParse } from "../../utils";
import {
  PRESCRIPTION_SOURCE,
  PRESCRIPTION_SOURCE_LABELS,
  PRESCRIPTION_STATUS,
} from "../../lib/prescriptionStatus";
import {
  fetchPrescription,
  fetchPrescriptions,
} from "./utils/prescriptionApi";
import DocPrescriptionGeneratePdf from "./lib/DoctorPrescriptionGenerator";
import styles from "./css/PrescriptionHistory.module.css";

// Main tabs. "Due" is the only one with sub-tabs (the three ways a prescription
// can be outstanding), because a doctor handles those three lists differently.
const TABS = [
  { key: "all", label: "All" },
  { key: "draft", label: "Drafts" },
  { key: "sent", label: "Sent" },
  { key: "incomplete", label: "Incomplete" },
  { key: "due", label: "Due" },
];

const DUE_TABS = [
  { key: "notCreated", label: "Not created" },
  { key: "notSent", label: "Not sent" },
  { key: "followUpDue", label: "Follow-up due" },
];

const STATUS_PILL = {
  [PRESCRIPTION_STATUS.draft]: { label: "Draft", className: "pillDraft" },
  [PRESCRIPTION_STATUS.signed]: { label: "Signed", className: "pillSigned" },
  [PRESCRIPTION_STATUS.sent]: { label: "Sent - locked", className: "pillSent" },
};

// Where the sheet came from. Two very different things for the doctor: a patient
// who booked a consultation on the website (a real appointment exists, it can be
// opened, rescheduled, invoiced) versus a walk-in the doctor typed in himself
// from the panel, which exists only as this prescription.
const SOURCE_TABS = [
  { key: "all", label: "All sources" },
  { key: PRESCRIPTION_SOURCE.booking, label: PRESCRIPTION_SOURCE_LABELS.booking },
  { key: PRESCRIPTION_SOURCE.manual, label: PRESCRIPTION_SOURCE_LABELS.manual },
];

const SOURCE_HINT = {
  [PRESCRIPTION_SOURCE.booking]:
    "The patient booked this consultation on the website - the prescription is linked to that appointment.",
  [PRESCRIPTION_SOURCE.manual]:
    "Added by you in the panel - no website booking exists for this patient.",
};

const firstMedicineGeneric = (...values) =>
  values.map((value) => String(value || "").trim()).find(Boolean) || "";

const formatDate = (value) => {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
};

const matchesQuery = (row, needle) => {
  if (!needle) return true;
  return [row.patientName, row.patientPhone]
    .filter(Boolean)
    .some((value) => String(value).toLowerCase().includes(needle));
};

const rowsForTab = ({ data, tab, dueTab, query, source }) => {
  const needle = query.trim().toLowerCase();
  // A source filter applies to every view, including the "Not created" rows
  // (those always come from a real booking, so "Self-created" hides them).
  const keepSource = (row) => source === "all" || row.source === source;
  const prescriptions = (data?.prescriptions || []).filter(
    (row) => keepSource(row) && matchesQuery(row, needle),
  );
  const notCreated = (data?.notCreated || []).filter(
    (row) => keepSource(row) && matchesQuery(row, needle),
  );

  switch (tab) {
    case "draft":
      return prescriptions.filter((row) => row.status === PRESCRIPTION_STATUS.draft);
    case "sent":
      return prescriptions.filter((row) => row.status === PRESCRIPTION_STATUS.sent);
    case "incomplete":
      // A sent prescription is frozen, so it can no longer be "incomplete work".
      return prescriptions.filter((row) => !row.locked && row.incomplete);
    case "due":
      if (dueTab === "notCreated") return notCreated;
      if (dueTab === "notSent") return prescriptions.filter((row) => !row.locked);
      return prescriptions.filter((row) => row.followUpDue);
    case "all":
    default:
      return prescriptions;
  }
};

/**
 * Turn a stored prescription into the shape the PDF generator expects.
 * `formData` is the exact snapshot the editor saved; the flat columns are only a
 * fallback so rows written before that snapshot still open (their medicine
 * strings are already flattened, so they print as-is).
 */
const buildGeneratorData = (record, doctor) => {
  const form =
    record?.formData && typeof record.formData === "object"
      ? { ...record.formData }
      : {};
  delete form.formData;

  const medicines =
    Array.isArray(form.medicineInfo) && form.medicineInfo.length
      ? form.medicineInfo
      : (Array.isArray(record?.medicines) ? record.medicines : []).map(
          (medicine) => ({
            medicineName: medicine.medicineName || "",
            medicineGeneric: firstMedicineGeneric(
              medicine.medicineGeneric,
              medicine.salt,
              medicine.short_composition1,
              medicine.notes,
            ),
            dosage: medicine.dosage === "NA" ? "" : medicine.dosage || "",
            unit: "",
            frequency: "",
            noOfTimes: "",
            time: "",
            medicationSchedule:
              medicine.frequency === "NA" ? "" : medicine.frequency || "",
            days: String(medicine.duration || "").replace(/[^\d]/g, ""),
          }),
        );

  const testAdvices = Array.isArray(form.testAdvices)
    ? form.testAdvices
    : (Array.isArray(record?.tests) ? record.tests : [])
        .flatMap((test) =>
          Array.isArray(test?.testName) ? test.testName : [test?.testName],
        )
        .filter(Boolean);

  return {
    ...form,
    doctorId: record?.doctorId || doctor?._id || "",
    doctorName: form.doctorName || record?.doctorName || doctor?.name || "",
    doctorMobNo:
      form.doctorMobNo || record?.doctorPhone || doctor?.mobileNumber || "",
    doctorRegNo:
      form.doctorRegNo ||
      record?.doctorRegistrationNo ||
      doctor?.doctorRegistrationNo ||
      "",
    doctorSepecialization:
      form.doctorSepecialization || record?.doctorSpeciality || "",
    doctorExpertise:
      form.doctorExpertise || record?.doctorExpertise || doctor?.expertise || "",
    doctorStampUrl:
      form.doctorStampUrl || record?.doctorStampUrl || doctor?.doctorStampUrl || "",
    doctorSignatureUrl:
      form.doctorSignatureUrl ||
      record?.doctorSignatureUrl ||
      doctor?.doctorSignatureUrl ||
      "",
    patientName: form.patientName || record?.patientName || "",
    patientNo:
      form.patientNo ||
      (record?.patientPhone != null ? String(record.patientPhone) : ""),
    age: form.age ?? (record?.patientAge != null ? String(record.patientAge) : ""),
    gender: form.gender || record?.patientGender || "Male",
    cheifCompalaints:
      form.cheifCompalaints ??
      (Array.isArray(record?.chiefComplaints)
        ? record.chiefComplaints.join(", ")
        : ""),
    provisionalDiagnosis: form.provisionalDiagnosis || record?.diagnosis || "",
    knownCases:
      form.knownCases ||
      (Array.isArray(record?.medicalHistory)
        ? record.medicalHistory.join(", ")
        : ""),
    anyDrugAllergy:
      form.anyDrugAllergy ||
      (Array.isArray(record?.allergies) ? record.allergies.join(", ") : ""),
    underTreatmentSince:
      form.underTreatmentSince || record?.underTreatmentSince || "",
    lastHealthTest: form.lastHealthTest || record?.lastHealthTest || "",
    testAdvices,
    advices: form.advices ?? record?.advice ?? "",
    advicesHtml: form.advicesHtml || record?.advicesHtml || "",
    notes: form.notes ?? record?.notes ?? "",
    notesHtml: form.notesHtml || record?.notesHtml || "",
    medicineInfo: medicines,
    appointmentId: record?.appointmentId || "",
    prescriptionId: record?._id || "",
  };
};

const PrescriptionHistoryComp = () => {
  const router = useRouter();
  // Same defensive session read as the prescription editor: a half-written blob
  // must not take the screen down.
  const doctor = useMemo(
    () =>
      safeJsonParse(sessionStorage.getItem(doctor_info_local_storage), {})?.user ||
      {},
    [],
  );
  const doctorId = doctor?._id || "";

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [tab, setTab] = useState("all");
  const [dueTab, setDueTab] = useState("notCreated");
  const [source, setSource] = useState("all");
  const [query, setQuery] = useState("");
  // { mode: "preview" | "pdf", record, loading, data, error }
  const [modal, setModal] = useState(null);

  const load = useCallback(async () => {
    if (!doctorId) {
      setLoading(false);
      setError("Your doctor session could not be read. Please sign in again.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      setData(await fetchPrescriptions({ doctorId }));
    } catch (loadError) {
      console.error("Failed to load prescriptions:", loadError);
      setError(loadError.message || "Could not load your prescriptions.");
    } finally {
      setLoading(false);
    }
  }, [doctorId]);

  useEffect(() => {
    load();
  }, [load]);

  const rows = useMemo(
    () => rowsForTab({ data, tab, dueTab, query, source }),
    [data, tab, dueTab, query, source],
  );

  const counts = data?.counts || {};

  const countFor = (key) => {
    if (!data) return undefined;
    if (key === "due") {
      return (
        (counts.notCreated || 0) +
        (counts.notSent || 0) +
        (counts.followUpDue || 0)
      );
    }
    return counts[key] || 0;
  };

  // Open the stored PDF of a sent prescription - that copy is immutable, so it is
  // the only honest way to "view" it.
  const openSentPdf = (record) => {
    setModal({ mode: "pdf", record });
  };

  // Open the sheet itself (sign / send / download). The list rows are small, so
  // the full record (with its formData snapshot) is loaded first.
  const openPreview = async (record) => {
    setModal({ mode: "preview", record, loading: true, data: null });
    try {
      const full = await fetchPrescription({ doctorId, id: record._id });
      setModal({
        mode: "preview",
        record,
        loading: false,
        data: buildGeneratorData(full, doctor),
      });
    } catch (previewError) {
      console.error("Failed to open the prescription:", previewError);
      setModal({
        mode: "preview",
        record,
        loading: false,
        data: null,
        error: previewError.message || "Could not open this prescription.",
      });
    }
  };

  const closeModal = () => setModal(null);

  const goToEditor = (record) => {
    router.push(
      record
        ? `/registerDoc/prescription?prescriptionId=${record._id}`
        : "/registerDoc/prescription",
    );
  };

  const createFromAppointment = (row) => {
    router.push(`/registerDoc/prescription?appointmentId=${row.appointmentId}`);
  };

  const emptyLabel = () => {
    if (query.trim()) return "No prescription matches that search.";
    if (source !== "all") {
      const what =
        source === PRESCRIPTION_SOURCE.manual
          ? "self-created prescription"
          : "website booking";
      return `No ${what}${source === PRESCRIPTION_SOURCE.manual ? "" : "s"} in this view yet.`;
    }
    if (tab === "due") {
      if (dueTab === "notCreated") {
        return "Every past consultation has a prescription.";
      }
      if (dueTab === "notSent") return "Nothing is waiting to be sent.";
      return "No follow-up is due.";
    }
    if (tab === "incomplete") return "No draft is missing anything.";
    if (tab === "draft") return "No drafts yet.";
    if (tab === "sent") return "Nothing sent yet.";
    return 'No prescriptions yet. Use "New prescription" to write the first one.';
  };

  const renderRow = (row) => {
    const isNotCreated = row.status === "not_created";
    const locked = Boolean(row.locked);
    const status = isNotCreated
      ? null
      : STATUS_PILL[row.status] || STATUS_PILL[PRESCRIPTION_STATUS.draft];
    const sourceLabel =
      PRESCRIPTION_SOURCE_LABELS[row.source] || PRESCRIPTION_SOURCE_LABELS.booking;
    const isManualSource = row.source === PRESCRIPTION_SOURCE.manual;
    const SourceIcon = isManualSource ? FaUserEdit : FaGlobe;

    return (
      <article
        key={row._id}
        className={`${styles.row} ${locked ? styles.rowLocked : ""}`}
      >
        <div>
          <h3 className={styles.patientName}>
            {row.patientName || "Unnamed patient"}
          </h3>
          <span className={styles.patientMeta}>
            {[
              row.patientAge ? `${row.patientAge} yrs` : null,
              row.patientGender,
              row.patientPhone,
            ]
              .filter(Boolean)
              .join(" · ") || "No patient details"}
          </span>
          <span className={styles.medicines}>
            {isNotCreated
              ? `Consultation on ${formatDate(row.appointmentTime)}`
              : `${row.medicineCount || 0} medicine${
                  row.medicineCount === 1 ? "" : "s"
                } · ${row.diagnosis || row.chiefComplaints?.[0] || "No diagnosis"}`}
          </span>
          <div className={styles.pillRow}>
            {status && (
              <span className={`${styles.pill} ${styles[status.className]}`}>
                {status.label}
              </span>
            )}
            {isNotCreated && (
              <span className={`${styles.pill} ${styles.pillIncomplete}`}>
                Not created
              </span>
            )}
            <span
              className={`${styles.pill} ${
                isManualSource ? styles.pillManual : styles.pillBooking
              }`}
              title={SOURCE_HINT[row.source]}
            >
              <SourceIcon className={styles.pillIcon} />
              {sourceLabel}
            </span>
            {!isNotCreated && !locked && row.incomplete && (
              <span className={`${styles.pill} ${styles.pillIncomplete}`}>
                Missing: {(row.incompleteReasons || []).join(", ")}
              </span>
            )}
            {row.manualChargeEligible && !row.manualPrescriptionChargedAt && (
              <span className={`${styles.pill} ${styles.pillIncomplete}`}>
                ₹{row.manualPrescriptionCharge || 30} manual charge on download/send
              </span>
            )}
            {row.followUpDue && (
              <span className={`${styles.pill} ${styles.pillDue}`}>
                Follow-up due {formatDate(row.followUpDate)}
              </span>
            )}
          </div>
        </div>

        <div className={styles.metaCell}>
          {isNotCreated ? (
            <>
              <strong>No prescription yet</strong>
              <br />
              <span>{row.appointmentStatus || "Past consultation"}</span>
            </>
          ) : (
            <>
              <strong>{locked ? "Sent" : "Last edited"}</strong>
              <br />
              <span>
                {formatDate(locked ? row.sentAt : row.updatedAt || row.createdAt)}
              </span>
              {locked && row.sentTo && (
                <>
                  <br />
                  <span>to {row.sentTo}</span>
                </>
              )}
              {!locked && row.followUpDate && (
                <>
                  <br />
                  <span>Follow-up {formatDate(row.followUpDate)}</span>
                </>
              )}
            </>
          )}
        </div>

        <div className={styles.rowActions}>
          {isNotCreated ? (
            <button
              type="button"
              className={styles.primaryBtn}
              onClick={() => createFromAppointment(row)}
            >
              <FaPlus /> Create
            </button>
          ) : (
            <>
              {locked && row.prescriptionPdfUrl ? (
                <button
                  type="button"
                  className={styles.ghostBtn}
                  onClick={() => openSentPdf(row)}
                >
                  <FaFilePdf /> View copy
                </button>
              ) : (
                <button
                  type="button"
                  className={styles.ghostBtn}
                  onClick={() => openPreview(row)}
                >
                  <FaPen /> View / sign
                </button>
              )}

              <button
                type="button"
                className={styles.ghostBtn}
                onClick={() => openPreview(row)}
              >
                <FaPaperPlane /> {locked ? "Send again" : "Send"}
              </button>

              <button
                type="button"
                className={styles.ghostBtn}
                onClick={() => goToEditor(row)}
                disabled={locked}
                title={
                  locked
                    ? "Already sent to the patient - a sent prescription can no longer be edited."
                    : "Continue this prescription"
                }
              >
                <FaEdit /> Edit
              </button>
            </>
          )}
        </div>
      </article>
    );
  };

  const handleRecordSigned = useCallback(
    ({ pdfUrl } = {}) => {
      // The generator already stamped `signedAt` server-side; refresh the badges.
      load();
      // Downloading settles the manual fee, but the open modal keeps its own
      // snapshot of the row, so the warning has to be cleared there as well.
      if (pdfUrl) {
        setModal((current) =>
          current?.record?.manualChargeEligible
            ? {
                ...current,
                record: {
                  ...current.record,
                  manualPrescriptionChargedAt: new Date().toISOString(),
                },
              }
            : current,
        );
      }
    },
    [load],
  );

  const handleRecordSent = useCallback(
    ({ sent } = {}) => {
      // A delivered copy closes the sheet; a failed one keeps it open so the
      // doctor can retry (the record stays editable).
      if (sent) setModal(null);
      load();
    },
    [load],
  );

  const totalLoaded =
    (data?.prescriptions?.length || 0) + (data?.notCreated?.length || 0);

  return (
    <div className={styles.page}>
      <header className={styles.pageHeader}>
        <div>
          <h1 className={styles.pageTitle}>Prescriptions</h1>
          <p className={styles.pageSubtitle}>
            Every prescription you have written — either for a patient who booked
            on the website, or one you added yourself from this panel. Drafts stay
            editable; once a copy reaches the patient the prescription is locked and
            only the sent PDF remains.
          </p>
        </div>
        <div className={styles.headerActions}>
          <button
            type="button"
            className={styles.ghostBtn}
            onClick={load}
            disabled={loading}
          >
            <FaSyncAlt /> Refresh
          </button>
          <button
            type="button"
            className={styles.primaryBtn}
            onClick={() => goToEditor(null)}
          >
            <FaPlus /> New prescription
          </button>
        </div>
      </header>

      <div className={styles.tabs} role="tablist" aria-label="Prescription views">
        {TABS.map((entry) => (
          <button
            key={entry.key}
            type="button"
            role="tab"
            aria-selected={tab === entry.key}
            className={`${styles.tab} ${tab === entry.key ? styles.tabActive : ""}`}
            onClick={() => setTab(entry.key)}
          >
            {entry.label}
            {data && (
              <span className={styles.tabCount}>
                {countFor(entry.key === "due" ? "due" : entry.key)}
              </span>
            )}
          </button>
        ))}
      </div>

      {tab === "due" && (
        <div className={styles.subTabs}>
          {DUE_TABS.map((entry) => (
            <button
              key={entry.key}
              type="button"
              className={`${styles.subTab} ${
                dueTab === entry.key ? styles.subTabActive : ""
              }`}
              onClick={() => setDueTab(entry.key)}
            >
              {entry.label} ({counts[entry.key] || 0})
            </button>
          ))}
        </div>
      )}

      <div className={styles.sourceFilter} role="group" aria-label="Filter by source">
        {SOURCE_TABS.map((entry) => {
          const Icon =
            entry.key === PRESCRIPTION_SOURCE.booking
              ? FaGlobe
              : entry.key === PRESCRIPTION_SOURCE.manual
                ? FaUserEdit
                : null;
          const badge =
            entry.key === PRESCRIPTION_SOURCE.booking
              ? counts.sourceBooking
              : entry.key === PRESCRIPTION_SOURCE.manual
                ? counts.sourceManual
                : null;
          return (
            <button
              key={entry.key}
              type="button"
              aria-pressed={source === entry.key}
              className={`${styles.sourceChip} ${
                source === entry.key ? styles.sourceChipActive : ""
              }`}
              onClick={() => setSource(entry.key)}
            >
              {Icon && <Icon className={styles.sourceChipIcon} />}
              {entry.label}
              {data && badge !== null && (
                <span className={styles.sourceChipCount}>{badge || 0}</span>
              )}
            </button>
          );
        })}
      </div>

      <div className={styles.toolbar}>
        <input
          type="search"
          className={styles.searchInput}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search by patient name or phone"
          aria-label="Search prescriptions"
        />
        <span className={styles.hint}>
          {loading
            ? "Loading…"
            : `${rows.length} shown`}
          {data && totalLoaded >= (data.limit || Infinity)
            ? ` · only the latest ${data.limit} are listed`
            : ""}
        </span>
      </div>

      {error && <div className={styles.errorBox}>{error}</div>}

      {loading && !data ? (
        <div className={styles.stateBox}>Loading your prescriptions…</div>
      ) : rows.length === 0 ? (
        <div className={styles.stateBox}>{emptyLabel()}</div>
      ) : (
        <div className={styles.list}>{rows.map(renderRow)}</div>
      )}

      {modal && (
        <div className={styles.modalOverlay} role="dialog" aria-modal="true">
          <div className={styles.modalContent}>
            <button
              type="button"
              className={styles.modalClose}
              onClick={closeModal}
              aria-label="Close"
            >
              &times;
            </button>
            <h2 className={styles.modalTitle}>
              {modal.mode === "pdf" ? "Sent copy" : "Prescription"}
            </h2>
            <p className={styles.modalSubtitle}>
              {modal.mode === "pdf" ? (
                <>
                  The PDF the patient received
                  {modal.record?.sentAt
                    ? ` on ${formatDate(modal.record.sentAt)}`
                    : ""}
                  . This copy never changes.
                </>
              ) : modal.record?.locked ? (
                "This prescription was already sent. Sending it again shares a new copy - the stored record stays locked."
              ) : (
                "Sign the sheet, then send it to the patient. Sending locks the prescription."
              )}
            </p>

            {modal.mode === "pdf" ? (
              <>
                <iframe
                  className={styles.pdfFrame}
                  src={modal.record?.prescriptionPdfUrl}
                  title="Sent prescription PDF"
                />
                <p className={styles.hint}>
                  <a
                    href={modal.record?.prescriptionPdfUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Open in a new tab
                  </a>
                </p>
              </>
            ) : modal.loading ? (
              <div className={styles.modalLoading}>Loading the prescription…</div>
            ) : modal.error ? (
              <div className={styles.errorBox}>{modal.error}</div>
            ) : modal.data ? (
              <DocPrescriptionGeneratePdf
                data={modal.data}
                onSigned={handleRecordSigned}
                onSent={handleRecordSent}
                chargeNotice={
                  modal.record?.manualChargeEligible &&
                  !modal.record?.manualPrescriptionChargedAt
                    ? { amount: modal.record.manualPrescriptionCharge || 30 }
                    : null
                }
              />
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
};

export default PrescriptionHistoryComp;
