import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/router";
import { BiFirstAid, BiPlusMedical, BiRightArrowAlt, BiSearch, BiX } from "react-icons/bi";
import styles from "./SymptomSearch.module.css";
import { useDoctors } from "../../customUtils/useDoctors";
import { useGlobalData } from "../../customUtils/useGlobalData";
import { useLanguage } from "../../i18n/LanguageContext";
import { fmt } from "../../i18n/format";
import {
  buildFindDoctorIndex,
  findDoctorResultsPath,
  flattenSuggestions,
  matchFindDoctorGroups,
  resolveFindDoctorQuery,
} from "../../customUtils/findDoctorIndex";

// One keystroke should not re-run the matcher over ~150 phrases and the roster;
// 250ms is short enough to feel instant while typing pauses.
const DEBOUNCE_MS = 250;
const MIN_QUERY_LENGTH = 2;

/** The speciality the "not finding it?" bar points at. */
const GP_PATH = `/find-doctor?speciality=${encodeURIComponent("General Physician")}`;
const ALL_SPECIALITIES_PATH = "/all-departments";
const ALL_DOCTORS_PATH = "/all-doctors";

/** Doctor thumbnail with the initial-only fallback the cards use. */
const DoctorAvatar = ({ src, name }) => {
  const [failed, setFailed] = useState(false);
  const initial = String(name || "?").trim().charAt(0).toUpperCase();

  if (!src || failed) {
    return <span className={styles.avatarFallback}>{initial}</span>;
  }

  return (
    <span className={styles.avatar}>
      {/* 28px is below Next/Image's useful range and the URL is a remote
          Firebase object, so a plain <img> keeps next.config.js untouched. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt="" loading="lazy" onError={() => setFailed(true)} />
    </span>
  );
};

/**
 * Symptom-first search box with a grouped autosuggest panel.
 *
 * Typing shows the matching full symptoms ("Fever cough"), the specialities they
 * belong to and the doctors who treat them - the pattern patients already know
 * from the big tele-consult listings. Everything it can offer already has a page:
 * the rows link through `findDoctorResultsPath`, so a symptom opens the results
 * page with `?q=`, a speciality opens it with `?speciality=`, and a doctor opens
 * the booking form for that doctor.
 *
 * Fully controlled (`value` + `onChange`); the dropdown state is local. Suggestion
 * matching is the shared engine in `src/customUtils/findDoctorIndex.js`, so this
 * box can never disagree with the homepage block or the results page.
 */
const SymptomSearch = ({
  value = "",
  onChange,
  placeholder,
  label,
  inputId,
  viewAllDoctors = true,
}) => {
  const router = useRouter();
  const { t } = useLanguage();
  const { doctors } = useDoctors();
  const { specialityNames } = useGlobalData();

  const reactId = useId();
  const rootRef = useRef(null);
  const inputRef = useRef(null);
  const [debounced, setDebounced] = useState(value);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);

  const text = String(value ?? "");
  const idPrefix = `ss${String(reactId).replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const resolvedInputId = inputId || `${idPrefix}-input`;
  const listboxId = `${idPrefix}-listbox`;
  const optionId = (position) => `${idPrefix}-option-${position}`;

  const index = useMemo(
    () => buildFindDoctorIndex({ doctors, specialityNames }),
    [doctors, specialityNames]
  );

  // Debounced copy of the box, so the panel only follows a pause in typing.
  useEffect(() => {
    if (!text.trim()) {
      setDebounced("");
      return undefined;
    }
    const timer = setTimeout(() => setDebounced(text), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [text]);

  const groups = useMemo(
    () => matchFindDoctorGroups(debounced, index),
    [debounced, index]
  );
  const rows = useMemo(() => flattenSuggestions(groups), [groups]);

  const typed = debounced.trim();
  const showPanel = open && typed.length >= MIN_QUERY_LENGTH;

  // A new result set always starts unhighlighted, so Enter submits what is typed
  // instead of a row the visitor never looked at.
  useEffect(() => {
    setActiveIndex(-1);
  }, [debounced]);

  // Keep the highlighted row visible while arrowing through a long list.
  useEffect(() => {
    if (activeIndex < 0) return;
    const node = document.getElementById(optionId(activeIndex));
    if (node) node.scrollIntoView({ block: "nearest" });
    // `optionId` derives from `reactId`, which never changes for this instance.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeIndex]);

  // Outside click closes; a blur listener would also fire when clicking a row.
  useEffect(() => {
    if (!open) return undefined;
    const handlePointerDown = (event) => {
      if (!rootRef.current?.contains(event.target)) {
        setOpen(false);
        setActiveIndex(-1);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("touchstart", handlePointerDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("touchstart", handlePointerDown);
    };
  }, [open]);

  const close = () => {
    setOpen(false);
    setActiveIndex(-1);
  };

  /** A row was chosen: navigate exactly where the row's own page expects. */
  const openRow = (row) => {
    close();
    router.push(findDoctorResultsPath(row, typed));
  };

  /** Enter / the mobile "go" key: the highlighted row, else the best resolution. */
  const submitText = () => {
    const term = text.trim();
    if (!term) {
      inputRef.current?.focus();
      return;
    }
    close();
    const row = resolveFindDoctorQuery(term, index);
    router.push(
      row
        ? findDoctorResultsPath(row, term)
        : `/find-doctor?q=${encodeURIComponent(term)}`
    );
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    if (showPanel && activeIndex >= 0 && rows[activeIndex]) {
      openRow(rows[activeIndex]);
      return;
    }
    submitText();
  };

  const handleKeyDown = (event) => {
    if (event.key === "Escape") {
      if (!showPanel) return;
      event.preventDefault();
      close();
      return;
    }

    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (!rows.length) return;
      event.preventDefault();
      setOpen(true);
      setActiveIndex((current) => {
        if (current < 0) {
          return event.key === "ArrowDown" ? 0 : rows.length - 1;
        }
        const next = current + (event.key === "ArrowDown" ? 1 : -1);
        if (next < 0) return rows.length - 1;
        if (next >= rows.length) return 0;
        return next;
      });
      return;
    }

    if (event.key === "Home" || event.key === "End") {
      if (!showPanel || !rows.length) return;
      event.preventDefault();
      setActiveIndex(event.key === "Home" ? 0 : rows.length - 1);
    }
  };

  const handleChange = (event) => {
    onChange?.(event.target.value);
    setOpen(true);
  };

  const handleClear = () => {
    onChange?.("");
    close();
    inputRef.current?.focus();
  };

  /** What a row says under its label. */
  const rowMeta = (row) => {
    if (row.kind === "symptom") {
      return row.speciality || t("findDoctor.kind.symptom", "Symptom");
    }
    if (row.kind === "doctor") {
      return [
        row.speciality,
        row.experienceYears
          ? fmt(t("findDoctor.suggestion.experience", "{n}+ yrs exp."), {
              n: row.experienceYears,
            })
          : "",
      ]
        .filter(Boolean)
        .join(" · ");
    }
    return "";
  };

  const renderRow = (row) => {
    const position = rows.indexOf(row);
    const meta = rowMeta(row);
    const selected = position === activeIndex;

    return (
      <li
        key={`${row.kind}-${row.label}`}
        id={optionId(position)}
        role="option"
        aria-selected={selected}
        className={selected ? `${styles.row} ${styles.rowActive}` : styles.row}
        onMouseEnter={() => setActiveIndex(position)}
        // Keep the input focused: a blur would close the panel before the click.
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => openRow(row)}
      >
        {row.kind === "doctor" ? (
          <DoctorAvatar src={row.photo} name={row.label} />
        ) : (
          <span
            className={
              row.kind === "symptom" ? styles.iconSymptom : styles.iconSpeciality
            }
            aria-hidden="true"
          >
            {row.kind === "symptom" ? <BiPlusMedical /> : <BiFirstAid />}
          </span>
        )}

        <span className={styles.rowText}>
          <span
            className={
              row.kind === "symptom"
                ? `${styles.rowLabel} ${styles.rowLabelSymptom}`
                : styles.rowLabel
            }
          >
            {row.label}
          </span>
          {meta ? <span className={styles.rowMeta}>{meta}</span> : null}
        </span>

        <BiRightArrowAlt className={styles.rowArrow} aria-hidden="true" />
      </li>
    );
  };

  const renderGroup = (heading, items, viewAll) => {
    if (!items.length) return null;

    return (
      <li key={heading} role="presentation">
        <span className={styles.groupLabel}>{heading}</span>
        <ul className={styles.groupList} role="group" aria-label={heading}>
          {items.map(renderRow)}
          {viewAll ? (
            <li role="presentation">
              <Link href={viewAll.href} className={styles.viewAll} onClick={close}>
                {viewAll.label}
                <BiRightArrowAlt aria-hidden="true" />
              </Link>
            </li>
          ) : null}
        </ul>
      </li>
    );
  };

  const placeholderText = placeholder || t("findDoctor.placeholder");
  const labelText = label || placeholderText;

  return (
    <div className={styles.root} ref={rootRef}>
      <form
        className={styles.field}
        role="search"
        onSubmit={handleSubmit}
        autoComplete="off"
      >
        <BiSearch className={styles.fieldIcon} aria-hidden="true" />

        <label className="sr-only" htmlFor={resolvedInputId}>
          {labelText}
        </label>

        <input
          id={resolvedInputId}
          ref={inputRef}
          className={styles.input}
          type="text"
          role="combobox"
          aria-expanded={showPanel}
          aria-controls={listboxId}
          aria-autocomplete="list"
          aria-activedescendant={
            showPanel && activeIndex >= 0 ? optionId(activeIndex) : undefined
          }
          value={text}
          placeholder={placeholderText}
          onChange={handleChange}
          onFocus={() => setOpen(true)}
          onKeyDown={handleKeyDown}
        />

        {text ? (
          <button
            type="button"
            className={styles.clear}
            onClick={handleClear}
            aria-label={t("findDoctor.clear", "Clear search")}
            title={t("findDoctor.clear", "Clear search")}
          >
            <BiX aria-hidden="true" />
          </button>
        ) : null}
      </form>

      {showPanel ? (
        <div className={styles.panel}>
          <ul
            id={listboxId}
            className={styles.list}
            role="listbox"
            aria-label={t("findDoctor.suggestionLabel", "Suggestions")}
          >
            {rows.length ? (
              <>
                {renderGroup(
                  t("findDoctor.group.symptoms", "Symptoms"),
                  groups.symptoms
                )}
                {renderGroup(
                  t("findDoctor.group.specialities", "Specialities"),
                  groups.specialities,
                  {
                    href: ALL_SPECIALITIES_PATH,
                    label: t(
                      "findDoctor.viewAllSpecialities",
                      "View all specialities"
                    ),
                  }
                )}
                {renderGroup(
                  t("findDoctor.group.doctors", "Doctors"),
                  groups.doctors,
                  viewAllDoctors
                    ? {
                        href: ALL_DOCTORS_PATH,
                        label: t("findDoctor.viewAllDoctors", "View all doctors"),
                      }
                    : null
                )}
              </>
            ) : (
              <li className={styles.empty} role="presentation">
                {fmt(
                  t(
                    "findDoctor.group.empty",
                    "No match for “{query}”. Our General Physicians can help."
                  ),
                  { query: typed }
                )}
              </li>
            )}
          </ul>

          <div className={styles.gpBar}>
            <span className={styles.gpText}>
              {t(
                "findDoctor.gpBar.text",
                "Not finding what you're looking for? Our General Physicians can help."
              )}
            </span>
            <Link href={GP_PATH} className={styles.gpBtn} onClick={close}>
              {t("findDoctor.gpBar.cta", "Book GP")}
            </Link>
          </div>
        </div>
      ) : null}
    </div>
  );
};

export default SymptomSearch;

