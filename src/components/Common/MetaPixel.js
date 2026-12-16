import Script from "next/script";
import { useEffect, useState } from "react";
import { useRouter } from "next/router";
import {
  GA_SKIP_PREFIXES,
  META_CONSENT_EVENT,
  readStoredConsent,
} from "./GoogleAnalytics";

/**
 * Meta (Facebook / Instagram) Pixel, rendered once from pages/_app.js.
 *
 * Google's Consent Mode has no Meta equivalent: the moment `fbq('init', ...)`
 * runs the browser gets an `_fbp` cookie, whether or not the visitor agreed. So
 * the pixel is not merely told about the visitor's choice - it is never
 * requested until the cookie banner has been accepted
 * (`hp_cookie_consent === "granted"`). A visitor who rejects, or who has not
 * answered yet, gets no fbevents.js, no `_fbp` and no PageView.
 *
 * Because of that, the <noscript> fallback image from Meta's snippet is left
 * out on purpose: it fires on every JS-disabled request, where no consent can
 * have been given.
 *
 * Next.js is a single-page app, so - exactly like GoogleAnalytics.js - the
 * initial PageView comes from the init snippet and every later client-side
 * navigation is reported from `routeChangeComplete`.
 *
 * The pixel ID is public by design (it ships in the page HTML).
 */
export const META_PIXEL_ID = "1499039508740383";

const consentGranted = () => readStoredConsent() === "granted";

/**
 * Sends one standard Meta event ("Schedule", "Contact", "Lead", ...). No-op
 * unless the visitor accepted AND the pixel is loaded, so callers never need
 * guards - same contract as trackAdsConversion().
 */
export const metaTrackEvent = (event, params = {}) => {
  if (typeof window === "undefined") return;
  if (!consentGranted()) return;
  if (typeof window.fbq !== "function") return;
  window.fbq("track", event, params);
};

const MetaPixel = () => {
  const router = useRouter();
  // Internal screens must not send their URLs to Meta (same list GA uses).
  const skipped = GA_SKIP_PREFIXES.some((prefix) =>
    (router.pathname || "").startsWith(prefix)
  );
  const [consented, setConsented] = useState(false);

  useEffect(() => {
    // Reads the saved answer on mount (returning visitor) and follows the
    // banner: updateConsent() broadcasts META_CONSENT_EVENT, and `storage`
    // covers an accept/reject made in another tab.
    const sync = () => setConsented(consentGranted());
    sync();
    window.addEventListener(META_CONSENT_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(META_CONSENT_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  useEffect(() => {
    if (skipped || !consented) return undefined;

    const handleRouteChange = (url) => {
      if (typeof window.fbq !== "function") return;
      window.fbq("track", "PageView", { page_path: url });
    };

    router.events.on("routeChangeComplete", handleRouteChange);
    return () => router.events.off("routeChangeComplete", handleRouteChange);
  }, [router.events, skipped, consented]);

  if (skipped || !consented) return null;

  return (
    <Script id="meta-pixel" strategy="afterInteractive">
      {`!function(f,b,e,v,n,t,s)
{if(f.fbq)return;n=f.fbq=function(){n.callMethod?
n.callMethod.apply(n,arguments):n.queue.push(arguments)};
if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';
n.queue=[];t=b.createElement(e);t.async=!0;
t.src=v;s=b.getElementsByTagName(e)[0];
s.parentNode.insertBefore(t,s)}(window, document,'script',
'https://connect.facebook.net/en_US/fbevents.js');
fbq('init', '${META_PIXEL_ID}');
fbq('track', 'PageView');`}
    </Script>
  );
};

export default MetaPixel;
