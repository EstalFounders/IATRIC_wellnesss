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


import Demo5 from "../pages/demo-5";


const Home = () => {
  return (
    <div id="page" className="page-wrapper demo">
      <Demo5 />
    </div>
  );
};

export default Home;
