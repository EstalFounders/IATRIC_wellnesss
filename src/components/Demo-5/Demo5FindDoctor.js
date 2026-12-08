import React, { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/router";
import Dialog from "@mui/material/Dialog";
import DialogTitle from "@mui/material/DialogTitle";
import DialogContent from "@mui/material/DialogContent";
import IconButton from "@mui/material/IconButton";
import CloseIcon from "@mui/icons-material/Close";
import { BiSearch, BiRightArrowAlt, BiLogoWhatsapp } from "react-icons/bi";
import { useLanguage } from "../../i18n/LanguageContext";
import { contact_no } from "../../constant";
import { useDoctors } from "../../customUtils/useDoctors";
import { useGlobalData } from "../../customUtils/useGlobalData";
import { careMatchGroups, popularSearches } from "../../../data/careMatch";
import {
  buildFindDoctorIndex,
  findDoctorResultsPath,
  matchFindDoctorQuery,
  resolveFindDoctorQuery,
  resolveSpeciality,
  symptomSpeciality,
} from "../../customUtils/findDoctorIndex";
import { dial, openSupportWhatsAppWeb } from "../../helper";

/**
 * "Find the right doctor for your symptoms" - the search block inside the
 * homepage's white card (`Demo5WelcomeCard`) that sits between the hero photo
 * and "OUR HEALTHPATH EXPERTS".
 *
 * One input answers three questions (symptom, speciality, doctor name) and every
 * answer lands on the booking page with the field already preselected, because
 * `AppointmentPage` already honours `?speciality=`, `?doctorId=` and
 * `#appointment-form`. The matching itself lives in
 * `src/customUtils/findDoctorIndex.js` (pure, testable); this file is UI,
 * keyboard handling and the CareMatch dialog.
 *
 * Everything is resolved against the live panel data - `useGlobalData()` for the
 * speciality list, `useDoctors()` for the roster - so a rename in the admin panel
 * flows through the chips, the suggestions and the dialog without a code change.
 *
 * The card is deliberately NOT wrapped in `AnimatedSection` on the page: that
 * wrapper sets a `transform`, which makes it a stacking context, and the
 * suggestion dropdown would then paint *under* "OUR HEALTHPATH EXPERTS".
 */
const Demo5FindDoctor = () => {
  const router = useRouter();
  const { t } = useLanguage();
  const { doctors } = useDoctors();
  const { specialityNames } = useGlobalData();

  const [query, setQuery] = useState("");
  const [isFocused, setIsFocused] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [careMatchOpen, setCareMatchOpen] = useState(false);
  const inputRef = useRef(null);

  const index = useMemo(
    () => buildFindDoctorIndex({ doctors, specialityNames }),
    [doctors, specialityNames]
  );

  const suggestions = useMemo(
    () => matchFindDoctorQuery(query, index),
    [query, index]
  );

  const showSuggestions = isFocused && suggestions.length > 0;

  // The highlight always restarts at the first row of a new query.
  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  /**
   * Navigate for a row. A named doctor books directly; a symptom / speciality
   * opens the results page (`/find-doctor`) where the visitor sees the doctors
   * who can treat them before booking. `term` is the typed text, or a chip's
   * symptom phrase.
   */
  const go = (row, term = query) => {
    if (!row) return;
    setQuery("");
    setIsFocused(false);
    router.push(findDoctorResultsPath(row, term));
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    // Empty box: just put the caret in it, no "no match" message for typing nothing.
    if (!query.trim()) {
      inputRef.current?.focus();
      return;
    }
    // A highlighted row wins over re-matching: the patient saw exactly what
    // Enter will open.
    const row = suggestions[activeIndex] || resolveFindDoctorQuery(query, index);
    if (row) {
      go(row);
      return;
    }
    // Nothing resolved to a speciality - still send the typed complaint to the
    // results page. Its General Physician / Internal Medicine fallback (then the
    // full roster) guarantees the visitor sees doctors instead of a dead-end.
    go({ kind: "symptom", label: query.trim() }, query.trim());
  };

  const handleKeyDown = (event) => {
    if (event.key === "Escape") {
      setIsFocused(false);
      return;
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    if (!suggestions.length) return;

    event.preventDefault();
    setActiveIndex((current) => {
      const step = event.key === "ArrowDown" ? 1 : -1;
      return (current + step + suggestions.length) % suggestions.length;
    });
  };

  /** Chip / dialog row -> resolved symptom bucket (never a hard-coded name). */
  const symptomRow = (symptom) => ({
    kind: "symptom",
    label: symptom,
    speciality: resolveSpeciality(symptomSpeciality(symptom), index.specialities),
  });

  return (
    <div className="find-doctor">
      <div className="find-doctor-head">
        <h2 id="find-doctor-title" className="find-doctor-title">
          {t("findDoctor.title")}
        </h2>
        <p className="find-doctor-sub">
          {/* Copy no longer carries the speciality count, so no `{n}` var. */}
          {t("findDoctor.subtitle")}
        </p>
      </div>

      <form
        className="find-doctor-form"
        role="search"
        onSubmit={handleSubmit}
        autoComplete="off"
        noValidate
      >
        <div className="find-doctor-field">
          <BiSearch className="find-doctor-field-icon" aria-hidden="true" />
          <label className="sr-only" htmlFor="find-doctor-input">
            {t("findDoctor.searchLabel")}
          </label>
          <input
            id="find-doctor-input"
            ref={inputRef}
            className="find-doctor-input"
            type="text"
            value={query}
            placeholder={t("findDoctor.placeholder")}
            role="combobox"
            aria-expanded={showSuggestions}
            aria-controls="find-doctor-suggestions"
            aria-autocomplete="list"
            aria-activedescendant={
              showSuggestions ? `find-doctor-option-${activeIndex}` : undefined
            }
            onChange={(event) => setQuery(event.target.value)}
            onFocus={() => setIsFocused(true)}
            onBlur={() => setIsFocused(false)}
            onKeyDown={handleKeyDown}
          />
          <button type="submit" className="find-doctor-submit">
            {t("findDoctor.searchCta")}
          </button>
        </div>

        {/* `onMouseDown` keeps the input focused while the option is clicked, so
            the blur handler does not close the list before `onClick` runs. */}
        {showSuggestions && (
          <ul
            className="find-doctor-suggestions"
            id="find-doctor-suggestions"
            role="listbox"
            aria-label={t("findDoctor.searchLabel")}
          >
            {suggestions.map((row, position) => (
              <li key={`${row.kind}-${row.label}`} role="presentation">
                <button
                  type="button"
                  id={`find-doctor-option-${position}`}
                  role="option"
                  aria-selected={position === activeIndex}
                  className={`find-doctor-option${
                    position === activeIndex ? " is-active" : ""
                  }`}
                  onMouseDown={(event) => event.preventDefault()}
                  onMouseEnter={() => setActiveIndex(position)}
                  onClick={() => go(row)}
                >
                  <span className="find-doctor-option-label">{row.label}</span>
                  <span className="find-doctor-option-kind">
                    {row.kind === "symptom" && row.speciality
                      ? row.speciality
                      : t(`findDoctor.kind.${row.kind}`)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </form>

      <div className="find-doctor-chips">
        <span className="find-doctor-chips-label">
          {t("findDoctor.popularLabel")}
        </span>
        {popularSearches.map((search) => (
          <button
            key={search.key}
            type="button"
            className="find-doctor-chip"
            onClick={() => go(symptomRow(search.symptom), search.symptom)}
          >
            {t(`findDoctor.chip.${search.key}`)}
          </button>
        ))}
      </div>

      <div className="find-doctor-carematch">
        <div className="find-doctor-carematch-copy">
          <p className="find-doctor-carematch-title">
            {t("findDoctor.careMatch.prompt")}
          </p>
          <p className="find-doctor-carematch-body">
            {/* The number is injected from `constant.js`, never typed into the
                translation: `contact_no` is the same string the footer, contact
                pages and structured data publish. */}
            {t("findDoctor.careMatch.body", "", { phone: contact_no })}
          </p>
        </div>
        <button
          type="button"
          className="find-doctor-carematch-cta"
          onClick={() => setCareMatchOpen(true)}
        >
          {t("findDoctor.careMatch.cta")}
          <BiRightArrowAlt aria-hidden="true" />
        </button>
      </div>

      {/* CareMatch: the patient cannot name the speciality, so the dialog asks
          for the symptom area instead and books the matching department. Each row
          is resolved against the live speciality list at render time, which is the
          only value the booking dropdown accepts. */}
      <Dialog
        open={careMatchOpen}
        onClose={() => setCareMatchOpen(false)}
        fullWidth
        maxWidth="sm"
        PaperProps={{
          style: { borderRadius: "20px", boxShadow: "0 8px 24px rgba(0,0,0,0.15)" },
        }}
      >
        <DialogTitle
          className="bg-green-gradient text-white relative"
          style={{ position: "relative", paddingRight: "3rem" }}
        >
          <b>{t("findDoctor.careMatch.title")}</b>
          <IconButton
            aria-label={t("common.close")}
            onClick={() => setCareMatchOpen(false)}
            sx={{ position: "absolute", right: 8, top: 8, color: "white" }}
          >
            <CloseIcon />
          </IconButton>
        </DialogTitle>

        <DialogContent style={{ padding: "1.25rem 1.25rem 1rem" }}>
          <p className="find-doctor-cm-intro">{t("findDoctor.careMatch.intro")}</p>

          <div className="find-doctor-cm-rows">
            {careMatchGroups.map((group) => {
              const resolved = resolveSpeciality(
                group.speciality,
                index.specialities
              );

              return (
                <button
                  key={group.key}
                  type="button"
                  className="find-doctor-cm-row"
                  onClick={() => {
                    setCareMatchOpen(false);
                    go({ kind: "speciality", label: group.key, speciality: resolved });
                  }}
                >
                  <span className="find-doctor-cm-row-label">
                    {t(`findDoctor.careMatch.group.${group.key}`)}
                  </span>
                  <span className="find-doctor-cm-row-meta">
                    {resolved || t("findDoctor.seeAllDoctors")}
                  </span>
                  <BiRightArrowAlt aria-hidden="true" />
                </button>
              );
            })}
          </div>

          <div className="find-doctor-cm-foot">
            <button
              type="button"
              className="find-doctor-cm-action"
              onClick={() => {
                setCareMatchOpen(false);
                dial();
              }}
            >
              {t("findDoctor.careMatch.call")}
            </button>
            <button
              type="button"
              className="find-doctor-cm-action is-whatsapp"
              onClick={() => {
                setCareMatchOpen(false);
                openSupportWhatsAppWeb();
              }}
            >
              <BiLogoWhatsapp aria-hidden="true" />
              {t("findDoctor.careMatch.whatsapp")}
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default Demo5FindDoctor;
