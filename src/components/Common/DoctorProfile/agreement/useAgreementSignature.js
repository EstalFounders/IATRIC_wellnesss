// useAgreementSignature.js
// One implementation of "the provider signs the Service Provider Onboarding
// Agreement", shared by the two surfaces that can show it:
//
//   * agreement/AgreementGateModal.js - the compulsory pop-up the panel guard
//     (pages/api/auth/doctorauthenticatedcomponent.js) puts over every doctor
//     page while the agreement is unsigned.
//   * agreement/ProviderAgreementCard.js - the card on /registerDoc/contract.
//
// Both write through the same route (POST api.acceptAgreement) and both treat a
// 409 as "someone already signed" instead of overwriting it, so keeping the
// logic here is what stops the two from drifting apart.
//
// "Signed" means an acceptance for the AGREEMENT_VERSION this build serves;
// acceptance is stored per version on the doctor document, so bumping the
// version re-opens the gate for everyone without a client change.
import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../../../../constant";
import { AGREEMENT_VERSION } from "./serviceProviderAgreement";

/** The acceptance fields as the doctor record (and the GET route) provide them. */
const acceptanceFromProvider = (provider) => ({
  version: provider?.agreementVersion || "",
  acceptedAt: provider?.agreementAcceptedAt || "",
  acceptedName: provider?.agreementAcceptedName || "",
});

/**
 * @param {object}   options
 * @param {object}   options.provider          doctor record (or the GET route's summary)
 * @param {boolean}  [options.refresh=true]    re-read the status from the server on mount
 * @param {object}   [options.initialAcceptance] already-known acceptance (pop-up gets it from the guard)
 * @param {Function} [options.onSigned]        called with the new acceptance once it is stored
 */
export default function useAgreementSignature({
  provider,
  refresh = true,
  initialAcceptance,
  onSigned,
} = {}) {
  // `initialAcceptance` must be a stable object (state / memo at the caller):
  // a fresh object on every render would re-seed the state below in a loop.
  const seed = useMemo(
    () => initialAcceptance || acceptanceFromProvider(provider),
    [initialAcceptance, provider]
  );

  const [acceptance, setAcceptance] = useState(seed);
  const [checking, setChecking] = useState(Boolean(refresh));
  const [typedName, setTypedName] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const accepted =
    Boolean(acceptance.acceptedAt) && acceptance.version === AGREEMENT_VERSION;

  // The record changed (profile reload / another acceptance): re-seed first, the
  // status call below then overwrites it with the server's answer.
  useEffect(() => {
    setAcceptance(seed);
  }, [seed]);

  // Server truth: does this provider's acceptance cover the version this build
  // serves? A read-only (super admin) surface passes refresh={false} - the
  // record it was opened with is the answer there.
  useEffect(() => {
    if (!refresh || !provider) {
      setChecking(false);
      return undefined;
    }

    let cancelled = false;
    (async () => {
      try {
        const response = await fetch(api.acceptAgreement, { cache: "no-store" });
        const data = await response.json();
        if (cancelled || !response.ok || !data.success) return;
        setAcceptance({
          version: data.version || "",
          acceptedAt: data.acceptedAt || "",
          acceptedName: data.acceptedName || "",
        });
      } catch (fetchError) {
        // Offline / aborted: keep showing what the record says rather than
        // pretending the agreement is unsigned.
        console.error("Could not read the agreement status:", fetchError);
      } finally {
        if (!cancelled) setChecking(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [provider, refresh]);

  const sign = useCallback(async () => {
    const name = typedName.trim();
    setError("");
    setNotice("");

    if (name.length < 3) {
      setError("Type your full name to sign the agreement.");
      return false;
    }

    setSaving(true);
    try {
      const response = await fetch(api.acceptAgreement, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ version: AGREEMENT_VERSION, acceptedName: name }),
      });
      const data = await response.json().catch(() => ({}));

      if (response.status === 409 && data.acceptedAt) {
        // Another tab signed first - show that signature, never overwrite it.
        const stored = {
          version: AGREEMENT_VERSION,
          acceptedAt: data.acceptedAt,
          acceptedName: data.acceptedName || "",
        };
        setAcceptance(stored);
        setNotice("This agreement was already signed - showing the stored acceptance.");
        onSigned?.(stored);
        return true;
      }

      if (!response.ok) {
        setError(data.message || "Could not record the acceptance. Please try again.");
        return false;
      }

      const signed = {
        version: data.version || AGREEMENT_VERSION,
        acceptedAt: data.acceptedAt || "",
        acceptedName: data.acceptedName || name,
      };
      setAcceptance(signed);
      setAgreed(false);
      setNotice(
        "Agreement accepted and signed. The signed copy is stored on your contract record."
      );
      onSigned?.(signed);
      return true;
    } catch (signError) {
      console.error("Could not accept the agreement:", signError);
      setError("Could not reach the server. Please try again.");
      return false;
    } finally {
      setSaving(false);
    }
  }, [onSigned, typedName]);

  return {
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
  };
}
