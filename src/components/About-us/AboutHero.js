import Image from "next/image";
import Link from "next/link";
import React from "react";
import { Schedule, VerifiedUser, Videocam } from "@mui/icons-material";
import { ConsultationButton } from "../Common/commonUi";
import { useLanguage } from "../../i18n/LanguageContext";
import { richText } from "../../i18n/richText";
import { imageBlurDataUrl } from "../../constant";
import styles from "./css/AboutUs.module.css";

/**
 * About page hero.
 *
 * Deliberately NOT <PageBanner>: the shared `#breadcrumb` band paints
 * `public/images/breadcrumb.jpg`, which already contains the HealthPath
 * wordmark - so every page showed the logo twice (navbar + banner) and this
 * route had no hero of its own. Here the breadcrumb is one quiet text line and
 * the H1 (the SEO title) sits next to a real photograph.
 */
const AboutHero = () => {
  const { t } = useLanguage();

  const chips = [
    { icon: <Schedule fontSize="inherit" />, key: "about.hero.chip1" },
    { icon: <VerifiedUser fontSize="inherit" />, key: "about.hero.chip2" },
    { icon: <Videocam fontSize="inherit" />, key: "about.hero.chip3" },
  ];

  return (
    <section className={styles.hero}>
      <div className={styles.heroInner}>
        <ol className={styles.crumbs}>
          <li>
            <Link href="/">{t("breadcrumb.home")}</Link>
          </li>
          <li aria-hidden="true" className={styles.crumbSep}>
            /
          </li>
          <li aria-current="page">{t("banner.About Us", "About Us")}</li>
        </ol>

        <div className={styles.heroGrid}>
          <div>
            <p className={styles.eyebrow}>{t("about.hero.eyebrow")}</p>
            {/* The only H1 on the route. */}
            <h1 className={styles.title}>{t("about4.title1")}</h1>
            <p className={styles.lead}>{richText(t("about4.p1"))}</p>
            <p className={styles.note}>{richText(t("about4.p2"))}</p>

            <ul className={styles.chips}>
              {chips.map((chip) => (
                <li className={styles.chip} key={chip.key}>
                  {chip.icon}
                  {t(chip.key)}
                </li>
              ))}
            </ul>

            <div className={styles.ctaRow}>
              <div className={styles.primary}>
                <ConsultationButton path="/appointment">
                  <span
                    style={{
                      display: "block",
                      width: "100%",
                      color: "#fff",
                      whiteSpace: "normal",
                      overflowWrap: "anywhere",
                      textAlign: "center",
                    }}
                  >
                    {t("about.hero.cta")}
                  </span>
                </ConsultationButton>
              </div>
              <Link href="/all-doctors" className={styles.ghost}>
                {t("about4.linkDoctors")}
              </Link>
            </div>
          </div>

          <div className={styles.heroMedia}>
            <div className={styles.frame}>
              <Image
                placeholder="blur"
                blurDataURL={imageBlurDataUrl}
                src="/images/chief_doctor_700x800.jpg"
                width={540}
                height={617}
                priority
                sizes="(max-width: 991px) 92vw, 46vw"
                className={styles.portrait}
                alt="HealthPath doctor consulting a patient at the clinic"
              />
              <span className={styles.badge}>{t("about.hero.badge")}</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

export default AboutHero;
