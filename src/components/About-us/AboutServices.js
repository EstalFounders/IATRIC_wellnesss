import Link from "next/link";
import React from "react";
import {
  Accessibility,
  ArrowForward,
  Assignment,
  Biotech,
  HomeWork,
  LocalHospital,
  Phone,
  Videocam,
  WhatsApp,
} from "@mui/icons-material";
import { useLanguage } from "../../i18n/LanguageContext";
import { contact_no, contact_nos } from "../../constant";
import { serviceDetailsPath } from "../../customUtils/serviceLinks";
import { openSupportWhatsAppChat } from "../../helper";
import styles from "./css/AboutUs.module.css";

/**
 * Six cards, one per real destination - no invented services.
 *
 * The old `Services7` block printed six template headlines ("Top Level Doctors",
 * "Modern Equipment" ...) that repeated the same paragraph twice and linked
 * three cards to `/service-1`. These link to the pages that actually exist.
 */
const SERVICES = [
  { id: "svc1", href: "/appointment", icon: <Videocam fontSize="small" /> },
  { id: "svc2", href: "/all-departments", icon: <LocalHospital fontSize="small" /> },
  { id: "svc3", href: "/labTest/homepage", icon: <Biotech fontSize="small" /> },
  { id: "svc4", href: serviceDetailsPath({ name: "Physiotherapy", service: "physiotherapy" }), icon: <Accessibility fontSize="small" /> },
  // Nurses have no list page of their own - `pages/nursing-staff/[id].js` is a
  // profile route, so a bare `/nursing-staff` 404s. The nursing care service page
  // hosts the roster (`NursingStaffSection`) and the booking CTA.
  {
    id: "svc5",
    href: serviceDetailsPath({ name: "Nursing Care", service: "nursing-services" }),
    icon: <HomeWork fontSize="small" />,
  },
  { id: "svc6", href: "/all-services", icon: <Assignment fontSize="small" /> },
];

const AboutServices = () => {
  const { t } = useLanguage();
  const telHref = `tel:${String(contact_no).replace(/\s+/g, "")}`;

  return (
    <section className={`${styles.section} ${styles.tint}`}>
      <div className={styles.shell}>
        <div className={styles.servicesHead}>
          <div className={styles.servicesHeadCopy}>
            <p className={styles.eyebrow}>{t("about.services.eyebrow")}</p>
            <h2 className={styles.sectionTitle}>{t("about.services.title")}</h2>
            <p className={styles.servicesSub}>{t("about.services.sub")}</p>
          </div>
          <Link href="/all-services" className={styles.inlineLink}>
            {t("about4.linkServices")}
          </Link>
        </div>

        <ul className={styles.svcGrid}>
          {SERVICES.map((service) => (
            <li key={service.id}>
              <Link href={service.href} className={styles.svcCard}>
                <span className={styles.svcIcon} aria-hidden="true">
                  {service.icon}
                </span>
                <h3 className={styles.svcTitle}>
                  {t(`about.${service.id}.title`)}
                </h3>
                <p className={styles.svcBody}>{t(`about.${service.id}.body`)}</p>
                <span className={styles.svcArrow}>
                  {t("about.services.more")}
                  <ArrowForward fontSize="inherit" />
                </span>
              </Link>
            </li>
          ))}
        </ul>

        {/* Care-team band: one place to ask "who should I see?" - the phone and
            WhatsApp channels the rest of the site already uses. */}
        <div className={styles.carePanel}>
          <div className={styles.careCopy}>
            <p className={styles.careEyebrow}>{t("about.care.eyebrow")}</p>
            <h3 className={styles.careTitle}>{t("about.care.title")}</h3>
            <p className={styles.careBody}>{t("about.care.body")}</p>
            <p className={styles.carePhone}>
              <a href={telHref}>{contact_nos}</a> · {t("s7.time")}
            </p>
          </div>
          <div className={styles.careActions}>
            <a href={telHref} className={styles.careBtn}>
              <Phone fontSize="inherit" />
              {t("about.care.call")}
            </a>
            <button
              type="button"
              className={`${styles.careBtn} ${styles.careBtnGhost}`}
              onClick={() => openSupportWhatsAppChat()}
            >
              <WhatsApp fontSize="inherit" />
              {t("contacts1.whatsapp")}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};

export default AboutServices;
