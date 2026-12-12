import React, { useState, useRef, useEffect } from "react";
import { BiChevronLeft, BiChevronRight } from "react-icons/bi";
import { useRouter } from "next/router";
import { useLanguage } from "../../i18n/LanguageContext";
import {
  FaStethoscope,
  FaTooth,
  FaMedkit,
  FaUserNurse,
  FaBaby,
  FaEye,
} from "react-icons/fa";
import { FaHeartPulse } from "react-icons/fa6";
import { MdOutlineFace3, MdPregnantWoman } from "react-icons/md";
import { GiKneeCap, GiMedicines, GiErlenmeyer } from "react-icons/gi";
import { BsLungsFill } from "react-icons/bs";
import { BiInjection } from "react-icons/bi";
import { TbPhysotherapist } from "react-icons/tb";
import { RiTeamFill } from "react-icons/ri";
import { color_schema } from "../../constant";
import { useGlobalData } from "../../customUtils/useGlobalData";
import { getServiceDescription } from "../../customUtils/serviceLinks";
import { handleServiceClick } from "../Common/commonMethod";
import {
  CardiologyIcon,
  Dentistry,
  DermatologistIcon,
  ENTIcon,
  GeneralPhysician,
  GeneralSurgeryIcon,
  GynaecologyIcon,
  NephrologyIcon,
  NeurologyIcon,
  NutritionistDietitianIcon,
  NutritionistIcon,
  OncologyIcon,
  OphthalmologyIcon,
  OrthopaedicsIcon,
  PediatricsIcon,
  PhysiotherapyIcon,
  Psychiatrist,
  PulmonologyIcon,
} from "../../../public/svgIcon/all-department-svg-icon";
import {
  normalizeDepartmentName,
  resolveDepartmentIcon,
} from "../Common/departmentIcons";

// Name -> icon map so reordering or adding specialities in the DB can never
// shift the wrong icon onto a card (previously index-based).
const ICON_BY_NAME = {
  "general physician": GeneralPhysician,
  "general medicine": GeneralPhysician,
  "internal medicine": GeneralPhysician,
  pediatrics: PediatricsIcon,
  cardiology: CardiologyIcon,
  dermatologist: DermatologistIcon,
  dermatology: DermatologistIcon,
  orthopaedics: OrthopaedicsIcon,
  "gynaecology & obstetrics": GynaecologyIcon,
  gynecology: GynaecologyIcon,
  ophthalmology: OphthalmologyIcon,
  pulmonology: PulmonologyIcon,
  psychiatrist: Psychiatrist,
  psychiatry: Psychiatrist,
  dentistry: Dentistry,
  physiotherapy: PhysiotherapyIcon,
  nutritionist: NutritionistIcon,
  dietitian: NutritionistIcon,
  dietician: NutritionistIcon,
  nutrition: NutritionistIcon,
  "nutrition & dietetics": NutritionistIcon,
  dietetics: NutritionistIcon,
  diet: NutritionistIcon,
  // specialities that only exist in the DB, so the keys above never matched
  ent: ENTIcon,
  "ent surgery": ENTIcon,
  "ear nose throat": ENTIcon,
  neurology: NeurologyIcon,
  "neurology (brain & spine)": NeurologyIcon,
  "neurology (brain and spine)": NeurologyIcon,
  "brain & spine": NeurologyIcon,
  "dietitian & nutritionist": NutritionistDietitianIcon,
  "dietitian and nutritionist": NutritionistDietitianIcon,
  // These three used to fall through to the react-icons stethoscope fallback in
  // renderIcon (a 512-grid, inline-styled glyph), which is why they alone looked
  // green at 80px on desktop and never turned gold on the mobile tiles. Each now
  // has a 48-grid `currentColor` icon from the same set as its neighbours.
  oncology: OncologyIcon,
  nephrology: NephrologyIcon,
  "general surgery": GeneralSurgeryIcon,
  // service-type names (used if a MAJOR item is ever rendered here)
  labtest: GiErlenmeyer,
  "lab investigation": GiErlenmeyer,
  "nursing care": FaUserNurse,
  "nursing-services": FaUserNurse,
  "home care": RiTeamFill,
  "medicine delivery": GiMedicines,
  "corporate healthcare": RiTeamFill,
  healthcamp: FaStethoscope,
  audio: FaStethoscope,
  video: FaStethoscope,
  vaccination: BiInjection,
  injection: BiInjection,
};

const Demo5Services2 = () => {
  const [hoveredIndex, setHoveredIndex] = useState(null);
  const [isPaused, setIsPaused] = useState(false);
  const router = useRouter();
  const { t } = useLanguage();

  const marqueeRef = useRef(null);
  const [isDragging, setIsDragging] = useState(false);
  const [startX, setStartX] = useState(0);
  const [scrollLeft, setScrollLeft] = useState(0);
  // Single source of truth: globalData slice (serviceOffered SUB items). The whole
  // objects (not just the names) so each card can render its own description.
  const { speciality } = useGlobalData();

  useEffect(() => {
    const el = marqueeRef.current;
    let startX, scrollLeft;

    const onTouchStart = (e) => {
      startX = e.touches[0].pageX - el.offsetLeft;
      scrollLeft = el.scrollLeft;
    };

    const onTouchMove = (e) => {
      const x = e.touches[0].pageX - el.offsetLeft;
      const walk = (x - startX) * 1.5;
      el.scrollLeft = scrollLeft - walk;
    };

    el.addEventListener("touchstart", onTouchStart);
    el.addEventListener("touchmove", onTouchMove);

    return () => {
      el.removeEventListener("touchstart", onTouchStart);
      el.removeEventListener("touchmove", onTouchMove);
    };
  }, []);

  const combinedServices = [...speciality, ...speciality];

  // Mouse Events
  const handleMouseDown = (e) => {
    setIsDragging(true);
    setStartX(e.pageX - marqueeRef.current.offsetLeft);
    setScrollLeft(marqueeRef.current.scrollLeft);
  };

  const handleMouseLeave = () => {
    setIsDragging(false);
  };

  const handleMouseUp = () => {
    setIsDragging(false);
  };

  const handleMouseMove = (e) => {
    if (!isDragging) return;
    e.preventDefault();
    const x = e.pageX - marqueeRef.current.offsetLeft;
    const walk = (x - startX) * 1.5; // scroll-fast factor
    marqueeRef.current.scrollLeft = scrollLeft - walk;
  };

  const handleClick = (item, index) => {
    if (!item?.name) return;
    handleServiceClick(item.name, index, router);
  };

  // Left/Right quick-scroll buttons (same as the common-health-concern strip).
  const scroll = (direction) => {
    const el = marqueeRef.current;
    if (!el) return;
    const amount = direction === "left" ? -300 : 300;
    el.scrollBy({ left: amount, behavior: "smooth" });
  };

  const renderIcon = (name, index, size = 80) => {
    // exact name -> keyword resolver -> generic stethoscope, so a new speciality
    // in the DB can never leave a card without an icon.
    const Icon =
      ICON_BY_NAME[normalizeDepartmentName(name)] ||
      resolveDepartmentIcon(name) ||
      FaStethoscope;
    return (
      <Icon
        size={size}
        color={hoveredIndex === index ? "#fafafa" : color_schema.green}
      />
    );
  };

  return (
    <section className="services-section services-section--speciality services-section--tile-grid pb-70 m-section">
      <div className="container">
        <div className="row">
          <div className="col-lg-10 offset-lg-1 section-title m-section-head">
            <div className="font-weight-bold h1 text-uppercase m-section-title">{t("demo5.services2.heading")}</div>
          </div>
        </div>
        {/* Phones (<768px): the auto-rotating marquee below is replaced by a
            compact 3-column tile grid so every speciality is visible at once.
            Tiles reuse handleClick -> identical /department-single routing. */}
        <div className="row d-md-none">
          <div className="col-12">
            <div className="m-tile-grid m-tile-grid--services">
              {speciality.map((item, index) => (
                <button
                  type="button"
                  key={`${item.name || "speciality"}-m-${index}`}
                  className="m-tile m-tile--service"
                  onClick={() => handleClick(item, index)}
                >
                  <span className="m-tile-icon">
                    {renderIcon(item.name, -1, 34)}
                  </span>
                  <span className="m-tile-title">
                    {t(`service.${item.name}`, item.name)}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Tablet/desktop (>=768px): unchanged marquee (drag, pause, clones). */}
        <div className="row d-none d-md-block">
          <section className="col-lg-12">
            <div style={{ position: "relative", width: "100%" }}>
              <div
                className="services-marquee"
                ref={marqueeRef}
              onMouseEnter={() => setIsPaused(true)}
              onMouseLeave={(e) => {
                setIsPaused(false);
                handleMouseLeave(e);
              }}
              onMouseDown={handleMouseDown}
              onMouseUp={handleMouseUp}
              onMouseMove={handleMouseMove}
            >
              <div className={`services-track ${isPaused ? "paused" : ""}`}>
                {combinedServices.map((item, index) => (
                  <div
                    className="service-card"
                    key={index}
                    onClick={() => handleClick(item, index)}
                    onMouseEnter={() => setHoveredIndex(index)}
                    onMouseLeave={() => setHoveredIndex(null)}
                  >
                    <div className="service-nav-link">
                      <div className="service-icon">
                        {renderIcon(item.name, index)}
                      </div>
                      <div className="service-title font-weight-bold">
                        {t(`service.${item.name}`, item.name)}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

              <button
                className="scroll-btn left"
                onClick={() => scroll("left")}
                aria-label="Scroll Left"
              >
                <BiChevronLeft size={24} />
              </button>
              <button
                className="scroll-btn right"
                onClick={() => scroll("right")}
                aria-label="Scroll Right"
              >
                <BiChevronRight size={24} />
              </button>
            </div>
          </section>
        </div>
      </div>
    </section>
  );
};

export default Demo5Services2;
