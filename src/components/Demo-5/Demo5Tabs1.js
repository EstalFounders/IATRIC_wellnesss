import Link from "next/link";
import React from "react";
import Image from "next/image";
import { departmentPath } from "../../customUtils/serviceLinks";

// Real HealthPath departments only - the template tabs (Hematology, MRI,
// X-Ray Diagnostics) advertised services this site does not run.
const tabs = [
  {
    key: "general-physician",
    label: "General Physician",
    title: "General Physician",
    icon: "flaticon-083-stethoscope",
    image: "/images/general_physicians.jpg",
    intro:
      "Our general physicians are the first point of contact for fever, infections, fatigue, blood pressure and everyday health problems. Consult online or in clinic and get lab tests, prescriptions and follow-up scheduling in the same visit.",
    points: [
      "Fever, cold, cough and infections",
      "Blood pressure and diabetes review",
      "Preventive health checkup advice",
      "Prescription refills and follow-up",
      "Lab test and report explanation",
      "Referral to the right specialist",
    ],
  },
  {
    key: "pediatrics",
    label: "Pediatrics",
    title: "Pediatrics",
    icon: "flaticon-016-doctor-1",
    image: "/images/pediatrics_700x700.jpg",
    intro:
      "Pediatric care at HealthPath covers newborn checks, growth and development monitoring, immunisation schedules and common childhood illnesses, with parents involved at every step.",
    points: [
      "Newborn and well-child visits",
      "Growth and development tracking",
      "Immunisation schedule guidance",
      "Fever, cough and infection care",
      "Nutrition and feeding advice",
      "Adolescent health concerns",
    ],
  },
  {
    key: "cardiology",
    label: "Cardiology",
    title: "Cardiology",
    icon: "flaticon-005-blood-donation-3",
    image: "/images/cardiology_700x700.jpg",
    intro:
      "Cardiology consultations cover blood pressure, cholesterol, chest discomfort, palpitations and follow-up after a cardiac event, with your ECG, echo and lab reports reviewed during the appointment.",
    points: [
      "High blood pressure management",
      "Chest pain and palpitations review",
      "Cholesterol and lipid profile advice",
      "ECG and echo report review",
      "Post-cardiac-event follow-up",
      "Heart-healthy lifestyle planning",
    ],
  },
  {
    key: "orthopaedics",
    label: "Orthopaedics",
    title: "Orthopaedics",
    icon: "flaticon-026-bones",
    image: "/images/orthopedics.jpg",
    intro:
      "Orthopaedic consultations cover joint and back pain, sports injuries, fractures and posture problems. Your X-ray and MRI reports are reviewed during the visit and the treatment options are explained in plain language.",
    points: [
      "Knee, hip and shoulder pain",
      "Back and neck pain",
      "Sports and overuse injuries",
      "Fracture and post-injury follow-up",
      "Arthritis and osteoporosis care",
      "X-ray and MRI report review",
    ],
  },
];

const Demo5Tabs1 = () => {
  return (
    <section id="tabs-1" className="wide-100 tabs-section division">
      <div className="container">
        <div className="row">
          <div className="col-md-12">
            {/* TABS NAVIGATION */}
            <div id="tabs-nav" className="list-group text-center">
              <ul className="nav nav-pills" id="pills-tab">
                {tabs.map((tab, index) => (
                  <li className="nav-item icon-xs" key={tab.key}>
                    <Link legacyBehavior href="#">
                      <a
                        className={`nav-link${index === 0 ? " active" : ""}`}
                        href={`#tab-${index + 1}`}
                      >
                        <span className={tab.icon} />
                        {tab.label}
                      </a>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
            {/* END TABS NAVIGATION */}
            {/* TABS CONTENT */}
            <div className="tab-content" id="pills-tabContent">
              {tabs.map((tab, index) => (
                <div
                  className={`tab-pane fade${index === 0 ? " show active" : ""}`}
                  id={`tab-${index + 1}`}
                  role="tabpanel"
                  aria-labelledby={`tab${index + 1}-list`}
                  key={tab.key}
                >
                  <div className="row d-flex align-items-center">
                    {/* TAB IMAGE */}
                    <div className="col-lg-6">
                      <div className="tab-img">
                        <Image
                          src={tab.image}
                          alt={`${tab.title} consultation at HealthPath`}
                          width={400}
                          height={300}
                          priority={false}
                          loading="lazy"
                          className="img-fluid"
                        />
                      </div>
                    </div>
                    {/* TAB TEXT */}
                    <div className="col-lg-6">
                      <div className="txt-block pc-30">
                        <h3 className="h3-md steelblue-color">{tab.title}</h3>
                        <p className="mb-30">{tab.intro}</p>
                        {/* Options List */}
                        <div className="row">
                          <div className="col-xl-6">
                            {tab.points.slice(0, 3).map((point) => (
                              <div className="box-list" key={point}>
                                <div className="box-list-icon blue-color">
                                  <i className="fas fa-angle-double-right" />
                                </div>
                                <p className="p-sm">{point}</p>
                              </div>
                            ))}
                          </div>
                          <div className="col-xl-6">
                            {tab.points.slice(3).map((point) => (
                              <div className="box-list" key={point}>
                                <div className="box-list-icon blue-color">
                                  <i className="fas fa-angle-double-right" />
                                </div>
                                <p className="p-sm">{point}</p>
                              </div>
                            ))}
                          </div>
                        </div>
                        {/* End Options List */}
                        {/* Button */}
                        <Link legacyBehavior href={departmentPath(tab.title)}>
                          <a className="btn btn-blue blue-hover mt-30">
                            View More Details
                          </a>
                        </Link>
                      </div>
                    </div>
                    {/* END TAB TEXT */}
                  </div>
                </div>
              ))}
            </div>
            {/* END TABS CONTENT */}
          </div>
        </div>
        {/* End row */}
      </div>
      {/* End container */}
    </section>
  );
};

export default Demo5Tabs1;

