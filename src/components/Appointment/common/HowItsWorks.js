import React from "react";
import { useLanguage } from "../../../i18n/LanguageContext";
import {
  TouchApp,
  ChatBubbleOutline,
  LocalPharmacy,
  EventAvailable,
} from "@mui/icons-material";
import { color_schema } from "../../../constant";
import { ConsultationButton } from "../../Common/commonUi";

// `variant="booking"` mirrors the 3 steps of the appointment card right above
// this section; the doctor list / concern strip sit in between, so the default
// copy stays with whoever embeds the block standalone (e.g. /demo-5).
const stepSets = {
  default: [
    {
      icon: <TouchApp fontSize="large" />,
      labelKey: "hiw.step1",
    },
    {
      icon: <ChatBubbleOutline fontSize="large" />,
      labelKey: "hiw.step2",
    },
    {
      icon: <LocalPharmacy fontSize="large" />,
      labelKey: "hiw.step3",
    },
  ],
  booking: [
    {
      icon: <TouchApp fontSize="large" />,
      labelKey: "hiw.book1",
    },
    {
      icon: <EventAvailable fontSize="large" />,
      labelKey: "hiw.book2",
    },
    {
      icon: <LocalPharmacy fontSize="large" />,
      labelKey: "hiw.book3",
    },
  ],
};

/**
 * `subtitle` / `cta` are opt-in so the /appointment page (where the booking card
 * sits right above this block) keeps exactly the markup it had. The homepage
 * passes both: no card there, so the strip needs its own line of context and a
 * way into the booking flow.
 */
const HowItWorks = ({ variant = "default", subtitle = false, cta = "" }) => {
  const { t } = useLanguage();
  const steps = stepSets[variant] || stepSets.default;
  return (
    <div className="container mt-4 mb-5">
      <div className="position-relative">
        {/* Centered Heading — static flow so the block can sit directly under
            the appointment card without the title overlapping it. */}
        <h3
          className={`text-center tex-dark h3-md ${subtitle ? "mb-3" : "mb-4"}`}
          style={{ fontWeight: 600 }}
        >
          {t("hiw.title")}
        </h3>

        {subtitle && (
          <p
            className="text-center mb-4"
            style={{ color: "#66756b", maxWidth: "720px", margin: "0 auto 1.5rem" }}
          >
            {t("hiw.sub")}
          </p>
        )}

        <div className="row flex-column flex-md-row justify-content-between align-items-center position-relative">
          {steps.map((step, index) => (
            <React.Fragment key={index}>
              {/* Vertical connector on mobile between steps */}
              {index > 0 && (
                <div
                  className="d-md-none"
                  style={{
                    width: "2px",
                    height: "30px",
                    backgroundColor: color_schema.green,
                    margin: "0 auto",
                    zIndex: 2,
                  }}
                ></div>
              )}
              <div
                className="text-center flex-fill mt-4 mt-md-5"
                style={{ zIndex: 2 }}
              >
                <div
                  className="rounded-circle d-flex justify-content-center align-items-center mx-auto mb-2"
                  style={{
                    width: "60px",
                    height: "60px",
                    backgroundColor: "#e6f4ea",
                    color: color_schema.green,
                  }}
                >
                  {step.icon}
                </div>
                <div style={{ fontWeight: 500 }}>{t(step.labelKey)}</div>
              </div>
            </React.Fragment>
          ))}

          {/* Horizontal connecting line - desktop only */}
          <div
            className="d-none d-md-block position-absolute top-50 start-0 w-100"
            style={{
              borderTop: `2px solid ${color_schema.green}`,
              zIndex: 1,
              transform: "translateY(-50%)",
            }}
          ></div>
        </div>

        {cta && (
          <div className="d-flex justify-content-center mt-4 mt-md-5">
            <ConsultationButton variant="book-now" path={cta}>
              {t("common.bookNow")}
            </ConsultationButton>
          </div>
        )}
      </div>
    </div>
  );
};

export default HowItWorks;