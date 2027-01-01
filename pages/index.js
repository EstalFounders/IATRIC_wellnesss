import { getSeoStaticProps } from "../src/api/marketing/helpers/seoServer";

// Marketing panel SEO is read server-side so the tags are part of the built HTML
// and refresh at most every 60s; saving in the panel also triggers an on-demand
// rebuild.
export const getStaticProps = async () => {
  const seo = await getSeoStaticProps("/");

  return {
    ...seo,
    props: { ...seo.props },
  };
};

import HomePageBody from "../src/components/HomePageBody";

// Same body as `/demo-5`, but imported from a shared component rather than from
// the other page file. The old `import Demo5 from "./demo-5"` pulled the whole
// `/demo-5` route - and mongoose, via its getStaticProps helper - into the `/`
// client chunk.
const Home = () => {
  return (
    <div id="page" className="page-wrapper demo">
      {/* The visible hero headline is brand copy ("Welcome to Healthpath"), which
          tells a crawler nothing about what is sold here. This is the page's only
          h1 and states the service + the market, the way a searcher types it.
          `sr-only` is the same utility pages/appointment.js uses. */}
      <h1 className="sr-only">
        Online doctor consultation and home healthcare across India — HealthPath
      </h1>
      <HomePageBody />
    </div>
  );
};

// Google Ads / Search landing page: the hero, fees, phone number and address have
// to be in the HTML for crawlers that do not run JavaScript (see pages/_app.js).
Home.allowSsr = true;

export default Home;
