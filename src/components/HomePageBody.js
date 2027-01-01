import { useState } from "react";
import Tabs1 from "../components/Common/Tabs-1";
import Demo2Gallery1 from "../components/Demo-2/Demo2Gallery1";
import Demo5Blog1 from "../components/Demo-5/Demo5Blog1";
import Demo5Hero5 from "../components/Demo-5/Demo5Hero5";
import Demo5Pricing3 from "../components/Demo-5/Demo5Pricing3";
import Demo5Services2 from "../components/Demo-5/Demo5Services2";
import Demo5Services1 from "../components/Demo-5/Demo5Services1";
import Demo5WelcomeCard from "../components/Demo-5/Demo5WelcomeCard";
import Layouts from "../layout/Layouts";
import AnimatedSection from "../../public/animation/animationSection/AnimatedSection";
import HowItWorks from "../components/Appointment/common/HowItsWorks";
import BenefitSection from "../components/Appointment/common/BenefitsSection";
import HealthPathTeam from "../components/HealthPathTeam/HealthPathTeam";

// The homepage body, shared by `pages/index.js` and `pages/demo-5.js`.
//
// It lives here (not in a page) so `index.js` no longer imports `pages/demo-5.js`.
// That import used to drag the whole `/demo-5` route - including the
// `getConsultationPricing` helper and therefore mongoose - into the `/` route.
// `pricing` only ever reaches this component as a prop from getStaticProps.
const HomePageBody = ({ pricing }) => {
  const [activeSection, setActiveSection] = useState("home");

  return (
    <Layouts header={1} footer={4} onNavClick={setActiveSection}>
      <>
        {/* Hero - No animation as it's immediately visible. It is the whole
            "upper area" now: the copy of the old "Welcome to Healthpath" card
            (Demo5About2) lives inside it. */}
        <Demo5Hero5 />
        {/* White card back at the old Welcome card's location - now the
            "Find the right doctor" search block. It overlaps the hero photo by
            72 / 56 / 64px, i.e. 32px less than `#hero-5`'s bottom padding, so a
            32px band of photo separates it from the float panel above - see
            `#welcome-5` in customStyle.css.

            Deliberately NOT wrapped in `AnimatedSection` (unlike every section
            below): that wrapper sets a `transform`, which turns it into a
            stacking context, and the search suggestions - absolutely positioned
            and taller than the remaining card - would then paint *under* "OUR
            HEALTHPATH EXPERTS". The card is above the fold next to the hero
            anyway, and the hero itself carries no animation for the same reason. */}
        <Demo5WelcomeCard />
        <AnimatedSection animation="fadeInUp" delay={0.1}>
          <HealthPathTeam />
        </AnimatedSection>
        {/* The 3 booking steps sit right under "OUR HEALTHPATH EXPERTS": the visitor
            has just seen who is available, so this explains what happens next.
            Do not move anything above HealthPathTeam: the hero is now a single
            self-contained card and there is no pulled-up section to overlap. */}
        <AnimatedSection animation="fadeInUp" delay={0.1}>
          <HowItWorks
            variant="booking"
            subtitle
            cta="/appointment?service=Book_Consultation"
          />
        </AnimatedSection>
        {/* "Common Health Concerns" section removed from this page on request.
            The component is shared with `/appointment` (AppointmentPage.js) so it
            still lives in src/components/Appointment/CommonHealthConcern.js - only
            this page's usage is disabled. Uncomment to bring it back. */}
        {/* <AnimatedSection animation="fadeInUp" delay={0.1}>
          <CommonHealthConcerns />
        </AnimatedSection> */}

        <AnimatedSection animation="fadeInUp" delay={0.1}>
          <Demo5Services1 />
        </AnimatedSection>

        <AnimatedSection animation="fadeInUp" delay={0.2}>
          <Demo5Services2 />
        </AnimatedSection>

        <AnimatedSection animation="fadeInUp" delay={0.1}>
          <Tabs1 />
        </AnimatedSection>

        {/* <AnimatedSection animation="fadeInUp" delay={0.3}>
          <About5 />
        </AnimatedSection> */}

        {/* <AnimatedSection animation="fadeInUp" delay={0.2}>
          <Demo5About6 />
        </AnimatedSection> */}

        {/* <AnimatedSection animation="fadeInUp" delay={0.2}>
          <Demo5Doctors1 />
        </AnimatedSection> */}

        <AnimatedSection animation="fadeInUp" delay={0.2}>
          <Demo5Blog1 />
        </AnimatedSection>

        <AnimatedSection animation="fadeInUp" delay={0.1}>
          <Demo5Pricing3 initialPricing={pricing} />
        </AnimatedSection>

        <AnimatedSection
          animation="fadeInUp"
          delay={0.3}
          duration={1.2}
        ></AnimatedSection>

        {/* <AnimatedSection animation="fadeInUp" delay={0.1}>
          <Demo5Pricing3 />
        </AnimatedSection> */}

        <AnimatedSection animation="fadeInUp" delay={0.2}>
          <Demo2Gallery1 />
        </AnimatedSection>

        {/* <AnimatedSection animation="fadeInUp" delay={0.1}>
          <Statistic1 />
        </AnimatedSection> */}

        {/* <AnimatedSection animation="fadeInUp" delay={0.2}>
          <Demo5Contacts1 />
        </AnimatedSection> */}

        {/* <AnimatedSection animation="fadeInUp" delay={0.1}>
          <Banner5 />
        </AnimatedSection>  */}

        <AnimatedSection animation="fadeInUp" delay={0.1}>
          <BenefitSection />
        </AnimatedSection>
      </>
    </Layouts>
  );
};

export default HomePageBody;
