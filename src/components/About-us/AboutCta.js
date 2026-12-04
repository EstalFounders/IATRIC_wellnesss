import Link from "next/link";
import React from "react";
import { AccessTime, LocationOn, Phone } from "@mui/icons-material";
import { ConsultationButton } from "../Common/commonUi";
import { useLanguage } from "../../i18n/LanguageContext";
import { clinic_address, contact_no } from "../../constant";
import styles from "./css/AboutUs.module.css";

/**
 * Closing band.
 *
 * `Banner-5` used to end the page with a bare photo of the (now removed) stock
 * banner artwork, and `doctors.jpg` turned out to be a collage of doctor cards
 * with captions baked into the pixels - exactly the "text in the image" problem
 * the logo banner had. So the band is painted, not photographed, and repeats the
 * three facts a visitor needs before booking: hours, phone, clinic address.
 */
const AboutCta = () => {
  const { t } = useLanguage();
  const telHref = `tel:${String(contact_no).replace(/\s+/g, "")}`;

  const rows = [
    {
      icon: <AccessTime fontSize="small" />,
      title: t("about.end.hours"),
      detail: t("s7.time"),
    },
    {
      icon: <Phone fontSize="small" />,
      title: contact_no,
      detail: t("about.end.phone"),
    },
    {
      icon: <LocationOn fontSize="small" />,
      title: t("about.end.clinic"),
      detail: clinic_address,
    },
  ];

  return (
    <section className={styles.end}>
      <div className={styles.endInner}>
        <div>
          <p className={styles.endEyebrow}>{t("about.end.eyebrow")}</p>
          <h2 className={styles.endTitle}>{t("about.end.title")}</h2>
          <p className={styles.endBody}>{t("about.end.body")}</p>
          <div className={styles.endCtas}>
            <div className={styles.primary}>
              <ConsultationButton path="/appointment" bgColor="#ffffff" color="#22401a">
                <span
                  style={{
                    display: "block",
                    width: "100%",
                    whiteSpace: "normal",
                    overflowWrap: "anywhere",
                    textAlign: "center",
                  }}
                >
                  {t("common.bookNow")}
                </span>
              </ConsultationButton>
            </div>
            <a href={telHref} className={styles.ghost}>
              <Phone fontSize="inherit" style={{ marginRight: "0.4rem" }} />
              {t("about.care.call")}
            </a>
            <Link href="/contacts-1" className={styles.ghost}>
              {t("about.end.contact")}
            </Link>
          </div>
        </div>

        <div className={styles.endPanel}>
          {rows.map((row) => (
            <div className={styles.endRow} key={row.title}>
              <span aria-hidden="true">{row.icon}</span>
              <div>
                <strong>{row.title}</strong>
                <span>{row.detail}</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};

export default AboutCta;
