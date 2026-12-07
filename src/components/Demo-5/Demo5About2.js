import Link from "next/link";
import React, { useState } from "react";
import { api, callToBook, contact_no, color_schema } from "../../constant";
import { dial, openSupportWhatsAppWeb } from "../../helper";
import PopupDialog from "../Common/PopupDialog";
import { FaPhoneAlt } from "react-icons/fa";
import { ConsultationButton } from "../Common/commonUi";
import CalltoBookPopup from "../Common/CalltoBookPopup";
import { useSelector } from "react-redux";
import { Alert, Snackbar } from "@mui/material";
import WhatsappConfirmationModel from "../Appointment/modal/WhatsappConfirmationModel";
import OtpConfirmationPopup from "../Appointment/OtpConfirmationPopup";
import { useLanguage } from "../../i18n/LanguageContext";

const Demo5About2 = () => {
  const [isCalltoBookDialog, setIsCalltoBookDialog] = useState(false);
  const [isConsultationTypeOpen, setIsConsultationTypeOpen] = useState(false);
  const [response, setResponse] = useState();
  const [openSnackBar, setOpenSnackBar] = useState(false);
  const [severity, setSeverity] = useState("success");
  const [otpConfirmationPopup, setOtpConfirmationPopup] = useState(false);
  const [otpMobNo, setOtpMobNo] = useState("");
  const { t } = useLanguage();

  /**
   * Saves the callback request only after the OTP step succeeded. The verified
   * `otp` is forwarded so POST /api/userQuery can redeem the one-time marker
   * the WhatsApp OTP endpoint wrote for this mobile number.
   */
  const submitCallbackRequest = async (mobNo, otp) => {
    try {
      const res = await fetch(api.userQuery, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mobile_number: Number(mobNo), otp }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.message || t("common.errorTryAgain"));
      }
      setResponse(t("ctb.okRequested"));
      setSeverity("success");
    } catch (error) {
      setResponse(error?.message || t("common.errorTryAgain"));
      setSeverity("error");
    }
    setOpenSnackBar(true);
  };

const consultationTypes = useSelector(
  (state) => state.otherConfigSlice?.activeConsultation
);


  const handleConsultationTypeOpenDialog = () => {
    setIsConsultationTypeOpen(true);
  };

  const handleConsultationTypeCloseDialog = () => {
    setIsConsultationTypeOpen(false);
  };

  const handleOpenCalltoBookDialog = () => {
    setIsCalltoBookDialog(true);
  };
  const handleCloseCalltoBookDialog = () => {
    setIsCalltoBookDialog(false);
  };

  const handleCloseSnackBar = (event, reason) => {
    if (reason === "clickaway") {
      return;
    }

    setOpenSnackBar(false);
  };

  const handleOtpRequired = (mobNo) => {
    setOtpMobNo(mobNo);
    setIsCalltoBookDialog(false);
    setOtpConfirmationPopup(true);
  };

  const handleOtpConfirm = (otp) => {
    setOtpConfirmationPopup(false);
    submitCallbackRequest(otpMobNo, otp);
  };

  return (
    <div>
      <section id="about-2" className="about-section division">
        <div className="container">
          {/* Content Boxes */}
          <div className="abox-2-holder py-2">
            <div className="text-center mb-5">
              {/* h2, not h1: the page's h1 is the keyword-bearing sr-only line in
                  pages/index.js (one h1 per page). */}
              <h2 className="steelblue-color">{t("demo5.about.welcome")}</h2>
              <div
                className="h5 mx-auto steelblue-color w-100"
                style={{ color: "#010101" }}
              >
                {t("demo5.about.intro1")}{" "}
                <br /> {t("demo5.about.intro2")}
                <br />
                <div
                  className="font-weight-bold h4 mt-2"
                  style={{ color: color_schema.gold }}
                >
                  {t("demo5.about.bookOnline")}
                </div>
              </div>
              <p className="mt-3 h3">
                <strong>{t("demo5.about.hours")}</strong>
              </p>

              {/* Buttons */}
              <div className="mt-4 d-flex justify-content-center flex-wrap gap-3">
                <div>
                  <ConsultationButton
                    variant="book-now"
                    onClick={handleConsultationTypeOpenDialog}
                  >
                    <div className="">{t("common.bookNow")}</div>
                  </ConsultationButton>
                </div>
                <div className="ml-3">
                  <ConsultationButton onClick={handleOpenCalltoBookDialog}>
                    {/* <FaPhoneAlt className="mr-2" /> */}
                    {t("common.getCallback")}
                  </ConsultationButton>
                </div>
                <PopupDialog
                  isOpen={isConsultationTypeOpen}
                  onClose={handleConsultationTypeCloseDialog}
                  options={consultationTypes}
                />
                <CalltoBookPopup
                  show={isCalltoBookDialog}
                  onClose={handleCloseCalltoBookDialog}
                  onOtpRequired={handleOtpRequired}
                />
              </div>
              {/* Bottom-center on every breakpoint: the default anchor parked the
                  confirmation in a corner, which reads as "somewhere else on the
                  page" rather than as the result of the popup the patient just used. */}
              <Snackbar
                open={openSnackBar}
                autoHideDuration={6000}
                onClose={handleCloseSnackBar}
                anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
              >
                <Alert
                  onClose={handleCloseSnackBar}
                  severity={severity}
                  sx={{
                    width: "100%",
                    maxWidth: { xs: "calc(100vw - 32px)", sm: 480 },
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    "& .MuiAlert-message": {
                      flex: 1,
                      textAlign: "center",
                      wordBreak: "break-word",
                    },
                  }}
                >
                  {response}
                </Alert>
              </Snackbar>
            </div>
            {/* End abox-2-holder */}
          </div>
        </div>
      </section>
      {/* End container */}
      <WhatsappConfirmationModel
        isOpen={otpConfirmationPopup}
        onClose={() => setOtpConfirmationPopup(false)}
      >
        <OtpConfirmationPopup mobile={otpMobNo} onConfirm={handleOtpConfirm} />
      </WhatsappConfirmationModel>
    </div>
  );
};

export default Demo5About2;
