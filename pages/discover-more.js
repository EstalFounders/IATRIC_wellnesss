import DiscoverMoreComp from "../src/components/discover-more/DiscoverMore";
import Layouts from "../src/layout/Layouts";
import PageBanner from "../src/layout/PageBanner";

const AboutUs = () => {
  return (
    <Layouts>
      <PageBanner pageTitle="Discover More" />
      <DiscoverMoreComp />
    </Layouts>
  );
};

export default AboutUs;
