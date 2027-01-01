import Link from "next/link";
import Image from "next/image";
import React, { useEffect, useState } from "react";
import { ConsultationButton } from "../Common/commonUi";
import { useRouter } from "next/router";
import { fetchBasicConfiguration } from "../ApiService/UtilService";
import { useDispatch } from "react-redux";
import { useLanguage } from "../../i18n/LanguageContext";
import Demo5CallbackLink from "./Demo5CallbackLink";

// Terms that rotate into the headline, one every 2.5s (30s loop). Only the
// leading phrase changes ("Medical treatment" -> "Doctor consultation" -> ...);
// the trailing "for you and your loved ones" is static, so the sentence itself never
// re-animates.
// "Doctor consultation" is the flagship service, so it lands after every two
// other terms instead of cycling once every nine seconds - the headline keeps
// coming back to the main call to action.
const HERO_TERM_KEYS = [
  "demo5.hero.term.medicalTreatment",
  "demo5.hero.term.patientCare",
  "demo5.hero.term.doctorConsultation",
  "demo5.hero.term.nursingCare",
  "demo5.hero.term.physiotherapy",
  "demo5.hero.term.doctorConsultation",
  "demo5.hero.term.dietNutrition",
  "demo5.hero.term.homeCare",
  "demo5.hero.term.doctorConsultation",
  "demo5.hero.term.elderlyCare",
  "demo5.hero.term.vaccination",
  "demo5.hero.term.doctorConsultation",
];

// How long each term stays on screen. 2.5s is the sweet spot: long enough to read
// "Doctor consultation" without rushing, short enough that the headline still
// feels alive (12 slots => a 30s loop).
const HERO_TERM_INTERVAL = 2500;

const Demo5Hero5 = () => {
  const router = useRouter();
  const { t } = useLanguage();
  const dispatch = useDispatch();
  const [termIndex, setTermIndex] = useState(0);

  useEffect(() => {
    fetchBasicConfiguration(dispatch);
  }, []);

  // Advance the headline term every HERO_TERM_INTERVAL (2.5s). Starts after mount
  // (no server/client markup mismatch) and does nothing for
  // `prefers-reduced-motion` users, who keep the first term. The interval is
  // cleared on unmount.
  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      return undefined;
    }

    const intervalId = window.setInterval(() => {
      setTermIndex((index) => (index + 1) % HERO_TERM_KEYS.length);
    }, HERO_TERM_INTERVAL);

    return () => window.clearInterval(intervalId);
  }, []);

  // Same entry point as the header "Book Now": the consultation flow with the
  // service preselected, so the user lands straight on the booking form.
  const handleBookNowClick = () => {
    router.push(`/appointment?service=${encodeURIComponent("Book_Consultation")}`);
  };

  return (
    <section id="hero-5" className="bg-fixed hero-section division">
      {/* HERO PHOTO.
          `#hero-5` still carries the same photo as a CSS background (style.css),
          but a background-image cannot be optimised or size-picked: the browser
          downloaded the full 1.1 MB JPEG on every visit, on every device. This
          layer draws the same photo through next/image, so it is served as
          AVIF/WebP at the width the viewport actually needs, with `priority` so
          it is preloaded instead of discovered after the CSS. It is painted on
          top of the CSS background, so nothing shifts if the optimiser is
          unavailable. `fill` + `object-fit: cover` reproduces `background-size:
          cover`/`center center`; `z-index: 0` keeps it under the `.container`
          (which style.css raises to z-index 3). See `#hero-5` in
          customStyle.css for the stacking context. */}
      <Image
        src="/images/hero-5.jpg"
        alt=""
        aria-hidden="true"
        fill
        priority
        sizes="(max-width: 767px) 95vw, (max-width: 1399px) 95vw, 1400px"
        style={{ objectFit: "cover", objectPosition: "center center", zIndex: 0 }}
      />
      <div className="container">
        <div className="row d-flex align-items-center">
          {/* HERO TEXT */}
          <div className="col-md-9 col-lg-7 col-xl-6">
            {/* Green banner + content panel (see `hero-float-*` in
                customStyle.css). Desktop keeps the soft white veil; phones drop
                it entirely and run white copy straight over the photo, so the
                banner is the only surface there. The banner fill and every text
                colour live in CSS (not inline) exactly so a breakpoint can
                repaint them. */}
            <div className="hero-5-strip hero-float-strip white-color">
              {/* The strip is the homepage's only <h1>: the "Welcome to
                  Healthpath" card that used to carry one is gone, and an h1
                  smaller than the h3 headline is fine - `.h2` keeps the exact
                  look the div had, so nothing shifts visually. */}
              <h1 className="h2 m-0 font-weight-bold">{t("demo5.hero.provides")}</h1>
            </div>
            <div className="hero-txt hero-float-card">
              {/* Title */}
              <h4 className="steelblue-color">
                <div style={{ fontSize: "1.8rem", fontWeight: "600" }}>{t("demo5.hero.bestQuality")}</div>
              </h4>
              {/* Headline: a rotating service term + a static "for you and your
                  family". Only the term lives inside `.hero-rotating-words`
                  (customStyle.css), which stacks every term in one inline-grid cell:
                  the cell is as wide/tall as the longest term, so the suffix and
                  everything below never shift, and only the term fades in - the
                  sentence as a whole stays put. The h3 carries the full original
                  sentence as `aria-label` (spans are aria-hidden) so screen readers
                  hear a stable sentence instead of a word changing every 2.5s. */}
              <h3
                className="steelblue-color hero-rotating-heading"
                aria-label={t("demo5.hero.title")}
              >
                <span className="hero-rotating-words" aria-hidden="true">
                  {HERO_TERM_KEYS.map((termKey, index) => (
                    <span
                      key={`${termKey}-${index}`}
                      className={`hero-rotating-term${
                        index === termIndex ? " is-active" : ""
                      }`}
                    >
                      {t(termKey)}
                    </span>
                  ))}
                </span>{" "}
                <span aria-hidden="true">{t("demo5.hero.titleSuffix")}</span>
              </h3>
              {/* CONTENT BOX #1 - kept exactly as it was: "Get optimal health,
                  ANYTIME, ANYWHERE!" */}
              <div className="box-list grey-color">
                <div className="box-list-icon">
                  {/* <i className="fas fa-genderless" /> */}
                </div>
                <div className="h5 mx-auto steelblue-color">
                  {t("demo5.hero.optimal")},{" "}
                  <strong>
                    {t("demo5.hero.anytime")}
                  </strong>
                </div>
              </div>
              {/* BRIEF - what HealthPath is, one short block above the CTAs.
                  This replaces both the old "One-stop care" sentence and the
                  separate "Welcome to Healthpath" card: the homepage now has a
                  single upper area, so the brand promise, the service list, the
                  booking line and the hours all sit here. Sizes and colours are
                  in `#hero-5 .hero-brief*` (customStyle.css), which also repaints
                  the block white on phones. */}
              <div className="hero-brief">
                <p className="hero-brief-title">{t("demo5.hero.briefTitle")}</p>
                <p className="hero-brief-body">{t("demo5.hero.briefBody")}</p>
                <p className="hero-brief-book">{t("demo5.about.bookOnline")}</p>
                <p className="hero-brief-hours">{t("demo5.about.hours")}</p>
              </div>
              {/* CTA pair - primary "Book Now" (solid, attention pulse) next to
                  the secondary "Discover More" (ghost/outline). `.hero-cta`
                  (customStyle.css) is a wrapping flex row with a 12px gap: the two
                  buttons sit side by side on desktop and stack full-width on
                  phones. It used to be a single button in a fixed 50%/320px
                  wrapper, which clipped the label on small screens. */}
              <div className="hero-cta">
                <ConsultationButton
                  variant="book-now"
                  onClick={handleBookNowClick}
                >
                  {t("common.bookNow")}
                </ConsultationButton>
                <ConsultationButton variant="outline" path={"/discover-more"}>
                  {t("common.discoverMore")}
                </ConsultationButton>
              </div>
              {/* Quiet third action: the "Get a Call back" button that used to
                  sit in the Welcome card is now a small text link under the two
                  solid CTAs - it must not compete with "Book Now". */}
              <Demo5CallbackLink />
            </div>
          </div>
          {/* END HERO TEXT */}
        </div>
        {/* End row */}
      </div>
      {/* End container */}
    </section>
  );
};

export default Demo5Hero5;
