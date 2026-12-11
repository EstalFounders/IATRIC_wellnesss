// doctorStatus.js
// Shared Active/Inactive (doctor `isActive`) state for the doctor panel.
//
// The header switch writes `isActive` straight to the database through
// POST /api/registerDoc/updateDoctorStatus, outside the profile approval flow.
// Every readout on the page (header caption, Practice summary, contract page,
// profile pill) reads it from here so they cannot drift.
//
// The session blob is the only client-side copy of the doctor, and a `storage`
// event does not fire in the tab that made the change - so a same-tab custom
// event carries the update to every mounted component.
import { useEffect, useState } from "react";
import { doctor_info_local_storage } from "../../../../constant";
import { safeJsonParse } from "../../../../utils";
import { readSessionDoctor } from "./doctorProfileSession";

export const DOCTOR_STATUS_EVENT = "doctor-status-change";

/**
 * The doctor's stored `isActive`, or `fallback` when there is no readable
 * session. A missing field counts as active (doctorModel default is true).
 */
export function readDoctorIsActive(fallback = true) {
  const doctor = readSessionDoctor();
  if (!doctor) return fallback;
  return doctor.isActive !== false;
}

/**
 * Write `isActive` back into the stored session blob and announce it.
 *
 * The blob is written as `{ user: <doctor>, expires }` by the auth guard, but
 * older sessions kept the doctor document itself - both shapes are updated in
 * place (never replaced) so the rest of the panel keeps working.
 */
export function setSessionDoctorActive(isActive) {
  if (typeof window === "undefined") return;

  try {
    const stored = safeJsonParse(
      sessionStorage.getItem(doctor_info_local_storage)
    );

    if (stored && typeof stored === "object") {
      if (stored.user && typeof stored.user === "object") {
        stored.user.isActive = isActive;
      } else {
        stored.isActive = isActive;
      }
      sessionStorage.setItem(
        doctor_info_local_storage,
        JSON.stringify(stored)
      );
    }
  } catch (error) {
    console.error("Could not store the doctor status:", error);
  }

  window.dispatchEvent(
    new CustomEvent(DOCTOR_STATUS_EVENT, { detail: { isActive } })
  );
}

/** Listen for status changes; returns an unsubscribe function. */
export function subscribeDoctorStatus(handler) {
  if (typeof window === "undefined") return () => {};

  const listener = (event) => {
    const next =
      typeof event?.detail?.isActive === "boolean"
        ? event.detail.isActive
        : readDoctorIsActive();
    handler(next);
  };

  window.addEventListener(DOCTOR_STATUS_EVENT, listener);
  return () => window.removeEventListener(DOCTOR_STATUS_EVENT, listener);
}

/**
 * Live `isActive` for a doctor-panel component. Session storage is read in an
 * effect (never during render) so prerendering stays safe.
 */
export function useDoctorStatus(fallback = true) {
  const [isActive, setIsActive] = useState(fallback);

  useEffect(() => {
    setIsActive(readDoctorIsActive(fallback));
    return subscribeDoctorStatus(setIsActive);
  }, [fallback]);

  return isActive;
}

export default useDoctorStatus;
