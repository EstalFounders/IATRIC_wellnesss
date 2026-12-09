import { getSession } from 'next-auth/react';
import { useRouter } from 'next/router';
import { useCallback, useEffect, useState } from 'react';
import { api, doctor_info_local_storage } from '../../../src/constant';
import AgreementGateModal from '../../../src/components/Common/DoctorProfile/agreement/AgreementGateModal';

// The Service Provider Onboarding Agreement is mandatory before the panel is
// usable, and it is enforced by this guard rather than by a redirect: the page
// the provider asked for is rendered and a non-dismissable pop-up
// (AgreementGateModal) sits on top of it until the agreement is signed. The
// provider therefore lands where they wanted to go, reads the real document,
// signs, and the pop-up disappears - no navigation, no history entry, nothing to
// "go back" past.
//
// The status is read from the server (GET api.acceptAgreement) rather than from
// the session blob: the blob is written at sign-in and would keep granting access
// after a version bump, while the route compares the stored acceptance against
// the AGREEMENT_VERSION the server serves.
const AGREEMENT_ROUTE = '/registerDoc/contract';

// Pages that stay usable while the agreement is unsigned. The contract page is
// the provider's own copy of the agreement, so gating it behind the pop-up would
// hide the document the pop-up asks them to read (and it signs there itself).
const AGREEMENT_EXEMPT_ROUTES = [AGREEMENT_ROUTE];

/**
 * The agreement status plus the provider summary the pop-up needs to fill the
 * document. null means "could not ask" - a network failure must never lock a
 * provider out of the panel, so the guard fails open.
 */
const readAgreementStatus = async () => {
  try {
    const response = await fetch(api.acceptAgreement, { cache: 'no-store' });
    if (!response.ok) return null;
    const data = await response.json();
    if (!data?.success) return null;
    return {
      accepted: Boolean(data.accepted),
      acceptance: {
        version: data.version || '',
        acceptedAt: data.acceptedAt || '',
        acceptedName: data.acceptedName || '',
      },
      provider: data.provider || null,
    };
  } catch (error) {
    console.error('Could not check the onboarding agreement:', error);
    return null;
  }
};

const DoctorAuthenticatedComponent = ({ children }) => {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  // `{ provider, acceptance }` while the pop-up must show, null otherwise. Kept
  // in state (not derived per render) so the modal receives stable objects.
  const [gate, setGate] = useState(null);

  const closeGate = useCallback(() => setGate(null), []);

  useEffect(() => {
    let cancelled = false;

    const checkSession = async () => {
      const session = await getSession();
      if (!session) {
        // Redirect to the doctor login page if not authenticated
        router.push('/registerDoc/login');
        return;
      }

      sessionStorage.setItem(doctor_info_local_storage, JSON.stringify(session));

      if (!AGREEMENT_EXEMPT_ROUTES.includes(router.pathname)) {
        const status = await readAgreementStatus();
        if (cancelled) return;
        if (status && status.accepted === false) {
          setGate({
            provider: status.provider || session.user || null,
            acceptance: status.acceptance,
          });
        } else {
          setGate(null);
        }
      } else {
        // Exempt page (the contract page holds the document) - make sure a gate
        // left open by the previous route cannot ride along on client-side nav.
        setGate(null);
      }

      if (!cancelled) setLoading(false); // Stop loading once the session is set
    };

    checkSession();

    return () => {
      cancelled = true;
    };
  }, [router]);

  if (loading) {
    return <div>Loading...</div>; // Display a loading message while waiting for the session
  }

  // The page renders normally; while the agreement is unsigned the pop-up sits on
  // top of it and its own Escape/backdrop/Tab handling keeps the page inert.
  return (
    <>
      {children}
      {gate ? (
        <AgreementGateModal
          provider={gate.provider}
          acceptance={gate.acceptance}
          onSigned={closeGate}
        />
      ) : null}
    </>
  );
};

export default DoctorAuthenticatedComponent;
