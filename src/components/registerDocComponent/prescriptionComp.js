// pages/homepage.js

import { useEffect, useRef, useState, useCallback, useMemo } from "react";
import { useRouter } from "next/router";
import { Button, Col, Row } from "react-bootstrap";
import MedicineForm from "../registerDocComponent/lib/MedicineForm";
import RichTextEditor from "./lib/RichTextEditor";
import { escapeAdviceHtml } from "./lib/adviceHtml";
import { FaPlus } from "react-icons/fa";
import { MdDelete } from "react-icons/md";
import DocPrescriptionGeneratePdf from "../registerDocComponent/lib/DoctorPrescriptionGenerator";
import { api, appointment_status, doctor_info_local_storage } from "../../constant";
import { safeJsonParse } from "../../utils";
import { doctorDisplayName } from "../../utils/doctorName";
import bcrypt from "bcryptjs";
import DoctorPasswordPopup from "../registerDocComponent/lib/DoctorPasswordPopup";
import { useSelector } from "react-redux";
import {
  PRESCRIPTION_SOURCE,
  PRESCRIPTION_STATUS,
  prescriptionStatus,
} from "../../lib/prescriptionStatus";
import {
  fetchPrescription,
  fetchPrescriptionByAppointment,
  savePrescriptionRecord,
} from "./utils/prescriptionApi";
import {
  ADVICES,
  CHIEF_COMPLAINTS_TXT,
  HISTORY_KNOWN_ALLERGY_TXT,
  KNOWN_CASES_TXT,
  LAST_HEALTH_TEXT_DONE_TXT,
  NOTES,
  UNDER_TREATMENT_TXT,
} from "./utils/constant";
import { IoIosClose } from "react-icons/io";
import { BiSolidPencil, BiPlus, BiChevronDown, BiChevronUp } from "react-icons/bi";
import {
  FaCheckCircle,
  FaGlobe,
  FaNotesMedical,
  FaPills,
  FaRedoAlt,
  FaStethoscope,
  FaUserEdit,
  FaUserInjured,
  FaUserMd,
  FaVial,
} from "react-icons/fa";
import styles from "./css/Prescription.module.css";

// Common findings / advice a doctor repeats all day - one click appends them
// to the matching free-text field instead of typing the same words again.
// The first group is what stays on screen; the rest hide behind the "More"
// toggle in `<PresetChips>` so a long list never pushes the text box away.
// The first group is also the old pill list, unchanged - a doctor who only ever
// used those five / eight clicks sees exactly the same row as before.
const CHIEF_COMPLAINT_PRESET_GROUPS = [
  {
    label: "Common",
    items: [
      "Fever",
      "Cough",
      "Cold",
      "Sore throat",
      "Headache",
      "Body ache",
      "Loose motions",
      "Acidity",
    ],
  },
  {
    label: "Chest / breathing",
    items: [
      "Dry cough",
      "Cough with sputum",
      "Breathlessness",
      "Wheezing",
      "Chest tightness",
      "Sneezing",
      "Runny nose",
      "Nasal blockage",
    ],
  },
  {
    label: "Fever / infection",
    items: [
      "Fever with chills",
      "High grade fever",
      "Fever with rash",
      "Burning micturition",
    ],
  },
  {
    label: "Stomach / digestion",
    items: [
      "Vomiting",
      "Nausea",
      "Abdominal pain",
      "Constipation",
      "Indigestion",
      "Bloating",
      "Loss of appetite",
      "Heartburn",
      "Blood in stool",
    ],
  },
  {
    label: "Ear / eye / throat",
    items: [
      "Ear pain",
      "Ear discharge",
      "Reduced hearing",
      "Eye redness",
      "Watering of eyes",
    ],
  },
  {
    label: "Pain / bones",
    items: [
      "Neck pain",
      "Back pain",
      "Joint pain",
      "Knee pain",
      "Swelling of joints",
      "Muscle cramps",
    ],
  },
  {
    label: "Nerves",
    items: ["Dizziness", "Vertigo", "Weakness", "Numbness of limbs", "Tremors"],
  },
  {
    label: "Skin",
    items: ["Itching", "Rash", "Hair fall"],
  },
  {
    label: "Others",
    items: [
      "Menstrual irregularity",
      "White discharge",
      "Weight loss",
      "Sleeplessness",
      "Anxiety",
    ],
  },
];

const ADVICE_PRESET_GROUPS = [
  {
    label: "Common",
    items: [
      "Take plenty of fluids",
      "Take complete rest",
      "Avoid oily and spicy food",
      "Complete the antibiotic course",
      "Review after 5 days",
    ],
  },
  {
    label: "Medicine timing",
    items: [
      "Take after food",
      "Take before food",
      "Take on empty stomach",
      "Take at bedtime",
      "Do not skip doses",
      "Complete the course",
    ],
  },
  {
    label: "Diet",
    items: [
      "Take light diet",
      "Avoid cold drinks",
      "Avoid outside food",
      "Avoid alcohol and smoking",
      "Take more fibre",
      "Reduce salt and sugar",
      "Drink 2-3 litres of water daily",
    ],
  },
  {
    label: "Rest / activity",
    items: [
      "Avoid heavy work",
      "Avoid strenuous exercise",
      "Sleep at least 7-8 hours",
      "Walk 30 minutes daily",
    ],
  },
  {
    label: "Home care",
    items: [
      "Do warm saline gargle",
      "Take steam inhalation",
      "Wash hands frequently",
    ],
  },
  {
    label: "Follow up",
    items: [
      "Review after 3 days",
      "Review after 1 week",
      "Review after 2 weeks",
      "Review with reports",
    ],
  },
  {
    label: "Come back if",
    items: [
      "Return if fever persists beyond 3 days",
      "Return if breathing difficulty",
      "Return if pain increases",
    ],
  },
];

const countPresets = (groups) =>
  groups.reduce((total, group) => total + group.items.length, 0);

// Hard caps of the two free-text boxes. They are also passed to the textarea /
// rich editor, but a chip click bypasses those - so the preset handlers check
// them too and never push the field over its own limit.
const CHIEF_COMPLAINTS_MAX = 300;
const ADVICES_MAX = 500;

// Comma list -> items. Comparing whole items (instead of a substring test) is
// what lets "Fever" and "Fever with chills" - or "Cough" and "Dry cough" - live
// in the same complaint list without one hiding the other.
const splitComplaintItems = (text) =>
  (text || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);

const listHasItem = (items, value) =>
  items.some((item) => item.toLowerCase() === String(value).toLowerCase());

const complaintHasPreset = (text, preset) =>
  listHasItem(splitComplaintItems(text), preset);

const adviceHasPreset = (text, preset) =>
  listHasItem(
    (text || "").split("\n").map((line) => line.trim()),
    preset,
  );

// ── Doctor identity for the standard prescription sheet ─────────────────────
// `lib/DoctorPrescriptionGenerator.js` is the single template used by every
// doctor profile, so it may only read fields that ANY doctor is guaranteed to
// have - including one added after today.
// `doctor.degree` was removed from the doctor model, so the degree line is
// built from the repeatable `educationTraining` list instead.
const joinDoctorQualifications = (educationTraining) =>
  (Array.isArray(educationTraining) ? educationTraining : [educationTraining])
    .map((entry) => (entry || "").trim())
    .filter(Boolean)
    .join(", ");

// `doctorSepecialization` used to be hard-coded to "" so every prescription
// printed the "Family Physician" fallback; use the doctor's specialities now.
const joinDoctorSpecialities = (serviceOffered) =>
  (Array.isArray(serviceOffered) ? serviceOffered : [serviceOffered])
    .map((entry) => (entry || "").trim())
    .filter(Boolean)
    .join(", ");

// Single source of truth for the form shape - used for the initial state and
// for "Clear form", so a reset can never drift from the original defaults.
const buildInitialFormDetails = (doctor) => ({
  doctorName: "",
  doctorDegree: joinDoctorQualifications(doctor.educationTraining),
  doctorSepecialization: joinDoctorSpecialities(doctor.serviceOffered),
  // The stamp (name / specialization / Reg. No) reads its own pair of fields:
  // `expertise` is the area the doctor is stamped with, while the sheet header
  // keeps the joined `serviceOffered` list above. They only differ on a profile
  // whose `expertise` and `serviceOffered` disagree.
  doctorExpertise: doctor.expertise || "",
  // Compulsory on the doctor profile: this drives the sheet header's `Reg no :`
  // line (hidden while blank) and the stamp's `Reg. No:` row (always printed -
  // the stamp shows "Reg. No: Not provided" until the number is entered).
  doctorRegNo: doctor.doctorRegistrationNo || "",
  doctorMobNo: doctor.mobileNumber,
  patientName: "",
  age: "",
  gender: "Male",
  patientNo: "",
  patientId: "",
  anyDrugAllergy: "No known allergy from medicine",
  lastHealthTest: "Within 6 months",
  medicineInfo: [],
  knownCases: "",
  underTreatmentSince: "",
  cheifCompalaints: "",
  // `advicesHtml` is what the rich editor produces (bold / underline / tables)
  // and what the PDF prints; `advices` stays the plain-text mirror so every
  // older consumer keeps working. Both are reset together by "Clear form".
  advices: "",
  advicesHtml: "",
  // Same pair for the Notes box, which uses the same rich editor.
  notes: "",
  notesHtml: "",
  testAdvices: [],
  doctorStampUrl: "",
  doctorSignatureUrl: "",
  appointmentId: "",
  doctorId: "",
});

// NOTE: a manual (walk-in) prescription is sent with `source: "manual"` and no
// `appointmentId` (see pages/api/registerDoc/prescriptions.js). It used to get a
// freshly generated ObjectId here, which made a hand-made prescription look like
// it belonged to a real booking - and could never be told apart from one.
// One-line digest of a stored medicine row, for the squeezed list. It reads
// straight from `medicineForms` - the parent is updated on every keystroke (each
// MedicineForm handler emits the whole object), so collapsing a card never loses
// a value and this summary is always current.
const summarizeMedicine = (form) => {
  // Dosage and unit belong together - "5" says nothing, "5 ML" does, and that is
  // how the printed sheet shows it.
  const dose = [form?.dosage, form?.unit].filter(Boolean).join(" ");
  const parts = [
    dose,
    form?.frequency || (form?.noOfTimes ? `${form.noOfTimes}× daily` : ""),
    form?.time,
    form?.days ? `${form.days} days` : "",
    form?.medicationSchedule,
  ];
  return parts.filter(Boolean).map(String);
};

// Preset pills. The first group is always on screen; the rest sit behind the
// "More" toggle, grouped under a small caption, so ~45 pills never push the
// text box / rich editor off the screen. `isActive` fills a pill in when its
// exact text is already in the field, which is also what stops a double add.
const PresetChips = ({ groups, onPick, isActive }) => {
  const [expanded, setExpanded] = useState(false);
  const [common, ...rest] = groups;
  const hiddenCount = countPresets(rest);

  const renderChip = (item) => {
    const active = isActive ? isActive(item) : false;
    return (
      <button
        key={item}
        type="button"
        className={`${styles.chip} ${active ? styles.chipActive : ""}`}
        onClick={() => onPick(item)}
        disabled={active}
        title={active ? `${item} - already added` : `Add "${item}"`}
      >
        {active ? <FaCheckCircle size={11} /> : <BiPlus size={12} />}
        {item}
      </button>
    );
  };

  return (
    <div className={styles.chipStack}>
      <div className={styles.chipRow}>
        {common.items.map(renderChip)}
        {hiddenCount > 0 && (
          <button
            type="button"
            className={`${styles.chip} ${styles.chipMore}`}
            onClick={() => setExpanded((prev) => !prev)}
            aria-expanded={expanded}
          >
            {expanded ? <BiChevronUp size={13} /> : <BiChevronDown size={13} />}
            {expanded ? "Less" : `More (+${hiddenCount})`}
          </button>
        )}
      </div>
      {expanded &&
        rest.map((group) => (
          <div key={group.label} className={styles.chipGroup}>
            <span className={styles.chipGroupLabel}>{group.label}</span>
            <div className={styles.chipRow}>{group.items.map(renderChip)}</div>
          </div>
        ))}
    </div>
  );
};

const PrescriptionComp = () => {
  const router = useRouter();
  const [availableTests, setAvailableTests] = useState([]);
  const [previewVisible, setPreviewVisible] = useState(false);
  const [medicineForms, setMedicineForms] = useState([]);
  const [showPasswordPopup, setPasswordPopup] = useState(false);
  // The panel session is written by the auth callback. A missing or half-written
  // blob used to throw here (`JSON.parse(null)` / invalid JSON) and took the whole
  // prescription screen down, so read it defensively and fall back to an empty
  // doctor - the form then renders with empty header fields instead of crashing.
  const doctorInfo = {
    user:
      safeJsonParse(sessionStorage.getItem(doctor_info_local_storage), {})
        ?.user || {},
  };
  const [doctors, setDoctors] = useState(doctorInfo.user);

  const appointments = useSelector((state) => state.appointment.appointments);
  const [searchTerm, setSearchTerm] = useState("");
  const [suggestions, setSuggestions] = useState([]);
  const [showDropdown, setShowDropdown] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [isManualEntry, setIsManualEntry] = useState(false);
  const [selectedName, setSelectedName] = useState("");
  const [testAdviceSearchTerm, setTestAdviceSearchTerm] = useState("");
  const [testAdviceSuggestions, setTestAdviceSuggestions] = useState([]);
  const [showTestAdviceDropdown, setShowTestAdviceDropdown] = useState(false);
  const [allTestNames, setAllTestNames] = useState([]);
  const [testAdviceDropdownStyle, setTestAdviceDropdownStyle] = useState({});
  const testAdviceContainerRef = useRef(null);
  const editSnapshotRef = useRef(null);

  const [formError, setFormError] = useState("");
  // Bumped by "Clear form" so every MedicineForm remounts with empty inputs.
  const [formResetKey, setFormResetKey] = useState(0);
  // Which medicine card is open in the editor (null = every row is squeezed into
  // a one-line summary). UI state only - it is never part of `medicineInfo`, so
  // the saved payload and the printed Rx table are unchanged by this.
  const [openMedicine, setOpenMedicine] = useState(null);

  const [updatedFormDetails, setUpdatedFormDetails] = useState(() =>
    buildInitialFormDetails(doctorInfo.user),
  );

  // ── Saved-prescription state (draft / signed / sent) ────────────────────
  // The editor always works on one stored row: `prescriptionId` is that row, and
  // `recordStatus` is what the server says about it. "sent" means the patient
  // already holds a copy, so the sheet is read-only from here on - the server
  // refuses the edit too (409), this only keeps the UI honest.
  const [prescriptionId, setPrescriptionId] = useState("");
  const [recordStatus, setRecordStatus] = useState("");
  // Where this sheet came from, as resolved by the API: a real website booking or
  // a patient the doctor typed in ("self-created"). "" = not known (blank form).
  const [recordSource, setRecordSource] = useState("");
  const [manualCharge, setManualCharge] = useState(null);
  const [savedPdfUrl, setSavedPdfUrl] = useState("");
  const [recordLoading, setRecordLoading] = useState(false);
  const [recordError, setRecordError] = useState("");
  const [saveState, setSaveState] = useState("idle"); // idle | saving | saved | error
  const [savedAt, setSavedAt] = useState(null);
  // Serialised snapshot of the last successful save, so autosave can skip a
  // request when nothing actually changed (and stop re-saving in a loop).
  const lastSavedRef = useRef("");
  const hydratedKeyRef = useRef("");

  const locked = recordStatus === PRESCRIPTION_STATUS.sent;

  // One rule for the manual-charge warning: it belongs to the walk-in (+) flow,
  // once the doctor has actually typed a custom patient name. A selected booking
  // carries a real `appointmentId` and is never charged (server derives the
  // source from that link), so the notice stays hidden for it. The same flag
  // drives the patient card, the preview modal and the history pill. Company
  // providers stay exempt (server: manualPrescriptionEligibility).
  const customPatientName = String(updatedFormDetails.patientName || "").trim();
  const showManualChargeNotice =
    isManualEntry &&
    Boolean(customPatientName) &&
    !updatedFormDetails.appointmentId &&
    !locked &&
    !manualCharge?.charged &&
    doctors?.doctorType !== "Company";

  // Everything the API needs, assembled from the form + the medicine rows.
  const buildFormSnapshot = useCallback(
    () => ({
      ...updatedFormDetails,
      patientName: (
        selectedName ||
        updatedFormDetails.patientName ||
        searchTerm ||
        ""
      ).trim(),
      medicineInfo: [...medicineForms],
      doctorId: updatedFormDetails.doctorId || doctors._id,
      doctorName: updatedFormDetails.doctorName || doctors.name,
      doctorStampUrl:
        updatedFormDetails.doctorStampUrl || doctors.doctorStampUrl,
      doctorSignatureUrl:
        updatedFormDetails.doctorSignatureUrl || doctors.doctorSignatureUrl,
      doctorMobNo: updatedFormDetails.doctorMobNo || doctors.mobileNumber,
      doctorRegNo:
        updatedFormDetails.doctorRegNo || doctors.doctorRegistrationNo,
    }),
    [updatedFormDetails, medicineForms, selectedName, searchTerm, doctors],
  );

  /**
   * Create or update the stored prescription. Called by "Save draft", by the
   * autosave effect and right before the preview opens (a PDF always has to
   * point at a stored row).
   */
  const persistDraft = useCallback(
    async ({ silent = true, form: formOverride } = {}) => {
      if (locked || !doctors?._id) return null;

      const form = formOverride || buildFormSnapshot();
      if (!form.patientName) {
        if (!silent) setFormError("Add the patient name before saving.");
        return null;
      }

      const snapshot = JSON.stringify({ form, medicineInfo: medicineForms });
      if (prescriptionId && snapshot === lastSavedRef.current) {
        return prescriptionId;
      }

      setSaveState("saving");
      try {
        const result = await savePrescriptionRecord({
          doctorId: doctors._id,
          id: prescriptionId || undefined,
          appointmentId: form.appointmentId || undefined,
          // An existing row whose booking link was cleared (the doctor edited a
          // booked patient) must be demoted to manual on the server, otherwise
          // it would silently keep charging as a website booking.
          detachBooking: Boolean(prescriptionId) && !form.appointmentId,
          // A walk-in prescription keeps no booking link at all.
          source:
            isManualEntry || !form.appointmentId
              ? PRESCRIPTION_SOURCE.manual
              : PRESCRIPTION_SOURCE.booking,
          form,
          // Editing a signed sheet keeps it signed; only WhatsApp delivery marks
          // a prescription "sent" (and locks it).
          status:
            recordStatus === PRESCRIPTION_STATUS.signed
              ? PRESCRIPTION_STATUS.signed
              : PRESCRIPTION_STATUS.draft,
        });

        if (result.locked) {
          // Somebody sent this prescription in another tab meanwhile.
          setRecordStatus(PRESCRIPTION_STATUS.sent);
          setRecordError(
            "This prescription was already sent to the patient - it can no longer be edited.",
          );
          return null;
        }

        const saved = result.prescription;
        setPrescriptionId(saved._id);
        setRecordStatus(saved.status || PRESCRIPTION_STATUS.draft);
        setManualCharge({
          eligible: Boolean(saved.manualChargeEligible),
          charged: Boolean(saved.manualPrescriptionChargedAt),
          amount: Number(saved.manualPrescriptionCharge || 30),
        });
        // The URL is about to carry this id; mark it hydrated so the "reopen from
        // the URL" effect doesn't immediately reload it over what was just typed.
        hydratedKeyRef.current = `rx:${saved._id}`;
        lastSavedRef.current = JSON.stringify({ form, medicineInfo: medicineForms });
        setSavedAt(new Date());
        setSaveState("saved");
        setRecordError("");

        // Keep the id in the URL so a refresh (or the browser's back button)
        // reopens the same draft instead of an empty form.
        if (router.query.prescriptionId !== saved._id) {
          router.replace(
            { pathname: router.pathname, query: { ...router.query, prescriptionId: saved._id } },
            undefined,
            { shallow: true },
          );
        }
        return saved._id;
      } catch (error) {
        console.error("Failed to save the prescription draft:", error);
        setSaveState("error");
        setRecordError(error.message || "Could not save the prescription.");
        return null;
      }
    },
    [
      buildFormSnapshot,
      doctors?._id,
      isManualEntry,
      locked,
      medicineForms,
      prescriptionId,
      recordStatus,
      router,
    ],
  );

  // Autosave: 2s after the doctor stops typing, and only once there is a patient
  // on the form (an empty new prescription should not create history rows).
  useEffect(() => {
    if (locked || recordLoading) return;
    if (!doctors?._id) return;
    if (!(selectedName || updatedFormDetails.patientName || searchTerm || "").trim()) {
      return;
    }
    const timer = setTimeout(() => {
      persistDraft({ silent: true });
    }, 2000);
    return () => clearTimeout(timer);
  }, [
    updatedFormDetails,
    medicineForms,
    selectedName,
    searchTerm,
    locked,
    recordLoading,
    doctors?._id,
    persistDraft,
  ]);

  /**
   * Load a stored prescription into the form. `formData` is the exact snapshot
   * the doctor saved, so every field (incl. the medicine rows and the rich
   * advice HTML) comes back as it was - the flat columns are only a fallback for
   * rows written before that snapshot existed.
   */
  const hydrateFromRecord = useCallback(
    (record) => {
      const saved =
        record?.formData && typeof record.formData === "object"
          ? { ...record.formData }
          : {};
      delete saved.formData;

      const medicineInfo = Array.isArray(saved.medicineInfo)
        ? saved.medicineInfo.map((medicine) => ({ ...medicine }))
        : [];

      const hydrated = {
        ...buildInitialFormDetails(doctors),
        ...saved,
        patientName: saved.patientName || record.patientName || "",
        patientNo:
          saved.patientNo ||
          (record.patientPhone != null ? String(record.patientPhone) : ""),
        age:
          saved.age ??
          (record.patientAge != null ? String(record.patientAge) : ""),
        gender: saved.gender || record.patientGender || "Male",
        cheifCompalaints:
          saved.cheifCompalaints ??
          (Array.isArray(record.chiefComplaints)
            ? record.chiefComplaints.join(", ")
            : ""),
        provisionalDiagnosis: saved.provisionalDiagnosis || record.diagnosis || "",
        knownCases:
          saved.knownCases ||
          (Array.isArray(record.medicalHistory)
            ? record.medicalHistory.join(", ")
            : ""),
        anyDrugAllergy:
          saved.anyDrugAllergy ||
          (Array.isArray(record.allergies) ? record.allergies.join(", ") : ""),
        testAdvices: Array.isArray(saved.testAdvices) ? saved.testAdvices : [],
        medicineInfo,
        appointmentId: record.appointmentId || saved.appointmentId || "",
        doctorId: record.doctorId || doctors._id,
        doctorName: saved.doctorName || record.doctorName || doctors.name,
        doctorStampUrl:
          saved.doctorStampUrl || record.doctorStampUrl || doctors.doctorStampUrl,
        doctorSignatureUrl:
          saved.doctorSignatureUrl ||
          record.doctorSignatureUrl ||
          doctors.doctorSignatureUrl,
      };

      setUpdatedFormDetails(hydrated);
      setMedicineForms(medicineInfo);
      setOpenMedicine(null);
      setSelectedName(hydrated.patientName || "");
      setSearchTerm(hydrated.patientName || "");
      setPrescriptionId(String(record._id));
      setRecordStatus(record.status || prescriptionStatus(record));
      // The API checked the stored link against a real appointment, so a patient
      // the doctor typed in is never labelled as a website booking here.
      setRecordSource(
        record.source === PRESCRIPTION_SOURCE.manual ||
          record.hasAppointment === false
            ? PRESCRIPTION_SOURCE.manual
            : PRESCRIPTION_SOURCE.booking,
      );
      setManualCharge({
        eligible: Boolean(record.eligible),
        charged: Boolean(record.charged),
        amount: Number(record.amount || 30),
      });
      setSavedPdfUrl(record.prescriptionPdfUrl || "");
      setIsEditing(false);
      setIsManualEntry(!(record.appointmentId || hydrated.appointmentId));
      lastSavedRef.current = JSON.stringify({ form: hydrated, medicineInfo });
      // Remount the medicine rows so their inputs start from the stored values.
      setFormResetKey((key) => key + 1);
    },
    [doctors],
  );

  /** Prefill from a booking that has no prescription yet ("Not created"). */
  const hydrateFromAppointment = useCallback(
    (appointment) => {
      const hydrated = {
        ...buildInitialFormDetails(doctors),
        patientName: appointment.name || "",
        patientNo:
          appointment.patientMobNo != null
            ? String(appointment.patientMobNo)
            : "",
        patientId: String(appointment._id),
        appointmentId: String(appointment._id),
        doctorId: doctors._id,
        doctorName: doctors.name,
        doctorStampUrl: doctors.doctorStampUrl,
        doctorSignatureUrl: doctors.doctorSignatureUrl,
      };

      setUpdatedFormDetails(hydrated);
      setMedicineForms([]);
      setOpenMedicine(null);
      setSelectedName(hydrated.patientName);
      setSearchTerm(hydrated.patientName);
      setPrescriptionId("");
      setRecordStatus("");
      setRecordSource(PRESCRIPTION_SOURCE.system_booking); // opened from a real booking
      setManualCharge(null);
      setSavedPdfUrl("");
      setIsEditing(false);
      setIsManualEntry(false);
      lastSavedRef.current = "";
      setFormResetKey((key) => key + 1);
    },
    [doctors],
  );

  // Reopen the prescription the history screen sent us here for:
  //   ?prescriptionId=... (View / Edit) or ?appointmentId=... (Create).
  // Guarded by the id itself, so a re-render (or the shallow URL replace below)
  // never overwrites what the doctor has typed in the meantime.
  useEffect(() => {
    if (!router.isReady || !doctors?._id) return;
    const routeId = router.query.prescriptionId;
    const routeAppointmentId = router.query.appointmentId;
    const key = routeId
      ? `rx:${routeId}`
      : routeAppointmentId
        ? `ap:${routeAppointmentId}`
        : "";
    if (!key || hydratedKeyRef.current === key) return;
    hydratedKeyRef.current = key;

    let cancelled = false;
    setRecordLoading(true);
    setRecordError("");

    (async () => {
      try {
        const payload = routeId
          ? {
              prescription: await fetchPrescription({
                doctorId: doctors._id,
                id: routeId,
              }),
            }
          : await fetchPrescriptionByAppointment({
              doctorId: doctors._id,
              appointmentId: routeAppointmentId,
            });

        if (cancelled) return;
        if (payload?.prescription) {
          hydrateFromRecord(payload.prescription);
        } else if (payload?.appointment) {
          hydrateFromAppointment(payload.appointment);
        } else {
          setRecordError("This prescription could not be found.");
        }
      } catch (error) {
        console.error("Failed to open the prescription:", error);
        if (!cancelled) {
          setRecordError(error.message || "Could not open the prescription.");
        }
      } finally {
        if (!cancelled) setRecordLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    router.isReady,
    router.query,
    doctors?._id,
    hydrateFromRecord,
    hydrateFromAppointment,
  ]);

  const handleMedicineFormChange = (formValues, index) => {
    console.log(formValues, "form value in homepage");
    const updatedMedicineForms = [...medicineForms];
    updatedMedicineForms[index] = formValues;
    setMedicineForms(updatedMedicineForms);
  };

  const handleOtherFormDetailsChange = (formValues, index) => {
    if (formValues.target) {
      // Handling a single input change (like before)
      const { name, value } = formValues.target;
      setUpdatedFormDetails((prevState) => ({
        ...prevState,
        [name]: value,
      }));
    } else {
      // Handling multiple field updates
      setUpdatedFormDetails((prevState) => ({
        ...prevState,
        ...formValues, // Spread the formValues object to update multiple keys
      }));
    }
  };

  const handleDeleteMedicineForm = (index) => {
    const updatedForms = [...medicineForms];
    updatedForms.splice(index, 1);
    setMedicineForms(updatedForms);
    // Keep the open editor pointing at the same medicine - closing it if the
    // deleted row was the open one, shifting it when an earlier row disappears.
    setOpenMedicine((open) => {
      if (open === null) return null;
      if (open === index) return null;
      return open > index ? open - 1 : open;
    });
  };

  // Function to toggle preview visibility
  const togglePreview = () => {
    setPreviewVisible(!previewVisible);
  };

  // The password is checked on the server against the stored bcrypt hash.
  const doctorPasswordValidation = async (password) => {
    let isPasswordCorrect = false;
    try {
      const response = await fetch("/api/registerDoc/verifyPassword", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ doctorId: doctors._id, password }),
      });
      const data = await response.json();
      isPasswordCorrect = Boolean(data.valid);
    } catch (error) {
      console.error("Password check failed:", error);
    }

    if (isPasswordCorrect) {
      setPasswordPopup(false);
      togglePreview();
    } else {
      window.alert("password is not correct");
    }
    // Close the popup
    // setPasswordPopup(false);
  };

  // Function to handle preview button click
  const handlePreview = async () => {
    // The sheet is signed and sent from the preview, so the row it belongs to
    // must exist first: that is what the PDF URL is attached to and what the
    // server locks once the patient receives it. Manual (walk-in) entries keep
    // an empty `appointmentId` and are stored with `source: "manual"`.
    const form = buildFormSnapshot();
    setUpdatedFormDetails(form);
    await persistDraft({ silent: true, form });
    setPasswordPopup(true);
  };

  // ── Layout / UX helpers ───────────────────────────────────────────────
  // Smooth-scrolls to a section card (used by the quick nav and by the
  // checklist when a required field is still missing).
  const scrollToSection = (sectionId) => {
    if (typeof document === "undefined") return;
    document
      .getElementById(sectionId)
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  // Appends a preset phrase to a free-text field. It compares whole comma
  // items (see `complaintHasPreset`), so "Fever" and "Fever with chills" can
  // both be picked, and a second click on the same pill is a no-op. The chip is
  // rendered `disabled` once active, so this guard is the belt to that braces.
  const appendPreset = (field, value) => {
    setUpdatedFormDetails((prev) => {
      const current = (prev[field] || "").trim();
      if (complaintHasPreset(current, value)) return prev;
      const next = current ? `${current}, ${value}` : value;
      if (next.length > CHIEF_COMPLAINTS_MAX) return prev;
      return { ...prev, [field]: next };
    });
  };

  // Rich advice field -> keeps the HTML (printed on the sheet) and the plain
  // text mirror (`advices`) in one update, so no consumer can read a stale one.
  const handleAdviceChange = useCallback((html, text) => {
    setUpdatedFormDetails((prevState) => ({
      ...prevState,
      advicesHtml: html,
      advices: text,
    }));
  }, []);

  // Advice presets go into the rich editor as their own line. The plain mirror is
  // updated in the same tick, and the editor picks the new value up through its
  // `value` prop (it only rewrites the DOM when the value really changed).
  // Duplicate lines are skipped and nothing is added past `ADVICES_MAX`.
  const insertAdvicePreset = (preset) => {
    setUpdatedFormDetails((prev) => {
      const plain = (prev.advices || "").trim();
      if (adviceHasPreset(plain, preset)) return prev;
      const nextPlain = plain ? `${plain}\n${preset}` : preset;
      if (nextPlain.length > ADVICES_MAX) return prev;
      const html = `${prev.advicesHtml || ""}${
        prev.advicesHtml ? "<br>" : ""
      }${escapeAdviceHtml(preset)}`;
      return {
        ...prev,
        advicesHtml: html,
        advices: nextPlain,
      };
    });
  };

  // Rich notes field -> same contract as the advices handler above.
  const handleNotesChange = useCallback((html, text) => {
    setUpdatedFormDetails((prevState) => ({
      ...prevState,
      notesHtml: html,
      notes: text,
    }));
  }, []);

  // The new card opens at the TOP of the section - above the first medicine - and
  // the rows already written squeeze into one-line summaries underneath. The entry
  // is still appended to the array, so the printed Rx row numbers never shuffle.
  const addMedicineForm = () => {
    setOpenMedicine(medicineForms.length);
    setMedicineForms((prev) => [...prev, {}]);
    setTimeout(() => scrollToSection("medicines-section"), 0);
  };

  const medicineNamesCount = medicineForms.filter((form) =>
    Boolean(form?.medicineName?.trim()),
  ).length;

  // Live checklist rendered in the action bar. Only the patient name is a hard
  // requirement (the PDF, the WhatsApp message and the saved appointment all
  // key off it) - the rest is surfaced as a gentle reminder.
  const requiredItems = useMemo(
    () => [
      {
        key: "patient",
        label: "Patient name",
        done: Boolean((selectedName || searchTerm).trim()),
        section: "patient-section",
      },
      {
        key: "age",
        label: "Age",
        done: Boolean(String(updatedFormDetails.age || "").trim()),
        section: "patient-section",
      },
      {
        key: "complaints",
        label: "Chief complaints",
        done: Boolean(updatedFormDetails.cheifCompalaints?.trim()),
        section: "history-section",
      },
      {
        key: "medicines",
        label: "At least one medicine",
        done: medicineNamesCount > 0,
        section: "medicines-section",
      },
      {
        key: "tests",
        label: "At least one test advice",
        done: updatedFormDetails.testAdvices.length > 0,
        section: "tests-section",
      },
    ],
    [
      selectedName,
      searchTerm,
      updatedFormDetails.age,
      updatedFormDetails.cheifCompalaints,
      updatedFormDetails.testAdvices.length,
      medicineNamesCount,
    ],
  );

  const pendingItems = requiredItems.filter((item) => !item.done);

  // "Create prescription" is gated by the two things that would silently
  // produce a bad prescription: no patient on the form, or a bad mobile number.
  const handleCreatePrescription = () => {
    if (!(selectedName || searchTerm).trim()) {
      setFormError("Choose a patient from the list (or add a name) first.");
      scrollToSection("patient-section");
      return;
    }

    // `patientNo` can arrive as a Number (Mongo stores the mobile number as a
    // double) when a booked patient is selected from the list, so it must be
    // stringified before any string method - `.trim()` on a Number throws.
    const mobile = String(updatedFormDetails.patientNo ?? "").trim();
    if (mobile && !/^\d{10}$/.test(mobile)) {
      setFormError("Mobile number must be exactly 10 digits.");
      scrollToSection("patient-section");
      return;
    }

    setFormError("");
    handlePreview();
  };

  // Explicit "Save draft": the same call the autosave makes, but it reports the
  // outcome instead of staying silent.
  const handleSaveDraft = async () => {
    if (!(selectedName || searchTerm).trim()) {
      setFormError("Choose a patient from the list (or add a name) first.");
      scrollToSection("patient-section");
      return;
    }
    setFormError("");
    const savedId = await persistDraft({ silent: false });
    if (savedId) setSaveState("saved");
  };

  // The generator reports the two states it can produce; both are already
  // persisted server-side, so this only keeps the screen in step.
  const handleRecordSigned = useCallback(({ pdfUrl } = {}) => {
    if (pdfUrl) {
      setSavedPdfUrl(pdfUrl);
      // A pdfUrl means the sheet was downloaded, and that PATCH is what settles
      // the manual fee. The plain "Sign PDF" call carries no pdfUrl and never
      // charges, so the ₹ notice has to survive it.
      setManualCharge((current) =>
        current?.eligible ? { ...current, charged: true } : current,
      );
    }
    setRecordStatus((current) =>
      current === PRESCRIPTION_STATUS.sent ? current : PRESCRIPTION_STATUS.signed,
    );
  }, []);

  const handleRecordSent = useCallback(({ sent, pdfUrl } = {}) => {
    if (pdfUrl) setSavedPdfUrl(pdfUrl);
    setRecordStatus(
      sent ? PRESCRIPTION_STATUS.sent : PRESCRIPTION_STATUS.signed,
    );
    if (sent) {
      setManualCharge((current) =>
        current?.eligible ? { ...current, charged: true } : current,
      );
    }
    if (sent) {
      setPreviewVisible(false);
      // The row is locked now - the form below stays visible but read-only.
      setSaveState("idle");
    }
  }, []);

  const handleResetForm = () => {
    if (
      typeof window !== "undefined" &&
      !window.confirm("Clear every field and start a new prescription?")
    ) {
      return;
    }
    setUpdatedFormDetails(buildInitialFormDetails(doctorInfo.user));
    setMedicineForms([]);
    setOpenMedicine(null);
    setSearchTerm("");
    setSelectedName("");
    setSuggestions(appointments);
    setIsEditing(false);
    setIsManualEntry(false);
    setShowDropdown(false);
    setTestAdviceSearchTerm("");
    setFormError("");
    // A fresh form is a new prescription: forget the row we were editing and
    // drop it from the URL, otherwise a refresh would reopen the old one.
    setPrescriptionId("");
    setRecordStatus("");
    setRecordSource("");
    setManualCharge(null);
    setSavedPdfUrl("");
    setSavedAt(null);
    setSaveState("idle");
    lastSavedRef.current = "";
    if (router.query.prescriptionId || router.query.appointmentId) {
      const rest = { ...router.query };
      delete rest.prescriptionId;
      delete rest.appointmentId;
      router.replace({ pathname: router.pathname, query: rest }, undefined, {
        shallow: true,
      });
    }
    setFormResetKey((key) => key + 1);
    scrollToSection("patient-section");
  };

  // useEffect(() => {
  //   // Update medicineInfo whenever medicineForms changes
  //   setUpdatedFormDetails({
  //     ...updatedFormDetails,
  //     medicineInfo: [...medicineForms], // Update medicineInfo with the contents of medicineForms
  //   });
  // }, [medicineForms, updatedFormDetails]);

  // const handleDoctorSelect = (event) => {
  //   const selectedDoctor = JSON.parse(event.target.value);
  //   setUpdatedFormDetails({
  //     ...updatedFormDetails,
  //     doctorName: selectedDoctor.name,
  //     doctorStampUrl: selectedDoctor.doctorStampUrl,
  //     doctorSignatureUrl: selectedDoctor.doctorSignatureUrl,
  //   });
  //   setDoctorPassword(selectedDoctor.password);
  // };

  const handleInputChange = (event) => {
    const value = event?.target?.value;
    if (value == null) return;
    console.log(value, "value in handle input change 149");
    setSearchTerm(value);
    // Show dropdown immediately when input changes
    setShowDropdown(true);

    const filteredAppointments = (appointments || []).filter(
      (appointment) =>
        appointment?.name &&
        appointment.name.toLowerCase().includes(value.toLowerCase()),
    );
    setSuggestions(filteredAppointments);

    // Call the original change handler if you need to track the raw input
    if (isEditing) {
      handleOtherFormDetailsChange({ patientName: value });
    }
  };

  const handleInputClick = () => {
    // Show the full list of names when the input is clicked (if not already shown)
    if (!showDropdown) {
      setSuggestions(appointments);
      setShowDropdown(true);
    }
    setIsEditing(false); // Reset to view mode on click
  };

  const handleSuggestionClick = (appointment) => {
    setSearchTerm(appointment.name);
    setSelectedName(appointment.name); // Store the selected name
    setShowDropdown(false);
    setIsEditing(false); // Go to view mode after selection
    setIsManualEntry(false); // Choosing from the list is not a manual entry
    handleOtherFormDetailsChange({
      patientName: appointment.name,
      patientId: appointment._id || appointment.id,
      // Mongo returns `patientMobNo` as a number, so it is cast to a string
      // here - downstream code calls `.trim()` / `.slice()` on this value.
      patientNo:
        appointment.patientMobNo != null
          ? String(appointment.patientMobNo)
          : "",
      // Some appointment sources expose `id` rather than `_id`; falling back
      // keeps the booking link real, which is what hides the manual-fee notice.
      appointmentId: appointment._id || appointment.id,
    });
    // handleOtherFormDetailsChange({
    //   target: { name: "patientId", value: appointment._id },
    // });
    // handleOtherFormDetailsChange({
    //   target: { name: "patientNo", value: appointment.patientMobNo },
    // });
  };

  const handleBlur = () => {
    setTimeout(() => {
      setShowDropdown(false);
    }, 100);
  };

  // Enters edit mode and remembers the current patient so it can be restored.
  // Used by both the "+" (walk-in) and pencil (edit a booked patient) controls:
  // it drops any booking link the form was carrying, so the sheet becomes a
  // manual prescription instead of staying tied to the old appointment.
  // `selectedName` is cleared too - `buildFormSnapshot` prefers it over the
  // typed value, and the snapshot has to save the new name. `cancelEdit` puts
  // the remembered name back.
  const startEdit = () => {
    editSnapshotRef.current = { ...updatedFormDetails, selectedName };
    handleOtherFormDetailsChange({ appointmentId: "", patientId: "" });
    setSelectedName("");
    setIsManualEntry(true);
    setIsEditing(true);
  };

  // Leaves edit mode: discards any typing and restores the previous selection.
  const cancelEdit = () => {
    const snapshot = editSnapshotRef.current;
    if (snapshot) {
      handleOtherFormDetailsChange({
        patientName: snapshot.patientName,
        patientNo: snapshot.patientNo,
        patientId: snapshot.patientId,
        appointmentId: snapshot.appointmentId,
      });
      setSearchTerm(snapshot.patientName || "");
      setSelectedName(snapshot.patientName || "");
    }
    setShowDropdown(false);
    setIsManualEntry(false);
    setIsEditing(false);
  };

  useEffect(() => {
    // Initialize suggestions with all appointments on initial load
    setSuggestions(appointments);
  }, [appointments]);

  useEffect(() => {
    // Initialize suggestions with all appointments on initial load
    if (!isEditing) {
      // Extract the last 4 digits of the mobile number if it exists, otherwise use a fallback string
      // The mobile number lives on `patientNo` (it used to be read from the
      // non-existent `patientMobNo` form field, which always produced "0000").
      const lastDigits = updatedFormDetails.patientNo
        ? String(updatedFormDetails.patientNo).slice(-4)
        : "0000";

      // Fallback ID format: PatientName_1234 (sanitized to remove spaces)
      const fallbackId = `${(updatedFormDetails.patientName || "Patient").replace(/\s+/g, "")}_${lastDigits}`;

      handleOtherFormDetailsChange({
        patientId: updatedFormDetails.patientId || fallbackId,
      });
    }
  }, [isEditing]);

  const updateTestAdviceDropdownPosition = useCallback(() => {
    if (testAdviceContainerRef.current) {
      const rect = testAdviceContainerRef.current.getBoundingClientRect();
      setTestAdviceDropdownStyle({
        position: "fixed",
        top: `${rect.bottom + 2}px`,
        left: `${rect.left}px`,
        width: `${rect.width}px`,
        zIndex: 10000,
        backgroundColor: "white",
        border: "1px solid #ccc",
        borderRadius: "5px",
        maxHeight: "200px",
        overflowY: "auto",
        boxShadow: "0 4px 16px rgba(0,0,0,0.2)",
      });
    }
  }, []);

  const handleTestAdviceInputChange = (event) => {
    const value = event.target.value;
    setTestAdviceSearchTerm(value);
    setShowTestAdviceDropdown(true);
    setTimeout(updateTestAdviceDropdownPosition, 0);

    if (!value.trim()) {
      // Show all available tests when search is empty
      setTestAdviceSuggestions(allTestNames.slice(0, 50));
      return;
    }

    const searchLower = value.toLowerCase();
    const filteredAdvices = (allTestNames || []).filter(
      (name) =>
        name &&
        typeof name === "string" &&
        name.toLowerCase().includes(searchLower),
    );

    setTestAdviceSuggestions(filteredAdvices.slice(0, 50));
  };

  const handleTestAdviceSuggestionClick = (advice) => {
    console.log(advice, "advice");
    setUpdatedFormDetails((prevDetails) => ({
      ...prevDetails,
      testAdvices: [...prevDetails.testAdvices, advice],
    }));
    setTestAdviceSearchTerm("");
    setTestAdviceSuggestions([]);
    setShowTestAdviceDropdown(false);
  };

  const handleTestAdviceFocus = () => {
    if (testAdviceSearchTerm || allTestNames.length > 0) {
      setShowTestAdviceDropdown(true);
      if (!testAdviceSearchTerm.trim()) {
        setTestAdviceSuggestions(allTestNames.slice(0, 50));
      }
      setTimeout(updateTestAdviceDropdownPosition, 0);
    }
  };

  const handleInputKeyDown = (event) => {
    if (event.key === "Enter" && testAdviceSearchTerm) {
      const matchingTest = allTestNames.find(
        (name) => name.toLowerCase() === testAdviceSearchTerm.toLowerCase(),
      );
      if (matchingTest) {
        setUpdatedFormDetails((prevDetails) => ({
          ...prevDetails,
          testAdvices: [...prevDetails.testAdvices, matchingTest],
        }));
      } else {
        setUpdatedFormDetails((prevDetails) => ({
          ...prevDetails,
          testAdvices: [...prevDetails.testAdvices, testAdviceSearchTerm],
        }));
      }
      setTestAdviceSearchTerm("");
    }
  };

  const handleTestAdviceBlur = () => {
    // Increased timeout to allow suggestion click to register
    setTimeout(() => {
      setShowTestAdviceDropdown(false);
    }, 200);
  };

  const handleRemoveAdvice = (index) => {
    setUpdatedFormDetails((prevDetails) => ({
      ...prevDetails,
      testAdvices: prevDetails.testAdvices.filter((_, i) => i !== index),
    }));
  };

  const fetchAvailableTests = async () => {
    try {
      const response = await fetch(`${api.labTestDetails}?t=${Date.now()}`);
      const data = await response.json();
      console.log("Lab test data:", data);

      const extractedTests = [];

      if (Array.isArray(data)) {
        data.forEach((labTest) => {
          // If test_included exists (nested structure)
          if (labTest.test_included && Array.isArray(labTest.test_included)) {
            labTest.test_included.forEach((test) => {
              if (test.testName) {
                extractedTests.push(test.testName);
              }
            });
          }
          // If title exists directly (flat structure)
          if (labTest.title) {
            extractedTests.push(labTest.title);
          }
        });
      }

      console.log("Extracted test names:", extractedTests);
      setAvailableTests(extractedTests.map((name) => ({ testName: name })));
      setAllTestNames(extractedTests);
    } catch (error) {
      console.error("Error fetching available tests:", error);
    }
  };

  useEffect(() => {
    fetchAvailableTests();
  }, []);

  // Reposition dropdown on scroll/resize while visible, to keep it anchored to the input
  useEffect(() => {
    if (!showTestAdviceDropdown) return;
    const handleScrollOrResize = () => {
      updateTestAdviceDropdownPosition();
    };
    window.addEventListener("scroll", handleScrollOrResize, true);
    window.addEventListener("resize", handleScrollOrResize);
    return () => {
      window.removeEventListener("scroll", handleScrollOrResize, true);
      window.removeEventListener("resize", handleScrollOrResize);
    };
  }, [showTestAdviceDropdown, updateTestAdviceDropdownPosition]);

  // Quick jump targets rendered above the form.
  const sectionLinks = [
    { id: "patient-section", label: "Patient", icon: FaUserInjured },
    { id: "history-section", label: "History", icon: FaNotesMedical },
    {
      id: "medicines-section",
      label: "Medicines",
      icon: FaPills,
      count: medicineForms.length,
    },
    {
      id: "diagnosis-section",
      label: "Diagnosis & advice",
      icon: FaStethoscope,
    },
    {
      id: "tests-section",
      label: "Test advices",
      icon: FaVial,
      count: updatedFormDetails.testAdvices.length,
    },
  ];

  const patientReady = Boolean((selectedName || searchTerm).trim());
  const mobileValue = String(updatedFormDetails.patientNo ?? "").trim();
  const mobileInvalid = Boolean(mobileValue) && !/^\d{10}$/.test(mobileValue);

  return (
    <div className={styles.page}>
      {/* ── Page header ── */}
      <header className={styles.pageHeader}>
        <div>
          <h1 className={styles.pageTitle}>Doctor Prescription</h1>
          <p className={styles.pageSubtitle}>
            Pick the patient, record the findings, add medicines and advice, then
            create the signed prescription PDF.
          </p>
        </div>
        <div className={styles.doctorChip}>
          <FaUserMd className={styles.doctorChipIcon} />
          <div>
            <strong>{doctorDisplayName(doctorInfo?.user?.name) || "Doctor"}</strong>
            {joinDoctorQualifications(doctorInfo?.user?.educationTraining) && (
              <span>
                {joinDoctorQualifications(doctorInfo?.user?.educationTraining)}
              </span>
            )}
          </div>
        </div>
      </header>

      {/* ── Section quick nav ── */}
      <nav className={styles.sectionNav} aria-label="Prescription sections">
        {sectionLinks.map((link) => {
          const Icon = link.icon;
          return (
            <button
              key={link.id}
              type="button"
              className={styles.navPill}
              onClick={() => scrollToSection(link.id)}
            >
              <Icon className={styles.navPillIcon} />
              {link.label}
              {typeof link.count === "number" && (
                <span className={styles.navPillCount}>{link.count}</span>
              )}
            </button>
          );
        })}
      </nav>

      {/* ── Saved state: draft / signed / sent (locked) ── */}
      {(recordLoading || recordStatus || recordError) && (
        <div
          className={`${styles.recordBar} ${locked ? styles.recordBarLocked : ""}`}
        >
          <div className={styles.recordBarText}>
            <span className={styles.recordBarTitle}>
              {recordLoading
                ? "Loading the prescription…"
                : locked
                  ? "Sent to the patient - locked"
                  : recordStatus === PRESCRIPTION_STATUS.signed
                    ? "Signed - not sent yet"
                    : "Draft saved"}
            </span>
            {recordSource && (
              <span className={styles.recordBarSource}>
                {recordSource === PRESCRIPTION_SOURCE.manual ? (
                  <>
                    <FaUserEdit className={styles.recordBarSourceIcon} />
                    Self-created - this patient has no website booking.
                  </>
                ) : (
                  <>
                    <FaGlobe className={styles.recordBarSourceIcon} />
                    Website booking - the consultation was booked online.
                  </>
                )}
              </span>
            )}
            <span>
              {locked
                ? "The patient already has a copy, so this prescription can no longer be edited. You can still open the sent PDF or send it again."
                : "Your changes are saved automatically. Nothing reaches the patient until you sign and send."}
            </span>
            {recordError && <span className={styles.formError}>{recordError}</span>}
          </div>
          <div className={styles.recordBarActions}>
            {savedPdfUrl && (
              <a
                className={styles.ghostBtn}
                href={savedPdfUrl}
                target="_blank"
                rel="noreferrer"
              >
                Open saved PDF
              </a>
            )}
            <button
              type="button"
              className={styles.ghostBtn}
              onClick={() => router.push("/registerDoc/prescriptions")}
            >
              All prescriptions
            </button>
          </div>
        </div>
      )}
      {/* A sent prescription is read-only: `fieldset[disabled]` disables every
          input/select/button inside in one go (the server refuses the write
          too). The preview modal stays outside it so a re-send is still possible. */}
      <fieldset className={styles.lockedFieldset} disabled={locked}>
      <div className={styles.grid}>
        {/* ── 1. Patient ── */}
        <section
          id="patient-section"
          className={`${styles.card} ${styles.cardWide}`}
        >
          <div className={styles.cardHeader}>
            <span className={styles.cardIndex}>1</span>
            <div>
              <h2 className={styles.cardTitle}>
                <FaUserInjured /> Patient details
              </h2>
              <p className={styles.cardHint}>
                Search an appointment to auto-fill the name and mobile number, or
                add a walk-in patient manually.
              </p>
            </div>
            <span
              className={`${styles.cardBadge} ${
                patientReady ? styles.cardBadgeOk : ""
              }`}
            >
              {patientReady ? "Patient ready" : "No patient yet"}
            </span>
          </div>
          <div className={styles.cardBody}>
            {showManualChargeNotice && (
              <div className={styles.manualChargeNotice} role="status">
                Manual prescriptions incur a ₹{manualCharge?.amount || 30}{" "}
                charge when downloaded or sent.
              </div>
            )}
            <Row className={styles.formGrid}>
              <Col xs={12} lg={5}>
                <label className={styles.label} htmlFor="patientName">
                  Patient name<span className={styles.required}>*</span>
                </label>
                <div className={styles.autocomplete}>
                  {isEditing ? (
                    <div className={styles.nameRow}>
                      <input
                        id="patientName"
                        type="text"
                        name="patientName"
                        className={styles.input}
                        value={searchTerm}
                        onChange={handleInputChange}
                        onBlur={handleBlur}
                        placeholder="Type or pick a name"
                        autoComplete="off"
                      />
                      <button
                        type="button"
                        className={`${styles.iconBtn} ${styles.iconBtnDanger}`}
                        title="Cancel editing"
                        onClick={cancelEdit}
                      >
                        <IoIosClose />
                      </button>
                    </div>
                  ) : (
                    <div
                      className={`${styles.displayField} ${
                        selectedName ? "" : styles.displayFieldEmpty
                      }`}
                      onClick={handleInputClick}
                    >
                      <span>{selectedName || "Select patient"}</span>
                      {selectedName ? (
                        <BiSolidPencil
                          size={16}
                          title="Edit patient"
                          onClick={(event) => {
                            // Editing a booked patient detaches the booking:
                            // startEdit() snapshots it (cancel restores) and
                            // clears appointmentId, so this sheet becomes a
                            // manual prescription.
                            event.stopPropagation();
                            startEdit();
                          }}
                        />
                      ) : (
                        <BiPlus
                          size={18}
                          title="Add a new patient"
                          onClick={(event) => {
                            event.stopPropagation();
                            startEdit();
                          }}
                        />
                      )}
                    </div>
                  )}
                  {showDropdown && (
                    <div className={styles.dropdown}>
                      {(suggestions || [])
                        .filter(
                          (appointment) =>
                            appointment.status !== appointment_status.completed,
                        )
                        .map((appointment) => (
                          <div
                            key={appointment.id || appointment.name}
                            className={styles.dropdownItem}
                            onClick={() => handleSuggestionClick(appointment)}
                          >
                            {appointment.name}
                            {appointment.patientMobNo && (
                              <span className={styles.dropdownMeta}>
                                {appointment.patientMobNo}
                              </span>
                            )}
                          </div>
                        ))}
                      {suggestions?.length === 0 && (
                        <div className={styles.dropdownEmpty}>
                          {searchTerm
                            ? "No matching patients"
                            : "No appointments available"}
                        </div>
                      )}
                    </div>
                  )}
                </div>
                <small className={styles.helper}>
                  {isEditing
                    ? "Type to filter appointments, or keep the typed name for a walk-in patient."
                    : "Click the field to list the available appointments."}
                </small>
              </Col>
              <Col xs={6} lg={2}>
                <label className={styles.label} htmlFor="age">
                  Age<span className={styles.required}>*</span>
                </label>
                <input
                  id="age"
                  type="text"
                  name="age"
                  inputMode="numeric"
                  className={styles.input}
                  placeholder="e.g. 32"
                  value={updatedFormDetails.age}
                  onChange={handleOtherFormDetailsChange}
                />
              </Col>
              <Col xs={6} lg={2}>
                <label className={styles.label} htmlFor="gender">
                  Gender
                </label>
                <select
                  id="gender"
                  name="gender"
                  className={styles.select}
                  value={updatedFormDetails.gender}
                  onChange={handleOtherFormDetailsChange}
                >
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                  <option value="Other">Other</option>
                </select>
              </Col>
              <Col xs={12} lg={3}>
                <label className={styles.label} htmlFor="patientNo">
                  Mobile number
                </label>
                <input
                  id="patientNo"
                  type="tel"
                  name="patientNo"
                  inputMode="numeric"
                  maxLength={10}
                  className={`${styles.input} ${
                    isEditing ? "" : styles.inputReadOnly
                  } ${mobileInvalid ? styles.fieldError : ""}`}
                  placeholder="10-digit mobile"
                  value={updatedFormDetails.patientNo || ""}
                  readOnly={!isEditing}
                  onChange={(event) =>
                    handleOtherFormDetailsChange({
                      patientNo: event.target.value
                        .replace(/\D/g, "")
                        .slice(0, 10),
                    })
                  }
                />
                <small className={styles.helper}>
                  {isEditing
                    ? "Digits only - the prescription copy is sent to this number."
                    : "Auto-filled from the selected appointment."}
                </small>
              </Col>
            </Row>
          </div>
        </section>
        {/* ── 2. Medical history ── */}
        <section
          id="history-section"
          className={`${styles.card} ${styles.cardWide}`}
        >
          <div className={styles.cardHeader}>
            <span className={styles.cardIndex}>2</span>
            <div>
              <h2 className={styles.cardTitle}>
                <FaNotesMedical /> Medical history
              </h2>
              <p className={styles.cardHint}>
                Complaints print under HOPI, known case and allergies print in the
                right column of the prescription.
              </p>
            </div>
            <span
              className={`${styles.cardBadge} ${
                updatedFormDetails.cheifCompalaints?.trim()
                  ? styles.cardBadgeOk
                  : ""
              }`}
            >
              {updatedFormDetails.cheifCompalaints?.trim()
                ? "Complaints added"
                : "Complaints pending"}
            </span>
          </div>
          <div className={styles.cardBody}>
            <Row className={styles.formGrid}>
              <Col xs={12} lg={6}>
                <div className={styles.labelRow}>
                  <label className={styles.label} htmlFor="cheifCompalaints">
                    {CHIEF_COMPLAINTS_TXT}
                  </label>
                  <span
                    className={`${styles.counter} ${
                      (updatedFormDetails.cheifCompalaints || "").length >=
                      CHIEF_COMPLAINTS_MAX
                        ? styles.counterLimit
                        : ""
                    }`}
                  >
                    {(updatedFormDetails.cheifCompalaints || "").length}/
                    {CHIEF_COMPLAINTS_MAX}
                  </span>
                </div>
                <textarea
                  id="cheifCompalaints"
                  name="cheifCompalaints"
                  rows={3}
                  maxLength={CHIEF_COMPLAINTS_MAX}
                  className={styles.textarea}
                  placeholder="e.g. Fever since 2 days, dry cough"
                  value={updatedFormDetails.cheifCompalaints}
                  onChange={handleOtherFormDetailsChange}
                />
                <PresetChips
                  groups={CHIEF_COMPLAINT_PRESET_GROUPS}
                  onPick={(preset) => appendPreset("cheifCompalaints", preset)}
                  isActive={(preset) =>
                    complaintHasPreset(
                      updatedFormDetails.cheifCompalaints,
                      preset,
                    )
                  }
                />
                <div style={{ marginTop: "14px" }}>
                  <label className={styles.label} htmlFor="anyDrugAllergy">
                    {HISTORY_KNOWN_ALLERGY_TXT}
                  </label>
                  <select
                    id="anyDrugAllergy"
                    name="anyDrugAllergy"
                    className={styles.select}
                    value={updatedFormDetails.anyDrugAllergy}
                    onChange={handleOtherFormDetailsChange}
                  >
                    <option value="No known allergy from medicine">
                      No known allergy from medicine
                    </option>
                    <option value="Dust allergy">Dust allergy</option>
                    <option value="Food allergy">Food allergy</option>
                    <option value="Other allergies">Other allergies</option>
                  </select>
                </div>
              </Col>
              <Col xs={12} lg={6}>
                <label className={styles.label} htmlFor="knownCases">
                  {KNOWN_CASES_TXT}
                </label>
                <input
                  id="knownCases"
                  name="knownCases"
                  type="text"
                  className={styles.input}
                  placeholder="e.g. Diabetes, Hypertension, Thyroid"
                  value={updatedFormDetails.knownCases}
                  onChange={handleOtherFormDetailsChange}
                />
                <div style={{ marginTop: "14px" }}>
                  <label className={styles.label} htmlFor="underTreatmentSince">
                    {UNDER_TREATMENT_TXT}
                  </label>
                  <input
                    id="underTreatmentSince"
                    name="underTreatmentSince"
                    type="text"
                    className={styles.input}
                    placeholder="e.g. 3 months"
                    value={updatedFormDetails.underTreatmentSince}
                    onChange={handleOtherFormDetailsChange}
                  />
                </div>
                <div style={{ marginTop: "14px" }}>
                  <label className={styles.label} htmlFor="lastHealthTest">
                    {LAST_HEALTH_TEXT_DONE_TXT}
                  </label>
                  <select
                    id="lastHealthTest"
                    name="lastHealthTest"
                    className={styles.select}
                    value={updatedFormDetails.lastHealthTest}
                    onChange={handleOtherFormDetailsChange}
                  >
                    <option value="Within 6 months">Within 6 months</option>
                    <option value="Over 6 months ago">
                      Over 6 months ago
                    </option>
                  </select>
                </div>
              </Col>
            </Row>
          </div>
        </section>
        {/* ── 3. Medicines ── */}
        <section
          id="medicines-section"
          className={`${styles.card} ${styles.cardWide}`}
        >
          <div className={styles.cardHeader}>
            <span className={styles.cardIndex}>3</span>
            <div>
              <h2 className={styles.cardTitle}>
                <FaPills /> Medicines
              </h2>
              <p className={styles.cardHint}>
                The newest card opens on top; medicines you already added squeeze
                into one line each. The number is the printed Rx row.
              </p>
            </div>
            <button
              type="button"
              className={styles.addBtn}
              style={{ marginLeft: "auto" }}
              onClick={addMedicineForm}
            >
              <FaPlus /> Add medicine
            </button>
          </div>
          <div className={styles.cardBody}>
            {medicineForms.length === 0 ? (
              <div className={styles.emptyState}>
                <FaPills className={styles.emptyStateIcon} />
                No medicines added yet. Use &ldquo;Add medicine&rdquo; to start the
                Rx list.
              </div>
            ) : (
              <div className={styles.medicineStack}>
                {/* Entry slot - always above the first added medicine. */}
                {openMedicine !== null && medicineForms[openMedicine] ? (
                  <div
                    className={`${styles.medicineCard} ${styles.medicineEditor}`}
                    key={`medicine-${formResetKey}-${openMedicine}`}
                  >
                    <div className={styles.medicineHeader}>
                      <span className={styles.cardIndex}>{openMedicine + 1}</span>
                      <h3 className={styles.medicineTitle}>
                        {medicineForms[openMedicine]?.medicineName?.trim() ||
                          `Medicine ${openMedicine + 1} (untitled)`}
                      </h3>
                      <button
                        type="button"
                        className={styles.doneBtn}
                        title="Keep these values and squeeze this card into the list"
                        onClick={() => setOpenMedicine(null)}
                      >
                        <FaCheckCircle size={12} /> Done
                      </button>
                      <button
                        type="button"
                        className={`${styles.iconBtn} ${styles.iconBtnDanger}`}
                        title="Remove this medicine"
                        onClick={() => handleDeleteMedicineForm(openMedicine)}
                      >
                        <MdDelete />
                      </button>
                    </div>
                    <MedicineForm
                      initialValues={medicineForms[openMedicine]}
                      autoFocus={!medicineForms[openMedicine]?.medicineName}
                      onChange={(formValues) =>
                        handleMedicineFormChange(formValues, openMedicine)
                      }
                    />
                  </div>
                ) : (
                  <button
                    type="button"
                    className={styles.addSlot}
                    onClick={addMedicineForm}
                  >
                    <FaPlus /> Add another medicine
                  </button>
                )}

                {/* Squeezed list - every other medicine, in printed order. */}
                <div className={styles.medicineList}>
                  {medicineForms.map((form, index) => {
                    if (index === openMedicine) return null;
                    const chips = summarizeMedicine(form);
                    const named = Boolean(form?.medicineName?.trim());
                    return (
                      <div
                        className={styles.medicineSummary}
                        key={`summary-${formResetKey}-${index}`}
                      >
                        <span className={styles.summaryIndex}>{index + 1}</span>
                        <span className={styles.summaryName}>
                          {named ? (
                            form.medicineName.trim()
                          ) : (
                            <em className={styles.summaryMissing}>
                              Untitled - needs a name
                            </em>
                          )}
                        </span>
                        <span className={styles.summaryChips}>
                          {chips.length ? (
                            chips.map((chip, chipIndex) => (
                              <span
                                className={styles.summaryChip}
                                key={`${index}-${chipIndex}`}
                              >
                                {chip}
                              </span>
                            ))
                          ) : (
                            <span className={styles.summaryMissing}>
                              Nothing filled in yet
                            </span>
                          )}
                        </span>
                        <span className={styles.summaryActions}>
                          <button
                            type="button"
                            className={styles.summaryBtn}
                            title="Edit this medicine"
                            onClick={() => setOpenMedicine(index)}
                          >
                            <BiSolidPencil />
                          </button>
                          <button
                            type="button"
                            className={`${styles.summaryBtn} ${styles.summaryBtnDanger}`}
                            title="Remove this medicine"
                            onClick={() => handleDeleteMedicineForm(index)}
                          >
                            <MdDelete />
                          </button>
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </section>
        {/* ── 4. Diagnosis & advice ── */}
        <section id="diagnosis-section" className={styles.card}>
          <div className={styles.cardHeader}>
            <span className={styles.cardIndex}>4</span>
            <div>
              <h2 className={styles.cardTitle}>
                <FaStethoscope /> Diagnosis &amp; advice
              </h2>
              <p className={styles.cardHint}>
                One advice per line. Use B / U or insert a table in either box -
                both print on the sheet exactly as they look here.
              </p>
            </div>
          </div>
          <div className={styles.cardBody}>
            <div className={styles.labelRow}>
              {/* Not a <label>: the advice field is a contentEditable div, which a
                  label can't be tied to. */}
              <span className={styles.label}>{ADVICES}</span>
              <span
                className={`${styles.counter} ${
                  (updatedFormDetails.advices || "").length >= ADVICES_MAX
                    ? styles.counterLimit
                    : ""
                }`}
              >
                {(updatedFormDetails.advices || "").length}/{ADVICES_MAX}
              </span>
            </div>
            <RichTextEditor
              id="advices"
              value={updatedFormDetails.advicesHtml || ""}
              onChange={handleAdviceChange}
              maxLength={ADVICES_MAX}
              placeholder={"Take complete rest\nPlenty of fluids\nReview after 5 days"}
            />
            <PresetChips
              groups={ADVICE_PRESET_GROUPS}
              onPick={insertAdvicePreset}
              isActive={(preset) =>
                adviceHasPreset(updatedFormDetails.advices, preset)
              }
            />
            <div style={{ marginTop: "14px" }}>
              <div className={styles.labelRow}>
                {/* contentEditable, so a <label> can't point at it (same as above). */}
                <span className={styles.label}>{NOTES}</span>
                <span className={styles.counter}>
                  {(updatedFormDetails.notes || "").length}/200
                </span>
              </div>
              <RichTextEditor
                id="notes"
                value={updatedFormDetails.notesHtml || ""}
                onChange={handleNotesChange}
                maxLength={200}
                placeholder="Anything else to remember (optional)"
              />
            </div>
          </div>
        </section>
        {/* ── 5. Test advices ── */}
        <section id="tests-section" className={styles.card}>
          <div className={styles.cardHeader}>
            <span className={styles.cardIndex}>5</span>
            <div>
              <h2 className={styles.cardTitle}>
                <FaVial /> Test advices
              </h2>
              <p className={styles.cardHint}>
                Search the lab test list, press Enter or pick from the list.
              </p>
            </div>
            <span
              className={`${styles.cardBadge} ${
                updatedFormDetails.testAdvices.length
                  ? styles.cardBadgeOk
                  : ""
              }`}
            >
              {updatedFormDetails.testAdvices.length} added
            </span>
          </div>
          <div className={styles.cardBody}>
            <label className={styles.label} htmlFor="testAdvicesInput">
              Test / investigation
            </label>
            <div ref={testAdviceContainerRef} className={styles.autocomplete}>
              <input
                id="testAdvicesInput"
                name="testAdvicesInput"
                type="text"
                className={styles.input}
                placeholder="e.g. CBC, HbA1c, X-ray chest"
                value={testAdviceSearchTerm}
                onChange={handleTestAdviceInputChange}
                onKeyDown={handleInputKeyDown}
                onBlur={handleTestAdviceBlur}
                onFocus={handleTestAdviceFocus}
                autoComplete="off"
              />
              {showTestAdviceDropdown && testAdviceSuggestions.length > 0 && (
                <div style={testAdviceDropdownStyle}>
                  {testAdviceSuggestions.map((advice) => (
                    <div
                      key={advice}
                      className={styles.dropdownItem}
                      onClick={() => handleTestAdviceSuggestionClick(advice)}
                    >
                      {advice}
                    </div>
                  ))}
                </div>
              )}
              {showTestAdviceDropdown &&
                testAdviceSearchTerm &&
                testAdviceSuggestions.length === 0 && (
                  <div
                    style={{ ...testAdviceDropdownStyle, maxHeight: "auto" }}
                  >
                    <div
                      className={styles.dropdownEmpty}
                      style={{ display: "flex", alignItems: "center", gap: "10px" }}
                    >
                      <span style={{ flex: 1 }}>No matching tests</span>
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() => {
                          setUpdatedFormDetails((prevDetails) => ({
                            ...prevDetails,
                            testAdvices: [
                              ...prevDetails.testAdvices,
                              testAdviceSearchTerm,
                            ],
                          }));
                          setTestAdviceSearchTerm("");
                          setShowTestAdviceDropdown(false);
                        }}
                      >
                        Add anyway
                      </Button>
                    </div>
                  </div>
                )}
            </div>
            {updatedFormDetails.testAdvices.length === 0 ? (
              <small className={styles.helper}>
                No tests advised yet - leave empty if none are needed.
              </small>
            ) : (
              <div className={styles.tagList}>
                {updatedFormDetails.testAdvices.map((advice, index) => (
                  <span className={styles.tag} key={`${advice}-${index}`}>
                    {advice}
                    <button
                      type="button"
                      className={styles.tagRemove}
                      title={`Remove ${advice}`}
                      onClick={() => handleRemoveAdvice(index)}
                    >
                      <IoIosClose />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>
      </fieldset>
      {/* ── Sticky action bar ── */}
      <div className={styles.actionBar}>
        <div className={styles.checklist}>
          <span className={styles.checklistTitle}>
            {pendingItems.length === 0
              ? "All set - ready to create the prescription"
              : `${pendingItems.length} item${
                  pendingItems.length > 1 ? "s" : ""
                } still missing`}
          </span>
          <div className={styles.checklistItems}>
            {requiredItems.map((item) => (
              <button
                key={item.key}
                type="button"
                className={`${styles.checkBtn} ${
                  item.done ? styles.checkItemDone : styles.checkItem
                }`}
                onClick={() => scrollToSection(item.section)}
              >
                {item.done ? "✓" : "○"} {item.label}
              </button>
            ))}
          </div>
        </div>
        <div className={styles.actionButtons}>
          {locked ? (
            <>
              {savedPdfUrl && (
                <a
                  className={styles.ghostBtn}
                  href={savedPdfUrl}
                  target="_blank"
                  rel="noreferrer"
                >
                  View sent copy
                </a>
              )}
              <button
                type="button"
                className={styles.primaryBtn}
                onClick={() => setPreviewVisible(true)}
              >
                <FaRedoAlt /> Send again
              </button>
            </>
          ) : (
            <>
              <span className={styles.saveStateHint}>
                {saveState === "saving"
                  ? "Saving draft…"
                  : saveState === "error"
                    ? "Draft not saved"
                    : savedAt
                      ? `Draft saved ${savedAt.toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}`
                      : "Not saved yet"}
              </span>
              <button
                type="button"
                className={styles.ghostBtn}
                onClick={handleResetForm}
              >
                <FaRedoAlt /> Clear form
              </button>
              <button
                type="button"
                className={styles.ghostBtn}
                onClick={handleSaveDraft}
                disabled={saveState === "saving"}
              >
                <FaCheckCircle /> Save draft
              </button>
              <button
                type="button"
                className={styles.primaryBtn}
                onClick={handleCreatePrescription}
              >
                <FaCheckCircle /> Create prescription
              </button>
            </>
          )}
        </div>
        {formError && <div className={styles.formError}>{formError}</div>}
      </div>

      {showPasswordPopup && (
        <DoctorPasswordPopup
          onClose={() => setPasswordPopup(false)}
          onSubmit={doctorPasswordValidation}
        />
      )}

      {/* ── Preview modal ── */}
      {previewVisible && (
        <div className={styles.modalOverlay}>
          <div className={styles.modalContent}>
            <button
              type="button"
              className={styles.modalClose}
              onClick={togglePreview}
              aria-label="Close preview"
            >
              &times;
            </button>
            <h2 className={styles.modalTitle}>Prescription preview</h2>
            <DocPrescriptionGeneratePdf
              data={{ ...updatedFormDetails, prescriptionId }}
              onSigned={handleRecordSigned}
              onSent={handleRecordSent}
              chargeNotice={
                showManualChargeNotice
                  ? { amount: manualCharge?.amount || 30 }
                  : null
              }
            />
          </div>
        </div>
      )}
    </div>
  );
};

export default PrescriptionComp;
