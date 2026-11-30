import DiscoverMoreComp from "../src/components/discover-more/DiscoverMore";
import ServiceDetailsComp from "../src/components/serviceDetails/ServiceDetailsComponent";
import Layouts from "../src/layout/Layouts";
import PageBanner from "../src/layout/PageBanner";
import { resolveServiceName } from "../src/customUtils/serviceLinks";
import { useRouter } from "next/router";

const AboutUs = () => {
  const router = useRouter();
  // Breadcrumb shows the clean service name (never a raw slug/id).
  const serviceName = resolveServiceName(router.query) || "Our Services";

  return (
    <Layouts>
      <PageBanner
        pageTitle={serviceName}
        motherTitle={"discover-more"}
        url={"discover-more"}
      />
      <ServiceDetailsComp />
    </Layouts>
  );
};

// Server-rendered so the first HTML already carries this service's FAQPage
// JSON-LD: PageStructuredData (rendered outside <NoSsr> in _app.js) reads
// router.query, which is only populated for a server-rendered request. The page
// body stays client-only (NoSsr + redux).
export async function getServerSideProps() {
  return { props: {} };
}

export default AboutUs;
