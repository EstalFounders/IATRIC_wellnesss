import Link from "next/link";
import { Container } from "react-bootstrap";
import styles from "../css/ViewDetails.module.css";
import { FaUserGroup } from "react-icons/fa6";
import Image from "next/image";
import {
  FaSyringe,
  FaClipboardList,
  FaUtensils,
  FaVenusMars,
  FaTint,
  FaChild,
} from "react-icons/fa";
import { useEffect, useState } from "react";
import {
  useAddToCart,
} from "../common/CommonMethod";
import {
  calculateParameters,
  formatPreparationRequired,
  getHealthCheckupData,
  MoreButton,
} from "../../labTestComponent/common/CommonMethod";
import { Snackbar } from "@mui/material";
import {
  price_symbol,
  imageBlurDataUrl,
  MEDICINE_ORDERS_ENABLED,
} from "../../../constant";
import { useSelector } from "react-redux";
import { ConsultationButton } from "../../Common/commonUi";
import HealthCheckupCard from "../../labTestComponent/common/HealthCheckupCard";

const ViewDetails = () => {
  const medicine = useSelector((state) => state.medicineDetails?.medicineDetail) || {};
  const [storedData, setStoredData] = useState();
  const [expandedTestIndex, setExpandedTestIndex] = useState(null);

  const handleToggle = (index) => {
    setExpandedTestIndex(expandedTestIndex === index ? null : index);
  };

  const { snackbarOpen, isClicked, handleAddToCart, handleSnackbarClose } =
    useAddToCart();

  console.log(medicine, "healthCheckupData IN VIEW DETAILS");

  // A direct page load has no selected medicine in the store.
  if (!medicine.title) {
    return (
      <div style={{ padding: "80px 20px", textAlign: "center" }}>
        <p>This medicine could not be found.</p>
        <Link href="/medicine/homepage">Browse medicines</Link>
      </div>
    );
  }

  return (
    <div>
      {/* First Section */}

      {/* Second Section */}
      <div className={`row mt-4 ${styles.viewDetailsSecondSec}`}>
        {/* Product Card */}
        <div className={`col-12 col-md-6 mb-3 ${styles.productCard}`}>
          {/* Title */}
          <div className={`mt-4 text-center ${styles.productTitle}`}>
            {medicine.title}
          </div>

          {/* Price Details. Hidden while ordering is off: the price fields on this
              catalogue are not populated, so the block used to render "₹ NaN" and
              "M.R.P: ₹ NaN" - a broken-looking page a landing-page review rejects. */}
          {MEDICINE_ORDERS_ENABLED && (
            <div
              className={`d-flex align-items-center justify-content-center mb-3 mt-4 ${styles.priceDetails}`}
            >
              {/* Discount */}
              <span className={`${styles.discount} me-2`}>
                -{medicine.discount}%
              </span>

              {/* Current Price */}
              <span className={`${styles.currentPrice} me-2`}>
                {price_symbol}
                {medicine.price}
              </span>

              {/* Original Price */}
              <span className={`${styles.originalPrice} me-2`}>
                M.R.P: {price_symbol}
                {medicine.price}
              </span>

              {/* Divider */}
              <div
                className={`vr ${styles.divider} mx-2 d-none d-md-inline-block`}
              ></div>

              {/* Booking Info */}
              <span className={`${styles.bookingInfo} d-flex align-items-center`}>
                <FaUserGroup className="mr-2" />
                Dispensed against a valid prescription
              </span>
            </div>
          )}

          {/* Ordering is off (see MEDICINE_ORDERS_ENABLED in src/constant.js):
              prescription medicines cannot be sold online in India, so the patient
              CTA is a consultation with a registered doctor instead of a cart. */}
          {MEDICINE_ORDERS_ENABLED ? (
            <div
              className="mt-3 bg-success"
              onClick={() => handleAddToCart({ medicine })}
            >
              <ConsultationButton>ADD TO CART</ConsultationButton>
            </div>
          ) : (
            <div className="mt-3 text-center">
              <ConsultationButton path="/appointment?service=Book_Consultation">
                Consult a doctor
              </ConsultationButton>
              <p className={`${styles.bookingInfo} mt-2 mb-0`}>
                HealthPath does not sell medicines online. A registered doctor can
                issue a prescription during your consultation, which you can take
                to any pharmacy.
              </p>
            </div>
          )}
        </div>

        {/* Image Section */}
        <div className="col-12 col-md-6 position-relative d-flex justify-content-center align-items-center">
          <Image
            placeholder="blur"
            blurDataURL={imageBlurDataUrl}
            width={200}
            height={200}
            src="/images/labtest/viewDetails/foreGroundImage.png"
            alt="Foreground Image"
            className={`img-fluid ${styles.foregroundImage}`}
          />
        </div>
      </div>
      {/* test description */}
      <div className="w-75 mr-auto ml-auto mt-5 mb-5">
        {medicine.description}
      </div>
      {/* test details */}
      <div
        className={`d-flex flex-wrap justify-content-center mt-5 ${styles.testDetails}`}
      >
        {/* Includes */}

        {/* Reports in */}
        <div className="col-12 col-sm-6 col-lg-4 mb-3">
          <div
            className={`d-flex align-items-center p-3 border rounded ${styles.prequisiteContainer}`}
          >
            <FaClipboardList size={24} className="me-3" />
            <div className="ml-3">
              <div className={`${styles.detailsSmallText}`}>Reports in</div>
              <div className={`mb-0 ${styles.detailsSmallTextValue}`}>
                {medicine.reports_within}
              </div>
            </div>
          </div>
        </div>

        {/* Sample Required */}
        <div className="col-12 col-sm-6 col-lg-4 mb-3">
          <div
            className={`d-flex align-items-center p-3 border rounded ${styles.prequisiteContainer}`}
          >
            <FaTint size={24} className="me-3" />
            <div className="ml-3">
              <div className={`${styles.detailsSmallText}`}>
                Sample Required
              </div>
              <div className={`mb-0 ${styles.detailsSmallTextValue}`}>
                {formatPreparationRequired(medicine.sample_required)}
              </div>
            </div>
          </div>
        </div>

        {/* Fasting */}
        <div className="col-12 col-sm-6 col-lg-4">
          <div
            className={`d-flex align-items-center p-3 border rounded ${styles.prequisiteContainer}`}
          >
            <FaUtensils size={24} className="me-3" />
            <div className="ml-3">
              <div className={`${styles.detailsSmallText}`}>Fasting</div>
              <div className={`mb-0 ${styles.detailsSmallTextValue}`}>
                {formatPreparationRequired(
                  medicine.preparation_required
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Gender */}
        <div className="col-12 col-sm-6 col-lg-4 mb-3">
          <div
            className={`d-flex align-items-center p-3 border rounded ${styles.prequisiteContainer}`}
          >
            <FaVenusMars size={24} className="me-3" />
            <div className="ml-3">
              <div className={`${styles.detailsSmallText}`}>Gender</div>
              <div className={`mb-0 ${styles.detailsSmallTextValue}`}>Both</div>
            </div>
          </div>
        </div>

        {/* Age */}
        <div className="col-12 col-sm-6 col-lg-4 mb-3">
          <div
            className={`d-flex align-items-center p-3 border rounded ${styles.prequisiteContainer}`}
          >
            <FaChild size={24} className="me-3" />
            <div className="ml-3">
              <div className={`${styles.detailsSmallText}`}>Age</div>
              <div className={`mb-0 ${styles.detailsSmallTextValue}`}>5+</div>
            </div>
          </div>
        </div>
      </div>
      <div className={`${styles.testDetails}`}>
        {healthCheckupData.faqs && healthCheckupData.faqs.length > 0
          ? healthCheckupData.faqs.map((faq, index) => (
              <div key={faq._id} className={`mb-1`}>
                {/* Accordion Header */}
                <div
                  className={`p-3 d-flex justify-content-between align-items-center ${styles.testIncludedContainer}`}
                  onClick={() => handleToggle(index)}
                  style={{ cursor: "pointer" }}
                >
                  <div className={`mb-0 ${styles.testIncludedName}`}>
                    {faq.question}
                  </div>
                  <span>{expandedTestIndex === index ? "-" : "+"}</span>
                </div>

                {/* Accordion Body */}
                {expandedTestIndex === index && (
                  <div className="p-3 border border-top-0 rounded-bottom">
                    <p className={styles.testIncludedDesc}>{faq.answer}</p>

                    {/* Parameters */}
                    {/* <ul className="list-unstyled">
                      {includedTest.parameters.map((parameter, j) => (
                        <li key={j} className={styles.testIncludedDesc}>
                          {parameter}
                        </li>
                      ))}
                    </ul> */}
                  </div>
                )}
              </div>
            ))
          : "No FAQS available for this test."}
        <div className={`ml-2 ${styles.relatedTestText}`}>
          Frequently Booked
        </div>
        <div className="d-flex flex-wrap mb-5">
          {console.log(storedData, "ehatl fadlaj")}
          {storedData
            ? storedData.map((checkup) => (
                <div key={checkup._id} className="col-12 col-sm-6 col-md-4 p-2">
                  <HealthCheckupCard healthCheckupData={checkup} />
                </div>
              ))
            : ""}
        </div>
      </div>
      <div className="d-flex justify-content-center">
        <MoreButton />
      </div>
      {snackbarOpen && (
        <Snackbar
          open={snackbarOpen}
          autoHideDuration={3000}
          onClose={handleSnackbarClose}
          message="Item added to cart"
        />
      )}
    </div>
  );
};

export default ViewDetails;
