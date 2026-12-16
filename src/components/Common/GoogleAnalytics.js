import Script from "next/script";
import { useEffect } from "react";
import { useRouter } from "next/router";

/**
 * Google Analytics 4 (gtag.js), rendered once from pages/_app.js.
 *
 * Next.js is a single-page app: the browser loads the document once and every
 * later navigation is client side, so GA4 - which only reports the URL of the
 * initial load by itself - would see nothing but landing pages. The
 * `routeChangeComplete` hook below sends the follow-up `config` call that
 * records each new path as a page_view.
 *
 * The measurement ID is public by design (it ships in the page HTML).
 */
export const GA_MEASUREMENT_ID = "G-7HL3FQZ6QC";

/**
 * Google Ads conversion ID ("AW-123456789"). Empty until the Ads account exists:
 * every branch below is then skipped and the site behaves exactly as before, so
 * shipping this now costs nothing and the day the account is opened only
 * NEXT_PUBLIC_GOOGLE_ADS_ID (plus the labels below) has to be set.
 */
export const GOOGLE_ADS_ID = process.env.NEXT_PUBLIC_GOOGLE_ADS_ID || "";

/**
 * One entry per Google Ads conversion action ("label" part of AW-ID/label).
 * Empty label = that action is not configured yet and nothing is sent.
 */
export const ADS_CONVERSION_LABELS = {
  // A paid appointment was confirmed (the only action worth bidding on).
  appointmentBooked: process.env.NEXT_PUBLIC_AW_LABEL_APPOINTMENT || "",
  phoneClick: process.env.NEXT_PUBLIC_AW_LABEL_CALL || "",
  callClick: process.env.NEXT_PUBLIC_AW_LABEL_CALL || "",
  whatsappClick: process.env.NEXT_PUBLIC_AW_LABEL_WHATSAPP || "",
  contactSubmitted: process.env.NEXT_PUBLIC_AW_LABEL_CONTACT || "",
};

/** localStorage key holding the visitor's cookie choice ("granted" / "denied"). */
export const CONSENT_STORAGE_KEY = "hp_cookie_consent";

/**
 * Window event fired by updateConsent() when the visitor's choice changes.
 * MetaPixel.js (which cannot use Consent Mode) listens for it to load the pixel
 * the moment the banner is accepted. Declared here, not in MetaPixel.js, so
 * GoogleAnalytics does not have to import the module that imports it.
 */
export const META_CONSENT_EVENT = "hp:consent-updated";

/** The visitor's saved cookie choice, or null when they have not answered yet. */
export const readStoredConsent = () => {
  if (typeof window === "undefined") return null;
  try {
    const stored = window.localStorage.getItem(CONSENT_STORAGE_KEY);
    return stored === "granted" || stored === "denied" ? stored : null;
  } catch (_) {
    return null;
  }
};

/**
 * Pushes the choice into Google Consent Mode v2. Until the visitor accepts,
 * analytics_storage / ad_storage / ad_user_data / ad_personalization stay denied,
 * which is what India's DPDP Act 2023 (notice + purpose-limited consent) and the
 * EEA/UK consent rules require. Google still receives cookieless pings, so Ads
 * reporting keeps working with modelled conversions.
 */
export const updateConsent = (granted) => {
  if (typeof window === "undefined" || typeof window.gtag !== "function") return;
  const value = granted ? "granted" : "denied";
  window.gtag("consent", "update", {
    ad_storage: value,
    ad_user_data: value,
    ad_personalization: value,
    analytics_storage: value,
  });
  // Meta Pixel has no Consent Mode of its own (see MetaPixel.js): the pixel only
  // loads after the visitor has accepted, so it has to be told when that happens -
  // or that the answer changed from a previous visit.
  window.dispatchEvent(
    new CustomEvent(META_CONSENT_EVENT, { detail: granted })
  );
};

/**
 * Sends a Google Ads conversion for one of ADS_CONVERSION_LABELS. No-op when the
 * Ads ID/label is not configured or gtag has not loaded, so callers never need to
 * guard.
 */
export const trackAdsConversion = (action, params = {}) => {
  const label = ADS_CONVERSION_LABELS[action];
  if (!GOOGLE_ADS_ID || !label) return;
  if (typeof window === "undefined" || typeof window.gtag !== "function") return;
  if (readStoredConsent() !== "granted") return;
  window.gtag("event", "conversion", {
    send_to: `${GOOGLE_ADS_ID}/${label}`,
    event_category: "lead",
    ...params,
  });
};

export const trackLeadAction = (action, placement) => {
  trackAdsConversion(action, {
    placement: String(placement || "unknown").slice(0, 80),
    route: typeof window !== "undefined" ? window.location.pathname : "",
  });
};

// Internal screens must not pollute the property: the super-admin / marketing
// panels and the doctor register flow, plus the full-screen meeting room.
// Exported because the client error reporter (src/lib/clientError.js) has to skip
// exactly the same routes when it sends its GA events.
export const GA_SKIP_PREFIXES = [
  "/superAdmin",
  "/marketing",
  "/registerDoc",
  "/meeting/",
];

const GoogleAnalytics = () => {
  const router = useRouter();
  const skipped = GA_SKIP_PREFIXES.some((prefix) =>
    (router.pathname || "").startsWith(prefix)
  );

  useEffect(() => {
    if (skipped) return undefined;

    const handleRouteChange = (url) => {
      if (typeof window.gtag !== "function") return;
      window.gtag("config", GA_MEASUREMENT_ID, { page_path: url });
    };

    router.events.on("routeChangeComplete", handleRouteChange);
    return () => router.events.off("routeChangeComplete", handleRouteChange);
  }, [router.events, skipped]);

  if (skipped) return null;

  return (
    <>
      <Script
        id="ga-gtag-loader"
        src={`https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}`}
        strategy="afterInteractive"
      />
      <Script id="ga-gtag-init" strategy="afterInteractive">
        {`window.dataLayer = window.dataLayer || [];
function gtag(){dataLayer.push(arguments);}
gtag('js', new Date());
// Consent Mode v2. Everything is denied by default and only the cookie banner
// (src/components/Common/CookieConsent.js) can upgrade it, after the visitor has
// actually answered. Reading the saved answer here - before the first config -
// keeps a returning visitor from being tracked as "denied" for one page view.
gtag('consent', 'default', {
  ad_storage: 'denied',
  ad_user_data: 'denied',
  ad_personalization: 'denied',
  analytics_storage: 'denied',
  wait_for_update: 500,
});
try {
  if (window.localStorage.getItem('${CONSENT_STORAGE_KEY}') === 'granted') {
    gtag('consent', 'update', {
      ad_storage: 'granted',
      ad_user_data: 'granted',
      ad_personalization: 'granted',
      analytics_storage: 'granted',
    });
  }
} catch (e) {}
gtag('config', '${GA_MEASUREMENT_ID}');${
          GOOGLE_ADS_ID ? `\ngtag('config', '${GOOGLE_ADS_ID}');` : ""
        }`}
      </Script>
    </>
  );
};

export default GoogleAnalytics;
