import React from "react";
import { Container, Row, Col } from "react-bootstrap";
import styles from "../css/HealthyBodyCheckup.module.css"; // Import the CSS module
import HealthyBodyCard from "../common/HealthyBodyCard";
import { MoreButton } from "../common/CommonMethod";

// Screening groups actually offered as lab tests. Each card links through to the
// full test list, so the title alone never promises a specific result.
const healthCheckupData = [
  {
    id: 1,
    title: "Full Body Checkup",
    description: "Routine screening across the common blood, sugar and lipid markers.",
    image: "/images/labtest/vitalOrganCheckup/all.jpg",
  },
  {
    id: 2,
    title: "Heart Health",
    description: "Lipid profile and related markers that your doctor reviews for heart risk.",
    image: "/images/labtest/vitalOrganCheckup/heart.webp",
  },
  {
    id: 3,
    title: "Kidney Function",
    description: "Creatinine, urea and electrolyte tests used to check how the kidneys are working.",
    image: "/images/labtest/vitalOrganCheckup/kidney.webp",
  },
  {
    id: 4,
    title: "Thyroid Profile",
    description: "TSH and thyroid hormone tests for tiredness, weight change and thyroid follow-up.",
    image: "/images/labtest/vitalOrganCheckup/thyroid.webp",
  },
  {
    id: 5,
    title: "Vitamin & Nutrition",
    description: "Vitamin D, vitamin B12 and iron studies for fatigue and nutritional deficiency.",
    image: "/images/labtest/vitalOrganCheckup/vital.webp",
  },
  {
    id: 6,
    title: "Sexual Health",
    description: "Confidential screening panels, with reports shared only with you.",
    image: "/images/labtest/vitalOrganCheckup/sexual.jpeg",
  },
];

const HealthyBodyCheckup = () => {
  return (
    <>
      <Container>
        <div className={`row align-items-center mb-5 p-2 ${styles.container}`}>
          <div className="col text-center" style={{ marginTop: "5%" }}>
            <div className={styles.healthyBodyCheckuptext}>
              Checkup for a Healthy Body
            </div>
            <div className={styles.healthyBodyCheckupSubtext}>
              Screening groups built from the tests our doctors order most often.
              Open any group to see the tests included and the price before you
              book.
            </div>
          </div>
        </div>
        <div>
          <Row>
            {healthCheckupData.map((checkup) => (
              <Col key={checkup.id} xs={12} sm={6} md={4} lg={3} className="mb-3">
                <HealthyBodyCard
                  title={checkup.title}
                  description={checkup.description}
                  image={checkup.image}
                />
              </Col>
            ))}
          </Row>
          <Row className="d-flex justify-content-center align-items-center mt-5 mb-5">
            <MoreButton />
          </Row>
        </div>
      </Container>
    </>
  );
};

export default HealthyBodyCheckup;
