import Image from "next/image";
import Link from "next/link";
import React, { useCallback, useEffect, useState } from "react";
import { useSelector } from "react-redux";

import { imageBlurDataUrl } from "../../constant";
import { useLanguage } from "../../i18n/LanguageContext";
import { parseEducationTraining } from "../../customUtils/educationTraining";
import {
  documentKind,
  isPdfUrl,
  isPreviewableImageUrl,
} from "../../customUtils/imageUpload";
import { parseLanguages } from "../../customUtils/languages";
import {
  parseTotalYearsOfExperience,
  parseWorkExperience,
} from "../../customUtils/workExperience";
import { formatWorkDaysLabel } from "../../customUtils/workDays";
import { formatDoctorTimeWindow } from "../../customUtils/weeklyAvailability";
import { isDoctorAvailableOn } from "../filterbar/filterDoctors";
import { doctorDisplayName } from "../../utils/doctorName";
import { toConsultationTypeEntries } from "../../utils/consultationFee";
import { toHttpsUrl } from "../../utils/mediaUrl";
import {
  doctorSpecialities,
  doctorSpecialityLabel,
} from "../../utils/doctorSpeciality";
import styles from "./Doctor1Details.module.css";

/** Missing / unreadable picture: the bundled avatar instead of a broken image. */
const FALLBACK_PHOTO = "images/doctor-1.jpg";

/** Fee label; On request remains display-only and keeps its numeric zero fee. */
const priceLabel = (row, freeLabel, onRequestLabel) =>
  row.onRequest
    ? onRequestLabel
    : row.price === 0
    ? freeLabel
    : `₹${row.price}`;

/**
 * One white card per topic. Every block goes through it so the page keeps the
 * same rhythm whether a profile is full or only carries an overview.
 */
const DetailSection = ({ icon, title, children }) => (
  <section className={styles.section}>
    <h2 className={styles.sectionHeading}>
      <span className={styles.sectionIcon} aria-hidden="true">
        <i className={`fas ${icon}`} />
      </span>
      {title}
    </h2>
    {children}
  </section>
);

const Doctor1Details = ({ initialDoctor = null }) => {
  const storedDoctor = useSelector((state) => state.allDoctorS.doctorInfo);
  const doctorInfo = storedDoctor || initialDoctor || {};
  const { t } = useLanguage();
  // The speciality captured in Add Doctor step 2 (`expertise`), falling back to the
  // legacy services list - the exact accessor the public doctor cards use, so the
  // card and this page always name the same speciality.
  const specialities = doctorSpecialities(doctorInfo);
  const specialityLabel = doctorSpecialityLabel(doctorInfo);
  // A stored object can still be a document (legacy records uploaded before the
  // API refused them) or fail to load, so the <img> needs a fallback.
  const [photoFailed, setPhotoFailed] = useState(false);
  const [brokenCertificates, setBrokenCertificates] = useState([]);
  // `{ url, index }` while a certificate is enlarged, `null` at rest. Kept in
  // component state so Esc / a backdrop click can close it.
  const [lightbox, setLightbox] = useState(null);
  const closeLightbox = useCallback(() => setLightbox(null), []);

  useEffect(() => {
    if (!lightbox) return undefined;
    const onKeyDown = (event) => {
      if (event.key === "Escape") closeLightbox();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [lightbox, closeLightbox]);

  const {
    name,
    overview,
    educationTraining,
    workExperience,
    diplomasCertificatesUrls,
    language,
    workDays,
    doctorRegistrationNo,
    price,
    profilePictureUrl,
    consultationType,
    totalyearofexperience,
  } = doctorInfo;

  const doctorName = name ? doctorDisplayName(name) : "";
  const freeLabel = t("doctor.free", "Free");
  const onRequestLabel = t("doctor.onRequest", "On request");

  const languages = parseLanguages(language);
  const education = parseEducationTraining(educationTraining);
  const experience = parseWorkExperience(workExperience);
  const experienceYears = parseTotalYearsOfExperience(totalyearofexperience);
  const workDaysLabel = formatWorkDaysLabel(workDays);
  const slotsLabel = formatDoctorTimeWindow(doctorInfo);

  // One row per consultation type with a configured price, so the fee is never
  // crammed into a sentence again. `toConsultationTypeEntries` already resolves
  // the doctor override -> type default -> ₹0 order.
  const feeRows = toConsultationTypeEntries(consultationType).filter(
    (row) => row.price !== null
  );
  const startingPrice = feeRows.length
    ? feeRows.find((row) => row.onRequest) || {
        price: Math.min(...feeRows.map((row) => row.price)),
      }
    : null;
  const legacyFeeLabel = !feeRows.length && price ? `₹${price}` : "";

  const bookingHref = `/appointment?doctorId=${doctorInfo._id || ""}`;
  const slotsHref = `/timetable?doctorId=${doctorInfo._id || ""}`;
  const availableToday = isDoctorAvailableOn(doctorInfo, new Date());

  const certificates = Array.isArray(diplomasCertificatesUrls)
    ? diplomasCertificatesUrls.filter(Boolean)
    : [];

  // Compact "At a glance" cards - only the facts that exist, so the section
  // disappears instead of printing "Not provided".
  const glanceRows = [
    {
      key: "expertise",
      icon: "fa-user-md",
      label: t("doctorInfo.glanceExpertise", "Areas of expertise"),
      values: specialities,
    },
    {
      key: "languages",
      icon: "fa-language",
      label: t("doctorInfo.glanceLanguages", "Languages"),
      values: languages,
    },
    {
      key: "registration",
      icon: "fa-id-badge",
      label: t("doctorInfo.glanceRegistration", "Registration no."),
      values: doctorRegistrationNo ? [doctorRegistrationNo] : [],
    },
    {
      key: "workdays",
      icon: "fa-calendar-check",
      label: t("doctorInfo.glanceWorkDays", "Working days"),
      values: workDaysLabel ? [workDaysLabel] : [],
    },
  ].filter((row) => row.values.length);

  // Opening the page directly (refresh, bookmark) leaves no doctor in the store.
  if (!name) {
    return (
      <div className={`${styles.page} ${styles.missing}`}>
        <p>{t("doctorInfo.missing", "This doctor profile could not be found.")}</p>
        <Link href="/all-doctors" className={styles.primaryCta}>
          {t("doctorInfo.backToDoctors", "View all doctors")}
        </Link>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      {/* ------------------------------------------------------- identity --- */}
      <section className={styles.header}>
        <div className={styles.container}>
          <nav className={styles.breadcrumbs} aria-label="Breadcrumb">
            <Link href="/">{t("doctorInfo.breadcrumbHome", "Home")}</Link>
            <span aria-hidden="true">/</span>
            <Link href="/all-doctors">
              {t("doctorInfo.breadcrumbDoctors", "Our Doctors")}
            </Link>
            <span aria-hidden="true">/</span>
            <span className={styles.breadcrumbCurrent} aria-current="page">
              {doctorName}
            </span>
          </nav>

          <div className={styles.identity}>
            <div className={styles.photoWrap}>
              <Image
                placeholder="blur"
                blurDataURL={imageBlurDataUrl}
                width={320}
                height={320}
                sizes="(max-width: 575px) 96px, (max-width: 991px) 132px, 180px"
                className={styles.photo}
                src={
                  isPreviewableImageUrl(profilePictureUrl) && !photoFailed
                    ? // Older records can still store an http:// URL; the site
                      // is HTTPS, so the scheme is upgraded on the way out.
                      toHttpsUrl(profilePictureUrl)
                    : FALLBACK_PHOTO
                }
                alt={doctorName}
                onError={() => setPhotoFailed(true)}
              />
            </div>

            <div className={styles.identityBody}>
              <h1 className={styles.name}>{doctorName}</h1>
              {specialities.length ? (
                <ul className={styles.specialities}>
                  {specialities.map((speciality, index) => (
                    <li
                      key={`${speciality}-${index}`}
                      className={styles.specialityChip}
                    >
                      {speciality}
                    </li>
                  ))}
                </ul>
              ) : specialityLabel ? (
                <p className={styles.specialityFallback}>{specialityLabel}</p>
              ) : null}
              <div className={styles.metaRow}>
                <span
                  className={styles.availability}
                  data-available={availableToday ? "true" : "false"}
                >
                  <span className={styles.availabilityDot} aria-hidden="true" />
                  {availableToday
                    ? t("doctor.availableToday", "Available Today")
                    : t(
                        "doctor.availabilityNotListed",
                        "Availability not listed"
                      )}
                </span>
                {workDaysLabel || slotsLabel ? (
                  <span className={styles.metaItem}>
                    <i className="far fa-clock" aria-hidden="true" />
                    {workDaysLabel}
                    {workDaysLabel && slotsLabel ? " · " : ""}
                    {slotsLabel}
                  </span>
                ) : null}
                {experienceYears > 0 ? (
                  <span className={styles.metaItem}>
                    <i className="fas fa-briefcase" aria-hidden="true" />
                    {t("doctor.experienceYears", "{n} years", {
                      n: experienceYears,
                    })}{" "}
                    {t("doctorInfo.experienceSuffix", "experience")}
                  </span>
                ) : null}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* --------------------------------------------------------- details --- */}
      <section className={styles.body}>
        <div className={styles.container}>
          <div className={styles.layout}>
            {/* Fee + actions. Sticky on desktop, first in the flow on mobile. */}
            <aside className={styles.bookingColumn}>
              <div className={styles.bookingCard}>
                <h2 className={styles.bookingTitle}>
                  {t("doctorInfo.bookTitle", "Book a consultation")}
                </h2>
                <p className={styles.bookingNote}>
                  {t(
                    "doctorInfo.bookNote",
                    "Pick a consultation type to see the price and continue."
                  )}
                </p>

                <div className={styles.feeList}>
                  {feeRows.length ? (
                    feeRows.map((row, index) => (
                      <Link
                        key={`${row.name}-${index}`}
                        href={`${bookingHref}&type=${encodeURIComponent(
                          row.name
                        )}`}
                        className={styles.feeRow}
                      >
                        <span className={styles.feeName}>
                          {row.name}
                          {row.clinicName || row.clinicLocation ? (
                            <small className={styles.feeNote}>
                              {[row.clinicName, row.clinicLocation]
                                .filter(Boolean)
                                .join(" · ")}
                            </small>
                          ) : null}
                        </span>
                        <span className={styles.feePrice}>
                          {priceLabel(row, freeLabel, onRequestLabel)}
                          <i className="fas fa-chevron-right" aria-hidden="true" />
                        </span>
                      </Link>
                    ))
                  ) : (
                    <p className={styles.emptyNote}>
                      {legacyFeeLabel ||
                        t("doctor.feeNotListed", "Fee details not listed")}
                    </p>
                  )}
                </div>

                <div className={styles.hours}>
                  <i className="far fa-clock" aria-hidden="true" />
                  <span>
                    {workDaysLabel || slotsLabel ||
                      t(
                        "doctor.availabilityNotListed",
                        "Availability not listed"
                      )}
                    {workDaysLabel && slotsLabel ? " · " : ""}
                    {slotsLabel}
                  </span>
                </div>

                <Link href={bookingHref} className={styles.primaryCta}>
                  {t("doctorInfo.bookCta", "Book an appointment")}
                </Link>
                <Link href={slotsHref} className={styles.secondaryCta}>
                  {t("doctorInfo.slotsCta", "View available slots")}
                </Link>
                <p className={styles.trust}>
                  <i className="fas fa-award" aria-hidden="true" />
                  {t(
                    "doctorInfo.trust",
                    "Verified doctor · medical advice after every consultation"
                  )}
                </p>
              </div>
            </aside>

            <div className={styles.content}>
              {overview ? (
                <DetailSection
                  icon="fa-stethoscope"
                  title={t("doctorInfo.overview", "Overview")}
                >
                  <p className={styles.prose}>{overview}</p>
                </DetailSection>
              ) : null}

              {glanceRows.length ? (
                <DetailSection
                  icon="fa-list-ul"
                  title={t("doctorInfo.glanceTitle", "At a glance")}
                >
                  <div className={styles.glanceGrid}>
                    {glanceRows.map((row) => (
                      <div key={row.key} className={styles.glanceItem}>
                        <span className={styles.glanceLabel}>
                          <i className={`fas ${row.icon}`} aria-hidden="true" />
                          {row.label}
                        </span>
                        <div className={styles.chipRow}>
                          {row.values.map((value) => (
                            <span key={value} className={styles.chip}>
                              {value}
                            </span>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </DetailSection>
              ) : null}


              {education.length ? (
                <DetailSection
                  icon="fa-graduation-cap"
                  title={t("doctorInfo.education", "Education & Training")}
                >
                  <ul className={styles.bulletList}>
                    {education.map((entry) => (
                      <li key={entry}>
                        <i
                          className="fas fa-angle-double-right"
                          aria-hidden="true"
                        />
                        <span>{entry}</span>
                      </li>
                    ))}
                  </ul>
                </DetailSection>
              ) : null}

              {experience.length ? (
                <DetailSection
                  icon="fa-briefcase"
                  title={t("doctorInfo.workExperience", "Work Experience")}
                >
                  <ul className={styles.bulletList}>
                    {experience.map((entry) => (
                      <li key={entry}>
                        <i
                          className="fas fa-angle-double-right"
                          aria-hidden="true"
                        />
                        <span>{entry}</span>
                      </li>
                    ))}
                  </ul>
                </DetailSection>
              ) : null}

              {certificates.length ? (
                <DetailSection
                  icon="fa-certificate"
                  title={t(
                    "doctorInfo.certificates",
                    "Diplomas & Certificates"
                  )}
                >
                  <div className={styles.certGrid}>
                    {certificates.map((url, index) => {
                      const isImage =
                        documentKind(url) === "image" &&
                        !brokenCertificates.includes(index);
                      const certificateName = `${t(
                        "doctorInfo.certificate",
                        "Certificate"
                      )} ${index + 1}`;

                      // A PDF (or a document that failed to load) opens in a new
                      // tab; only real images get the lightbox.
                      if (!isImage) {
                        return (
                          <a
                            key={`${url}-${index}`}
                            href={url}
                            target="_blank"
                            rel="noreferrer"
                            className={styles.docCard}
                          >
                            <i
                              className={`fas ${
                                isPdfUrl(url)
                                  ? "fa-file-pdf"
                                  : "fa-file-alt"
                              }`}
                              aria-hidden="true"
                            />
                            <span className={styles.docTitle}>
                              {certificateName}
                            </span>
                            <small>
                              {isPdfUrl(url)
                                ? t("doctorInfo.pdfDocument", "PDF document")
                                : t("doctorInfo.document", "Document")}{" "}
                              · {t("doctorInfo.opensNewTab", "opens in a new tab")}
                            </small>
                          </a>
                        );
                      }

                      return (
                        <button
                          type="button"
                          key={`${url}-${index}`}
                          className={styles.certButton}
                          onClick={() => setLightbox({ url, index })}
                          aria-label={`${t(
                            "doctorInfo.enlarge",
                            "Enlarge"
                          )} ${certificateName}`}
                        >
                          <Image
                            placeholder="blur"
                            blurDataURL={imageBlurDataUrl}
                            width={400}
                            height={300}
                            sizes="(max-width: 575px) 45vw, 240px"
                            className={styles.certImage}
                            src={url}
                            alt={certificateName}
                            onError={() =>
                              setBrokenCertificates((previous) =>
                                previous.includes(index)
                                  ? previous
                                  : [...previous, index]
                              )
                            }
                          />
                          <span className={styles.zoomBadge} aria-hidden="true">
                            <i className="fas fa-search-plus" />
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </DetailSection>
              ) : null}

              {!overview &&
              !glanceRows.length &&
              !education.length &&
              !experience.length &&
              !certificates.length ? (
                <DetailSection
                  icon="fa-info-circle"
                  title={t("doctorInfo.glanceTitle", "At a glance")}
                >
                  <p className={styles.emptyNote}>
                    {t(
                      "doctorInfo.emptyDetails",
                      "This doctor's profile details will be updated soon."
                    )}
                  </p>
                </DetailSection>
              ) : null}
            </div>
          </div>
        </div>
      </section>


      {/* Mobile-only action bar: price + one tap to book. */}
      <div className={styles.mobileBar}>
        <div className={styles.mobilePrice}>
          <span className={styles.mobilePriceValue}>
            {startingPrice !== null
              ? priceLabel(startingPrice, freeLabel, onRequestLabel)
              : legacyFeeLabel || "—"}
          </span>
          <span className={styles.mobilePriceLabel}>
            {startingPrice !== null
              ? t("doctorInfo.startingFrom", "starting from")
              : t("doctor.feeNotListed", "Fee details not listed")}
          </span>
        </div>
        <Link href={bookingHref} className={styles.mobileCta}>
          {t("doctorInfo.bookCtaShort", "Book appointment")}
        </Link>
      </div>

      {lightbox ? (
        <div
          className={styles.lightbox}
          role="dialog"
          aria-modal="true"
          aria-label={`${t("doctorInfo.certificate", "Certificate")} ${
            lightbox.index + 1
          }`}
          onClick={closeLightbox}
        >
          <button
            type="button"
            className={styles.lightboxClose}
            onClick={closeLightbox}
            aria-label={t("doctorInfo.close", "Close")}
          >
            <i className="fas fa-times" aria-hidden="true" />
          </button>
          <figure
            className={styles.lightboxFrame}
            onClick={(event) => event.stopPropagation()}
          >
            <Image
              src={lightbox.url}
              alt={`${t("doctorInfo.certificate", "Certificate")} ${
                lightbox.index + 1
              }`}
              fill
              sizes="94vw"
              className={styles.lightboxImage}
            />
          </figure>
        </div>
      ) : null}
    </div>
  );
};

export default Doctor1Details;
