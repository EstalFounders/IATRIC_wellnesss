import React, { useEffect, useState, useMemo } from "react";
import Link from "next/link";
import MobileMenu from "../MobileMenu";
import { IoMenu } from "react-icons/io5";
import { FaFacebook, FaInstagram, FaLinkedin, FaPhoneVolume, FaWhatsapp } from "react-icons/fa";
import {
  booking_btn_txt,
  color_schema,
  contact_no,
  whatsapp_no,
  instagram_page_url,
  facebook_page_url,
  Linkdn_url,
  doctor_login_url,
  imageBlurDataUrl
} from "../../constant";
import { useRouter } from "next/router";
import Image from "next/image";
import { ConsultationButton } from "../../components/Common/commonUi";
import { FaCartShopping } from "react-icons/fa6";
import CartPanel from "../../components/labTestComponent/common/CartPanel";
import MedicineCartPanel from "../../components/medicines/common/MedicineCartPanel";
import { getMedicineCartItems } from "../../components/medicines/common/CommonMethod";
import { getLabTestCartItems } from "../../components/labTestComponent/common/CommonMethod";
import { fetchConsultations } from "../../components/ApiService/UtilService";
import { useDispatch, useSelector } from "react-redux";
import { useLanguage } from "../../i18n/LanguageContext";
import { demo5ServiceHighlights } from "../../../data/services";
import { resolveNavServiceIcon } from "../../../public/svgIcon/nav-service-icons";
import { resolveDepartmentIcon } from "../../components/Common/departmentIcons";
import { useGlobalData, mergeServiceLists, slugifyService } from "../../customUtils/useGlobalData";
import { serviceDetailsPath, isComingSoonService, isConsultationService } from "../../customUtils/serviceLinks";
import { PAGE_MENU_ITEMS } from "../navigationItems";
import { getServiceSeo, departmentQueryFor } from "../../seo/servicesSeo";

// Quick Links > "Book Doctor Consultation": every pointer opens the booking form
// with the consultation type preselected (AppointmentPage reads ?type=...).
const BOOK_CONSULTATION_HREF = `/appointment?service=${encodeURIComponent(
  "Book_Consultation"
)}`;
const DOCTOR_CONSULTATION_LINKS = [
  { type: "Audio", labelKey: "nav.audioConsultation", iconLabel: "Audio Consultation" },
  { type: "Video", labelKey: "nav.videoConsultation", iconLabel: "Video Consultation" },
  { type: "Clinic", labelKey: "nav.clinicVisit", iconLabel: "Clinic Visit" },
];

// The standalone "Audio" / "Video" service rows are dropped from the Quick
// Links: they are shown once, as sub-pointers of "Book Doctor Consultation".
const isConsultationRow = (service) =>
  isConsultationService(service.name || service.title);

const Header1 = ({ scrollToContact }) => {
  const router = useRouter();
  const dispatch = useDispatch();
  const { t } = useLanguage();
  const isLabTestPage = router.pathname.includes("/labTest");
  const isMedicinePage = router.pathname.includes("/medicine");

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const consultationTypes = useSelector(
    (state) => state.otherConfigSlice.activeConsultation,
  );
  // Single source of truth: globalData slice (falls back to the static list).
  const { specialityNames, services: globalServices } = useGlobalData();
  // Services mega-menu: DB decides which services exist, static list supplies
  // titles/slugs/icons where names match.
  const navServices = useMemo(
    () => mergeServiceLists(globalServices, demo5ServiceHighlights),
    [globalServices]
  );

  // Icon column shared by both mega-menus: a rounded swatch holding a custom
  // medical glyph (`currentColor`, so it follows the brand green).
  const NavServiceIcon = ({ label }) => {
    const Icon = resolveNavServiceIcon(label);
    return (
      <span className="nav-service-icon" aria-hidden="true">
        <Icon />
      </span>
    );
  };

  // Speciality rows of the Our Doctors mega-menu: the exact glyph the
  // /all-departments card prints (shared resolver in Common/departmentIcons),
  // falling back to the stroke nav set for anything the table does not know.
  const SpecialityIcon = ({ label }) => {
    const Icon = resolveDepartmentIcon(label) || resolveNavServiceIcon(label);
    return (
      <span className="nav-service-icon" aria-hidden="true">
        <Icon />
      </span>
    );
  };

  // Bare glyph (no swatch) - used by the small consultation-type pills.
  const NavServiceGlyph = ({ label }) => {
    const Icon = resolveNavServiceIcon(label);
    return <Icon width={14} height={14} />;
  };

  // One row of the Services mega-menu. Lab-test / medicine-delivery rows never
  // reach this list anymore (globalDataSlice drops them), so a plain name + link
  // is all that is left to render.
  const renderNavService = (service, index) => {
    const comingSoon = isComingSoonService(service.name || service.title);
    const label = service.title || service.name;
    const href = serviceDetailsPath(service);

    return (
      <li key={`${label}-${index}`} className="nav-service-item">
        <Link legacyBehavior href={href}>
          <a className="nav-service-link">
            <NavServiceIcon label={label} />
            <span className="nav-service-label">
              {label}
              {comingSoon && (
                <span className="nav-service-tag">
                  {t("common.comingSoon")}
                </span>
              )}
            </span>
          </a>
        </Link>
      </li>
    );
  };

  // One row of the Our Doctors mega-menu. This used to be
  // `<a href="#">` + an onClick redirect, so no crawler (and no middle-click,
  // no "open in new tab") ever saw a single speciality link. It is a real href
  // now, built from the SEO registry so it matches the page's canonical URL.
  const renderSpeciality = (name) => {
    const entry = getServiceSeo(name);
    const href = entry
      ? `/department-single?${departmentQueryFor(entry)}`
      : `/department-single?serviceName=${encodeURIComponent(name)}`;

    return (
      <li key={name} className="nav-service-item">
        <Link legacyBehavior href={href}>
          <a className="nav-service-link">
            <SpecialityIcon label={name} />
            <span className="nav-service-label">{name}</span>
          </a>
        </Link>
      </li>
    );
  };

  const hiddenRoutes = ["/appointment", "/some-other-route"];

  const [medicineCartItems, setMedicineCartItems] = useState(getMedicineCartItems());
  const [labTestCartItems, setLabTestCartItems] = useState(getLabTestCartItems());
  const [cartItemCount, setCartItemCount] = useState(labTestCartItems.length);
  const [medicineCartItemCount, setMedicineCartItemCount] = useState(medicineCartItems.length);
  const [isPanelOpen, setIsPanelOpen] = useState(false);
  const [isMedicinePanelOpen, setIsMedicinePanelOpen] = useState(false);

  const handleConsultationTypeOpenDialog = () => {
    router.push(BOOK_CONSULTATION_HREF);
  };

  const toggleMobileMenu = () => setMobileMenuOpen(!mobileMenuOpen);

  const updateCartItemCount = (count) => setCartItemCount(count);
  const togglePanel = () => setIsPanelOpen(!isPanelOpen);
  const toggleMedicinePanel = () => setIsMedicinePanelOpen(!isMedicinePanelOpen);
  const updateMedicineCartItemCount = (count) => setMedicineCartItemCount(count);

  useEffect(() => {
    if (!consultationTypes || consultationTypes.length === 0) {
      fetchConsultations(dispatch);
    }
  }, []);

  return (
    <header id="header" className="header">
      {/* MOBILE HEADER — this div uses CSS class wsmobileheader which is hidden on desktop (>991px) via menu.css */}
      <div className="wsmobileheader clearfix">
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "8px 12px", gap: 10 }}>
          <button
            onClick={() => toggleMobileMenu()}
            aria-label={t("nav.openMenu")}
            style={{
              background: color_schema.green,
              border: "none",
              borderRadius: 8,
              width: 38,
              height: 38,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
              flexShrink: 0,
            }}
          >
            <IoMenu size={22} color="white" />
          </button>

          <span className="smllogo" style={{ display: "flex", alignItems: "center" }}>
            <Link legacyBehavior href="/appointment">
              <a aria-label="Book an appointment" style={{ display: "flex", alignItems: "center" }}>
                <Image src="/images/logo.png" alt="mobile-logo" width={140} height={42} priority={false} loading="lazy" style={{ objectFit: "contain" }} />
              </a>
            </Link>
          </span>

          <ConsultationButton variant="book-now" onClick={handleConsultationTypeOpenDialog} style={{ fontSize: "0.8rem", padding: "6px 14px", whiteSpace: "nowrap" }}>
            {booking_btn_txt}
          </ConsultationButton>
        </div>
      </div>

      {/* HEADER STRIP */}
      <div className="headtoppart clearfix" style={{ backgroundColor: color_schema.green }}>
        <div className="headerwp clearfix">
          <div className="headertopleft">
            {/* Both customer-care lines are live on call AND WhatsApp, so every
                number carries both actions on one line: the number itself is the
                tel: link (single call glyph) and a WhatsApp chip beside it opens
                wa.me for that same number. */}
            <div className="address clearfix header-contact-row">
              {[contact_no, whatsapp_no].map((line, i) => {
                const digits = line.replace(/\D/g, "");
                return (
                  <span className="header-contact-line" key={line}>
                    <a
                      href={`tel:${digits}`}
                      className="header-contact-number"
                      title={`${t("footer.dial")} ${line}`}
                      aria-label={`${t("footer.dial")} ${line}`}
                    >
                      {i === 0 && (
                        <FaPhoneVolume className="header-contact-icon" aria-hidden="true" />
                      )}
                      <b>{line}</b>
                    </a>
                    <a
                      href={`https://wa.me/${digits}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="header-contact-wa"
                      title={`${t("footer.whatsapp")} ${line}`}
                      aria-label={`${t("footer.whatsapp")} ${line}`}
                    >
                      <FaWhatsapp aria-hidden="true" />
                      <span className="header-contact-wa-label">
                        {t("footer.whatsapp")}
                      </span>
                    </a>
                  </span>
                );
              })}
            </div>
          </div>
          <div className="headertopright">
            <a className="linkedinicon" title="Linkedin" target="blank" href={Linkdn_url}><FaLinkedin size={25} /><span className="mobiletext02">Linkedin</span></a>
            <a className="instagramicon" title="Instagram" target="blank" href={instagram_page_url}><FaInstagram size={25} /><span className="mobiletext02">Instagram</span></a>
            <a className="facebookicon" title="Facebook" target="blank" href={facebook_page_url}><FaFacebook size={25} /><span className="mobiletext02">Facebook</span></a>
          </div>
        </div>
      </div>

      {/* DESKTOP NAVIGATION */}
      <div className="wsmainfull menu clearfix">
        <div className="container">
          <div className="d-flex align-items-center justify-content-between">
            <div>
              <Link legacyBehavior href="/appointment">
                <a aria-label="Book an appointment">
                  <Image placeholder="blur" blurDataURL={imageBlurDataUrl} src="/images/logo.png" width={180} height={60} alt="header-logo" />
                </a>
              </Link>
            </div>
              <nav className="wsmenu">
                <ul className="wsmenu-list font-weight-bold d-flex gap-4 mb-0">
                  <li><Link legacyBehavior href="/"><a className="nav-link">{t("nav.home")}</a></Link></li>
                  {/* OUR DOCTORS */}
                  <li aria-haspopup="true">
                    <Link legacyBehavior href="/all-departments">
                      <a>{t("nav.ourDoctors")} <span className="wsarrow" /></a>
                    </Link>
                    <div className="wsmegamenu clearfix">
                      <div className="container">
                        <div className="row">
                          <ul className="col-12 nav-service-grid">
                            {specialityNames.map(renderSpeciality)}
                            {/* "Book Consultation" + its three type pills, copied
                                from the Services panel (same group markup) so the
                                pills hang directly under the Book row. Only the
                                label is shorter here - the Services menu keeps
                                "Book Doctor Consultation". `--left` keeps the group
                                in the left column so "All Doctors" can sit to its
                                right on the same (bottom) row. */}
                            <li className="nav-service-group nav-service-group--left">
                              <Link legacyBehavior href={BOOK_CONSULTATION_HREF}>
                                <a className="nav-service-link">
                                  <NavServiceIcon
                                    label={t("nav.bookConsultationShort")}
                                  />
                                  <span className="nav-service-label">
                                    {t("nav.bookConsultationShort")}
                                  </span>
                                </a>
                              </Link>
                              <ul className="nav-service-sublinks">
                                {DOCTOR_CONSULTATION_LINKS.map((link) => (
                                  <li key={link.type}>
                                    <Link
                                      legacyBehavior
                                      href={`${BOOK_CONSULTATION_HREF}&type=${link.type}`}
                                    >
                                      <a>
                                        <NavServiceGlyph label={link.iconLabel} />
                                        {t(link.labelKey)}
                                      </a>
                                    </Link>
                                  </li>
                                ))}
                              </ul>
                            </li>
                            {/* "All Doctors" copied verbatim from the Pages menu;
                                `--end` puts it in the right column of that bottom
                                row, below the divider. */}
                            <li className="nav-service-item nav-service-item--end">
                              <Link legacyBehavior href="/all-doctors">
                                <a className="nav-service-link">
                                  <NavServiceIcon label="All Doctors" />
                                  <span className="nav-service-label">
                                    {t("nav.allDoctors")}
                                  </span>
                                </a>
                              </Link>
                            </li>
                          </ul>
                        </div>
                      </div>
                    </div>
                  </li>
                  {/* END OUR DOCTORS */}
                  {/* SERVICES */}
                  <li aria-haspopup="true">
                    <Link legacyBehavior href="/all-services">
                      <a>{t("nav.servicesMenu")} <span className="wsarrow" /></a>
                    </Link>
                    <div className="wsmegamenu clearfix">
                      <div className="container">
                        <div className="row">
                          <ul className="col-12 nav-service-grid">
                            {navServices.filter(
                              (service) => !isConsultationRow(service)
                            ).map(renderNavService)}
                            {/* Book Doctor Consultation + its three sub-pointers */}
                            <li className="nav-service-group">
                              <Link legacyBehavior href={BOOK_CONSULTATION_HREF}>
                                <a className="nav-service-link">
                                  <NavServiceIcon
                                    label={t("nav.bookDoctorConsultation")}
                                  />
                                  <span className="nav-service-label">
                                    {t("nav.bookDoctorConsultation")}
                                  </span>
                                </a>
                              </Link>
                              <ul className="nav-service-sublinks">
                                {DOCTOR_CONSULTATION_LINKS.map((link) => (
                                  <li key={link.type}>
                                    <Link
                                      legacyBehavior
                                      href={`${BOOK_CONSULTATION_HREF}&type=${link.type}`}
                                    >
                                      <a>
                                        <NavServiceGlyph label={link.iconLabel} />
                                        {t(link.labelKey)}
                                      </a>
                                    </Link>
                                  </li>
                                ))}
                              </ul>
                            </li>
                          </ul>
                        </div>
                      </div>
                    </div>
                  </li>
                  {/* END SERVICES */}
                  <li aria-haspopup="true">
                    <a href="#">{t("nav.pages")} <span className="wsarrow" /></a>
                    <div className="wsmegamenu clearfix">
                      <div className="container">
                        <div className="row">
                          <ul className="col-12 nav-service-grid">
                            {PAGE_MENU_ITEMS.map((item) => (
                              <li key={item.href} className="nav-service-item">
                                <Link legacyBehavior href={item.href}>
                                  <a className="nav-service-link">
                                    <NavServiceIcon label={item.iconLabel} />
                                    <span className="nav-service-label">
                                      {t(item.labelKey)}
                                    </span>
                                  </a>
                                </Link>
                              </li>
                            ))}
                          </ul>
                        </div>
                      </div>
                    </div>
                  </li>
                  <li><Link legacyBehavior href="/contacts-2"><a className="nav-link">{t("nav.contactUs")}</a></Link></li>
                  {/* Doctor portal: absolute URL on another app, so a plain <a>
                      (no Next router, no new tab - lands on the login page). */}
                  <li className="nav-doctor-login">
                    <a href={doctor_login_url} className="nav-link" rel="noopener noreferrer">
                      {t("nav.doctorLogin")}
                    </a>
                  </li>
                </ul>
              </nav>
            <div className="d-flex align-items-center gap-3">
              {!hiddenRoutes.includes(router.pathname) && (
                <ConsultationButton variant="book-now" onClick={handleConsultationTypeOpenDialog}>{booking_btn_txt}</ConsultationButton>
              )}
              {isLabTestPage && cartItemCount > 0 && (
                <div className="position-relative" onClick={togglePanel} role="button">
                  <FaCartShopping size={20} color={color_schema.green} />
                  <div className="cartItemCount position-absolute top-0 start-100 translate-middle badge rounded-pill bg-success">{cartItemCount}</div>
                </div>
              )}
              {isMedicinePage && medicineCartItemCount > 0 && (
                <div className="position-relative" onClick={toggleMedicinePanel} role="button">
                  <FaCartShopping size={20} color={color_schema.green} />
                  <div className="cartItemCount position-absolute top-0 start-100 translate-middle badge rounded-pill bg-success">{medicineCartItemCount}</div>
                </div>
              )}
            </div>
          </div>
        </div>
        {isLabTestPage && <CartPanel isOpen={isPanelOpen} togglePanel={togglePanel} cartItem={labTestCartItems} onUpdateCartItemCount={updateCartItemCount} />}
        {isMedicinePage && <MedicineCartPanel isOpen={isMedicinePanelOpen} togglePanel={toggleMedicinePanel} cartItem={medicineCartItems} onUpdateCartItemCount={updateMedicineCartItemCount} />}
      </div>

      {mobileMenuOpen && <MobileMenu isOpen={mobileMenuOpen} setIsOpen={setMobileMenuOpen} />}
    </header>
  );
};

export default Header1;