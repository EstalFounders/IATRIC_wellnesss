import Link from "next/dist/client/link";
import React, { useState } from "react";
import { Col, Row } from "react-bootstrap";
import {
  FaFacebook,
  FaInstagram,
  FaLinkedin,
  FaMapMarkedAlt,
  FaPhoneAlt,
} from "react-icons/fa";
import {
  address,
  contact_no,
  contact_nos,
  email,
  facebook_page_url,
  Linkdn_url,
  legal_entity_name,
} from "../../constant";
import { SPECIALITY_SEO, departmentQueryFor } from "../../seo/servicesSeo";
import { useLanguage } from "../../i18n/LanguageContext";
import { dial, openSupportWhatsAppWeb } from "../../helper";
import PopupDialog from "../../components/Common/PopupDialog";
import { useRouter } from "next/router";
import { MdEmail } from "react-icons/md";
import { FaPhoneVolume } from "react-icons/fa6";
import Image from "next/image";

const Footer4 = () => {
  const router = useRouter();
  const { t } = useLanguage();
  const [isDialDialogOpen, setIsDialDialogOpen] = useState(false);
  const handleDialDialogOpen = () => {
    setIsDialDialogOpen(true);
  };
  const handleCloseDialDialog = () => {
    setIsDialDialogOpen(false);
  };

  const dialOptions = [
    { label: t("footer.dial"), action: dial,icon: 0 },
    { label: t("footer.whatsapp"), action: openSupportWhatsAppWeb,icon: 1 },
  ];

  const handleEmail = () => {
    console.log("Email clicked");
    router.push(`mailto:${email}`);
  };

  return (
    <footer className="bg-image wide-40 footer division text-secondary">
      <div className="container h5 box-list">
        {/* FOOTER CONTENT */}
        <div className="row d-flex justify-content-around">
          {/* FOOTER INFO */}
          <div className="col-md-6 col-lg-3">
            <div className="footer-info mb-40">
              {/* Footer Logo */}
              {/* For Retina Ready displays take a image with double the amount of pixels that your image will be displayed (e.g 360 x 80  pixels) */}
              <Image src="/images/logo-grey.png" alt="footer-logo" width={200} height={60} priority={false} loading="lazy" />
              {/* Text */}
              <div
                className="p-sm mt-20"
                style={{ fontWeight: "bold", fontSize: 20, color: "white" }}
              >
                {t("footer.tagline1")}
              </div>
              <div
                className="p-sm mb-4"
                style={{ fontWeight: "bold", fontSize: 20, color: "white" }}
              >
                {t("footer.tagline2")}
              </div>
              {/* Social Icons */}
              <div className="footer-socials-links mt-10">
                <Row>
                  <Col className="text-center" md={2}>
                    <a
                      className="facebookicon"
                      title="Facebook"
                      target="blank"
                      href={facebook_page_url}
                    >
                      <FaFacebook size={40} color="#ffffff" />
                      <span className="mobiletext02">Facebook</span>
                    </a>
                  </Col>
                  <Col className="text-center" md={2}>
                    <a
                      className="instagramicon"
                      title="Instagram"
                      target="blank"
                      href="https://www.instagram.com/healthpath.pvt/"
                    >
                      <FaInstagram size={40} color="#ffffff" />
                      <span className="mobiletext02">Instagram</span>
                    </a>
                  </Col>
                  <Col className="text-center" md={2}>
                    <a
                      className="linkedinicon"
                      title="Linkedin"
                      target="blank"
                      href={Linkdn_url}
                    >
                      <FaLinkedin size={40} color="#ffffff" />
                      <span className="mobiletext02">Linkedin</span>
                    </a>
                  </Col>

                  {/* <a className="twittericon" title="Twitter" href="#">
              <i className="fab fa-twitter" />
              <span className="mobiletext02">Twitter</span>
            </a> */}
                </Row>
              </div>
            </div>
          </div>

          {/* FOOTER WORKING HOURS */}
          <div className="col-md-6 col-lg-3">
            <div className="footer-box mb-40">
              {/* Title */}
              <div className="h5-xs font-weight-bold text-white mb-4">
                <u>{t("footer.workingHours")}</u>
              </div>
              {/* Working Hours */}
              <div
                className="p-sm text-nowrap"
                style={{ fontWeight: "bold", fontSize: 20, color: "white" }}
              >
                <span>{t("footer.days")} </span>
                <br />
                <span>{t("footer.hours")}</span>
              </div>
            </div>
          </div>
          {/* FOOTER CONTACTS */}
          <div className="col-md-6 col-lg-3">
            <div
              className="footer-box mb-40"
              style={{ fontWeight: "bold", fontSize: 20, color: "white" }}
            >
              {/* Title */}
              <div className="h5-xs font-weight-bold text-white mb-4">
                <u>{t("footer.reachUs")}</u>
              </div>
              {/* Registered entity + postal address. A verifiable business
                  identity is what advertiser (Google Ads) review looks for. */}
              <span className="d-flex flex-row">
                <FaMapMarkedAlt size={30} />
                <b className="ml-2">
                  {legal_entity_name}
                  <br />
                  {t("footer.address", address)}
                </b>
              </span>
              {/* Email */}
              <div className="foo-email mt-20 d-flex flex-row mb-4">
                <div>
                  <MdEmail />
                </div>
                <div>
                  <a
                    className="ml-2"
                    onClick={(e) => {
                      handleEmail();
                      e.preventDefault();
                    }}
                  >
                    {email}
                  </a>
                </div>
              </div>
              {/* Phone */}
              <div className="d-flex flew-row">
                <div className="mr-2">
                  <FaPhoneVolume />{" "}
                </div>
                <div>
                  <a
                    onClick={(e) => {
                      e.preventDefault();
                      handleDialDialogOpen();
                    }}
                  >
                    {contact_nos}
                  </a>
                </div>
              </div>
            </div>
          </div>
        </div>
        {/* POPULAR SPECIALITIES - crawlable links from every page. The header
            mega-menu used to hide every speciality behind an onClick handler,
            so search engines saw no route into the department pages. */}
        <div className="row">
          <div className="col-md-12">
            <p className="footer-copyright text-center">
              <strong>Popular Specialities: </strong>
              {SPECIALITY_SEO.map((entry, index) => (
                <span key={entry.key}>
                  {index > 0 ? " | " : ""}
                  <Link
                    href={`/department-single?${departmentQueryFor(entry)}`}
                    title={entry.h1}
                  >
                    {entry.param}
                  </Link>
                </span>
              ))}
            </p>
          </div>
        </div>
        {/* END FOOTER CONTENT */}
        {/* FOOTER COPYRIGHT */}
        <div className="bottom-footer">
          <div className="row">
            <div className="col-md-12 text-righ text-dark">
              <p className="footer-copyright text-dark text-right">
                <Link href="/privacy-policy">Privacy Policy</Link>{" | "}
                <Link href="/terms-of-service">Terms &amp; Conditions</Link>{" | "}
                <Link href="/terms-of-service#refunds">Refund &amp; Cancellation</Link>
                {" | "}
                <Link href="/privacy-policy#grievance">Grievance Officer</Link>
              </p>
              <p className="footer-copyright text-dark text-right">
                {new Date().getFullYear()} ©{" "}
                <span className="text-dark">
                  {legal_entity_name}
                </span>
                . {t("footer.rights")}
              </p>
            </div>
          </div>
        </div>
      </div>
      <PopupDialog
        isOpen={isDialDialogOpen}
        onClose={handleCloseDialDialog}
        options={dialOptions}
      />
      {/* End container */}
    </footer>
  );
};

export default Footer4;
