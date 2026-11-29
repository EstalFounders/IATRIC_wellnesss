import Image from "next/image";
import React from "react";
import { Groups, HomeWork, LocalHospital, Schedule } from "@mui/icons-material";
import { useLanguage } from "../../i18n/LanguageContext";
import { richText } from "../../i18n/richText";
import { imageBlurDataUrl } from "../../constant";
import styles from "./css/AboutUs.module.css";

/**
 * The four "What you get" answers ship as one sentence each, with the promise
 * bolded: `**7 AM to 10 PM, all 7 days** - book online, by phone or on WhatsApp.`
 * The card layout wants the promise as its title, so this splits the string on
 * the existing marker instead of duplicating the copy in two more i18n keys.
 */
const splitFact = (value) => {
  const text = String(value || "");
  const match = text.match(/^\s*\*\*([^*]+)\*\*\s*[-–—]?\s*([\s\S]*)$/);
  if (!match) return { title: text.trim(), body: "" };
  return {
    title: match[1].trim(),
    body: match[2].replace(/^[-–—]\s*/, "").trim(),
  };
};

const FACT_KEYS = ["about4.w1", "about4.w2", "about4.w3", "about4.w4"];
const FACT_ICONS = [
  <Schedule fontSize="small" key="i1" />,
  <Groups fontSize="small" key="i2" />,
  <HomeWork fontSize="small" key="i3" />,
  <LocalHospital fontSize="small" key="i4" />,
];

const AboutMission = () => {
  const { t } = useLanguage();

  return (
    <section className={`${styles.section} ${styles.tint}`}>
      <div className={styles.shell}>
        <div className={styles.missionGrid}>
          <div>
            <p className={styles.eyebrow}>{t("about4.tag2")}</p>
            <h2 className={styles.sectionTitle}>{t("about4.title2")}</h2>
            <p className={styles.sectionText}>{richText(t("about4.p4"))}</p>
          </div>

          <div className={styles.missionMedia}>
            <Image
              placeholder="blur"
              blurDataURL={imageBlurDataUrl}
              src="/images/emergency_help_700x800.jpg"
              width={540}
              height={617}
              sizes="(max-width: 991px) 92vw, 46vw"
              alt="HealthPath doctor making a home visit"
            />
          </div>
        </div>

        <p className={styles.valuesLabel}>{t("about4.secA")}</p>
        <ul className={styles.valueGrid}>
          {FACT_KEYS.map((key, index) => {
            const fact = splitFact(t(key));
            return (
              <li className={styles.valueCard} key={key}>
                <span className={styles.valueIcon} aria-hidden="true">
                  {FACT_ICONS[index]}
                </span>
                <h3 className={styles.valueTitle}>{fact.title}</h3>
                {fact.body && <p className={styles.valueBody}>{fact.body}</p>}
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
};

export default AboutMission;
