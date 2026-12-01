import { useDoctors } from "../src/customUtils/useDoctors";
import About5 from "../src/components/Common/About-5";
import DepartmentDoctors1 from "../src/components/Department-single/DepartmentDoctors1";
import DepartmentPage from "../src/components/Department-single/DepartmentPage";
import Layouts from "../src/layout/Layouts";
import PageBanner from "../src/layout/PageBanner";
import { useRouter } from "next/router";
import { useEffect, useState } from "react";
import FaqSection from "../src/components/Common/FaqSection";
import { getFaqsForTopic } from "../data/faqs";
import { matchesDepartmentSpeciality } from "../src/components/filterbar/filterDoctors";
import { normalizeDepartmentName } from "../src/components/Common/departmentIcons";
import AnimatedSection from "../public/animation/animationSection/AnimatedSection";
import HowItWorks from "../src/components/Appointment/common/HowItsWorks";

// The speciality name comes from the URL and is copied verbatim from the DB, which
// stores runs of spaces ("Neurology       (Brain & Spine)"), while the doctor row
// holds the same speciality spelled normally ("Neurology (Brain & Spine)"). The
// matching itself is the shared tolerant one from filterDoctors (word based, folds
// "gynaecology"/"gynecology", "obs" -> "obstetrics", suffix forms), so a department
// link written in either spelling still lists its specialists.
//
// Card names that differ from the doctor's stored speciality spelling - these are
// real category hops, not spellings, so they need an explicit alias.
const SPECIALITY_ALIASES = {
  "general medicine": "general physician",
  // "Internal Medicine" is a marketing category with no doctors filed under it, so
  // its page lists the general-physician roster rather than an empty grid.
  "internal medicine": "general physician",
  paediatrics: "pediatrics",
  dermatology: "dermatologist",
};

const DepartmentSingle = () => {
  const { doctors } = useDoctors();
  let filterDoctors;
  const router = useRouter();
  const { serviceName, id } = router.query;
  // Display name: the DB name keeps its casing but carries runs of spaces, so only
  // the whitespace is collapsed ("Our Neurology (Brain & Spine) Specialists").
  const service = serviceName
    ? String(serviceName)
        .replace(/-/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .replace(/\b\w/, (char) => char.toUpperCase())
    : "Department";

  filterDoctors = doctors.filter((doctor) => {
    const names = [service];
    const alias = SPECIALITY_ALIASES[normalizeDepartmentName(service)];
    if (alias) names.push(alias);
    return names.some((name) => matchesDepartmentSpeciality(doctor, name));
  });

  useEffect(() => {
    if (!service) {
      console.log("No service name provided in the URL.");
    } else {
      console.log(`Service Name: ${service}`);
    }
  }, [service]);

  console.log("Doctors:", filterDoctors);

  // FAQs for THIS department only - the same block /faqs shows for this topic.
  // Null for a department without a group of its own, so nothing extra renders.
  const topicFaqs = getFaqsForTopic(serviceName || service);

  return (
    <Layouts>
      <PageBanner
        pageTitle={service}
        motherTitle="Our Departments"
        url="all-departments"
      />
      <DepartmentPage serviceName={service} id={id} />
      <DepartmentDoctors1 serviceName={service} doctors={filterDoctors} />
      {/* Below the specialists list (and its "View All Doctors" button): the
          visitor has seen who is available, so the 3 steps explain what happens
          next. Kept above the department FAQ. */}
      <AnimatedSection animation="fadeInUp" delay={0.1}>
        <HowItWorks
          variant="booking"
          subtitle
          cta="/appointment?service=Book_Consultation"
        />
      </AnimatedSection>

      {/* FAQs for this department only - copy straight from data/faqs.js, so it
          always matches the matching block on /faqs. */}
      {topicFaqs ? (
        <section className="pt-60 pb-60">
          <div className="container">
            <div className="row">
              <div className="col-lg-10 offset-lg-1">
                <FaqSection
                  items={topicFaqs.items}
                  title="Frequently Asked Questions"
                  headingId="faq-department"
                  seeAllHref={`/faqs#${topicFaqs.anchor}`}
                />
              </div>
            </div>
          </div>
        </section>
      ) : null}
    </Layouts>
  );
};

// Server-rendered so the first HTML already carries this department's FAQPage
// JSON-LD: PageStructuredData (rendered outside <NoSsr> in _app.js) reads
// router.query, which is only populated for a server-rendered request. The page
// body stays client-only - doctors come from redux behind <NoSsr>.
export async function getServerSideProps() {
  return { props: {} };
}

export default DepartmentSingle;
