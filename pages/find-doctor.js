import { getSeoStaticProps } from "../src/api/marketing/helpers/seoServer";

// Marketing panel SEO: tags are part of the built HTML (60s refresh).
export const getStaticProps = () => getSeoStaticProps("/find-doctor");

import FindDoctorResults from "../src/components/FindDoctor/FindDoctorResults";
import Layouts from "../src/layout/Layouts";
import PageBanner from "../src/layout/PageBanner";
import AnimatedSection from "../public/animation/animationSection/AnimatedSection";
import HowItWorks from "../src/components/Appointment/common/HowItsWorks";

/**
 * Symptom-first doctor discovery: the homepage "Find the right doctor" search
 * lands here with `?q=<symptom>`, the visitor sees the doctors who can treat
 * that symptom and books from a card. `?speciality=` is also honoured, so the
 * CareMatch dialog and any deep link can point straight at a speciality.
 */
const FindDoctor = () => {
  return (
    <Layouts>
      <PageBanner pageTitle="Find a Doctor" />
      <FindDoctorResults />
      {/* Below the list: the visitor has chosen who can help, so this closes the
          page by explaining what happens once a slot is picked. */}
      <AnimatedSection animation="fadeInUp" delay={0.1}>
        <HowItWorks
          variant="booking"
          subtitle
          cta="/appointment?service=Book_Consultation"
        />
      </AnimatedSection>
    </Layouts>
  );
};

// Server-rendered (see pages/_app.js). The result list itself fills in from the
// URL query on the client (see FindDoctorResults), but the banner, the heading
// and the "how it works" block now arrive with the document.
FindDoctor.allowSsr = true;

export default FindDoctor;
