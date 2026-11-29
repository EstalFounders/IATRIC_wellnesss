import React from "react";
import {
  AccessTime,
  FavoriteBorder,
  Groups,
  LocalHospital,
} from "@mui/icons-material";
import { useLanguage } from "../../i18n/LanguageContext";
import styles from "./css/AboutUs.module.css";

/**
 * Four-number proof band under the hero.
 *
 * The numbers are rendered statically (the old `Statistic1` block animated them
 * from 0, so the SSR HTML said "0" and the page shifted when the count finished -
 * and it printed the patients figure as the typo "9, 629"). `178+` and `20+` are
 * written with the plus sign because they are rounded promises, not counts.
 */
const AboutStats = () => {
  const { t } = useLanguage();

  const stats = [
    {
      icon: <FavoriteBorder fontSize="small" />,
      value: "9,629",
      label: t("demo5.stat.happyPatients"),
    },
    {
      icon: <Groups fontSize="small" />,
      value: "178+",
      label: t("demo5.stat.qualifiedDoctors"),
    },
    {
      icon: <LocalHospital fontSize="small" />,
      value: "20+",
      label: t("about.stat.specialities"),
    },
    {
      icon: <AccessTime fontSize="small" />,
      value: t("about.stat.hours"),
      label: t("about.stat.availability"),
    },
  ];

  return (
    <section className={styles.stats} aria-label={t("about.hero.eyebrow")}>
      <div className={styles.shell}>
        <div className={styles.statGrid}>
          {stats.map((stat) => (
            <div className={styles.statCard} key={stat.label}>
              <span className={styles.statIcon} aria-hidden="true">
                {stat.icon}
              </span>
              <div>
                <p className={styles.statValue}>{stat.value}</p>
                <p className={styles.statLabel}>{stat.label}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};

export default AboutStats;
