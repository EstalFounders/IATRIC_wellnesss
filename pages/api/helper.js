import mongoose from "mongoose";
import Slot from "../../src/models/slots";
import Doctor from "../../src/models/doctorModel";
import { dbConnect } from "../../src/lib/db";
import {
  contact_no,
  DoctorType,
  IN_TWENTY_MINUTES_NOW,
  SERVER_AVAILABLE_SLOTS_CODE,
  appointment_status,
  development_production_url,
  IS_NOW,
  CHOOSE_TIME,
} from "../../src/constant";
import Appointment from "../../src/models/appointmentSchema";
import Notification from "../../src/models/NotificationSchema";
import {
  getConfirmMessageBody,
  getReminderMessageBodyDoctor,
  getReminderMessageBodyPatient,
} from "./utils/whatsappMessageBodies";
import { extractDate, formatTime } from "../../src/components/helper";
import { formatPhoneNumber } from "./utils/commonmethod";
import { sendWhatsAppConfirmation } from "./lib/communication";
import {
  WHATSAPP_CONFIRMATION_TEMPLATE,
  WHATSAPP_REMINDER_TEMPLATE_DOCTOR,
  WHATSAPP_REMINDER_TEMPLATE_PATIENT,
} from "./utils/constants";
import { sendAdminNotification } from "./lib/sendNotification";
import { validateBookingPayload } from "./utils/bookingValidation";
import {
  doctorFee,
  resolveBookingConsultationPrice,
} from "./utils/consultationPricing";
// The tolerance rules for "does this doctor cover this speciality" live in one
// place and are reused here so an "Any Doctor" booking is scoped to exactly the
// doctors the dropdown offered.
import { matchesServiceOffered } from "../../src/components/filterbar/filterDoctors";
import { SYSTEM_CONSULTATION_TYPES, typeKeyFor } from "../../src/utils/consultationFee";

/**
 * The speciality an "Any Doctor" search must be limited to. Returns "" when
 * there is nothing to filter on, which keeps the old search behaviour: an empty
 * value, and a legacy booking that posts the consultation type ("Video") as
 * `serviceType`, must not exclude every doctor.
 */
const specialityFilterOf = (serviceType) => {
  const value = typeof serviceType === "string" ? serviceType.trim() : "";
  if (!value) return "";

  const isConsultationType = SYSTEM_CONSULTATION_TYPES.some(
    (type) => type.key === typeKeyFor(value),
  );
  return isConsultationType ? "" : value;
};

// consultationType is stored as `[{ name, price }]` (legacy string entries also
// possible), so a type search must match both shapes.
const consultationTypeMatch = (type) => ({
  $or: [{ consultationType: type }, { "consultationType.name": type }],
});
import { GoogleSpreadsheet } from "google-spreadsheet";
import { JWT } from "google-auth-library";
import { formatIstTimestamp } from "../../src/utils/istTimestamp";
import path from "path";
import fs from "fs";
import { v4 as uuidv4 } from "uuid";

/**
 * How many alternative slots the "nothing free today" fallback offers. The
 * client renders one card + one direct "Book" button per entry
 * (src/components/Appointment/AvailableSlots.js).
 */
const FALLBACK_SLOT_LIMIT = 3;

/**
 * Same calendar day in the server's timezone - the unit the room books in.
 */
const isSameDay = (a, b) =>
  new Date(a).toDateString() === new Date(b).toDateString();

/**
 * Whether this MongoDB deployment can run multi-document transactions.
 *
 * `session.startTransaction()` only sets a local flag - it does nothing until a
 * query is actually handed `{ session }`, and `commitTransaction()` fails
 * ("Transaction numbers are only allowed on a replica set member or mongos") on a
 * standalone server. Probing once keeps both paths honest: a real transaction on
 * a replica set / Atlas, and the atomic single-document slot lock plus the
 * compensating release in `bookConsultation` on a standalone dev database.
 *
 * @returns {Promise<boolean>}
 */
let transactionsSupported = null;
const serverSupportsTransactions = async () => {
  if (transactionsSupported !== null) return transactionsSupported;

  try {
    const hello = await mongoose.connection.db.admin().command({ hello: 1 });
    transactionsSupported = Boolean(hello.setName || hello.msg === "isdbgrid");
  } catch (err) {
    console.warn(
      "Could not probe transaction support, falling back to non-transactional booking:",
      err.message,
    );
    transactionsSupported = false;
  }

  return transactionsSupported;
};

/**
 * The doctor's own fee for a consultation type (null when the doctor does not
 * list that type, or lists it without a price). Shared with the booking fee
 * resolver so the availability search and the charged amount never disagree.
 */
const doctorPriceForType = (doctor, type) => doctorFee(doctor, type);

/**
 * Serialises a Slot document for the fallback list.
 *
 * `_id` is what makes the slot directly bookable: `bookConsultation` locks the
 * row with `Slot.findOneAndUpdate({ _id, doctorId, isBooked: false })`. The
 * doctor fields ride along so the client can book straight from the card
 * without the patient re-picking a doctor.
 */
const toFallbackSlot = (slot, doctor) => ({
  _id: slot._id,
  doctorId: doctor._id,
  doctorName: doctor.name,
  doctorMobileNumber: doctor.mobileNumber,
  startTime: slot.startTime,
  endTime: slot.endTime,
  date: slot.date,
});

export async function findAvailableDoctorForNow(
  selectedDate,
  genericConsultationType,
  res,
  floorTime,
  bookingPrice,
  serviceType,
) {
  await dbConnect();

  // `selectedDate` is the client's picked day anchored at 12:00 UTC (= 5:30 PM
  // IST), so it is only kept as a fallback search floor for callers that do not
  // pass `floorTime`. Using it as the floor matched slots hours in the past: an
  // 8:31 PM "Now" booking picked the first free slot after 5:30 PM (6:00 PM).
  // The "is this today?" checks below therefore use `nextSlotTime` (the real
  // clock, rounded up), never this value.
  const selectedDateObj = new Date(selectedDate);
  const searchFrom = floorTime ? new Date(floorTime) : new Date(selectedDateObj);
  const minutes = searchFrom.getMinutes();
  const nextSlotTime = new Date(searchFrom);

  // Round up to the next 20-minute slot
  if (minutes % 20 !== 0) {
    const roundedMinutes = Math.ceil(minutes / 20) * 20;
    nextSlotTime.setMinutes(roundedMinutes, 0, 0);
  }
  nextSlotTime.setMilliseconds(0);

  console.log("Searching slots from:", nextSlotTime);

  // Step 1: Get all company doctors
  const speciality = specialityFilterOf(serviceType);
  const matchesSpeciality = (doctor) =>
    !speciality || matchesServiceOffered(doctor, speciality);

  const companyDoctors = (
    await Doctor.find({
      ...consultationTypeMatch(genericConsultationType),
      doctorType: "Company",
      isActive: { $ne: false },
    })
  ).filter(matchesSpeciality);

  // Step 2: Get all non-company doctors (excluding company ones)
  const nonCompanyDoctors = (
    await Doctor.find({
      ...consultationTypeMatch(genericConsultationType),
      doctorType: "Individual",
      isActive: { $ne: false },
    })
  ).filter(matchesSpeciality);

  // A speciality nobody covers is a data question, not a search failure - say so
  // instead of quietly returning the generic "no slots" answer.
  if (speciality && companyDoctors.length + nonCompanyDoctors.length === 0) {
    console.log(
      `No doctor offers "${speciality}" for ${genericConsultationType}; the "Any Doctor" search has no candidate.`,
    );
  }

  // Every candidate doctor that still has at least one free slot from the
  // search floor onwards.
  const candidates = [];

  async function collectSlotsForDoctors(doctors) {
    for (const doctor of doctors) {
      console.log(
        `Checking available slots for doctor ${doctor._id} (${doctor.name})`,
      );
      const availableSlots = await Slot.find({
        doctorId: doctor._id.toString(),
        startTime: { $gte: nextSlotTime },
        isBooked: false,
      })
        .sort({ startTime: 1 })
        .limit(FALLBACK_SLOT_LIMIT);

      console.log(`Available slots for doctor ${doctor._id}:`, availableSlots);

      if (availableSlots.length > 0) {
        candidates.push({ doctor, slots: availableSlots });
      }
    }
  }

  // Step 3: First check company doctors
  await collectSlotsForDoctors(companyDoctors);

  // Step 4: Then check non-company doctors
  await collectSlotsForDoctors(nonCompanyDoctors);

  // No-doctor booking budget: prefer a doctor whose own fee for this type does not
  // exceed what the patient is paying (`bookingPrice`), cheapest first.
  const budgetAmount = Number(bookingPrice);
  const hasBudget = Number.isFinite(budgetAmount) && budgetAmount >= 0;
  const budgetScore = ({ doctor }) => {
    const price = doctorPriceForType(doctor, genericConsultationType);
    const withinBudget =
      hasBudget && price !== null && Number(price) <= budgetAmount;
    return { withinBudget, price: price === null ? Infinity : Number(price) };
  };

  // Step 5: A free slot later today satisfies "Now" - book the earliest one,
  // preferring doctors within the booking budget (cheapest first).
  const todaysOptions = candidates
    .flatMap(({ doctor, slots }) =>
      slots
        .filter((slot) => isSameDay(slot.startTime, nextSlotTime))
        .map((slot) => ({ doctor, slot })),
    )
    .sort((a, b) => {
      const sa = budgetScore(a);
      const sb = budgetScore(b);
      if (sa.withinBudget !== sb.withinBudget) return sa.withinBudget ? -1 : 1;
      if (sa.withinBudget && sb.withinBudget && sa.price !== sb.price) {
        return sa.price - sb.price;
      }
      return new Date(a.slot.startTime) - new Date(b.slot.startTime);
    });

  if (todaysOptions.length > 0) {
    return {
      doctor: todaysOptions[0].doctor,
      slot: todaysOptions[0].slot,
    };
  }

  // Step 6: Nothing is free today for any doctor - hand the client the next free
  // slots instead of silently booking a future one. Gathered from every
  // candidate doctor and ordered by start time, so a doctor whose only free slot
  // is tomorrow cannot leave the patient with fewer than FALLBACK_SLOT_LIMIT
  // alternatives.
  const nextSlots = candidates
    .flatMap(({ doctor, slots }) =>
      slots.map((slot) => toFallbackSlot(slot, doctor)),
    )
    .sort((a, b) => new Date(a.startTime) - new Date(b.startTime))
    .slice(0, FALLBACK_SLOT_LIMIT);

  console.log("Next slots (none left today):", nextSlots);

  if (nextSlots.length === 0) {
    return res.status(404).json({ message: "No slots found." });
  }

  return res.status(200).json({
    message: "No slots available for today. Here are the next available slots.",
    nextSlots,
    status: SERVER_AVAILABLE_SLOTS_CODE,
  });
}

export async function findAvailableDoctorForSpecificTimeSlot(
  selectedDate,
  genericConsultationType,
  slot,
  bookingPrice,
  serviceType,
) {
  await dbConnect();

  const startOfDay = new Date(selectedDate);
  startOfDay.setHours(0, 0, 0, 0);

  const endOfDay = new Date(selectedDate);
  endOfDay.setHours(23, 59, 59, 999);

  const { startTime, endTime } = slot;

  // The search must never walk past the end of the requested slot, nor past the
  // day the patient picked: an unbooked slot tomorrow morning is not an answer to
  // "10:20 today". (`endOfDay` was computed but never used, so a request whose
  // slot was fully booked on the chosen day silently resolved to another day.)
  const requestedEnd = new Date(endTime);
  let latestStart = requestedEnd;
  if (
    !Number.isNaN(endOfDay.getTime()) &&
    (Number.isNaN(requestedEnd.getTime()) || endOfDay < requestedEnd)
  ) {
    latestStart = endOfDay;
  }
  if (Number.isNaN(latestStart.getTime())) {
    latestStart = new Date(startTime);
  }

  // No-doctor booking budget: prefer a doctor whose own fee for this type is
  // within `bookingPrice` (cheapest first), without dropping anyone as fallback.
  const budgetAmount = Number(bookingPrice);
  const hasBudget = Number.isFinite(budgetAmount) && budgetAmount >= 0;
  const byPriceAsc = (a, b) =>
    (doctorPriceForType(a, genericConsultationType) ?? Infinity) -
    (doctorPriceForType(b, genericConsultationType) ?? Infinity);
  const preferWithinBudget = (doctors) => {
    if (!hasBudget) return doctors;
    const eligible = doctors
      .filter((doctor) => {
        const price = doctorPriceForType(doctor, genericConsultationType);
        return price !== null && Number(price) <= budgetAmount;
      })
      .sort(byPriceAsc);
    const eligibleIds = new Set(eligible.map((doctor) => String(doctor._id)));
    const rest = doctors.filter(
      (doctor) => !eligibleIds.has(String(doctor._id)),
    );
    return [...eligible, ...rest];
  };

  async function findDoctorWithSlot(doctors) {
    for (const doctor of doctors) {
      console.log(
        `Checking available slots for doctor ${doctor._id} (${doctor.name})`,
      );
      const availableSlot = await Slot.findOne({
        doctorId: doctor._id,
        startTime: { $gte: new Date(startTime), $lte: latestStart },
        isBooked: false,
      });
      console.log(`Available slot for doctor ${doctor._id}:`, availableSlot);
      if (availableSlot) {
        return { doctor, slotId: availableSlot };
      }
    }
    return null;
  }

  // Step 1: Find company doctors
  const speciality = specialityFilterOf(serviceType);
  const matchesSpeciality = (doctor) =>
    !speciality || matchesServiceOffered(doctor, speciality);

  let companyDoctors = (
    await Doctor.find({
      ...consultationTypeMatch(genericConsultationType),
      doctorType: "Company",
      isActive: { $ne: false },
    })
  ).filter(matchesSpeciality);

  let result = await findDoctorWithSlot(preferWithinBudget(companyDoctors));
  if (result) {
    return result;
  }

  // Step 2: If no company doctor is available, find non-company doctors
  let nonCompanyDoctors = (
    await Doctor.find({
      ...consultationTypeMatch(genericConsultationType),
      doctorType: { $ne: "Individual" },
      isActive: { $ne: false },
    })
  ).filter(matchesSpeciality);

  if (speciality && companyDoctors.length + nonCompanyDoctors.length === 0) {
    console.log(
      `No doctor offers "${speciality}" for ${genericConsultationType}; the "Any Doctor" search has no candidate.`,
    );
  }

  result = await findDoctorWithSlot(preferWithinBudget(nonCompanyDoctors));
  if (result) {
    return result;
  }

  // Step 3: If no doctor is available for the specific slot, find the nearest slot
  async function findNearestSlot(doctors) {
    let nearestSlotInfo = null;

    for (const doctor of doctors) {
      const nearestSlot = await Slot.findOne({
        doctorId: doctor._id,
        startTime: { $gte: new Date(startTime) },
        isBooked: false,
      }).sort({ startTime: 1 });

      if (
        nearestSlot &&
        (!nearestSlotInfo ||
          new Date(nearestSlot.startTime) <
            new Date(nearestSlotInfo.slot.startTime))
      ) {
        nearestSlotInfo = { doctor, slot: nearestSlot };
      }
    }

    return nearestSlotInfo;
  }

  // Check for nearest slot among company doctors first
  let nearestSlotInfo = await findNearestSlot(preferWithinBudget(companyDoctors));
  if (nearestSlotInfo) {
    return { doctor: nearestSlotInfo.doctor, slotId: nearestSlotInfo.slot };
  }

  // If no nearest slot is found among company doctors, check non-company doctors
  nearestSlotInfo = await findNearestSlot(preferWithinBudget(nonCompanyDoctors));
  if (nearestSlotInfo) {
    return { doctor: nearestSlotInfo.doctor, slotId: nearestSlotInfo.slot };
  }

  // Step 4: If no slots are found at all, return an empty result
  return "";
}

export const checkNbookSelectedDoctorForNow = async (
  selectedDate,
  doctorId,
  res,
  floorTime,
) => {
  await dbConnect();

  // The slot search must start from the real clock (`floorTime`), not from
  // `selectedDate` - that value is the picked day anchored at 12:00 UTC
  // (= 5:30 PM IST) and is only valid for *day* comparisons below. Searching
  // from it made an 8:31 PM "Now" booking lock the first free slot after
  // 5:30 PM (6:00 PM) and the WhatsApp confirmation quoted that past time.
  const selectedDateObj = new Date(selectedDate.toString());
  const searchFrom = floorTime ? new Date(floorTime) : new Date(selectedDateObj);
  const minutes = searchFrom.getMinutes();
  const nextSlotTime = new Date(searchFrom);

  // Round up to the next 20-minute slot
  if (minutes % 20 !== 0) {
    const roundedMinutes = Math.ceil(minutes / 20) * 20;
    nextSlotTime.setMinutes(roundedMinutes, 0, 0);
  }
  nextSlotTime.setMilliseconds(0);

  console.log("Searching slots from:", nextSlotTime);

  // Step 1: Get the specific doctor by ID
  const doctor = await Doctor.findById(doctorId);

  if (!doctor) {
    throw new Error("Doctor not found");
  }

  // Inactive doctors must not be bookable, even when a stale client sends one.
  if (doctor.isActive === false) {
    throw new Error("Doctor is not available for booking");
  }

  // Step 2: Find free slots for this doctor from the search floor onwards. A few
  // extra rows are fetched so the fallback below can still offer
  // FALLBACK_SLOT_LIMIT slots after the same-day ones are dropped.
  const upcomingSlots = await Slot.find({
    doctorId: doctor._id.toString(),
    startTime: { $gte: nextSlotTime },
    isBooked: false,
  })
    .sort({ startTime: 1 })
    .limit(FALLBACK_SLOT_LIMIT * 2);

  console.log(`Available slots for doctor ${doctor._id}:`, upcomingSlots);

  // "Now" means today: when the doctor is free later today, that slot is booked
  // directly (unchanged behaviour). Slots from earlier today are already gone -
  // `nextSlotTime` is the rounded-up real clock, so the query cannot return them.
  const todaysSlots = upcomingSlots.filter((slot) =>
    isSameDay(slot.startTime, nextSlotTime),
  );

  if (todaysSlots.length === 0) {
    // Nothing left today: answer with the doctor's next free slots instead of
    // silently booking one of them. The caller must not book anything once this
    // response is sent (see the `result.slot === undefined` guard in
    // handlePostConsultation).
    const nextSlots = upcomingSlots
      .slice(0, FALLBACK_SLOT_LIMIT)
      .map((slot) => toFallbackSlot(slot, doctor));

    if (nextSlots.length === 0) {
      res.status(404).json({ message: "No slots found." });
      return;
    }

    res.status(200).json({
      message: "No slots available for today. Here are the next available slots.",
      nextSlots,
      status: SERVER_AVAILABLE_SLOTS_CODE,
    });
    return; // Exit early to prevent further processing
  }

  return {
    doctor,
    slot: todaysSlots[0],
  };
};

export const bookConsultation = async ({
  bookConsultationParams,
  session = null,
}) => {
  console.log("bookConsultationParams in helper", bookConsultationParams);
  const {
    meetingId,
    doctorId,
    slot,
    symptoms,
    name,
    email,
    patientMobNo,
    consultationType,
    consultationprice,
    // Carried through from the form so the appointment can store it; see
    // bookConsultationParams in handlePostConsultation.
    serviceType,
    appointmentTime,
    patientMeetingUrl,
    doctorMeetingUrl,
    prescriptionUrl,
    docName,
    doctorMobileNo,
    clientSideAppointmentTime,
    bookingMode,
  } = bookConsultationParams;

  // Inactive doctors cannot be booked, even via a direct API call.
  if (doctorId) {
    const activeDoctor = await Doctor.findById(doctorId)
      .select("isActive")
      .lean();
    if (!activeDoctor || activeDoctor.isActive === false) {
      throw new Error("Doctor is not available for booking");
    }
  }

  console.log(slot, "slot", doctorId, "doctor id");
  // Every write below runs inside the caller's transaction when there is one, so
  // a failure anywhere rolls the slot lock back instead of leaving it taken.
  const sessionOptions = session ? { session } : undefined;
  let selectedSlot = slot ? slot : null; // Ensure selectedSlot is null if not provided
  if (selectedSlot === null) {
    const now = new Date();

    // Find all future slots where startTime >= now, sorted chronologically
    // Try slots in order: if the nearest is booked, move to the next one
    const futureSlots = await Slot.find({
      doctorId,
      isBooked: false,
      startTime: { $gte: now },
    }).sort({ startTime: 1 });

    console.log(futureSlots, "future slots");

    if (!futureSlots || futureSlots.length === 0) {
      throw new Error("No future slots found for this time.");
    }

    // Book the first available future slot (sorted by startTime ascending)
    let bookedSlot = null;
    for (const futureSlot of futureSlots) {
      const updatedSlot = await Slot.findOneAndUpdate(
        { _id: futureSlot._id, doctorId, isBooked: false },
        { isBooked: true },
        { new: true, ...(session ? { session } : {}) },
      );
      if (updatedSlot) {
        bookedSlot = updatedSlot;
        break; // Successfully booked this slot
      }
    }

    if (!bookedSlot) {
      throw new Error("No available future slots found. All slots are booked.");
    }

    selectedSlot = bookedSlot;
  } else {
    // Defence in depth: a "Now" booking must never lock a slot that has already
    // gone by. The UI allows a client-picked slot up to 20 minutes in the past
    // (see the SELECTED_SLOT_MATCHES_NOW check in AppointmentPage), so only
    // slots older than that are treated as stale.
    const resolvedBookingMode = clientSideAppointmentTime || bookingMode;
    const isNowMode =
      resolvedBookingMode === IS_NOW ||
      resolvedBookingMode === IN_TWENTY_MINUTES_NOW;

    // A slot that has already finished can never be booked - the form only lists
    // slots that are still running (`endTime > now` in AppointmentPage), so this
    // only rejects requests that bypass the UI.
    const slotEnd = new Date(slot.endTime || slot.startTime);
    if (!Number.isNaN(slotEnd.getTime()) && slotEnd.getTime() < Date.now()) {
      throw new Error("Selected slot has already passed.");
    }

    if (
      isNowMode &&
      new Date(slot.startTime).getTime() < Date.now() - 20 * 60 * 1000
    ) {
      throw new Error("Selected slot has already passed.");
    }

    // Book the selected slot if it's not already booked
    const updatedSlot = await Slot.findOneAndUpdate(
      { _id: slot._id, doctorId, isBooked: false },
      { isBooked: true },
      { new: true, ...(session ? { session } : {}) },
    );

    if (!updatedSlot) {
      throw new Error("Selected slot is already booked or not found.");
    }

    selectedSlot = updatedSlot;
    // ._id;
  }

  console.log(slot, "updated slot");

  // Ensure meeting URLs have https:// prefix before storing, and collapse the
  // doubled slashes a trailing-slash base produces ("co.in//meeting/patient/...").
  // Next.js has no route for "//meeting/...", so such a link 404s for the patient.
  const ensureHttps = (url) => {
    if (!url || typeof url !== "string") return url;
    const withScheme = /^https?:\/\//i.test(url) ? url : `https://${url}`;
    // The negative lookbehind-free form: keep "https://" (preceded by ':') intact.
    return withScheme.replace(/([^:])\/{2,}/g, "$1/");
  };

  // Step 2: Create the appointment
  // `selectedSlot` (the row that was actually locked) is the source of truth:
  // on the "no slot handed in" path above `slot` is still the request's (empty)
  // value, and reading `slot._id` from it crashed after the lock was taken.
  let appointment;
  try {
    [appointment] = await Appointment.create(
      [
        {
          meetingId,
          doctorId,
          slotId: selectedSlot._id,
          symptoms,
          name,
          email,
          patientMobNo,
          consultationType,
          consultationprice,
          // The speciality the patient picked. Stored so the confirmation
          // summary (shown after payment, see /payment/thankyou) can display it -
          // it is not derivable from the doctor record.
          serviceType,
          appointmentTime,
          bookingMode: bookingMode || clientSideAppointmentTime || null,
          patientMeetingUrl: ensureHttps(patientMeetingUrl),
          doctorMeetingUrl: ensureHttps(doctorMeetingUrl),
          prescriptionUrl,
        },
      ],
      sessionOptions,
    );
  } catch (createError) {
    // The slot is already locked at this point. Without a transaction the lock
    // would survive the failed insert and block the doctor's time for good, so it
    // is handed back before the error is re-thrown. (Inside a transaction the same
    // release runs on the session and is rolled back with it.)
    await Slot.updateOne(
      { _id: selectedSlot._id, doctorId, isBooked: true },
      { isBooked: false },
      session ? { session } : undefined,
    ).catch((releaseError) => {
      console.error(
        "Failed to release slot after booking failure:",
        releaseError.message,
      );
    });
    throw createError;
  }

  console.log("start time 249", slot, "slot 249");

  // WhatsApp confirmation is NOT sent here anymore.
  // The appointment is created in a PAYMENT_PENDING state and the
  // confirmation message is sent only after the payment has been
  // verified by the backend (see paymentService.confirmAppointmentAfterPayment).
  return appointment;
};

/** Column layout of the error sheet (`GOOGLE_SHEET_NAME`), in order. */
const ERROR_LOG_HEADERS = [
  "Timestamp",
  "Patient Name",
  "Mobile Number",
  "Doctor Name",
  "Consultation Type",
  "Appointment Date",
  "API Endpoint",
  "Error Code",
  "Error Message",
  "Request Payload",
  "Response Payload",
  "Stack Trace",
  "Environment",
];

/** Upper bound for a single Google Sheets call - logging must never stall a route. */
const SHEET_TIMEOUT_MS = 8000;

/** Rejects when `promise` does not settle within `ms`, so callers cannot hang. */
const withTimeout = (promise, ms, label) =>
  Promise.race([
    promise,
    new Promise((resolve, reject) => {
      setTimeout(
        () => reject(new Error(`${label} timed out after ${ms}ms`)),
        ms,
      );
    }),
  ]);

/** PEM from an env var: surrounding quotes stripped, escaped "\n" made real. */
const asPem = (value) =>
  String(value || "")
    .replace(/^"|"$/g, "")
    .replace(/\\n/g, "\n")
    .trim();

/** Which credential source the sheet client used last (logged once per source). */
let errorSheetAuthSource = "";

/**
 * Credentials for the Google Sheets client.
 *
 * Preferred: the Firebase service-account pair already provisioned for this app
 * (`FIREBASE_CLIENT_EMAIL` + `FIREBASE_PRIVATE_KEY`, the same convention as
 * `lib/firebaseAdmin.js`). It is a live key and already shares the spreadsheet.
 *
 * Fallback: a service-account JSON file (`GOOGLE_APPLICATION_CREDENTIALS`, else the
 * committed `serviceAccountKey.json`), kept for key rotation. A revoked key in that
 * file made every write fail with `invalid_grant: Invalid JWT Signature` while the
 * caller only saw `false`, so the resolved source is reported once on first use.
 */
function resolveSheetServiceAccount() {
  const envEmail = String(process.env.FIREBASE_CLIENT_EMAIL || "").trim();
  const envKey = asPem(process.env.FIREBASE_PRIVATE_KEY);
  if (envEmail && envKey) {
    return {
      email: envEmail,
      key: envKey,
      source: "env:FIREBASE_CLIENT_EMAIL/FIREBASE_PRIVATE_KEY",
    };
  }

  const jsonPath =
    String(process.env.GOOGLE_APPLICATION_CREDENTIALS || "").trim() ||
    path.join(process.cwd(), "serviceAccountKey.json");

  try {
    if (fs.existsSync(jsonPath)) {
      const parsed = JSON.parse(fs.readFileSync(jsonPath, "utf8"));
      if (parsed?.client_email && parsed?.private_key) {
        return {
          email: parsed.client_email,
          key: asPem(parsed.private_key),
          source: path.basename(jsonPath),
        };
      }
    }
  } catch (error) {
    console.error(
      "logErrorToGoogleSheet: unreadable service account file",
      jsonPath,
      error.message,
    );
  }

  return null;
}

/**
 * Reusable helper to log errors to Google Sheets.
 * Uses the Firebase service account from the environment, falling back to the local
 * serviceAccountKey.json file.
 * Handles connection, row insertion, and error handling internally.
 * Failure to log does not throw - logs to console and returns false.
 *
 * @param {Object} data - Error data object
 * @param {string} data.apiName - Name of the API/endpoint where error occurred
 * @param {string} data.errorMessage - Error message description
 * @param {string} [data.errorCode] - Error code (HTTP status or custom code)
 * @param {Object} [data.requestPayload] - Request payload (will be JSON stringified)
 * @param {Object} [data.responsePayload] - Response payload (will be JSON stringified)
 * @param {string} [data.stackTrace] - Error stack trace
 * @param {string} [data.patientName] - Patient name (if applicable)
 * @param {string} [data.mobileNumber] - Patient mobile number (if applicable)
 * @param {string} [data.doctorName] - Doctor name (if applicable)
 * @param {string} [data.consultationType] - Consultation type (if applicable)
 * @param {string} [data.appointmentDate] - Appointment date (if applicable)
 * @returns {Promise<boolean>} - true if logged successfully, false otherwise
 */
export const logErrorToGoogleSheet = async (data) => {
  try {
    // `.env` values can carry a stray leading space ("GOOGLE_SHEET_ID= 1lSJE...").
    const SPREADSHEET_ID = String(process.env.GOOGLE_SHEET_ID || "").trim();
    const SHEET_NAME = String(process.env.GOOGLE_SHEET_NAME || "ErrorLogs").trim();

    if (!SPREADSHEET_ID) {
      console.error("logErrorToGoogleSheet: GOOGLE_SHEET_ID not configured");
      return false;
    }

    const serviceAccount = resolveSheetServiceAccount();
    if (!serviceAccount) {
      console.error(
        "logErrorToGoogleSheet: no usable credentials - set FIREBASE_CLIENT_EMAIL + FIREBASE_PRIVATE_KEY, or provide serviceAccountKey.json / GOOGLE_APPLICATION_CREDENTIALS",
      );
      return false;
    }

    if (errorSheetAuthSource !== serviceAccount.source) {
      errorSheetAuthSource = serviceAccount.source;
      console.log(
        "logErrorToGoogleSheet: authenticating with",
        serviceAccount.source,
      );
    }

    const serviceAccountAuth = new JWT({
      email: serviceAccount.email,
      key: serviceAccount.key,
      scopes: ["https://www.googleapis.com/auth/spreadsheets"],
    });

    const doc = new GoogleSpreadsheet(SPREADSHEET_ID, serviceAccountAuth);

    await withTimeout(doc.loadInfo(), SHEET_TIMEOUT_MS, "Google Sheets loadInfo");
    let sheet = doc.sheetsByTitle[SHEET_NAME];

    if (!sheet) {
      sheet = await withTimeout(
        doc.addSheet({ title: SHEET_NAME, headerValues: ERROR_LOG_HEADERS }),
        SHEET_TIMEOUT_MS,
        "Google Sheets addSheet",
      );
    } else {
      // google-spreadsheet v5 loads a sheet's header row lazily and throws
      // "Header values are not yet loaded" until it is fetched. An empty tab has no
      // header at all, and `addRow({ ... })` cannot map object keys without one, so
      // the layout is written here - not only when the sheet is created.
      let hasHeaders = false;
      try {
        await withTimeout(
          sheet.loadHeaderRow(),
          SHEET_TIMEOUT_MS,
          "Google Sheets loadHeaderRow",
        );
        hasHeaders = Boolean(sheet.headerValues?.length);
      } catch (headerError) {
        hasHeaders = false;
      }

      if (!hasHeaders) {
        await withTimeout(
          sheet.setHeaderRow(ERROR_LOG_HEADERS),
          SHEET_TIMEOUT_MS,
          "Google Sheets setHeaderRow",
        );
      }
    }

    await withTimeout(
      sheet.addRow({
        Timestamp: new Date().toISOString(),
        "Patient Name": data.patientName || "",
        "Mobile Number": data.mobileNumber || "",
        "Doctor Name": data.doctorName || "",
        "Consultation Type": data.consultationType || "",
        "Appointment Date": data.appointmentDate || "",
        "API Endpoint": data.apiName || "",
        "Error Code": data.errorCode || "",
        "Error Message": data.errorMessage || "Unknown error",
        "Request Payload": data.requestPayload
          ? typeof data.requestPayload === "string"
            ? data.requestPayload
            : JSON.stringify(data.requestPayload)
          : "",
        "Response Payload": data.responsePayload
          ? typeof data.responsePayload === "string"
            ? data.responsePayload
            : JSON.stringify(data.responsePayload)
          : "",
        "Stack Trace": data.stackTrace || "",
        Environment: process.env.NODE_ENV || "development",
      }),
      SHEET_TIMEOUT_MS,
      "Google Sheets addRow",
    );

    console.log("logErrorToGoogleSheet: Error logged successfully to Google Sheets", {
      apiName: data.apiName || "",
      sheet: SHEET_NAME,
    });
    return true;
  } catch (error) {
    // The two silent failure modes this used to hide: a revoked key and an
    // existing tab without headers. Both now say so in the log.
    const hint = /invalid_grant|Invalid JWT Signature/i.test(error.message || "")
      ? " - the service account key is revoked/stale: FIREBASE_PRIVATE_KEY must belong to FIREBASE_CLIENT_EMAIL"
      : "";
    console.error(
      "logErrorToGoogleSheet: Failed to log error to Google Sheets:",
      `${error.message}${hint}`,
    );
    // Fail silently - logging failure should not crash the application or affect API response
    return false;
  }
};

/** Header of the lead-tracking (`btn_tracking`) timestamp column. */
const TIMESTAMP_HEADER = "Timestamp";

/** Case/space/punctuation-insensitive key used to match a sheet header. */
const headerKeyOf = (header) =>
  String(header || "").trim().toLowerCase().replace(/[^a-z]/g, "");

/**
 * Appends one verified appointment contact to the lead-tracking tab of the
 * tracking spreadsheet (`btn_tracking`, gid 1202583281).
 *
 * The row is `[Name, Mobile Number, Timestamp]`: `Timestamp` is the current
 * instant rendered in IST (`DD-MM-YYYY hh:mm:ss AM/PM IST`, see
 * src/utils/istTimestamp.js), never the server's local/UTC clock. The header is
 * created/added once; historical rows are left exactly as they are.
 */
export const logAppointmentContactToGoogleSheet = async ({ name, mobileNumber }) => {
  const spreadsheetId = "1lSJE0rSgUw5Nrn7u4lduom8x-QCFZTDGE5QRU47r1fk";
  const worksheetId = "1202583281";
  const serviceAccount = resolveSheetServiceAccount();
  if (!serviceAccount) {
    throw new Error("Google Sheets credentials are not configured");
  }

  const auth = new JWT({
    email: serviceAccount.email,
    key: serviceAccount.key,
    scopes: ["https://www.googleapis.com/auth/spreadsheets"],
  });
  const doc = new GoogleSpreadsheet(spreadsheetId, auth);
  await withTimeout(doc.loadInfo(), SHEET_TIMEOUT_MS, "Google Sheets loadInfo");

  const sheet = doc.sheetsById[worksheetId];
  if (!sheet) {
    throw new Error(`Google Sheets tab ${worksheetId} was not found`);
  }

  let hasHeaders = false;
  try {
    await withTimeout(
      sheet.loadHeaderRow(),
      SHEET_TIMEOUT_MS,
      "Google Sheets loadHeaderRow",
    );
    hasHeaders = Boolean(sheet.headerValues?.length);
  } catch {
    hasHeaders = false;
  }

  if (!hasHeaders) {
    await withTimeout(
      sheet.setHeaderRow(["Name", "Mobile Number", TIMESTAMP_HEADER]),
      SHEET_TIMEOUT_MS,
      "Google Sheets setHeaderRow",
    );
  } else {
    // The tab predates the Timestamp column, so add it once in the first empty
    // slot after the existing headers (A "Name", B "Mobile Number" -> C
    // "Timestamp"). Only the header row is rewritten; historical data rows are
    // never touched or shifted, because their cells already sit in A and B.
    const existingKeys = sheet.headerValues.map(headerKeyOf);
    if (!existingKeys.includes(headerKeyOf(TIMESTAMP_HEADER))) {
      const lastFilledIndex = sheet.headerValues.reduce(
        (last, header, index) => (String(header || "").trim() ? index : last),
        -1,
      );
      const headers = sheet.headerValues.slice();
      const timestampIndex = lastFilledIndex + 1;
      while (headers.length <= timestampIndex) headers.push("");
      headers[timestampIndex] = TIMESTAMP_HEADER;
      await withTimeout(
        sheet.setHeaderRow(headers),
        SHEET_TIMEOUT_MS,
        "Google Sheets setHeaderRow",
      );
    }
  }

  const headerByKey = new Map(
    sheet.headerValues.map((header) => [headerKeyOf(header), header]),
  );
  const nameHeader = headerByKey.get("name") || headerByKey.get("patientname");
  const mobileHeader =
    headerByKey.get("mobilenumber") ||
    headerByKey.get("mobileno") ||
    headerByKey.get("mobile") ||
    headerByKey.get("phonenumber") ||
    headerByKey.get("phone");
  const timestampHeader =
    headerByKey.get(headerKeyOf(TIMESTAMP_HEADER)) || TIMESTAMP_HEADER;

  if (!nameHeader || !mobileHeader) {
    throw new Error(
      "The selected Google Sheets tab must have Name and Mobile Number columns",
    );
  }

  await withTimeout(
    sheet.addRow({
      [nameHeader]: name,
      [mobileHeader]: mobileNumber,
      // Object keys are mapped onto the sheet's own header order, so the row is
      // appended as [Name, Mobile Number, Timestamp] and stays aligned even if
      // the tab later adds columns.
      [timestampHeader]: formatIstTimestamp(),
    }),
    SHEET_TIMEOUT_MS,
    "Google Sheets addRow",
  );
};

/**
 * Handles the entire POST business logic for booking a consultation.
 * Extracted from bookConsultation.js to keep the API route as a thin HTTP shell.
 *
 * Manages doctor discovery, slot booking, appointment creation, WhatsApp notifications,
 * admin notifications, and error logging. Uses a MongoDB transaction for atomicity.
 *
 * @param {Object} reqBody - The parsed HTTP request body
 * @param {Object} res - The Express/Next.js response object (used by sub-helpers for early returns)
 * @returns {Promise<void>} - Sends response directly via `res`
 */
export async function handlePostConsultation(reqBody, res) {
  let session;

  // The form's own rules, re-checked here: the API is reachable directly, and a
  // request that the form would have refused must not lock a slot. Nothing the
  // form allows is rejected - the rules are the same ones.
  const validation = validateBookingPayload(reqBody);
  if (!validation.ok) {
    console.warn("bookConsultation rejected an invalid payload:", validation.message);
    return res.status(200).json({
      message: validation.message,
      code: "INVALID_BOOKING_DATA",
    });
  }

  const {
    selectedDoctorId,
    appointmentTime,
    selectedDate,
    selectedSlot,
    symptoms,
    name,
    doctorName,
    doctorMobileNumber,
    email,
    patientMobNo,
    consultationType,
    consultationprice,
    serviceType,
  } = validation.payload;

  const clientSideAppointmentTime = appointmentTime;

  try {
    console.log(reqBody);
    // The probe below reads the server's topology, and the booking itself needs a
    // connection either way.
    await dbConnect();
    // The transaction is real only when the deployment supports it; see
    // `serverSupportsTransactions`. On a standalone database the booking relies on
    // the atomic single-document slot lock + the compensating release instead.
    if (await serverSupportsTransactions()) {
      session = await mongoose.connection.startSession();
      session.startTransaction();
    }
    let docName = doctorName == "" ? null : doctorName;
    let doctorMobileNo = doctorMobileNumber == "" ? null : doctorMobileNumber;
    let doctorId = selectedDoctorId === "" ? null : selectedDoctorId;
    console.log("111");
    let slot = selectedSlot === "" ? null : selectedSlot;

    // Determine current or specific time
    const now = new Date();
    // "Now" bookings must search slots from the real clock. The client's
    // `selectedDate` is the picked day anchored at 12:00 UTC (= 5:30 PM IST),
    // which is only good for *day* comparisons - using it as the search floor
    // made an 8:31 PM booking lock the first free slot after 5:30 PM (6:00 PM),
    // and the WhatsApp confirmation then quoted that already-passed time.
    // "in twenty minutes now" asks for a slot at least 20 minutes out.
    const nowSlotFloor =
      clientSideAppointmentTime === IN_TWENTY_MINUTES_NOW
        ? new Date(now.getTime() + 20 * 60 * 1000)
        : now;
    const genericConsultationType = consultationType;
    const meetingId = uuidv4();

    // Find available doctor if needed right now
    if (doctorId && clientSideAppointmentTime == IS_NOW) {
      const result = await checkNbookSelectedDoctorForNow(
        selectedDate,
        doctorId,
        res,
        nowSlotFloor,
      );
      // The helper answers the fallback itself ("no slots left today" -> next
      // slots, or 404) and then returns nothing. Without this guard the handler
      // kept going with an empty slot, which made `bookConsultation` lock an
      // arbitrary later slot for this doctor *and* write a second response on an
      // already-sent request.
      if (!result || result.slot === undefined) {
        return;
      }
      slot = result.slot;
    }
    if (
      doctorId == null &&
      (clientSideAppointmentTime == IS_NOW ||
        clientSideAppointmentTime == IN_TWENTY_MINUTES_NOW)
    ) {
      const result = await findAvailableDoctorForNow(
        selectedDate,
        genericConsultationType,
        res,
        nowSlotFloor,
        consultationprice,
        serviceType,
      );
      console.log(result, "result 97");

      // Check if findAvailableDoctorForNow already sent a response
      // (e.g. "next 3 available slots" or "no slots found")
      if (
        !result ||
        result.doctor === undefined ||
        result.slot === undefined
      ) {
        // Response was already sent by findAvailableDoctorForNow (e.g. nextSlots response)
        // The function returned early with res.status().json(), so just exit the handler
        return;
      }

      console.log(
        result.doctor._id.toString(),
        "result doctor id",
        result.slot,
        "result slots",
      );
      doctorId = result ? result.doctor._id.toString() : "";
      docName = result ? result.doctor.name : "";
      doctorMobileNo = result ? result.doctor.mobileNumber : "";
      slot = result ? result.slot : "";
      if (!doctorId) {
        throw new Error("No available doctors at the selected time");
      }
    }

    // Find available doctor if needed at specific time
    if (doctorId == null && appointmentTime == CHOOSE_TIME) {
      const result = await findAvailableDoctorForSpecificTimeSlot(
        selectedDate,
        genericConsultationType,
        selectedSlot,
        consultationprice,
        serviceType,
      );
      console.log(result, "result 111");
      // Strictly scoped to the patient's speciality, this search can legitimately
      // come back with nobody free (`""`). Reading `.doctor` off that answered 500;
      // the error below uses the same handled path as the rest of the handler.
      if (!result || !result.doctor) {
        const noDoctor = new Error("No available doctors at the selected time");
        // Said in the patient's words: "everyone is busy" would be wrong when the
        // real reason is that nobody covers the chosen speciality.
        const missingSpeciality = specialityFilterOf(serviceType);
        if (missingSpeciality) {
          noDoctor.patientMessage = `No doctor is available for ${missingSpeciality} at this time. Please choose another speciality or time.`;
        }
        throw noDoctor;
      }
      docName = result.doctor.name;
      doctorMobileNo = result.doctor.mobileNumber;
      doctorId = result.doctor;
      slot = result.slotId;
      console.log(doctorId, "doctorid for specific time", slot, "slot");
      if (!doctorId && !slot) {
        throw new Error("No available doctors at the selected time");
      }
    }

    // The fee is resolved from the same two sources the form displays: the fee of
    // the doctor the patient *chose*, else the serviceOffered fee for the type
    // (the submitted value only stands in when neither has one). It deliberately
    // uses `selectedDoctorId`, not the doctor assigned a moment ago for an
    // "Any Doctor" booking: the form priced that case from serviceOffered, and
    // the charge has to be the amount that was shown.
    const resolvedPrice = await resolveBookingConsultationPrice({
      doctorId:
        selectedDoctorId === "" || selectedDoctorId === undefined
          ? null
          : selectedDoctorId,
      consultationType,
      fallback: consultationprice,
    });

    // The env value is configured as "staging.healthpath.co.in/" (trailing slash,
    // no scheme), so interpolating it directly produced
    // "staging.healthpath.co.in//meeting/patient/<id>" - a protocol-less URL with a
    // double slash. The patient link therefore never opened the room. Normalise the
    // base here (scheme kept as configured, trailing slashes stripped) so the stored
    // URL is always "https://<host>/meeting/<role>/<id>".
    const rawMeetingBase = String(development_production_url || "").trim();
    const meetingScheme = /^https?:\/\//i.test(rawMeetingBase)
      ? rawMeetingBase.match(/^https?:\/\//i)[0]
      : "https://";
    const meetingBaseUrl = `${meetingScheme}${rawMeetingBase
      .replace(/^https?:\/\//i, "")
      .replace(/\/+$/, "")}`;
    let patientMeetingUrl, doctorMeetingUrl;
    patientMeetingUrl = `${meetingBaseUrl}/meeting/patient/${meetingId}`;
    doctorMeetingUrl = `${meetingBaseUrl}/meeting/doctor/${meetingId}`;

    const bookConsultationParams = {
      meetingId,
      doctorId,
      slot,
      symptoms,
      name,
      email,
      patientMobNo,
      consultationType,
      consultationprice: resolvedPrice,
      // Forwarded to bookConsultation: the appointment document stores it, and
      // /payment/status returns it so the success screen can show the speciality.
      serviceType,
      appointmentTime: slot.startTime,
      status: appointment_status.open,
      patientMeetingUrl: patientMeetingUrl,
      doctorMeetingUrl: doctorMeetingUrl,
      prescriptionUrl: "",
      docName: docName,
      doctorMobileNo: doctorMobileNo,
      doctorId: doctorId,
      clientSideAppointmentTime: clientSideAppointmentTime,
      bookingMode: clientSideAppointmentTime,
    };

    console.log(meetingId, "meeting id");

    let result;
    // Handle consultation types
    switch (consultationType) {
      case "Audio":
      case "Video":
        // Store appointment details
        result = await bookConsultation({ bookConsultationParams, session });
        break;
      case "Home visit":
      case "Clinic":
        // Simply book the consultation
        // Store appointment details
        result = await bookConsultation({ bookConsultationParams, session });
        break;

      default:
        return res.status(400).json({
          message: "Invalid consultation type.",
        });
    }
    await Notification.create(
      [
        {
          title: "consultation-request",
          body: `Patient ${name} booked a ${consultationType} consultation.`,
          read: false,
        },
      ],
      session ? { session } : undefined,
    );
    try {
      await sendAdminNotification({
        title: "Consultation Booked",
        body: `Patient ${name} has booked a ${consultationType} consultation`,
      });
    } catch (notifErr) {
      console.error("FCM push notification failed:", notifErr.message);
    }
    if (session) await session.commitTransaction();
    res.status(200).json({
      message: "Consultation booked successfully",
      appointmentId: result?._id ? String(result._id) : undefined,
      amount: result?.consultationprice,
      consultationType,
    });
  } catch (error) {
    if (session?.inTransaction()) {
      await session.abortTransaction();
    }
    console.error("Booking error:", error);
    // A refusal that already knows how to say it to the patient wins over the
    // generic "everyone is busy" (see the speciality-scoped search above).
    const failureMessage =
      error?.patientMessage ||
      "All doctor are busy right now, No slot is available";
    // Log error to Google Sheets with full context
    await logErrorToGoogleSheet({
      apiName: "bookConsultation - POST",
      errorMessage: error.message || "Booking failed",
      errorCode: error.code || "500",
      stackTrace: error.stack,
      patientName: name || "",
      mobileNumber: patientMobNo || "",
      doctorName: doctorName || "",
      consultationType: consultationType || "",
      appointmentDate: selectedDate || "",
      requestPayload: {
        selectedDoctorId,
        appointmentTime,
        selectedDate,
        selectedSlot,
        symptoms,
        name,
        doctorName,
        patientMobNo,
        consultationType,
        consultationprice,
      },
      responsePayload: {
        message: failureMessage,
      },
    });
    res.status(200).json({
      message: failureMessage,
    });
  } finally {
    // Runs for every exit path (including the early `return`s that hand the
    // response to `findAvailableDoctorForNow`), so no session is ever leaked and
    // an unfinished transaction is always rolled back.
    if (session) {
      if (session.inTransaction()) {
        await session.abortTransaction();
      }
      session.endSession();
    }
  }
}