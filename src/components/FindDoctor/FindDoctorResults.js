import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/router";
import { BiRightArrowAlt } from "react-icons/bi";
import DoctorCard from "../Common/DoctorCard";
import SymptomSearch from "./SymptomSearch";
import cardStyles from "../Common/css/ViewDoctorListComp.module.css";
import styles from "./FindDoctorResults.module.css";
import { useDoctors } from "../../customUtils/useDoctors";
import { useGlobalData } from "../../customUtils/useGlobalData";
import { useLanguage } from "../../i18n/LanguageContext";
import { popularSearches } from "../../../data/careMatch";
import {
  allDoctors,
  buildFindDoctorIndex,
  doctorsForSpeciality,
  fallbackDoctors,
  resolveFindDoctorQuery,
  resolveSpeciality,
  sortDoctorsByAvailability,
} from "../../customUtils/findDoctorIndex";

// Router query values are `string | string[]`; collapse either to one string.
const asText = (value) =>
  String(Array.isArray(value) ? value[0] : value ?? "").trim();

/**
 * `/find-doctor` - "Find the Right Doctor for Your Symptoms" results page.
 *
 * The homepage search (`Demo5FindDoctor`) sends symptoms here instead of jumping
 * straight to the booking form, so the visitor first sees the doctors who can
 * treat them and books from a card. Resolution reuses the pure engine in
 * `src/customUtils/findDoctorIndex.js`:
 *
 *   ?q=<symptom>       -> symptom -> speciality (careMatch) -> matching doctors
 *   ?q=<doctor name>   -> that one doctor
 *   ?speciality=<name> -> the doctors tagged with that speciality (CareMatch links)
 *
 * Each card's "Book Now" already routes to `/appointment?doctorId=`, and the
 * secondary CTA offers "any doctor in this speciality" via `?speciality=`.
 */
const FindDoctorResults = () => {
  const router = useRouter();
  const { t } = useLanguage();
  const { doctors, isLoading } = useDoctors();
  const { specialityNames } = useGlobalData();

  const [term, setTerm] = useState("");

  const isReady = router.isReady;
  const query = isReady ? asText(router.query.q) : "";
  const directSpeciality = isReady ? asText(router.query.speciality) : "";

  // Keep the refine box in step with the URL (also for back/forward navigation).
  useEffect(() => {
    setTerm(query);
  }, [query]);

  const index = useMemo(
    () => buildFindDoctorIndex({ doctors, specialityNames }),
    [doctors, specialityNames]
  );

  // Every doctor profile is here - active and inactive alike - so a speciality
  // never hides someone just because they are offline right now. The ordering
  // below and the card's Book button handle availability / disabled profiles.
  const roster = useMemo(() => allDoctors(doctors), [doctors]);

  // What did the visitor ask for? A `?speciality=` deep link wins; otherwise the
  // free-text query resolves to a doctor, a symptom bucket or a speciality word.
  const resolution = useMemo(() => {
    if (directSpeciality) {
      return {
        speciality:
          resolveSpeciality(directSpeciality, specialityNames) ||
          directSpeciality,
        doctor: null,
      };
    }

    if (!query) return { speciality: "", doctor: null };

    const row = resolveFindDoctorQuery(query, index);
    if (!row) return { speciality: "", doctor: null };

    if (row.kind === "doctor") {
      const doctor =
        roster.find(
          (entry) => String(entry._id || entry.id) === String(row.doctorId)
        ) || null;
      return { speciality: "", doctor };
    }

    return { speciality: row.speciality || "", doctor: null };
  }, [directSpeciality, query, index, specialityNames, roster]);

  const matchedDoctors = useMemo(() => {
    if (resolution.doctor) return [resolution.doctor];
    if (!resolution.speciality) return [];
    // `onlyActive: false` keeps profile-disabled doctors in the speciality list;
    // they are sorted last and their Book button is disabled on the card.
    return doctorsForSpeciality(roster, resolution.speciality, {
      onlyActive: false,
    });
  }, [resolution, roster]);

  const hasRequest = Boolean(query || directSpeciality);

  // When the visitor's text can't be pinned to a speciality (or the pinned one
  // has no doctors at all) we never dead-end on an empty page: fall back to the
  // safe "assess and refer" bucket, then to the whole roster.
  const fallback = useMemo(
    () => fallbackDoctors(roster, specialityNames, { onlyActive: false }),
    [roster, specialityNames]
  );
  const lastResort = roster;

  const usingFallback =
    hasRequest && !matchedDoctors.length && fallback.doctors.length > 0;
  const usingLastResort =
    hasRequest &&
    !matchedDoctors.length &&
    !fallback.doctors.length &&
    lastResort.length > 0;

  // Nearest available -> last available; disabled/unavailable doctors sink to the
  // end but are never dropped from the grid.
  const displayDoctors = useMemo(
    () =>
      sortDoctorsByAvailability(
        matchedDoctors.length
          ? matchedDoctors
          : usingFallback
          ? fallback.doctors
          : usingLastResort
          ? lastResort
          : []
      ),
    [matchedDoctors, usingFallback, fallback, usingLastResort, lastResort]
  );

  // A "Book any" CTA only makes sense when at least one listed doctor can be
  // booked right now (i.e. is not a profile-disabled / offline record).
  const hasBookable = displayDoctors.some(
    (doctor) => doctor.isActive !== false
  );
  const hasDisabled = displayDoctors.some(
    (doctor) => doctor.isActive === false
  );

  // The "book any" CTA follows the doctors actually on screen: the fallback
  // bucket while falling back, hidden for the whole-roster last resort, else the
  // requested speciality. Hidden entirely when nobody on screen is bookable.
  const bookAnySpeciality = !hasBookable
    ? ""
    : usingFallback
    ? fallback.specialities[0]
    : usingLastResort
    ? ""
    : resolution.speciality;

  const bookAnyHref = bookAnySpeciality
    ? `/appointment?speciality=${encodeURIComponent(
        bookAnySpeciality
      )}#appointment-form`
    : "/all-doctors";

  // Explain why generalist doctors are shown instead of the requested one.
  const notice = usingFallback
    ? resolution.speciality
      ? t(
          "findDoctor.results.fallbackNoticeSpeciality",
          "No {speciality} doctors are listed right now — a General Physician or Internal Medicine doctor can help.",
          { speciality: resolution.speciality }
        )
      : t(
          "findDoctor.results.fallbackNotice",
          "We couldn't pinpoint one specialist for “{query}”. A General Physician or Internal Medicine doctor can assess you and refer if needed.",
          { query }
        )
    : usingLastResort
    ? t(
        "findDoctor.results.browseAllNotice",
        "Here are all the doctors available right now."
      )
    : "";

  const heading =
    usingFallback || usingLastResort
      ? t(
          "findDoctor.results.fallbackHeading",
          "Not sure which specialist? Start here."
        )
      : resolution.speciality
      ? t(
          "findDoctor.results.headingSpeciality",
          "Doctors who can treat {speciality}",
          { speciality: resolution.speciality }
        )
      : t("findDoctor.results.title", "Find the Right Doctor for Your Symptoms");

  return (
    <section className={styles.section}>
      <div className="container">
        <div className={styles.head}>
          <h1 className={styles.title}>{heading}</h1>

          {hasRequest ? (
            <p className={styles.sub}>
              {query
                ? t(
                    "findDoctor.results.subtitle",
                    "Results for “{query}”. Pick a doctor to see their next available slot.",
                    { query }
                  )
                : t(
                    "findDoctor.results.subtitleSpeciality",
                    "Pick a doctor to see their next available slot."
                  )}
            </p>
          ) : (
            <p className={styles.sub}>
              {t(
                "findDoctor.results.prompt",
                "Search a symptom to see the right doctors."
              )}
            </p>
          )}

          <div className={styles.search}>
            <SymptomSearch
              inputId="find-doctor-refine"
              value={term}
              onChange={setTerm}
              placeholder={t("findDoctor.placeholder")}
              label={t("findDoctor.searchLabel")}
            />
          </div>

          {popularSearches.length ? (
            <div className={styles.chips}>
              <span className={styles.chipsLabel}>
                {t("findDoctor.popularLabel")}
              </span>
              {popularSearches.map((search) => (
                <Link
                  key={search.key}
                  href={`/find-doctor?q=${encodeURIComponent(search.symptom)}`}
                  className={styles.chip}
                >
                  {t(`findDoctor.chip.${search.key}`)}
                </Link>
              ))}
            </div>
          ) : null}
        </div>
      </div>
      <div className="container">
        {!isReady || isLoading ? (
          <p className={styles.status} role="status">
            {t("findDoctor.results.loading", "Finding the right doctors…")}
          </p>
        ) : displayDoctors.length ? (
          <>
            {notice ? (
              <p className={styles.notice} role="status">
                {notice}
              </p>
            ) : null}

            {hasDisabled ? (
              <p className={styles.notice} role="status">
                {t(
                  "findDoctor.results.disabledNote",
                  "Doctors marked unavailable can be viewed, but can't be booked right now."
                )}
              </p>
            ) : null}

            <div className={styles.actions}>
              <span className={styles.count}>
                {t("findDoctor.results.count", "{n} doctor(s) listed", {
                  n: displayDoctors.length,
                })}
              </span>
              {bookAnySpeciality ? (
                <Link href={bookAnyHref} className={styles.bookAny}>
                  {t(
                    "findDoctor.results.bookAny",
                    "Book any available {speciality} doctor",
                    { speciality: bookAnySpeciality }
                  )}
                  <BiRightArrowAlt aria-hidden="true" />
                </Link>
              ) : null}
            </div>

            <div className={`${cardStyles["doctor-grid"]} ${styles.grid}`}>
              {displayDoctors.map((doctor, position) => (
                <DoctorCard
                  key={doctor._id || doctor.email || position}
                  doctor={doctor}
                  index={position}
                  disabled={doctor.isActive === false}
                />
              ))}
            </div>
          </>
        ) : (
          <div className={styles.empty}>
            <strong className={styles.emptyTitle}>
              {hasRequest
                ? t(
                    "findDoctor.results.unavailable",
                    "No doctors are available right now."
                  )
                : t(
                    "findDoctor.results.promptEmpty",
                    "Search a symptom above to see the right doctors."
                  )}
            </strong>
            <p className={styles.emptyText}>
              {hasRequest
                ? t(
                    "findDoctor.results.unavailableHint",
                    "New specialists are added regularly — browse all doctors or call us and we'll guide you."
                  )
                : t(
                    "findDoctor.results.prompt",
                    "Search a symptom to see the right doctors."
                  )}
            </p>
            <div className={styles.emptyActions}>
              <Link href="/all-doctors" className={styles.viewAll}>
                {t("findDoctor.results.viewAll", "View all doctors")}
              </Link>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};

export default FindDoctorResults;
