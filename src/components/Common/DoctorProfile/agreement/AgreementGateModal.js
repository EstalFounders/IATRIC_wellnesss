// AgreementGateModal.js
// The compulsory pop-up: while a provider has not signed the Service Provider
// Onboarding Agreement for the version this build serves, the doctor panel is
// shown underneath this dialog and cannot be used. There is no close button, the
// backdrop does not dismiss it, Escape is swallowed and the page behind cannot
// scroll - the only way out is "Accept & sign".
//
// It is mounted by pages/api/auth/doctorauthenticatedcomponent.js, which asks the
// server (GET api.acceptAgreement) on every doctor route, so:
//   * a first login lands on the panel with this on top;
//   * once signed, it never appears again (the acceptance is stored on the doctor
//     document, and a network failure fails open - see the guard);
//   * bumping AGREEMENT_VERSION on the server re-opens it for everyone.
//
// The document is the real AgreementSheet (never a summary), the signing logic is
// ./useAgreementSignature (shared with the contract-page card), and the acceptance
// is written only by POST api.acceptAgreement - this file never talks to the
// database.
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import ReactDOM from "react-dom";
import {
  FaCheckCircle,
  FaDownload,
  FaFileSignature,
  FaLock,
  FaPrint,
} from "react-icons/fa";
import { AGREEMENT_VERSION, buildAgreementFields } from "./serviceProviderAgreement";
import AgreementSheet from "./AgreementSheet";
import { downloadAgreementPdf, printAgreementSheet } from "./agreementDocument";
import useAgreementSignature from "./useAgreementSignature";
import styles from "./AgreementGateModal.module.css";

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * @param {object}   props
 * @param {object}   props.provider     doctor record (or the GET route's summary)
 * @param {object}   props.acceptance   the status the guard already read
 * @param {Function} props.onSigned     unmounts the gate - called after the signature lands
 */
const AgreementGateModal = ({ provider, acceptance: initialAcceptance, onSigned }) => {
  const dialogRef = useRef(null);
  const sheetRef = useRef(null);
  const closeTimer = useRef(null);

  const [signed, setSigned] = useState(false);
  const [busyAction, setBusyAction] = useState("");
  const [actionError, setActionError] = useState("");

  const fields = useMemo(
    () => buildAgreementFields(provider, { acceptance: initialAcceptance }),
    [provider, initialAcceptance]
  );

  // A short confirmation keeps the pop-up from vanishing mid-click; the timer is
  // cleared on unmount so a fast navigation cannot close a modal that is gone.
  const handleSigned = useCallback(() => {
    setSigned(true);
    if (closeTimer.current) window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => {
      onSigned?.();
    }, 1200);
  }, [onSigned]);

  const {
    typedName,
    setTypedName,
    agreed,
    setAgreed,
    saving,
    error,
    notice,
    sign,
  } = useAgreementSignature({
    provider,
    refresh: false,
    initialAcceptance,
    onSigned: handleSigned,
  });

  // Compulsory dialog: lock the page behind, move focus in, keep Tab inside and
  // swallow Escape (every other modal in the app closes on it - this one must not).
  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const node = dialogRef.current;
    const focusTarget = node?.querySelector("[data-autofocus]") || node;
    const focusTimer = window.setTimeout(() => focusTarget?.focus?.(), 30);

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      if (event.key !== "Tab" || !node) return;

      const items = Array.from(node.querySelectorAll(FOCUSABLE)).filter(
        (item) => item.offsetParent !== null
      );
      if (items.length === 0) {
        event.preventDefault();
        return;
      }

      const first = items[0];
      const last = items[items.length - 1];
      if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      } else if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown, true);

    return () => {
      document.removeEventListener("keydown", handleKeyDown, true);
      document.body.style.overflow = previousOverflow;
      window.clearTimeout(focusTimer);
      if (closeTimer.current) window.clearTimeout(closeTimer.current);
    };
  }, []);

  const handlePrint = useCallback(async () => {
    setActionError("");
    setBusyAction("print");
    try {
      await printAgreementSheet(sheetRef.current);
    } catch (printError) {
      console.error("Could not print the agreement:", printError);
      setActionError("Could not open the print view. Please try again.");
    } finally {
      setBusyAction("");
    }
  }, []);

  const handleDownload = useCallback(async () => {
    setActionError("");
    setBusyAction("download");
    try {
      const safeName = (fields.providerName || "provider").replace(/[^\w]+/g, "-");
      await downloadAgreementPdf(
        sheetRef.current,
        `HealthPath-Service-Provider-Agreement-${safeName}`
      );
    } catch (downloadError) {
      console.error("Could not download the agreement:", downloadError);
      setActionError("Could not build the PDF. Please try printing instead.");
    } finally {
      setBusyAction("");
    }
  }, [fields.providerName]);

  const canSign = agreed && typedName.trim().length >= 3 && !saving && !signed;

  return ReactDOM.createPortal(
    <div className={styles.backdrop}>
      <div
        ref={dialogRef}
        className={styles.dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby="agreement-gate-title"
        aria-describedby="agreement-gate-lead"
      >
        <header className={styles.header}>
          <div className={styles.heading}>
            <h2 id="agreement-gate-title" className={styles.title}>
              <FaFileSignature /> Service Provider Onboarding Agreement
            </h2>
            <p id="agreement-gate-lead" className={styles.subtitle}>
              Version {AGREEMENT_VERSION} · required before you can use the doctor
              panel
            </p>
          </div>
          <div className={styles.actions}>
            <button
              type="button"
              className={styles.ghostBtn}
              onClick={handlePrint}
              disabled={busyAction !== ""}
            >
              <FaPrint /> {busyAction === "print" ? "Opening..." : "Print"}
            </button>
            <button
              type="button"
              className={styles.ghostBtn}
              onClick={handleDownload}
              disabled={busyAction !== ""}
            >
              <FaDownload />
              {busyAction === "download" ? "Building..." : "PDF"}
            </button>
          </div>
        </header>

        <p className={styles.lead}>
          Read the agreement below, then accept it to continue. Your electronic
          acceptance is your signature - it is stored with the date, time, version
          and IP address on your contract record
          {fields.providerName ? ` for ${fields.providerName}` : ""}.
        </p>

        <div className={styles.sheetViewport} tabIndex={-1} data-autofocus>
          <AgreementSheet
            ref={sheetRef}
            provider={provider}
            acceptance={initialAcceptance}
          />
        </div>

        <footer className={styles.footer}>
          {signed ? (
            <p className={styles.signedNote} role="status">
              <FaCheckCircle /> Agreement signed. Opening your panel...
            </p>
          ) : (
            <>
              {actionError || error ? (
                <div className={styles.errorBanner} role="alert">
                  {actionError || error}
                </div>
              ) : null}
              {notice ? (
                <div className={styles.noticeBanner} role="status">
                  {notice}
                </div>
              ) : null}

              <label className={styles.checkRow}>
                <input
                  type="checkbox"
                  checked={agreed}
                  onChange={(event) => setAgreed(event.target.checked)}
                />
                <span>
                  I have read and accept the Service Provider Onboarding Agreement
                  (version {AGREEMENT_VERSION}). I understand that this electronic
                  acceptance is my signature.
                </span>
              </label>

              <div className={styles.signRow}>
                <label className={styles.nameRow}>
                  <span>Type your full name to sign</span>
                  <input
                    type="text"
                    value={typedName}
                    onChange={(event) => setTypedName(event.target.value)}
                    placeholder={fields.providerName || "Full name"}
                    autoComplete="name"
                    maxLength={80}
                    data-autofocus
                  />
                </label>
                <button
                  type="button"
                  className={styles.primaryBtn}
                  onClick={sign}
                  disabled={!canSign}
                >
                  <FaLock />
                  {saving ? "Signing..." : "Accept & sign"}
                </button>
              </div>

              <p className={styles.footNote}>
                You can print or save a PDF copy above; the signed agreement stays
                available on your contract page at any time.
              </p>
            </>
          )}
        </footer>
      </div>
    </div>,
    document.body
  );
};

export default AgreementGateModal;
