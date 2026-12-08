import React, { useState } from "react";
import { Container, Row, Col } from "react-bootstrap";
import styles from "../css/VitalOrganCheckUp.module.css";
import Image from "next/image";
import { imageBlurDataUrl } from "../../../constant";
import { MoreButton } from "../common/CommonMethod";

const VitalOrganCheckup = () => {
  const [selectedFilter, setSelectedFilter] = useState("heart");

  // Adding image and text properties to filters
  const filters = [
    {
      label: "Heart",
      category: "heart",
      image: "/images/labtest/vitalOrganCheckup/heart.webp",
      description:
        "Heart checkup measures cholesterol, lipid and related markers that affect cardiovascular risk.",
    },
    {
      label: "Kidney",
      category: "kidney",
      image: "/images/labtest/vitalOrganCheckup/kidney.webp",
      description:
        "Kidney Function Test helps monitor the health of your kidneys.",
    },
    {
      label: "Thyroid",
      category: "thyroid",
      image: "/images/labtest/vitalOrganCheckup/thyroid.webp",
      description:
        "Thyroid tests assess your thyroid function and hormone levels.",
    },
    {
      label: "Sexual",
      category: "sexual",
      image: "/images/labtest/vitalOrganCheckup/sexual.jpeg",
      description:
        "Screening tests for common sexually transmitted infections, with results kept confidential.",
    },
    {
      label: "Vital",
      category: "vital",
      image: "/images/labtest/vitalOrganCheckup/vital.avif",
      description:
        "Vital organ panels group the markers used to check liver, kidney and metabolic function.",
    },
    // Add more filters as needed
  ];

  // Finding the selected filter's details
  const selectedFilterDetails = filters.find(
    (filter) => filter.category === selectedFilter
  );

  return (
    <>
      <Container className="mb-5">
        <div className="row">
          <div className="row">
            <div className="col text-center" style={{ marginTop: "15%" }}>
              <div className={styles.vitalBodyCheckupText}>
                Checkups for Vital body organs
              </div>
              <div className={styles.vitalBodyCheckupSubText}>
                Pick an organ group to see what that panel screens for, then book
                the test when you are ready.
              </div>
            </div>
          </div>

          {/* Filter Buttons */}
          <div className="row mr-auto ml-auto mt-5">
            {filters.map((filter) => (
              <Col xs="auto" key={filter.category}>
                <div
                  className={`rounded-pill labtest-btn  ${styles.filterButton} ${
                    selectedFilter === filter.category ? styles.active : ""
                  }`}
                  onClick={() => setSelectedFilter(filter.category)}
                >
                  {filter.label}
                </div>
              </Col>
            ))}
          </div>

          {/* New Row with Dynamic Image and Text */}
          <Row className="align-items-center mt-5 mx-4">
            <Col xs={12} md={6}>
              <Image
                placeholder="blur"
                blurDataURL={imageBlurDataUrl}
                src={selectedFilterDetails.image}
                alt={`${selectedFilterDetails.label} Image`}
                height={650}
                width={670}
                className="img-fluid rounded"
              />
            </Col>
            <Col xs={12} md={6}>
              <h3>{selectedFilterDetails.label}</h3>
              <p>{selectedFilterDetails.description}</p>
              <Row className="d-flex justify-content-center align-items-center mt-5">
                <MoreButton />
              </Row>
            </Col>
          </Row>
        </div>
      </Container>
    </>
  );
};

export default VitalOrganCheckup;
