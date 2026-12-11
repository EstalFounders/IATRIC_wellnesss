import React, { useState } from "react";
import { Alert, Snackbar } from "@mui/material";
import { api } from "../../constant";
import CalltoBookPopup from "../Common/CalltoBookPopup";
import WhatsappConfirmationModel from "../Appointment/modal/WhatsappConfirmationModel";
import OtpConfirmationPopup from "../Appointment/OtpConfirmationPopup";
import { useLanguage } from "../../i18n/LanguageContext";

/**
 * "Get a Call back" text link that used to live inside Demo5About2's button row.
 * The Welcome card is gone from the homepage (the hero is now the only upper
 * area), so the callback flow moved here: the hero keeps its solid "Book Now" +
 * "Discover More" pair untouched and this quiet link sits underneath them.
 *
 * Kept as a <button>, not an <a>: it opens a dialog, it does not navigate.
 * The OTP step is unchanged - CalltoBookPopup asks only for the number, the
 * verified OTP is forwarded to POST /api/userQuery, which redeems the one-time
 * marker the WhatsApp OTP endpoint wrote for that mobile number.
 */
const Demo5CallbackLink = () => {
  const [isCalltoBookDialog, setIsCalltoBookDialog] = useState(false);
  const [otpConfirmationPopup, setOtpConfirmationPopup] = useState(false);
  const [otpMobNo, setOtpMobNo] = useState("");
  const [response, setResponse] = useState();
  const [openSnackBar, setOpenSnackBar] = useState(false);
  const [severity, setSeverity] = useState("success");
  const { t } = useLanguage();

  /**
   * Saves the callback request only after the OTP step succeeded (same payload
   * shape as the old Demo5About2 flow).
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
    <>
      <button
        type="button"
        className="hero-callback-link"
        onClick={() => setIsCalltoBookDialog(true)}
      >
        {t("common.getCallback")}
      </button>
      <CalltoBookPopup
        show={isCalltoBookDialog}
        onClose={() => setIsCalltoBookDialog(false)}
        onOtpRequired={handleOtpRequired}
      />
      <WhatsappConfirmationModel
        isOpen={otpConfirmationPopup}
        onClose={() => setOtpConfirmationPopup(false)}
      >
        <OtpConfirmationPopup mobile={otpMobNo} onConfirm={handleOtpConfirm} />
      </WhatsappConfirmationModel>
      {/* Bottom-center on every breakpoint: the default anchor parked the
          confirmation in a corner, which reads as "somewhere else on the page"
          rather than as the result of the popup the patient just used. */}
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
    </>
  );
};

export default Demo5CallbackLink;
