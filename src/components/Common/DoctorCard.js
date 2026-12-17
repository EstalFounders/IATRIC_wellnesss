import React, { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/router";
import { useDispatch } from "react-redux";
import styles from "./css/ViewDoctorListComp.module.css";
import { imageBlurDataUrl } from "../../constant";
import { setDoctorInfo } from "../../store/slices/bookingWebsite/allDoctorsPageSlice";
import { ConsultationButton } from "./commonUi";
import { useLanguage } from "../../i18n/LanguageContext";
import { doctorDisplayName } from "../../utils/doctorName";
import { toConsultationTypeEntries } from "../../utils/consultationFee";
import { doctorSpecialities } from "../../utils/doctorSpeciality";
import { formatWorkDaysLabel } from "../../customUtils/workDays";
import { formatLocation } from "../../customUtils/indiaLocations";
import {
  parseEducationTraining,
  formatDegreeLabel,
  formatEducationTrainingLabel,
} from "../../customUtils/educationTraining";
import { parseTotalYearsOfExperience } from "../../customUtils/workExperience";
import { isDoctorAvailableOn } from "../filterbar/filterDoctors";
import { toHttpsUrl } from "../../utils/mediaUrl";

// How many fee rows fit on one card before the rest fold away - keeps every card
// in a row the same height.
const MAX_FEE_ROWS = 3;

// Fixed fact-row order. Every card prints all three facts (a value the doctor
// has not filled in keeps an invisible slot) so the block under the speciality
// is the same height on every card in the grid.
const META_SLOT_ORDER = ["education", "experience", "location"];

// Admin scaffolding that reaches the public card unfiltered ("Will update
// later" is what the Add Doctor form seeds when nothing is known yet). Those
// values read as data but mean "unknown", so the row is dropped instead.
const PLACEHOLDER_VALUE =
  /^(will update later|to be updated|update later|n\/?a|none|null|unknown|[-—–]+)$/i;

// Panel-seeded consultation names are long ("Video call consultation"); the card
// prints the short form. A custom name the panel does not know is shown as stored.
const shortConsultationLabel = (name) =>
  String(name || "")
    .trim()
    .replace(/\s+consultation$/i, "");

// One glyph per consultation mode, matched on the stored name (legacy names in
// caps or short form included). Font Awesome classes here must exist in the
// v5.7.2 stylesheet globals.css imports - FA6-only names render blank, and the
// FA5 handset is unrecognisable at the card's 14px size.
const CONSULTATION_ICONS = [
  [/home/i, "fa-home"],
  [/video|online|tele/i, "fa-video"],
  [/clinic|hospital|physical|offline|visit/i, "fa-hospital"],
  // Headset, not a handset: it matches the "Audio Consultation" glyph in the
  // header's consultation pills.
  [/audio|call|phone/i, "fa-headset"],
  [/chat|message/i, "fa-comments"],
];

const consultationIcon = (name) => {
  const value = String(name || "");
  const match = CONSULTATION_ICONS.find(([pattern]) => pattern.test(value));
  return match ? match[1] : "fa-stethoscope";
};

// AddDoctor wizard uses this same card as a live preview (`preview`), so what the
// admin sees on step 6 is literally the card patients get on /all-doctors -
// without navigating anywhere.
const DoctorCard = ({ doctor, preview = false, disabled = false }) => {
  const router = useRouter();
  const dispatch = useDispatch();
  const { t } = useLanguage();

  const doctorName = doctorDisplayName(doctor.name);

  // Speciality - the step-2 `expertise` pills, legacy `serviceOffered` as
  // fallback. Printed as one comma separated fact row, so the full names are
  // readable instead of being cut inside a pill.
  const specialities = doctorSpecialities(doctor);
  const specialityLabel = specialities.join(", ");

  // Consultation mode + fee, one row each. Legacy documents carry a single
  // `price` and no type list, which still gets a row.
  const feeEntries = toConsultationTypeEntries(doctor.consultationType);
  const legacyPrice = Number(doctor.price);
  const feeRows = feeEntries.length
    ? feeEntries.slice(0, MAX_FEE_ROWS).map((entry) => ({
        name: shortConsultationLabel(entry.name),
        icon: consultationIcon(entry.name),
        price: entry.price,
        onRequest: entry.onRequest,
        // Optional per-type clinic typed in Add Doctor step 3 ("At HealthPath
        // Clinic · Sector 45") - a second, muted line under the mode name.
        note: [entry.clinicName, entry.clinicLocation]
          .map((part) => String(part ?? "").trim())
          .filter(Boolean)
          .join(" · "),
      }))
    : Number.isFinite(legacyPrice) && legacyPrice > 0
    ? [
        {
          name: t("doctor.consultationFee", "Consultation fee"),
          icon: "fa-stethoscope",
          price: legacyPrice,
          note: "",
        },
      ]
    : [];

  // Always MAX_FEE_ROWS slots: a doctor with fewer modes keeps an invisible row
  // so cards with 1, 2 or 3 fees still end up the same height.
  const feeSlots = Array.from(
    { length: MAX_FEE_ROWS },
    (_, index) => feeRows[index] || { empty: true }
  );

  // Quick facts under the speciality: degree, years of practice and the city.
  // A fact the doctor has not filled in keeps an invisible slot (no "Not
  // listed" text) so every card prints the same three rows in the same order.
  const educationEntries = parseEducationTraining(doctor.educationTraining).filter(
    (entry) => !PLACEHOLDER_VALUE.test(entry)
  );
  const educationLabel = formatDegreeLabel(educationEntries);

  const yearsOfExperience = parseTotalYearsOfExperience(
    doctor.totalyearofexperience
  );
  const experienceLabel = yearsOfExperience
    ? `${yearsOfExperience === 1 ? t("doctor.experienceYear", "1 year") : t("doctor.experienceYears", "{n} years", { n: yearsOfExperience })} ${t("doctor.experienceLabel", "Experience").toLowerCase()}`
    : "";

  const locationLabel = formatLocation(doctor.location);

  // The registration number the doctor was verified against (NMC / State
  // Medical Council), printed as a top-left pill on the media band - the bare
  // number only. The "Reg. No: ..." meaning lives in the tooltip / aria-label,
  // and a record with no number (or an admin placeholder) shows no pill.
  const registrationValue = String(doctor.doctorRegistrationNo ?? "").trim();
  const registrationNo =
    registrationValue && !PLACEHOLDER_VALUE.test(registrationValue)
      ? registrationValue
      : "";
  const registrationTitle = registrationNo
    ? `${t("doctor.registrationNo", "Reg. No")}: ${registrationNo}`
    : "";

  // Speciality is the centred sub-heading under the name, not a fact row. It
  // still gets an (invisible) slot when missing so every card keeps the same
  // height and line rhythm.
  const hasSpeciality = Boolean(specialityLabel) && !PLACEHOLDER_VALUE.test(specialityLabel);

  const metaRowByKey = {};
  [
    {
      key: "education",
      icon: "fa-graduation-cap",
      text: educationLabel,
      // The row is one ellipsised line; hovering shows the full entry with the
      // institution ("MBBS - Johns Hopkins University").
      title: formatEducationTrainingLabel(educationEntries),
    },
    {
      key: "experience",
      icon: "fa-briefcase-medical",
      text: experienceLabel,
      title: experienceLabel,
    },
    {
      key: "location",
      icon: "fa-map-marker-alt",
      text: locationLabel,
      title: locationLabel,
    },
  ].forEach((row) => {
    if (row.text && !PLACEHOLDER_VALUE.test(row.text)) metaRowByKey[row.key] = row;
  });
  const metaRows = META_SLOT_ORDER.map(
    (key) => metaRowByKey[key] || { key, isEmpty: true }
  );

  // Availability is computed after mount: `new Date()` on the server would hydrate
  // a different pill than the browser renders at midnight.
  const [availableToday, setAvailableToday] = useState(false);
  useEffect(() => {
    setAvailableToday(isDoctorAvailableOn(doctor, new Date()));
  }, [doctor]);

  const workDaysLabel = formatWorkDaysLabel(doctor.workDays);
  const availabilityText = disabled
    ? t("doctor.currentlyUnavailable", "Currently unavailable")
    : availableToday
    ? t("doctor.availableToday", "Available Today")
    : workDaysLabel || t("doctor.availabilityNotListed", "Availability not listed");

  const [photoFailed, setPhotoFailed] = useState(false);

  const photoSrc =
    photoFailed || !doctor.profilePictureUrl
      ? `https://placehold.co/640x640/edf3e6/3b5f1d?text=${encodeURIComponent(
          doctorName.charAt(0)
        )}`
      : // Legacy records can still hold an http:// media URL; the site is HTTPS,
        // so the scheme is upgraded on the way out (see utils/mediaUrl).
        toHttpsUrl(doctor.profilePictureUrl);
  // A locally picked picture is a `blob:` URL (the Add Doctor preview), which the
  // Next image optimiser cannot fetch - those are served as-is.
  const isLocalPhoto = /^(blob|data):/.test(String(photoSrc));

  // The profile page reads the doctor from redux, so the card has to hand it over
  // before navigating; the signature/stamp files never travel to the client.
  const rememberDoctor = () => {
    const { doctorSignatureUrl, doctorStampUrl, ...filteredDoctor } = doctor;
    dispatch(setDoctorInfo(filteredDoctor));
  };

  const openProfile = () => {
    if (preview) return;
    rememberDoctor();
    router.push("/doctor-info");
  };

  const handleNameLinkClick = (event) => {
    if (preview) {
      event.preventDefault();
      return;
    }
    // <Link> performs the navigation; stopping here only keeps the card's own
    // click handler from navigating a second time.
    event.stopPropagation();
    rememberDoctor();
  };

  const bookPath = `/appointment?doctorId=${doctor._id}`;

  return (
    <article
      className={styles["doctor-card"]}
      onClick={preview ? undefined : openProfile}
    >
      <div
        className={
          registrationNo
            ? `${styles["doctor-card-media"]} ${styles["doctor-card-media--registered"]}`
            : styles["doctor-card-media"]
        }
      >
        {/* Mirror of the top-right status pill: the council registration number,
            bare digits, tooltip carries "Reg. No: ...". */}
        {registrationNo ? (
          <span
            className={styles["doctor-registration"]}
            title={registrationTitle}
            aria-label={registrationTitle}
          >
            {registrationNo}
          </span>
        ) : null}
        <span
          className={
            availableToday && !disabled
              ? styles["doctor-status"]
              : `${styles["doctor-status"]} ${styles["doctor-status--muted"]}`
          }
          title={workDaysLabel || undefined}
        >
          <i
            className={`fas ${
              disabled
                ? "fa-times-circle"
                : availableToday
                ? "fa-check-circle"
                : "fa-calendar-day"
            }`}
            aria-hidden="true"
          />
          <span className={styles["doctor-status-text"]}>{availabilityText}</span>
        </span>

        <div className={styles["doctor-avatar"]}>
          <Image
            placeholder="blur"
            blurDataURL={imageBlurDataUrl}
            fill
            sizes="(max-width: 575px) 76px, 84px"
            unoptimized={isLocalPhoto}
            src={photoSrc}
            alt={doctorName}
            className={styles["doctor-avatar-img"]}
            onError={() => setPhotoFailed(true)}
          />
        </div>
      </div>

      <div className={styles["doctor-card-body"]}>
        {preview ? (
          /* Same wrapper as the linked card so the preview reserves the exact
             name slot (2 lines, bottom-aligned) as the public card. */
          <div className={styles["doctor-name-link"]}>
            <h2 className={styles["doctor-name"]}>{doctorName}</h2>
          </div>
        ) : (
          <Link
            href="/doctor-info"
            className={styles["doctor-name-link"]}
            onClick={handleNameLinkClick}
          >
            <h2 className={styles["doctor-name"]}>{doctorName}</h2>
          </Link>
        )}

        {hasSpeciality ? (
          <p className={styles["doctor-speciality"]} title={specialityLabel}>
            <i className="fas fa-stethoscope" aria-hidden="true" />
            <span>{specialityLabel}</span>
          </p>
        ) : (
          <p
            className={`${styles["doctor-speciality"]} ${styles["doctor-speciality--empty"]}`}
            aria-hidden="true"
          />
        )}

        <ul className={styles["doctor-meta"]}>
          {metaRows.map((row) =>
            row.isEmpty ? (
              <li
                key={row.key}
                className={`${styles["doctor-meta-row"]} ${styles["doctor-meta-row--empty"]}`}
                aria-hidden="true"
              />
            ) : (
              <li
                key={row.key}
                className={styles["doctor-meta-row"]}
                title={row.title || row.text}
              >
                <i className={`fas ${row.icon}`} aria-hidden="true" />
                <span>{row.text}</span>
              </li>
            )
          )}
        </ul>

        <p className={styles["doctor-fees-title"]}>
          {t("doctor.feesTitle", "Consultation fees")}
        </p>
        {feeRows.length ? (
          <ul className={styles["doctor-fees"]}>
            {feeSlots.map((row, index) =>
              row.empty ? (
                <li
                  key={`fee-slot-${index}`}
                  className={`${styles["doctor-fee-row"]} ${styles["doctor-fee-row--empty"]}`}
                  aria-hidden="true"
                />
              ) : (
                <li key={`${row.name}-${row.price}`} className={styles["doctor-fee-row"]}>
                  <span className={styles["doctor-fee-name"]}>
                    <i className={`fas ${row.icon}`} aria-hidden="true" />
                    <span className={styles["doctor-fee-label"]}>
                      <span className={styles["doctor-fee-text"]}>{row.name}</span>
                      {row.note ? (
                        <span className={styles["doctor-fee-note"]} title={row.note}>
                          {row.note}
                        </span>
                      ) : null}
                    </span>
                  </span>
                  <span
                    className={
                      row.price === 0
                        ? `${styles["doctor-fee-price"]} ${styles["doctor-fee-price--free"]}`
                        : styles["doctor-fee-price"]
                    }
                  >
                    {row.onRequest
                      ? t("doctor.onRequest", "On request")
                      : row.price === null
                      ? "—"
                      : row.price === 0
                      ? t("doctor.free", "Free")
                      : `₹${row.price}`}
                  </span>
                </li>
              )
            )}
          </ul>
        ) : (
          <p className={styles["doctor-fees-empty"]}>
            {t("doctor.feeNotListed", "Fee details not listed")}
          </p>
        )}
      </div>

      <div className={styles["doctor-card-footer"]}>
        <ConsultationButton
          path={preview ? undefined : bookPath}
          className={
            disabled
              ? `${styles["book-button"]} ${styles["book-button--disabled"]}`
              : styles["book-button"]
          }
          disabled={disabled}
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            if (!preview && !disabled) router.push(bookPath);
          }}
        >
          {t("doctor.bookConsultation", "Book Now")}
        </ConsultationButton>

        <button
          type="button"
          className={styles["doctor-profile-link"]}
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            openProfile();
          }}
        >
          {t("doctor.viewProfile", "View Profile")}
          <i className="fas fa-arrow-right" aria-hidden="true" />
        </button>
      </div>
    </article>
  );
};

export default DoctorCard;
