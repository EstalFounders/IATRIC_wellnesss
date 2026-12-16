import Link from "next/link";
import { useEffect, useState } from "react";
import styles from "./css/CookieConsent.module.css";
import {
  CONSENT_STORAGE_KEY,
  readStoredConsent,
  updateConsent,
} from "./GoogleAnalytics";

/**
 * Cookie / privacy notice, rendered once from pages/_app.js.
 *
 * Google Consent Mode v2 starts everything as "denied" (see GoogleAnalytics.js);
 * this banner is the only place that can grant it, and only after the visitor has
 * answered. Nothing is pre-ticked and "Reject non-essential" is as easy as
 * "Accept all", which is what the DPDP Act 2023 notice/consent requirement and the
 * EEA/UK rules expect.
 *
 * It is deliberately delayed by ~1s: the hero CTA should not be covered while the
 * page is still painting, and a first-paint banner measurably hurts LCP on 4G.
 */
const CookieConsent = () => {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    // Returning visitor: re-apply the saved answer (gtag has already read it, this
    // is the belt-and-braces path for a consent that Google expired) and stay out
    // of the way.
    if (readStoredConsent()) {
      updateConsent(readStoredConsent() === "granted");
      return undefined;
    }

    const timer = setTimeout(() => setVisible(true), 1000);
    return () => clearTimeout(timer);
  }, []);

  const decide = (granted) => {
    try {
      window.localStorage.setItem(
        CONSENT_STORAGE_KEY,
        granted ? "granted" : "denied"
      );
    } catch (_) {
      /* private mode: the choice then only lasts for this page view */
    }
    updateConsent(granted);
    setVisible(false);
  };

  if (!visible) return null;

  return (
    <div
      className={styles.banner}
      role="dialog"
      aria-label="Cookie and privacy notice"
      data-testid="cookie-consent"
    >
      <p className={styles.text}>
        We use essential cookies to run the site and, if you allow it, analytics
        and ad-measurement cookies (Google, Meta) to see which pages help people
        reach a doctor. Health details you
        share for a consultation are handled as described in our{" "}
        <Link legacyBehavior href="/privacy-policy">
          <a className={styles.link}>Privacy Policy</a>
        </Link>
        .
      </p>
      <div className={styles.actions}>
        <button
          type="button"
          className={styles.reject}
          onClick={() => decide(false)}
        >
          Reject non-essential
        </button>
        <button
          type="button"
          className={styles.accept}
          onClick={() => decide(true)}
        >
          Accept all
        </button>
      </div>
    </div>
  );
};

export default CookieConsent;
