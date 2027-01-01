import { getHomePageStaticProps } from "../src/lib/homePageServer";

// Marketing panel SEO + the prices the "Healthpath pricing" table prints. Both
// are read server-side, so the tags AND the amounts travel with the page (60s
// refresh) - a cold visit never sees a "Loading..." price cell.
export const getStaticProps = () => getHomePageStaticProps("/demo-5");

import HomePageBody from "../src/components/HomePageBody";

// `/demo-5` and `/` render the same body (see src/components/HomePageBody.js).
// It is a separate module so neither page has to import the other - that import
// used to put the whole home route's server dependencies in both chunks.
const Demo5 = ({ pricing }) => <HomePageBody pricing={pricing} />;

export default Demo5;
