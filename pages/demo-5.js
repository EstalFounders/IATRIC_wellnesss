import { getSeoMetadataForPath } from "../src/api/marketing/helpers/seoServer";
import { getConsultationPricing } from "../src/lib/consultationPricingServer";

// Marketing panel SEO + the prices the "Healthpath pricing" table prints. Both
// are read server-side, so the tags AND the amounts travel with the page (60s
// refresh) - a cold visit never sees a "Loading..." price cell.
export const getStaticProps = async () => {
  const [seoMetadata, pricing] = await Promise.all([
    getSeoMetadataForPath("/demo-5"),
    getConsultationPricing(),
  ]);

  return { props: { seoMetadata, pricing }, revalidate: 60 };
};

import { useEffect, useState } from "react";
import About5 from "../src/components/Common/About-5";
import Banner5 from "../src/components/Common/Banner-5";
import Statistic1 from "../src/components/Common/Statistic-1";
import Tabs1 from "../src/components/Common/Tabs-1";
import Demo2Gallery1 from "../src/components/Demo-2/Demo2Gallery1";
import Demo5About6 from "../src/components/Demo-5/Demo5About6";
import Demo5Blog1 from "../src/components/Demo-5/Demo5Blog1";
import Demo5Contacts1 from "../src/components/Demo-5/Demo5Contacts1";
import Demo5Doctors1 from "../src/components/Demo-5/Demo5Doctors1";
import Demo5Hero5 from "../src/components/Demo-5/Demo5Hero5";
import Demo5Pricing3 from "../src/components/Demo-5/Demo5Pricing3";
import Demo5Services2 from "../src/components/Demo-5/Demo5Services2";
import Demo5Services1 from "../src/components/Demo-5/Demo5Services1";
import Demo5WelcomeCard from "../src/components/Demo-5/Demo5WelcomeCard";
import Layouts from "../src/layout/Layouts";
import { eventEmitter } from "../src/constant";
import cartEventEmitter from "../src/eventEmitter/CartEventEmitter";
import HomepageComp from "../src/components/labTestComponent/HomepageComp";
import AnimatedSection from "../public/animation/animationSection/AnimatedSection";
import HowItWorks from "../src/components/Appointment/common/HowItsWorks";
import BenefitSection from "../src/components/Appointment/common/BenefitsSection";
import FaqSection from "../src/components/Appointment/common/FAQComponent";
// Disabled with the "Common Health Concerns" section below - the component is
// still rendered on /appointment, so it stays in the repo.
// import CommonHealthConcerns from "../src/components/Appointment/CommonHealthConcern";
import HealthPathTeam from "../src/components/HealthPathTeam/HealthPathTeam";

const Demo5 = ({ pricing }) => {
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

export default Demo5;
