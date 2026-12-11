// ProviderAgreementView.js
// Super admin view of any provider's Service Provider Onboarding Agreement.
//
// Opened from the Doctors table (`?doctorId=`) or the staff list (`?staffId=`).
// It renders the same sheet the provider signs on (ProviderAgreementCard in
// readOnly mode), so the office can print or save a PDF of the signed - or still
// pending - agreement, and can see exactly the version and signature date that
// are stored. A super admin can never sign on a provider's behalf: the accept
// form is not rendered here and the API takes the signer from their own session.
import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/router";
import { useDispatch, useSelector } from "react-redux";
import { FaArrowLeft } from "react-icons/fa";
import { api } from "../../../constant";
import {
  fetchAllDoctors,
  selectDoctorById,
  selectDoctorsError,
  selectDoctorsStatus,
} from "../../../store/slices/bookingWebsite/allDoctorsPageSlice";
import { doctorDisplayName } from "../../../utils/doctorName";
import ProviderAgreementCard from "../../Common/DoctorProfile/agreement/ProviderAgreementCard";
import styles from "./ProviderAgreementView.module.css";

const DASHBOARD_ROUTE = "/superAdmin/homepage";

const asString = (value) => (typeof value === "string" ? value.trim() : "");

const ProviderAgreementView = () => {
  const router = useRouter();
  const dispatch = useDispatch();

  const doctorId = asString(router.query.doctorId);
  const staffId = asString(router.query.staffId);

  const doctor = useSelector(selectDoctorById(doctorId || "__none__"));
  const doctorsStatus = useSelector(selectDoctorsStatus);
  const doctorsError = useSelector(selectDoctorsError);

  const [staff, setStaff] = useState(null);
  const [staffLoading, setStaffLoading] = useState(false);
  const [staffError, setStaffError] = useState("");

  useEffect(() => {
    if (doctorId) dispatch(fetchAllDoctors({}));
  }, [dispatch, doctorId]);

  useEffect(() => {
    if (!staffId) {
      setStaff(null);
      return undefined;
    }

    let cancelled = false;
    setStaffLoading(true);
    setStaffError("");

    (async () => {
      try {
        const response = await fetch(`${api.staff}?id=${encodeURIComponent(staffId)}`, {
          cache: "no-store",
        });
        const data = await response.json().catch(() => ({}));
        if (cancelled) return;
        if (!response.ok || !data?.staff) {
          setStaffError(data?.error || "Could not load this staff member.");
          return;
        }
        setStaff(data.staff);
      } catch (error) {
        if (!cancelled) {
          console.error("Failed to load the staff member:", error);
          setStaffError("Could not load this staff member.");
        }
      } finally {
        if (!cancelled) setStaffLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [staffId]);

  // Staff records carry no agreement fields (staff do not sign in), so the
  // mapped provider simply renders an unsigned copy for the office files.
  const provider = useMemo(() => {
    if (doctorId) return doctor;
    if (!staff) return null;
    return {
      _id: staff._id,
      name: staff.name,
      jobTitle: staff.jobTitle,
      expertise: staff.jobTitle,
      joiningDate: staff.createdAt,
      agreementVersion: "",
      agreementAcceptedAt: "",
      agreementAcceptedName: "",
    };
  }, [doctor, doctorId, staff]);

  // 'idle'/'loading' mean the roster has not answered yet; 'succeeded'/'failed'
  // are both answers, so a missing doctor must stop the spinner and say so.
  const doctorsResolved = doctorsStatus === "succeeded" || doctorsStatus === "failed";
  const loading = Boolean(doctorId) && !provider && !doctorsResolved;
  const error =
    staffError ||
    (doctorId && !loading && !provider
      ? doctorsError || "This doctor was not found in the roster."
      : "");

  return (
    <div className={styles.page}>
      <header className={styles.head}>
        <div>
          <h1 className={styles.title}>Service Provider Agreement</h1>
          <p className={styles.subtitle}>
            {provider
              ? `${doctorDisplayName(provider.name) || provider.name || "Provider"}${
                  staffId ? ` · ${provider.jobTitle || "Staff"}` : ""
                }`
              : "Read-only copy of a provider's onboarding agreement."}
          </p>
        </div>
        <Link href={DASHBOARD_ROUTE} className={styles.backBtn}>
          <FaArrowLeft /> Back to dashboard
        </Link>
      </header>

      <p className={styles.note}>
        Read-only. The agreement can be printed or saved as a PDF here; only the
        provider themselves can sign it, from their own panel.
        {staffId ? " Staff records do not carry a signature - this copy is for the office files." : ""}
      </p>

      {!doctorId && !staffId ? (
        <p className={styles.state}>
          Open an agreement from the Doctors table (&ldquo;Agreement&rdquo;) or a
          staff member.
        </p>
      ) : null}

      {loading || staffLoading ? <p className={styles.state}>Loading the provider...</p> : null}
      {error ? <p className={styles.error}>{error}</p> : null}

      {provider ? <ProviderAgreementCard provider={provider} readOnly /> : null}
    </div>
  );
};

export default ProviderAgreementView;
