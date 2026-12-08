import React from "react";
import { useLanguage } from "../../i18n/LanguageContext";
import styles from "./css/AboutUs.module.css";

/**
 * Proof band under the hero.
 *
 * This block used to print four hard numbers (9,629 happy patients / 178+
 * doctors / 20+ specialities / the consultation hours). Those figures were
 * template placeholders, not counts - the platform lists around 30 doctors - so
 * search engines and ad reviewers treated them as a misrepresentation claim.
 * The band now states the same promise with no number at all; the only
 * quantified claim left on the page is the consultation window in
 * `about4.p1`, which is real.
 */
const AboutStats = () => {
  const { t } = useLanguage();

  return (
    <section className={styles.stats} aria-label={t("about.hero.eyebrow")}>
      <div className={styles.shell}>
        <p className={styles.statsLine}>{t("about.stats.line")}</p>
      </div>
    </section>
  );
};

export default AboutStats;
