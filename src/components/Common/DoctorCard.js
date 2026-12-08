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

// How many fee rows fit on one card before the rest fold away - keeps every card
// in a row the same height.
const MAX_FEE_ROWS = 3;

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
// caps or short form included).
const CONSULTATION_ICONS = [
  [/home/i, "fa-house-medical"],
  [/video|online|tele/i, "fa-video"],
  [/clinic|hospital|physical|offline|visit/i, "fa-hospital"],
  [/audio|call|phone/i, "fa-phone"],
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

  // Quick facts under the name: speciality, degree, years of practice and the
  // city. Each row is printed only when the doctor really has that value - no
  // "Not listed" rows cluttering the card.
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

  // State medical council registration ("Reg. No."). Google's healthcare landing
  // page requirements and the NMC's Telemedicine Practice Guidelines both expect a
  // patient to be able to check that the doctor is registered, so it is printed
  // whenever the record has it. Optional in the schema: many legacy records do not.
  const registrationLabel = String(doctor.doctorRegistrationNo || "").trim();

  const metaRows = [
    {
      key: "speciality",
      icon: "fa-stethoscope",
      text: specialityLabel,
      title: specialityLabel,
    },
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
      key: "registration",
      icon: "fa-id-card",
      text: registrationLabel
        ? `${t("doctor.registrationLabel", "Reg. No.")} ${registrationLabel}`
        : "",
      title: registrationLabel
        ? `${t("doctor.registrationLabel", "Reg. No.")} ${registrationLabel}`
        : "",
    },
    {
      key: "location",
      icon: "fa-location-dot",
      text: locationLabel,
      title: locationLabel,
    },
  ].filter((row) => row.text && !PLACEHOLDER_VALUE.test(row.text));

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
      : doctor.profilePictureUrl;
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
      <div className={styles["doctor-card-media"]}>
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
                ? "fa-circle-xmark"
                : availableToday
                ? "fa-circle-check"
                : "fa-calendar-day"
            }`}
            aria-hidden="true"
          />
          {availabilityText}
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
          <h2 className={styles["doctor-name"]}>{doctorName}</h2>
        ) : (
          <Link
            href="/doctor-info"
            className={styles["doctor-name-link"]}
            onClick={handleNameLinkClick}
          >
            <h2 className={styles["doctor-name"]}>{doctorName}</h2>
          </Link>
        )}

        {metaRows.length ? (
          <ul className={styles["doctor-meta"]}>
            {metaRows.map((row) => (
              <li
                key={row.key}
                className={styles["doctor-meta-row"]}
                title={row.title || row.text}
              >
                <i className={`fas ${row.icon}`} aria-hidden="true" />
                <span>{row.text}</span>
              </li>
            ))}
          </ul>
        ) : null}

        {feeRows.length ? (
          <>
            <p className={styles["doctor-fees-title"]}>
              {t("doctor.feesTitle", "Consultation fees")}
            </p>
            <ul className={styles["doctor-fees"]}>
              {feeRows.map((row) => (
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
              ))}
            </ul>
          </>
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
