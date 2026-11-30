import React from "react";
import { useLanguage } from "../../../i18n/LanguageContext";
import styles from "../css/AppointmentModel.module.css";

const AvailableSlotsModel = ({ isOpen, onClose, children }) => {
  const { t } = useLanguage();
  if (!isOpen) return null;

  return (
    <div
      className={`d-flex align-items-center justify-content-center ${styles.modalBackdrop}`}
    >
      {/* `slotsDialog` only adds a height cap + its own scroll: the overlay is a
          fixed 100vh box, so on a phone the card list used to run off screen
          with no way to reach the last slot. */}
      <div
        className={`${styles.modalContent} ${styles.slotsDialog}`}
        role="dialog"
        aria-modal="true"
        aria-label={t("avs.heading", "Next available appointments")}
      >
        <button
          type="button"
          className={styles.slotsClose}
          aria-label={t("avs.close", "Close")}
          title={t("avs.close", "Close")}
          onClick={onClose}
        >
          <i className="fas fa-times" aria-hidden="true" />
        </button>
        {children}
      </div>
    </div>
  );
};

export default AvailableSlotsModel;

