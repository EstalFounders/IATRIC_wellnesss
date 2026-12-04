import React, { useState } from "react";
import Dialog from "@mui/material/Dialog";
import DialogTitle from "@mui/material/DialogTitle";
import DialogContent from "@mui/material/DialogContent";
import DialogActions from "@mui/material/DialogActions";
import IconButton from "@mui/material/IconButton";
import CloseIcon from "@mui/icons-material/Close";
import { ConsultationButton } from "./commonUi";
import DataConsentNote from "./DataConsentNote";
import { color_schema } from "../../constant";
import { isMobileValid } from "../../helper";
import { useLanguage } from "../../i18n/LanguageContext";

const CalltoBookPopup = ({ show, onClose, onSubmit, onOtpRequired }) => {
  const [mobNo, setMobNo] = useState("");
  const [response, setResponse] = useState("");
  const { t } = useLanguage();

  const handleSubmit = () => {
    const mobile = mobNo.trim();
    if (!mobile) {
      setResponse(t("ctb.errEmpty"));
      return;
    }
    if (!isMobileValid(mobile)) {
      setResponse(t("ctb.errInvalid"));
      return;
    }
    setResponse("");
    // Hosts with a verification step take over; the rest keep the legacy
    // single-shot submit. Guarding the call keeps /service-details (which did
    // not pass `onOtpRequired`) from throwing a TypeError on submit.
    if (onOtpRequired) {
      onOtpRequired(mobile);
    } else {
      onSubmit?.(mobile);
    }
    setMobNo("");
  };

  return (
    <Dialog
      open={show}
      onClose={onClose}
      fullWidth
      maxWidth="sm"
      PaperProps={{
        style: {
          borderRadius: "20px",
          boxShadow: "0 8px 24px rgba(0,0,0,0.15)",
          margin: "auto",
        },
      }}
      BackdropProps={{
        style: { backgroundColor: "rgba(0,0,0,0.5)" },
      }}
      sx={{
        "& .MuiDialog-container": {
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        },
      }}
    >
      {/* Header */}
      <DialogTitle
        className="bg-green-gradient text-center text-white relative"
        style={{ position: "relative", paddingRight: "3rem" }}
      >
        <b>{t("ctb.title")}</b>
        {/* Close Button */}
        <IconButton
          aria-label="close"
          onClick={onClose}
          sx={{
            position: "absolute",
            right: 8,
            top: 8,
            color: "white",
          }}
        >
          <CloseIcon />
        </IconButton>
      </DialogTitle>

      {/* Body */}
      <DialogContent style={{ padding: "1.5rem" }}>
        <p
          className="text-muted text-center mb-4"
          style={{ fontSize: "1rem", lineHeight: "1.5" }}
        >
          {t("ctb.body")}
        </p>

        <input
          type="tel"
          inputMode="numeric"
          maxLength={10}
          className="form-control form-control-lg rounded-pill px-4"
          style={{
            border: `2px solid ${color_schema.green}`,
            transition: "all 0.3s ease",
          }}
          placeholder={t("ctb.placeholder")}
          value={mobNo}
          onChange={(e) =>
            setMobNo(e.target.value.replace(/\D/g, "").slice(0, 10))
          }
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              handleSubmit();
            }
          }}
        />

        {/* The number is captured here, so the disclosure sits above the CTA. */}
        <DataConsentNote align="center" size="0.75rem" />

        {response && (
          <div className="text-danger text-center mt-3">{response}</div>
        )}
      </DialogContent>

      {/* Footer */}
      <DialogActions
        style={{
          justifyContent: "center",
          paddingBottom: "1.5rem",
          gap: "1rem",
        }}
      >
        <ConsultationButton
          style={{
            backgroundColor: color_schema.green,
            color: "white",
            borderRadius: "25px",
          }}
          onClick={handleSubmit}
        >
          {t("ctb.submit")}
        </ConsultationButton>
      </DialogActions>
    </Dialog>
  );
};

export default CalltoBookPopup;
