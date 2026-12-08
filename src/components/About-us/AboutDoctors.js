import Link from "next/link";
import React from "react";
import { useDoctors } from "../../customUtils/useDoctors";
import { serviceDetailsPath } from "../../customUtils/serviceLinks";
import DoctorCard from "../Common/DoctorCard";
import { useLanguage } from "../../i18n/LanguageContext";
import { contact_nos } from "../../constant";
import styles from "./css/AboutUs.module.css";

/**
 * Faces behind the promise.
 *
 * Same redux roster (`useDoctors`) and same card as /all-doctors, so the grid is
 * real data and a doctor added in the panel shows up here. The homepage marquee
 * (`HealthPathTeam`) was the other option, but it repeats its cards to loop - with
 * a short roster that paints the same person several times, which reads as a bug
 * on a page whose job is credibility.
 */
const AboutDoctors = () => {
  const { t } = useLanguage();
  const { doctors, isLoading } = useDoctors();
  const roster = doctors.filter((doctor) => doctor?.isActive !== false).slice(0, 3);

  return (
    <section className={styles.team}>
      <div className={styles.shell}>
        <div className={styles.servicesHead}>
          <div className={styles.servicesHeadCopy}>
            <p className={styles.eyebrow}>{t("about.team.eyebrow")}</p>
            <h2 className={styles.sectionTitle}>{t("about.team.heading")}</h2>
            <p className={styles.servicesSub}>{t("about.team.sub")}</p>
          </div>
          <Link href="/all-doctors" className={styles.inlineLink}>
            {t("about4.linkDoctors")}
          </Link>
        </div>

        {roster.length > 0 ? (
          <div className={styles.doctorGrid}>
            {roster.map((doctor) => (
              <DoctorCard key={doctor._id} doctor={doctor} />
            ))}
          </div>
        ) : (
          !isLoading && (
            <p className={styles.teamNote}>
              {t("about.team.empty", "", { phones: contact_nos })}
            </p>
          )
        )}

        <div className={styles.teamFoot}>
          {/* `/nursing-staff/[id]` is a profile route only, so a bare
              `/nursing-staff` 404s: the roster lives on the nursing care service
              page (`NursingStaffSection`). */}
          <Link
            href={serviceDetailsPath({
              name: "Nursing Care",
              service: "nursing-services",
            })}
            className={styles.ghost}
          >
            {t("about.team.nursing")}
          </Link>
        </div>
      </div>
    </section>
  );
};

export default AboutDoctors;
