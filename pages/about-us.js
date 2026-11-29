import { getSeoStaticProps } from "../src/api/marketing/helpers/seoServer";
import AboutCta from "../src/components/About-us/AboutCta";
import AboutDoctors from "../src/components/About-us/AboutDoctors";
import AboutHero from "../src/components/About-us/AboutHero";
import AboutMission from "../src/components/About-us/AboutMission";
import AboutServices from "../src/components/About-us/AboutServices";
import AboutStats from "../src/components/About-us/AboutStats";
import AboutSteps from "../src/components/About-us/AboutSteps";
import styles from "../src/components/About-us/css/AboutUs.module.css";
import Layouts from "../src/layout/Layouts";

// Marketing panel SEO: tags are part of the built HTML (60s refresh).
export const getStaticProps = () => getSeoStaticProps("/about-us");

/**
 * About page.
 *
 * Built from purpose-made blocks (`src/components/About-us/*`) instead of the
 * template demo sections: the route used to open with the shared `PageBanner`
 * (whose background JPEG has the wordmark baked in) and then repeated the
 * generic `info-4` / `statistic-1` / `video-2` / `services-7` / `banner-5`
 * blocks, which is why it measured ~5,700px on desktop and printed the logo
 * twice. The page H1 lives in <AboutHero>; this route's JSON-LD comes from
 * src/components/Common/PageStructuredData.js, which _app renders outside
 * <NoSsr>, so it is part of the SSR HTML.
 */
const AboutUs = () => {
  return (
    <Layouts>
      <div className={styles.page}>
        <AboutHero />
        <AboutStats />
        <AboutMission />
        <AboutSteps />
        <AboutServices />
        <AboutDoctors />
        <AboutCta />
      </div>
    </Layouts>
  );
};

export default AboutUs;
