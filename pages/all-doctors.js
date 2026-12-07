import { getSeoStaticProps } from "../src/api/marketing/helpers/seoServer";

// Marketing panel SEO: tags are part of the built HTML (60s refresh).
export const getStaticProps = () => getSeoStaticProps("/all-doctors");


import AllDoctorsDoctors3 from "../src/components/All-doctors/AllDoctorsDoctors3";
import Statistic1 from "../src/components/Common/Statistic-1";
import Layouts from "../src/layout/Layouts";
import PageBanner from "../src/layout/PageBanner";
import AnimatedSection from "../public/animation/animationSection/AnimatedSection";
import HowItWorks from "../src/components/Appointment/common/HowItsWorks";

const AllDoctors = () => {
  return (
    <Layouts>
      <PageBanner pageTitle="Meet the Doctors" />
      <h1 className="sr-only">
        Top Doctors for Online & In-Clinic Medical Consultations
      </h1>
      <AllDoctorsDoctors3 />
      {/* Below the list: the visitor has browsed who is available, so this closes
          the page by explaining what happens once a doctor is picked. */}
      <AnimatedSection animation="fadeInUp" delay={0.1}>
        <HowItWorks
          variant="booking"
          subtitle
          cta="/appointment?service=Book_Consultation"
        />
      </AnimatedSection>
      {/* <Statistic1 /> */}
    </Layouts>
  );
};

// Server-rendered: ad destination (pages/_app.js).
AllDoctors.allowSsr = true;

export default AllDoctors;
