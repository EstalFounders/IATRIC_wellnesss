// ProviderAgreementCard.js
// The Service Provider Onboarding Agreement block: status, print/download and -
// for a provider who has not signed yet - the electronic-acceptance form.
//
// Used twice, with the same document and the same rules:
//   * DoctorContractPage (pages/registerDoc/contract.js) - the card the provider
//     re-reads and prints, and signs while the agreement is still pending.
//   * pages/superAdmin/providerAgreement.js - `readOnly`: a super admin can open
//     and print any provider's agreement (signed or pending) but can never sign
//     for them.
//
// The signing itself lives in ./useAgreementSignature, shared with the
// compulsory pop-up (./AgreementGateModal) that the panel guard puts over every
// doctor page while the agreement is unsigned - both go through the same route
// and both treat a 409 as "already signed", so the two surfaces cannot drift
// apart.
//
// "Signed" means: acceptance recorded by POST /api/registerDoc/acceptAgreement
// for the AGREEMENT_VERSION this build serves. The card re-reads that status from
// the server on mount (GET, same route) instead of trusting the session blob, so
// a version bump on the server re-opens the gate without a client rebuild.
import React, { useCallback, useMemo, useRef, useState } from "react";
import { FaCheckCircle, FaDownload, FaFileSignature, FaPrint } from "react-icons/fa";
import {
  AGREEMENT_VERSION,
  buildAgreementFields,
  formatAgreementDateTime,
} from "./serviceProviderAgreement";
import ServiceProviderAgreement from "./AgreementSheet";
import { downloadAgreementPdf, printAgreementSheet } from "./agreementDocument";
import useAgreementSignature from "./useAgreementSignature";
import styles from "./ProviderAgreementCard.module.css";

const ProviderAgreementCard = ({ provider, readOnly = false }) => {
  const sheetRef = useRef(null);

  const {
    acceptance,
    accepted,
    checking,
    typedName,
    setTypedName,
    agreed,
    setAgreed,
    saving,
    error,
    notice,
    sign,
  } = useAgreementSignature({ provider, refresh: !readOnly });

  const fields = useMemo(
    () => buildAgreementFields(provider, { acceptance }),
    [provider, acceptance]
  );

  // Print/PDF failures are kept apart from the signing error so a failed
  // download never hides the reason a signature was refused.
  const [actionError, setActionError] = useState("");
  const [busyAction, setBusyAction] = useState("");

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

  const handleAccept = useCallback(() => {
    sign();
  }, [sign]);

  const statusLabel = accepted
    ? `Accepted ${formatAgreementDateTime(acceptance.acceptedAt)}`
    : readOnly
      ? "Not accepted yet"
      : "Signature pending";

  return (
    <section className={styles.card} id="service-provider-agreement">
      <div className={styles.cardHead}>
        <h2 className={styles.cardTitle}>
          <FaFileSignature /> Service Provider Onboarding Agreement
        </h2>
        <span
          className={`${styles.pill} ${accepted ? styles.pillAccepted : styles.pillPending}`}
        >
          {accepted ? (
            <>
              <FaCheckCircle /> Accepted
            </>
          ) : (
            "Action required"
          )}
        </span>
      </div>

      <p className={styles.lead}>
        {accepted
          ? "This agreement is signed and stored on the contract record. Print or download a copy at any time."
          : readOnly
            ? "This provider has not accepted the onboarding agreement yet. The copy below is the document they will sign."
            : "Read the agreement below, then accept it to complete your onboarding. Your electronic acceptance is your signature."}
      </p>

      {!accepted && !readOnly ? (
        <div className={styles.requiredBanner}>
          The rest of the doctor panel opens once this agreement is accepted - it
          is also asked for in a pop-up when you sign in.
        </div>
      ) : null}

      <dl className={styles.facts}>
        <div className={styles.fact}>
          <dt className={styles.factLabel}>Agreement version</dt>
          <dd className={styles.factValue}>{AGREEMENT_VERSION}</dd>
        </div>
        <div className={styles.fact}>
          <dt className={styles.factLabel}>Status</dt>
          <dd className={styles.factValue}>{checking ? "Checking..." : statusLabel}</dd>
        </div>
        <div className={styles.fact}>
          <dt className={styles.factLabel}>Signed by</dt>
          <dd className={styles.factValue}>{acceptance.acceptedName || "Not signed"}</dd>
        </div>
        <div className={styles.fact}>
          <dt className={styles.factLabel}>Effective date</dt>
          <dd className={styles.factValue}>{fields.effectiveDate || "—"}</dd>
        </div>
      </dl>

      <div className={styles.toolbar}>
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
          <FaDownload /> {busyAction === "download" ? "Building PDF..." : "Download PDF"}
        </button>
      </div>

      {actionError || error ? (
        <div className={styles.errorBanner}>{actionError || error}</div>
      ) : null}
      {notice ? <div className={styles.noticeBanner}>{notice}</div> : null}

      {!accepted && !readOnly ? (
        <div className={styles.signBlock}>
          <h3 className={styles.signTitle}>Sign the agreement</h3>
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
          <label className={styles.nameRow}>
            <span>Type your full name</span>
            <input
              type="text"
              value={typedName}
              onChange={(event) => setTypedName(event.target.value)}
              placeholder={fields.providerName || "Full name"}
              autoComplete="name"
              maxLength={80}
            />
          </label>
          <button
            type="button"
            className={styles.primaryBtn}
            onClick={handleAccept}
            disabled={!agreed || typedName.trim().length < 3 || saving}
          >
            {saving ? "Signing..." : "Accept & sign"}
          </button>
        </div>
      ) : null}

      <div className={styles.viewport}>
        <ServiceProviderAgreement
          ref={sheetRef}
          provider={provider}
          acceptance={acceptance}
        />
      </div>
    </section>
  );
};

export default ProviderAgreementCard;
