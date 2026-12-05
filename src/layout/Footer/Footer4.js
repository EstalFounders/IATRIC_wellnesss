import Link from "next/dist/client/link";
import React, { useState } from "react";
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
  email,
  facebook_page_url,
  Linkdn_url,
  legal_entity_name,
  whatsapp_no,
} from "../../constant";
import { SPECIALITY_SEO, departmentQueryFor } from "../../seo/servicesSeo";
import { useLanguage } from "../../i18n/LanguageContext";
import { dial, openSupportWhatsAppWeb } from "../../helper";
import PopupDialog from "../../components/Common/PopupDialog";
import { MdEmail } from "react-icons/md";
import { FaPhoneVolume } from "react-icons/fa6";
import Image from "next/image";

const Footer4 = () => {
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

  return (
    // `hp-footer` is the scope for the compaction + alignment rules in
    // public/css/customStyle.css - the template's own `.demo .footer` (in
    // public/demo/style.css) is loaded first and sets 80/60px padding.
    <footer className="bg-image wide-40 footer division text-secondary hp-footer">
      <div className="container h5 box-list">
        {/* FOOTER CONTENT */}
        <div className="row d-flex justify-content-around">
          {/* FOOTER INFO */}
          <div className="col-12 col-sm-6 col-lg-4">
            <div className="footer-info mb-4">
              {/* Footer Logo */}
              {/* For Retina Ready displays take a image with double the amount of pixels that your image will be displayed (e.g 360 x 80  pixels) */}
              <Image src="/images/logo-grey.png" alt="footer-logo" width={200} height={60} priority={false} loading="lazy" />
              {/* Text */}
              <div
                className="p-sm mt-10"
                style={{ fontWeight: "bold", fontSize: 20, color: "white" }}
              >
                {t("footer.tagline1")}
              </div>
              <div
                className="p-sm mb-3"
                style={{ fontWeight: "bold", fontSize: 20, color: "white" }}
              >
                {t("footer.tagline2")}
              </div>
              {/* Social Icons. A flex row (not `Row`/`Col`) so the three icons
                  never stack vertically on phones, where a `md` column takes the
                  full width. */}
              <div className="hp-footer-socials mt-10">
                <a
                  className="facebookicon"
                  title="Facebook"
                  aria-label="Facebook"
                  target="blank"
                  href={facebook_page_url}
                >
                  <FaFacebook size={40} color="#ffffff" />
                  <span className="mobiletext02">Facebook</span>
                </a>
                <a
                  className="instagramicon"
                  title="Instagram"
                  aria-label="Instagram"
                  target="blank"
                  href="https://www.instagram.com/healthpath.pvt/"
                >
                  <FaInstagram size={40} color="#ffffff" />
                  <span className="mobiletext02">Instagram</span>
                </a>
                <a
                  className="linkedinicon"
                  title="Linkedin"
                  aria-label="Linkedin"
                  target="blank"
                  href={Linkdn_url}
                >
                  <FaLinkedin size={40} color="#ffffff" />
                  <span className="mobiletext02">Linkedin</span>
                </a>
              </div>
            </div>
          </div>

          {/* FOOTER WORKING HOURS */}
          <div className="col-12 col-sm-6 col-lg-2">
            <div className="footer-box mb-4">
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
          <div className="col-12 col-lg-4">
            <div
              className="footer-box mb-4"
              style={{ fontWeight: "bold", fontSize: 20, color: "white" }}
            >
              {/* Title */}
              <div className="h5-xs font-weight-bold text-white mb-4">
                <u>{t("footer.reachUs")}</u>
              </div>
              {/* Registered entity + postal address. A verifiable business
                  identity is what advertiser (Google Ads) review looks for.
                  All three rows share one gutter (.hp-footer-line in
                  public/css/customStyle.css) so the icons line up with each
                  other and with the first line of text. */}
              <div className="hp-footer-line">
                <FaMapMarkedAlt size={24} />
                <div>
                  <b>{legal_entity_name}</b>
                  <br />
                  {t("footer.address", address)}
                </div>
              </div>
              {/* Email - a real mailto: anchor; router.push("mailto:…") never
                  navigates. */}
              <a className="hp-footer-line mt-10" href={`mailto:${email}`}>
                <MdEmail size={20} />
                <span>{email}</span>
              </a>
              {/* Phone - both helplines, one per row (the single string used to
                  break as "…59925 / +91" + "78959 59925"); the row opens the
                  call / WhatsApp sheet. */}
              <div
                className="hp-footer-line mt-10 hp-footer-line--button"
                role="button"
                tabIndex={0}
                onClick={handleDialDialogOpen}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    handleDialDialogOpen();
                  }
                }}
              >
                <FaPhoneVolume size={20} />
                <span className="hp-footer-phones">
                  <span>{contact_no}</span>
                  <span>{whatsapp_no}</span>
                </span>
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
            <div className="col-12 text-center text-lg-right">
              <p className="footer-copyright">
                <Link href="/privacy-policy">Privacy Policy</Link>{" | "}
                <Link href="/terms-of-service">Terms &amp; Conditions</Link>{" | "}
                <Link href="/terms-of-service#refunds">Refund &amp; Cancellation</Link>
                {" | "}
                <Link href="/privacy-policy#grievance">Grievance Officer</Link>
              </p>
              <p className="footer-copyright">
                {new Date().getFullYear()} ©{" "}
                <span>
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
