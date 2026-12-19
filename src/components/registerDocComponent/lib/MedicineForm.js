import { useState, useRef, useCallback, useEffect } from "react";
import { Row, Col } from "react-bootstrap";
import { api } from "../../../constant";
import FrequencyTimeSelector from "./FrequencyTimeSelector";

/* ── Shared compact input/select styles ── */
const inputStyle = {
  padding: "6px 8px",
  borderRadius: "5px",
  border: "1px solid #ccc",
  width: "100%",
  fontSize: "13px",
};

const labelStyle = {
  fontWeight: 600,
  fontSize: "12px",
  marginBottom: "2px",
  display: "block",
  color: "#333",
};

// Everything a prescription row can be measured in. The values are stored
// verbatim and printed as `dosage unit` on the sheet, so they double as the
// labels. The nine that existed before are all still here unchanged, so a saved
// row whose unit is one of those keeps matching its option.
const MEDICINE_UNIT_GROUPS = [
  { label: "Oral - solids", units: ["TABLET", "CAPSULE", "UNIT"] },
  {
    label: "Oral - liquids",
    units: [
      "SYRUP",
      "SUSPENSION",
      "SOLUTION",
      "ML",
      "TEA SPOON",
      "TABLE SPOON",
      "DROPS",
      "DROP",
    ],
  },
  {
    label: "On the skin",
    units: ["APPLICATION", "CREAM", "OINTMENT", "LOTION", "GEL", "POWDER"],
  },
  {
    label: "Inhaled / sprayed",
    units: ["PUFF", "INHALER", "SPRAY", "NASAL DROPS"],
  },
  { label: "Eye / ear", units: ["EYE DROPS", "EAR DROPS"] },
  { label: "Others", units: ["INJECTION", "SUPPOSITORY", "PACKET", "SACHET"] },
];

const MEDICINE_UNITS = MEDICINE_UNIT_GROUPS.flatMap((group) => group.units);

// The medicine catalogue keeps the drug form in `type` (Tablet, Capsule, Syrup,
// Suspension, Solution, Drops, Cream, Ointment, Lotion, Gel, Powder - plus an
// `allopathy` value that means nothing here). Picking a medicine fills the unit
// in, so the doctor never has to answer the same question twice.
const UNIT_BY_MEDICINE_TYPE = {
  tablet: "TABLET",
  capsule: "CAPSULE",
  syrup: "SYRUP",
  suspension: "SUSPENSION",
  solution: "SOLUTION",
  drops: "DROPS",
  cream: "CREAM",
  ointment: "OINTMENT",
  lotion: "LOTION",
  gel: "GEL",
  powder: "POWDER",
};

const suggestedUnitForMedicine = (medicine) =>
  UNIT_BY_MEDICINE_TYPE[String(medicine?.type || "").trim().toLowerCase()] || "";

const genericNameForMedicine = (medicine) => {
  const salt = String(medicine?.salt || "").trim();
  if (salt) return salt;
  return String(medicine?.short_composition1 || "").trim();
};

// Server side cap for the autocomplete payload. Without it a one-letter search
// matched the whole catalogue (~6 MB) and the aborted request surfaced here as
// "Failed to fetch medicines".
const MEDICINE_LOOKUP_LIMIT = 50;

const MedicineForm = ({ onChange, initialValues, autoFocus }) => {
  const [medicineName, setMedicineName] = useState(
    initialValues?.medicineName || "",
  );
  const [medicineGeneric, setMedicineGeneric] = useState(
    initialValues?.medicineGeneric || "",
  );
  const [unit, setUnit] = useState(initialValues?.unit || "");
  const [dosage, setDosage] = useState(initialValues?.dosage || "");
  const daysRef = useRef(initialValues?.days || "");
  const [frequency, setFrequency] = useState(initialValues?.frequency || "");
  const [noOfTimes, setNoOfTimes] = useState(initialValues?.noOfTimes || "");
  // `time` is stored as one comma separated string (see the `time` field on
  // every medicine row) but edited as chips.
  const [selectedTimes, setSelectedTimes] = useState(
    String(initialValues?.time || "")
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean),
  );
  const [medicationSchedule, setMedicationSchedule] = useState(
    initialValues?.medicationSchedule || "As Required",
  );
  const [loading, setLoading] = useState(false);
  const [medicinesInfo, setMedicinesInfo] = useState([]);
  const [error, setError] = useState(null);
  const [showDropdown, setShowDropdown] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(-1);
  const [isMedicineIncluded, setMedicineIncluded] = useState("");
  const debounceRef = useRef(null);
  const searchAbortRef = useRef(null);
  const searchRequestIdRef = useRef(0);

  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
      if (searchAbortRef.current) searchAbortRef.current.abort();
    };
  }, []);

  // Autocomplete lookup. Each keystroke aborts the request still in flight and
  // stale responses are discarded, so a slow earlier lookup (or an abort) can
  // never overwrite the newest results nor be reported as a failed fetch.
  const handleMedicineSearch = useCallback(async (searchTerm) => {
    const term = searchTerm.trim();

    if (searchAbortRef.current) searchAbortRef.current.abort();
    searchRequestIdRef.current += 1;
    const requestId = searchRequestIdRef.current;

    if (!term) {
      setMedicinesInfo([]);
      setShowDropdown(false);
      setError(null);
      setLoading(false);
      return;
    }

    const controller =
      typeof AbortController !== "undefined" ? new AbortController() : null;
    searchAbortRef.current = controller;

    setLoading(true);
    setError(null);
    try {
      const response = await fetch(
        `${api.medicineInfoApiCall}${encodeURIComponent(term)}&limit=${MEDICINE_LOOKUP_LIMIT}`,
        controller ? { signal: controller.signal } : undefined,
      );
      if (!response.ok) {
        throw new Error(`Medicine lookup failed (${response.status})`);
      }
      const data = await response.json();
      if (searchRequestIdRef.current !== requestId) return;
      setMedicinesInfo(data?.medicines || []);
      setShowDropdown(true);
      setSelectedIndex(-1);
    } catch (err) {
      if (
        err.name === "AbortError" ||
        searchRequestIdRef.current !== requestId
      ) {
        return;
      }
      console.error("Error fetching medicine:", err);
      setError("Failed to fetch medicines. Check your connection and retry.");
      setMedicinesInfo([]);
      setShowDropdown(false);
    } finally {
      if (searchRequestIdRef.current === requestId) setLoading(false);
    }
  }, []);

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    let changed = {};

    switch (name) {
      case "medicineName":
        setMedicineName(value);
        if (debounceRef.current) clearTimeout(debounceRef.current);
        debounceRef.current = setTimeout(
          () => handleMedicineSearch(value),
          300,
        );
        changed = { medicineName: value };
        break;
      case "unit":
        // "Select unit" is a placeholder, not a unit: storing it would print
        // "5 select" on the sheet (it used to do exactly that).
        setUnit(value === "select" ? "" : value);
        changed = { unit: value === "select" ? "" : value };
        break;
      case "dosage":
        setDosage(value);
        changed = { dosage: value };
        break;
      case "days":
        daysRef.current = value;
        changed = { days: value };
        break;
      case "medicationSchedule":
        setMedicationSchedule(value);
        changed = { medicationSchedule: value };
        break;
      case "noOfTimes":
        setNoOfTimes(value);
        changed = { noOfTimes: value };
        break;
      default:
        break;
    }

    // Emit the just-typed value explicitly - React state only updates on the
    // next render, so reading it back here would report the previous keystroke.
    onChange({
      medicineName,
      medicineGeneric,
      unit,
      dosage,
      days: daysRef.current,
      frequency,
      noOfTimes,
      time: selectedTimes.join(", "),
      medicationSchedule,
      ...changed,
    });
  };

  const handleMedicineSelect = (medicine) => {
    const genericName = genericNameForMedicine(medicine);
    setMedicineName(medicine.name);
    setMedicineGeneric(genericName);
    setShowDropdown(false);
    setMedicinesInfo([]);

    // Fill the unit from the catalogue's drug form - but never over a unit the
    // doctor already picked.
    const suggestedUnit = unit ? "" : suggestedUnitForMedicine(medicine);
    if (suggestedUnit) setUnit(suggestedUnit);

    // Pass the picked medicine explicitly, the state setters above only apply
    // on the next render.
    emitEvent({
      medicineName: medicine.name,
      medicineGeneric: genericName,
      ...(suggestedUnit ? { unit: suggestedUnit } : {}),
    });
  };

  const emitEvent = (overrides = {}) => {
    onChange({
      medicineName,
      medicineGeneric,
      unit,
      dosage,
      days: daysRef.current,
      frequency,
      noOfTimes,
      time: selectedTimes.join(", "),
      medicationSchedule,
      isMedicineIncluded,
      ...overrides,
    });
  };

  const handleKeyDown = (e) => {
    if (!showDropdown || medicinesInfo.length === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedIndex((prev) =>
        prev < medicinesInfo.length - 1 ? prev + 1 : 0,
      );
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedIndex((prev) =>
        prev > 0 ? prev - 1 : medicinesInfo.length - 1,
      );
    } else if (e.key === "Enter" && selectedIndex >= 0) {
      e.preventDefault();
      handleMedicineSelect(medicinesInfo[selectedIndex]);
    } else if (e.key === "Escape") {
      setShowDropdown(false);
    }
  };

  // A stored unit that is not in the list below - written before the list grew,
  // or typed by hand - is shown as its own option instead of a blank select.
  const legacyUnit =
    unit && unit !== "select" && !MEDICINE_UNITS.includes(unit) ? unit : "";

  return (
    <div style={{ marginBottom: "12px" }}>
      <div style={{ display: "grid", gap: "6px" }}>
        {/* ── Row 1: Medicine name (primary) + Unit ── */}
        <Row>
          <Col xs={12} md={4} className="order-md-2">
            <label style={labelStyle}>
              UNIT:
              <select
                name="unit"
                style={inputStyle}
                onChange={handleInputChange}
                value={unit || "select"}
              >
                <option value="select">Select unit</option>
                {/* A unit saved before this list grew (or typed by hand) gets
                    its own option - without it the select renders blank and the
                    stored value looks lost. */}
                {legacyUnit && <option value={legacyUnit}>{legacyUnit}</option>}
                {MEDICINE_UNIT_GROUPS.map((group) => (
                  <optgroup key={group.label} label={group.label}>
                    {group.units.map((option) => (
                      <option key={option} value={option}>
                        {option}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </label>
          </Col>
          <Col xs={12} md={8} className="order-md-1">
            <label style={labelStyle}>
              MEDICINE NAME:
              <div style={{ position: "relative" }}>
                <input
                  type="text"
                  name="medicineName"
                  value={medicineName}
                  style={inputStyle}
                  onChange={handleInputChange}
                  onKeyDown={handleKeyDown}
                  placeholder="Search or type a medicine"
                  autoComplete="off"
                  autoFocus={Boolean(autoFocus)}
                />
                {loading && (
                  <small
                    style={{ position: "absolute", right: "8px", top: "8px" }}
                  >
                    Searching…
                  </small>
                )}
                {showDropdown && medicinesInfo.length > 0 && (
                  <div
                    style={{
                      position: "absolute",
                      top: "100%",
                      left: 0,
                      width: "100%",
                      maxHeight: "180px",
                      overflowY: "auto",
                      backgroundColor: "white",
                      border: "1px solid #ccc",
                      borderRadius: "5px",
                      zIndex: 10,
                    }}
                  >
                    {medicinesInfo.slice(0, 50).map((medicine, index) => (
                      <div
                        key={medicine._id}
                        style={{
                          padding: "6px 8px",
                          cursor: "pointer",
                          backgroundColor:
                            index === selectedIndex ? "#e0e0e0" : "white",
                        }}
                        onClick={() => handleMedicineSelect(medicine)}
                        onMouseEnter={() => setSelectedIndex(index)}
                      >
                        <strong>{medicine.name}</strong>
                        <br />
                        <small>{genericNameForMedicine(medicine)}</small>
                      </div>
                    ))}
                  </div>
                )}
                {showDropdown &&
                  medicinesInfo.length === 0 &&
                  !loading &&
                  medicineName && (
                    <div
                      style={{
                        position: "absolute",
                        top: "100%",
                        left: 0,
                        width: "100%",
                        padding: "6px 8px",
                        backgroundColor: "white",
                        border: "1px solid #ccc",
                        borderRadius: "5px",
                        zIndex: 10,
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                      }}
                    >
                      <span style={{ fontStyle: "italic", color: "#777", fontSize: "13px" }}>
                        No medicines found
                      </span>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => {
                          setShowDropdown(false);
                          setMedicinesInfo([]);
                          // Manual medicine: keep the typed name with the rest of
                          // the fields. (The previous handler referenced an
                          // undefined `time` variable and threw on click.)
                          emitEvent({
                            medicineName,
                            medicineGeneric: "",
                            time: selectedTimes.join(", "),
                          });
                        }}
                      >
                        Add &quot;{medicineName}&quot; anyway
                      </button>
                    </div>
                  )}
              </div>
            </label>
            {medicineGeneric && (
              <small style={{ display: "block", color: "#555", marginTop: "2px", fontSize: "11px" }}>
                Generic: <em>{medicineGeneric}</em>
              </small>
            )}
            {error && <div className="text-danger small" style={{ fontSize: "11px" }}>{error}</div>}
          </Col>
        </Row>

        {/* ── Row 2: Dosage + Days (combined on one row) ── */}
        <Row>
          <Col xs={12} md={6}>
            <label style={labelStyle}>
              Dosage:
              <input
                type="text"
                name="dosage"
                style={inputStyle}
                placeholder="e.g. 500 mg"
                onChange={handleInputChange}
                value={dosage}
              />
            </label>
          </Col>
          <Col xs={12} md={6}>
            <label style={labelStyle}>
              Days:
              <input
                type="text"
                name="days"
                style={inputStyle}
                placeholder="e.g. 5"
                defaultValue={daysRef.current}
                onChange={handleInputChange}
              />
            </label>
          </Col>
        </Row>

        {/* ── Row 3: FrequencyTimeSelector + No of times ── */}
        <Row>
          <Col xs={12} md={8}>
            <FrequencyTimeSelector
              initialFrequency={frequency}
              initialTimes={selectedTimes}
              onFrequencyChange={(freq) => {
                setFrequency(freq);
                onChange({
                  medicineName,
                  medicineGeneric,
                  unit,
                  dosage,
                  days: daysRef.current,
                  frequency: freq,
                  noOfTimes,
                  time: selectedTimes.join(", "),
                  medicationSchedule,
                });
              }}
              onTimesChange={(times) => {
                setSelectedTimes(times);
                onChange({
                  medicineName,
                  medicineGeneric,
                  unit,
                  dosage,
                  days: daysRef.current,
                  frequency,
                  noOfTimes,
                  time: times.join(", "),
                  medicationSchedule,
                });
              }}
            />
          </Col>
          <Col xs={12} md={4}>
            <label style={labelStyle}>
              No of times:
              <input
                name="noOfTimes"
                style={inputStyle}
                placeholder="e.g. 2"
                onChange={handleInputChange}
                value={noOfTimes}
              />
            </label>
          </Col>
        </Row>

        {/* ── Row 4: Medication Schedule ── */}
        <label style={labelStyle}>
          Medication Schedule:
          <select
            name="medicationSchedule"
            style={inputStyle}
            onChange={handleInputChange}
            value={medicationSchedule}
          >
            <option value="select">Select Medication Schedule</option>
            <option value="As Required">As Required</option>
            <option value="BEFORE MEAL">BEFORE MEAL</option>
            <option value="AFTER MEAL">AFTER MEAL</option>
            <option value="SOS">SOS</option>
          </select>
        </label>
      </div>
    </div>
  );
};

export default MedicineForm;
