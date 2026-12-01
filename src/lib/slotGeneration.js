// Slot generation for a single doctor.
//
// Extracted from `pages/api/lib/cron-jobs.js` so the same code runs in three
// places: the 00:00 cron (7-day rolling window for every doctor), "Add Doctor"
// and the sheet import. Without this, a newly created doctor had no rows in
// `slots` until the next midnight run and simply could not be booked - the panel
// showed an empty day, which looked like a doctor/profile problem.
//
// Weekly availability values are IST wall-clock times. Stored slot instants are
// converted to UTC through istClockToUtcDate before they are compared or written.
import Slot from "../models/slots";
import { getWeeklyAvailability, istClockToUtcDate, timeToMinutes } from "../customUtils/weeklyAvailability";
import { WORK_DAYS } from "../customUtils/workDays";

/** Length of one bookable slot, mirrored by `/api/slots/fetchWeekSlots`. */
export const SLOT_MINUTES = 20;

/** How many days ahead the rolling window is kept. */
export const SLOT_WINDOW_DAYS = 7;

const DAY_MS = 86400000;

/** Stable signature for availability independent of day/range ordering. */
export function weeklyAvailabilitySignature(doctor) {
  return JSON.stringify(
    {
      availability: getWeeklyAvailability(doctor)
        .map(({ day, ranges }) => ({
          day,
          ranges: ranges
            .map(({ startTime, endTime }) => ({ startTime, endTime }))
            .sort((a, b) => a.startTime.localeCompare(b.startTime) || a.endTime.localeCompare(b.endTime)),
        }))
        .sort((a, b) => WORK_DAYS.indexOf(a.day) - WORK_DAYS.indexOf(b.day)),
      // Unavailable dates change which rows are valid even when weekly hours do not.
      unavailableDates: [...new Set(doctor?.unavailableDates || [])].sort(),
      // Keep legacy fields in the signature for records that still expose them.
      slotStartTime: doctor?.slotStartTime ? new Date(doctor.slotStartTime).toISOString() : null,
      slotEndTime: doctor?.slotEndTime ? new Date(doctor.slotEndTime).toISOString() : null,
    }
  );
}

/** Remove future unbooked rows that no longer match the doctor's schedule. */
export async function cleanupSlotsForDoctor(doctor, start = new Date(), numDays = SLOT_WINDOW_DAYS) {
  const availability = getWeeklyAvailability(doctor);
  const unavailableDates = new Set(doctor.unavailableDates || []);
  const validStartTimes = [];

  for (let i = 0; i < numDays; i += 1) {
    const date = new Date(start.getTime() + i * DAY_MS);
    const dateKey = date.toISOString().slice(0, 10);
    if (unavailableDates.has(dateKey)) continue;
    const dayName = WORK_DAYS[(date.getUTCDay() + 6) % 7];
    const daySchedule = availability.find((entry) => entry.day === dayName);
    if (!daySchedule) continue;
    for (const range of daySchedule.ranges) {
      const rangeStart = timeToMinutes(range.startTime);
      const rangeEnd = timeToMinutes(range.endTime);
      if (rangeStart === null || rangeEnd === null) continue;
      for (let minute = rangeStart; minute + SLOT_MINUTES <= rangeEnd; minute += SLOT_MINUTES) {
        validStartTimes.push(
          istClockToUtcDate(
            date,
            `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`
          )
        );
      }
    }
  }

  const result = await Slot.deleteMany({
    doctorId: doctor._id,
    startTime: { $gte: start, $nin: validStartTimes },
    isBooked: false,
  });
  return result.deletedCount || 0;
}

/**
 * Upserts the 20-minute slots of one doctor for `numDays` days starting `start`.
 *
 * Idempotent: the unique (doctorId, startTime) index plus `$setOnInsert` mean a
 * re-run (cron after add, two overlapping runs, a run racing a booking) inserts
 * only what is missing and never touches a booked slot.
 *
 * Never throws for a doctor that cannot be scheduled (no window, or an end time
 * before the start time) - it warns and returns 0, so one bad document cannot
 * break a batch run.
 */
export async function generateSlotsForDoctor(
  doctor,
  start = new Date(),
  numDays = SLOT_WINDOW_DAYS
) {
  const slots = [];

  const availability = getWeeklyAvailability(doctor);
  if (!availability.length) return 0;
  const unavailableDates = new Set(doctor.unavailableDates || []);

  // Generate slots for specified number of days
  for (let i = 0; i < numDays; i += 1) {
    const date = new Date(start.getTime() + i * DAY_MS);
    const dateKey = date.toISOString().slice(0, 10);
    if (unavailableDates.has(dateKey)) continue;
    const dayName = WORK_DAYS[(date.getUTCDay() + 6) % 7];
    const daySchedule = availability.find((entry) => entry.day === dayName);
    if (!daySchedule) continue;
    for (const range of daySchedule.ranges) {
      const slotStartMinutes = timeToMinutes(range.startTime);
      const slotEndMinutes = timeToMinutes(range.endTime);
      if (slotStartMinutes === null || slotEndMinutes === null) continue;
      let currentMinute = slotStartMinutes;
      while (currentMinute + SLOT_MINUTES <= slotEndMinutes) {
        // Create start time for this slot from the IST wall-clock value.
        const slotStart = istClockToUtcDate(
          date,
          `${String(Math.floor(currentMinute / 60)).padStart(2, "0")}:${String(currentMinute % 60).padStart(2, "0")}`
        );

      // Create end time (SLOT_MINUTES later)
      const slotEnd = new Date(slotStart.getTime() + SLOT_MINUTES * 60000);

      slots.push({
        doctorId: doctor._id,
        startTime: slotStart,
        endTime: slotEnd,
        date: new Date(date),
        isBooked: false,
      });

      // Move to next interval
      currentMinute += SLOT_MINUTES;
      }
    }
  }

  // Insert only what is missing, in a single atomic upsert per slot. The old
  // "findOne then create" pair was a race: two runs (or a run overlapping a
  // booking) could both see "no row" and insert two rows for the same instant.
  // The unique (doctorId, startTime) index makes the second upsert a no-op.
  let inserted = 0;
  for (const slot of slots) {
    const { doctorId, startTime, ...rest } = slot;
    // The equality keys below are copied into the inserted document by MongoDB
    // itself, so only the remaining fields are in `$setOnInsert`.
    const result = await Slot.updateOne(
      { doctorId, startTime },
      { $setOnInsert: rest },
      { upsert: true }
    );

    if (result.upsertedCount) inserted += 1;
  }

  console.log(
    `${slots.length} slots generated for doctor ${doctor._id} (${doctor.name}), ${inserted} new`
  );
  return inserted;
}
