// Server-only: the getStaticProps payload for the homepage routes (`/` and
// `/demo-5`).
//
// This module exists so the two page files never import the mongoose-backed
// helpers next to a React component. Webpack bundles every import of a page
// module into that page's *client* chunk - which is exactly how
// `mongoose/dist/browser.umd.js` ended up shipping to the browser. Page files
// now import only this file from server code, and only inside getStaticProps,
// which Next strips from the client bundle.
import { getSeoMetadataForPath } from "../api/marketing/helpers/seoServer";
import { getConsultationPricing } from "../lib/consultationPricingServer";

// Marketing panel SEO + the prices the "Healthpath pricing" table prints. Both
// are read server-side, so the tags AND the amounts travel with the page (60s
// refresh) - a cold visit never sees a "Loading..." price cell.
export const getHomePageStaticProps = async (path = "/") => {
  const [seoMetadata, pricing] = await Promise.all([
    getSeoMetadataForPath(path),
    getConsultationPricing(),
  ]);

  return { props: { seoMetadata, pricing }, revalidate: 60 };
};
