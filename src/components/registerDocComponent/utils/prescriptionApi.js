// src/components/registerDocComponent/utils/prescriptionApi.js
//
// Thin client for /api/registerDoc/prescriptions, shared by the editor
// (prescriptionComp.js), the history screen (PrescriptionHistoryComp.js) and the
// PDF generator. Keeping the URLs and payloads here means the panel has exactly
// one place that talks to the prescription API - and one place that has to know
// about the `PRESCRIPTION_LOCKED` (409) answer.
import { api } from "../../../constant";

const JSON_HEADERS = { "Content-Type": "application/json" };

async function readJson(response) {
  try {
    return await response.json();
  } catch (error) {
    return {};
  }
}

/** The list + tab counts. `q` filters by patient name / phone / diagnosis. */
export async function fetchPrescriptions({ doctorId, q = "" }) {
  const params = new URLSearchParams({ doctorId });
  if (q) params.set("q", q);
  const response = await fetch(`${api.prescriptions}?${params.toString()}`);
  if (!response.ok) {
    throw new Error(`Failed to load prescriptions (${response.status})`);
  }
  return readJson(response);
}

/** One full record, including the `formData` snapshot the editor reopens. */
export async function fetchPrescription({ doctorId, id }) {
  const params = new URLSearchParams({ doctorId, id });
  const response = await fetch(`${api.prescriptions}?${params.toString()}`);
  if (!response.ok) {
    throw new Error(`Failed to load the prescription (${response.status})`);
  }
  const body = await readJson(response);
  return body.prescription;
}

/**
 * Open the prescription of one booking: `{ prescription, appointment }`.
 * `prescription` is null when nothing was created for that consultation yet, in
 * which case the editor is prefilled from `appointment`.
 */
export async function fetchPrescriptionByAppointment({ doctorId, appointmentId }) {
  const params = new URLSearchParams({ doctorId, appointmentId });
  const response = await fetch(`${api.prescriptions}?${params.toString()}`);
  if (!response.ok) {
    throw new Error(`Failed to open the consultation (${response.status})`);
  }
  return readJson(response);
}

/**
 * Create or update a prescription. Resolves with
 *   { prescription } on success, or
 *   { locked: true } when the server refused an edit (already sent).
 *
 * `detachBooking` tells the server that an already-saved row deliberately lost
 * its appointment link (the doctor edited a booked patient), so it must become
 * a manual prescription instead of keeping the old booking.
 */
export async function savePrescriptionRecord({
  doctorId,
  id,
  appointmentId,
  detachBooking = false,
  source,
  form,
  status = "draft",
}) {
  const response = await fetch(api.prescriptions, {
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify({
      doctorId,
      id,
      appointmentId,
      detachBooking,
      source,
      form,
      status,
    }),
  });
  const body = await readJson(response);

  if (response.status === 409) return { locked: true, ...body };
  if (!response.ok) {
    throw new Error(body?.error || `Failed to save the prescription (${response.status})`);
  }
  return body;
}

/** Stamp "the doctor signed this" (optionally with the uploaded PDF). */
export async function markPrescriptionSigned({ doctorId, id, pdfUrl }) {
  const response = await fetch(
    `${api.prescriptions}?action=markSigned&doctorId=${encodeURIComponent(doctorId)}`,
    {
      method: "PATCH",
      headers: JSON_HEADERS,
      body: JSON.stringify({ doctorId, id, pdfUrl }),
    },
  );
  const body = await readJson(response);
  if (!response.ok) {
    throw new Error(body?.error || `Failed to update the prescription (${response.status})`);
  }
  return body.prescription;
}

/** Stamp "the patient received this" - the state that locks the row. */
export async function markPrescriptionSent({ doctorId, id, pdfUrl, sentTo }) {
  const response = await fetch(
    `${api.prescriptions}?action=markSent&doctorId=${encodeURIComponent(doctorId)}`,
    {
      method: "PATCH",
      headers: JSON_HEADERS,
      body: JSON.stringify({ doctorId, id, pdfUrl, sentTo }),
    },
  );
  const body = await readJson(response);
  if (!response.ok) {
    throw new Error(body?.error || `Failed to update the prescription (${response.status})`);
  }
  return body.prescription;
}
