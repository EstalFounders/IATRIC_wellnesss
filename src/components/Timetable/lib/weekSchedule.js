// Date + slot helpers for the public `/timetable` day picker.
//
// Everything that names a calendar day is pinned to a UTC calendar day, because
// `/api/slots/fetchWeekSlots` (and `/api/slots/fetchSlot`) bucket slot rows by
// the UTC day of `startTime`. The clock the patient reads is still IST, via
// `formatTime` (src/components/helper.js) - the same pair of conventions the
// appointment page uses, so a slot shown here is labelled exactly like it is in
// the booking form.

import { WORK_DAYS } from "../../../customUtils/workDays";
import { normalizeWeeklyAvailability } from "../../../customUtils/weeklyAvailability";
import { formatTime } from "../../helper";

const IST_TIME_ZONE = "Asia/Kolkata";

/**
 * "11:00–11:20 AM" - one 20-minute slot, labelled exactly like the booking form
 * labels it. The meridiem is printed once when both ends share it, which is what
 * keeps a chip on one line inside a ~150px cell.
 */
export const slotRangeLabel = (startTime, endTime) => {
  // `toLocaleTimeString` separates the meridiem with U+202F in recent ICU
  // builds, which would defeat the split below and print "11:00 AM–11:20 AM".
  const from = formatTime(startTime).replace(/[\u202f\u00a0]/g, " ").split(" ");
  const to = formatTime(endTime).replace(/[\u202f\u00a0]/g, " ").split(" ");
  const trimZero = (value) => String(value || "").replace(/^0(?=\d)/, "");
  const sameMeridiem =
    from.length === 2 &&
    to.length === 2 &&
    from[1].toUpperCase() === to[1].toUpperCase();
  const label = sameMeridiem
    ? `${trimZero(from[0])}–${trimZero(to[0])} ${to[1]}`
    : `${trimZero(from[0])} ${from[1] || ""}–${trimZero(to[0])} ${to[1] || ""}`;
  return label.replace(/\s+/g, " ").trim().toUpperCase();
};

const istDayFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: IST_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const istClockFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: IST_TIME_ZONE,
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

const clockLabelFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: "UTC",
  hour: "2-digit",
  minute: "2-digit",
  hour12: true,
});

// Day / date labels are the only strings that cannot come out of `t()`: they are
// derived from a calendar, so their locale has to be passed to `Intl`. One
// formatter per (locale, style) pair is enough for the whole session.
const localeFormatters = new Map();

const formatterFor = (locale, style) => {
  const key = `${style}|${locale}`;
  let formatter = localeFormatters.get(key);
  if (!formatter) {
    const options = {
      weekday: { timeZone: "UTC", weekday: "short" },
      weekdayLong: { timeZone: "UTC", weekday: "long" },
      shortDate: { timeZone: "UTC", day: "2-digit", month: "short" },
      longDate: { timeZone: "UTC", day: "2-digit", month: "short", year: "numeric" },
    }[style] || { timeZone: "UTC", day: "2-digit", month: "short" };
    formatter = new Intl.DateTimeFormat(locale, options);
    localeFormatters.set(key, formatter);
  }
  return formatter;
};

/** Locale the timetable prints day names in; `/timetable` passes `hi-IN` for Hindi. */
export const DEFAULT_LOCALE = "en-GB";

export const SLOT_STATUS = {
  AVAILABLE: "available",
  BOOKED: "booked",
  PAST: "past",
};

/** Today in IST as `YYYY-MM-DD` (the day the doctor's panel edits). */
export const istTodayIso = (now = new Date()) => istDayFormatter.format(now);

/** The IST calendar day (`YYYY-MM-DD`) a slot starts on. */
export const istDateOf = (value) => istDayFormatter.format(new Date(value));

/**
 * The IST clock time (`HH:MM`, 24h) a slot starts at. Together with `istDateOf`
 * this is the `?date=&time=` pair the timetable hands to `/appointment`, where
 * the booking form rebuilds the same instant (IST is a fixed +05:30 offset).
 */
export const istTimeOf = (value) => istClockFormatter.format(new Date(value));

export const addDaysIso = (iso, days) => {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

const utcDay = (iso) => new Date(`${iso}T00:00:00Z`);

export const isoWeekday = (iso, locale = DEFAULT_LOCALE) =>
  formatterFor(locale, "weekday").format(utcDay(iso));

/** "Sunday" - the day header of the slot panel. */
export const isoWeekdayLong = (iso, locale = DEFAULT_LOCALE) =>
  formatterFor(locale, "weekdayLong").format(utcDay(iso));

export const isoShortDate = (iso, locale = DEFAULT_LOCALE) =>
  formatterFor(locale, "shortDate").format(utcDay(iso));

export const isoLongDate = (iso, locale = DEFAULT_LOCALE) =>
  formatterFor(locale, "longDate").format(utcDay(iso));

/** Day-of-month without the leading zero: 23, not 23. */
export const isoDayNumber = (iso) => String(Number(String(iso).slice(8, 10)));

/**
 * "29 Nov 2026 - 05 Dec 2026" for the 7 days that start on `startIso` - the
 * rolling window the timetable shows. `endIso` collapses it to a single date
 * when both ends match. Cross-month and cross-year windows need no special
 * handling: both dates are formatted in full.
 */
export const weekRangeLabel = (
  startIso,
  locale = DEFAULT_LOCALE,
  endIso = addDaysIso(startIso, 6)
) =>
  startIso === endIso
    ? isoLongDate(startIso, locale)
    : `${isoLongDate(startIso, locale)} - ${isoLongDate(endIso, locale)}`;

/**
 * "05:30" -> "5:30 AM". `weeklyAvailability` stores wall-clock strings, not
 * instants, so they cannot go through `formatTime`; this prints them the same
 * way it prints a slot, which is what the patient is used to.
 */
export const clockLabel = (hhmm) => {
  const [hours, minutes] = String(hhmm || "").split(":").map(Number);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return String(hhmm || "");
  return clockLabelFormatter
    .format(new Date(Date.UTC(2000, 0, 1, hours, minutes)))
    .replace(/[\u202f\u00a0]/g, " ")
    .replace(/^0/, "")
    .toUpperCase();
};

/** Part of the day a slot starts in, used to break a day into readable groups. */
export const SLOT_PERIOD = {
  MORNING: "morning",
  AFTERNOON: "afternoon",
  EVENING: "evening",
};

const PERIOD_ORDER = [SLOT_PERIOD.MORNING, SLOT_PERIOD.AFTERNOON, SLOT_PERIOD.EVENING];

export const periodOfTime = (time) => {
  const hour = Number(String(time || "").slice(0, 2));
  if (!Number.isFinite(hour)) return SLOT_PERIOD.MORNING;
  if (hour < 12) return SLOT_PERIOD.MORNING;
  if (hour < 17) return SLOT_PERIOD.AFTERNOON;
  return SLOT_PERIOD.EVENING;
};

/**
 * `groupSlotsIntoBlocks` output -> `[{ period, blocks }]`, morning first.
 *
 * Elapsed slots are skipped on purpose: the page folds them into one
 * "N slots passed" row above the groups, and a 27-entry "Earlier" group would
 * push today's real slots off the screen.
 */
export const groupBlocksByPeriod = (blocks = []) => {
  const buckets = new Map();
  blocks.forEach((block) => {
    if (block.status === SLOT_STATUS.PAST) return;
    const period = periodOfTime(istTimeOf(block.startTime));
    if (!buckets.has(period)) buckets.set(period, []);
    buckets.get(period).push(block);
  });
  return PERIOD_ORDER.filter((period) => buckets.has(period)).map((period) => ({
    period,
    blocks: buckets.get(period),
  }));
};

/**
 * "Mon-Fri · 9:00 AM - 2:00 PM, 5:00 PM - 8:00 PM; Sun · 5:30 AM - 2:30 PM"
 *
 * `formatWeeklyAvailability` prints one clause per day ("Mon 05:30-14:30; Tue
 * 05:30-14:30; ..."), which on seven identical days is a 110-character line
 * nobody reads. Identical neighbours collapse into a range instead.
 */
export const formatHoursSummary = (value, options = {}) => {
  const {
    dayLabel = (day) => day.slice(0, 3),
    allDays = "Every day",
    rangeLabel = (start, end) => `${clockLabel(start)} - ${clockLabel(end)}`,
  } = options;
  const days = normalizeWeeklyAvailability(value);
  if (!days.length) return "";

  const groups = days.reduce((acc, { day, ranges }) => {
    const label = ranges.map((range) => rangeLabel(range.startTime, range.endTime)).join(", ");
    const index = WORK_DAYS.indexOf(day);
    const last = acc[acc.length - 1];
    if (last && last.label === label && last.lastIndex === index - 1) {
      last.days.push(day);
      last.lastIndex = index;
    } else {
      acc.push({ days: [day], label, lastIndex: index });
    }
    return acc;
  }, []);

  return groups
    .map(({ days: run, label }) => {
      if (run.length === WORK_DAYS.length) return `${allDays} · ${label}`;
      const names =
        run.length > 2
          ? `${dayLabel(run[0])}-${dayLabel(run[run.length - 1])}`
          : run.map(dayLabel).join(", ");
      return `${names} · ${label}`;
    })
    .join("; ");
};

/** Booked wins over the clock: a booked slot never becomes "available" again. */
export const slotStatus = (slot, now = Date.now()) => {
  if (slot.isBooked) return SLOT_STATUS.BOOKED;
  const end = new Date(slot.endTime).getTime();
  if (Number.isFinite(end) && end <= now) return SLOT_STATUS.PAST;
  return SLOT_STATUS.AVAILABLE;
};

/**
 * One entry per 20-minute slot ("4:20–4:40 PM"), i.e. the real bookable unit.
 *
 * This used to merge consecutive free slots into bands of up to 6 (2 hours), so
 * a day printed "4:20–6:20 PM": patients read that as a two-hour appointment
 * while tapping it only booked its first 20 minutes, and the uneven split of a
 * 33-slot day produced bands ending at :40 ("8:20–10:00 PM"). The grid now
 * labels exactly what it books - same text as the booking form.
 *
 * Elapsed time is the one exception: it is never split, one grey "time passed"
 * entry reads better than a column of dead chips. `maxSlotsPerBlock` is kept as
 * the only knob back to a banded view.
 */
export const groupSlotsIntoBlocks = (
  slots = [],
  now = Date.now(),
  maxSlotsPerBlock = 1
) => {
  const runs = slots.reduce((acc, slot) => {
    const status = slotStatus(slot, now);
    const last = acc[acc.length - 1];
    const touches =
      last && new Date(last.endTime).getTime() === new Date(slot.startTime).getTime();

    if (last && last.status === status && touches) {
      last.slots.push(slot);
      last.endTime = slot.endTime;
      return acc;
    }

    acc.push({
      status,
      startTime: slot.startTime,
      endTime: slot.endTime,
      slots: [slot],
    });
    return acc;
  }, []);

  return runs.reduce((blocks, run) => {
    const parts =
      run.status === SLOT_STATUS.PAST
        ? 1
        : Math.max(1, Math.ceil(run.slots.length / maxSlotsPerBlock));
    const base = Math.floor(run.slots.length / parts);
    let extra = run.slots.length - base * parts;
    let index = 0;

    for (let part = 0; part < parts; part += 1) {
      const size = base + (extra > 0 ? 1 : 0);
      if (extra > 0) extra -= 1;
      const chunk = run.slots.slice(index, index + size);
      index += size;
      blocks.push({
        status: run.status,
        startTime: chunk[0].startTime,
        endTime: chunk[chunk.length - 1].endTime,
        count: chunk.length,
      });
    }

    return blocks;
  }, []);
};

/** `{ available, booked, past }` counts for one day. */
export const countSlotsByStatus = (slots = [], now = Date.now()) =>
  slots.reduce(
    (counts, slot) => {
      counts[slotStatus(slot, now)] += 1;
      return counts;
    },
    { available: 0, booked: 0, past: 0 }
  );
