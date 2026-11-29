import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/router";
import { useSelector } from "react-redux";

import styles from "./TimetablePage.module.css";
import { formatWeeklyAvailability } from "../../customUtils/weeklyAvailability";
import { formatTime } from "../helper";
import { doctorDisplayName } from "../../utils/doctorName";
import { WORK_DAYS, formatWorkDaysLabel } from "../../customUtils/workDays";
import { useLanguage } from "../../i18n/LanguageContext";
import {
  SLOT_STATUS,
  addDaysIso,
  countSlotsByStatus,
  formatHoursSummary,
  groupBlocksByPeriod,
  groupSlotsIntoBlocks,
  isoDayNumber,
  isoShortDate,
  isoWeekday,
  isoWeekdayLong,
  istDateOf,
  istTimeOf,
  istTodayIso,
  slotRangeLabel,
  weekRangeLabel,
} from "./lib/weekSchedule";

// Four weeks from today: enough to plan ahead without paging into a schedule
// cron-jobs.js has not generated yet.
const MAX_WEEKS_AHEAD = 3;

const sameTarget = (a, b) =>
  Boolean(a && b && a.date === b.date && a.time === b.time);

// Fallbacks for `tl.morning` / `tl.afternoon` / `tl.evening`.
const PERIOD_LABELS = {
  morning: "Morning",
  afternoon: "Afternoon",
  evening: "Evening",
};

/**
 * The slot a chip stands for, in the shape `/appointment` understands.
 *
 * Every free/booked entry is one 20-minute slot, so tapping "4:20–4:40 PM" books
 * the 4:20 PM slot and the booking form preselects exactly that one. The single
 * collapsed "Time passed" entry is not selectable, so its first slot is unused.
 */
const slotTarget = (block, locale) => {
  const date = istDateOf(block.startTime);
  return {
    date,
    time: istTimeOf(block.startTime),
    dayLabel: `${isoWeekday(date, locale)} ${isoShortDate(date, locale)}`,
    rangeLabel: slotRangeLabel(block.startTime, block.endTime),
  };
};


const TimetablePage = () => {
  const router = useRouter();
  const { t, lang } = useLanguage();
  // Day names come from `Intl`, so the timetable needs a locale, not a key.
  const locale = lang === "hi" ? "hi-IN" : "en-GB";
  const storeDoctorId = useSelector(
    (state) => state.allDoctorS.doctorInfo?._id || ""
  );
  const queryDoctorId =
    typeof router.query.doctorId === "string" ? router.query.doctorId : "";

  // "View available slots" on the doctor profile carries the id in the URL; the
  // redux copy keeps the plain /timetable link working right after a profile
  // visit.
  //
  // `routeReady` keeps the first client render identical to the server one: the
  // query string (and the persisted redux store) only exist after hydration, so
  // reading them earlier would hydrate a different tree and warn.
  const [routeReady, setRouteReady] = useState(false);
  useEffect(() => setRouteReady(true), []);

  const doctorId = routeReady ? queryDoctorId || storeDoctorId : "";

  // The page shows the next 7 days counted from today, not a Monday-Sunday
  // calendar week. On the last day of a week - or month, or year - a calendar
  // week has exactly one day left, and if that day is the doctor's day off the
  // page is blank while the other six are wide open. `fetchWeekSlots` answers any
  // `start` with the 7 days that follow it, so the window just rolls with today.
  const [todayIso, setTodayIso] = useState(() => istTodayIso());
  const [windowStart, setWindowStart] = useState(() => istTodayIso());
  const lastWindowStart = addDaysIso(todayIso, MAX_WEEKS_AHEAD * 7);

  const [week, setWeek] = useState(null);
  const [loading, setLoading] = useState(Boolean(doctorId));
  const [error, setError] = useState("");
  // Slot the patient tapped; `null` means "use the next available slot".
  const [picked, setPicked] = useState(null);
  // Day whose slots the panel below shows. View state only: switching days never
  // changes what gets booked, so a tapped slot survives a look at another day.
  const [activeDate, setActiveDate] = useState("");
  const activePillRef = useRef(null);

  // Midnight - and the month/year change that can come with it - must move the
  // window on its own: the page used to keep asking for the week it was opened in.
  useEffect(() => {
    const tick = () => setTodayIso(istTodayIso());
    const id = setInterval(tick, 60 * 1000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, []);

  useEffect(() => {
    if (windowStart >= todayIso) return;
    setWindowStart(todayIso);
    // A slot picked yesterday can no longer be booked.
    setPicked((current) => (current && current.date < todayIso ? null : current));
  }, [todayIso, windowStart]);

  useEffect(() => {
    if (!routeReady || !doctorId) {
      setLoading(false);
      return undefined;
    }

    let cancelled = false;

    const loadWeek = async () => {
      setLoading(true);
      setError("");
      try {
        const response = await fetch(
          `/api/slots/fetchWeekSlots?doctorId=${doctorId}&start=${windowStart}`
        );
        const result = await response.json();
        if (cancelled) return;
        if (!response.ok || !result.success) {
          throw new Error(result.message || "Unable to load the timetable.");
        }
        setWeek(result.data);
      } catch (err) {
        if (cancelled) return;
        setWeek(null);
        setError(err.message || "Unable to load the timetable.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    loadWeek();
    return () => {
      cancelled = true;
    };
  }, [doctorId, windowStart, routeReady]);

  const days = useMemo(() => week?.days || [], [week]);
  const today = todayIso;

  // Past days are dropped before anything renders: a pill that can only ever say
  // "Done" is dead weight, and it pushed today's pills to the right edge on a
  // phone. The window always starts at today, so this normally passes all 7 days
  // through; it is the guard for a page left open across midnight.
  const visibleDays = useMemo(
    () => days.filter((day) => day.date >= today),
    [days, today]
  );

  const totals = useMemo(
    () =>
      visibleDays.reduce(
        (acc, day) => {
          const counts = countSlotsByStatus(day.slots);
          acc.available += counts.available;
          acc.booked += counts.booked;
          return acc;
        },
        { available: 0, booked: 0 }
      ),
    [visibleDays]
  );

  const doctor = week?.doctor;

  // "Monday" (the canonical value stored on the doctor) -> localized short name,
  // read from the same formatter the day strip uses: 2024-01-01 was a Monday.
  const dayShortLabel = (day) => {
    const index = WORK_DAYS.indexOf(day);
    return index < 0 ? day : isoWeekday(addDaysIso("2024-01-01", index), locale);
  };

  const hoursSummary = doctor?.weeklyAvailability?.length
    ? formatHoursSummary(doctor.weeklyAvailability, {
        dayLabel: dayShortLabel,
        allDays: t("tl.everyDay", "Every day"),
      })
    : doctor?.slotStartTime && doctor?.slotEndTime
    ? `${formatTime(doctor.slotStartTime)} - ${formatTime(doctor.slotEndTime)}`
    : "";
  const hasAnySlot = visibleDays.some((day) => day.slots.length > 0);

  // What "Book an appointment" carries when no slot was tapped: the first free
  // slot of a day that has stored `Slot` rows. Days `fetchWeekSlots` derives
  // from the doctor's window (`generated`) have no row to lock, so they would
  // land on an empty slot picker - keep skipping them.
  const nextAvailable = useMemo(() => {
    for (const day of visibleDays) {
      if (day.generated) continue;
      const block = groupSlotsIntoBlocks(day.slots).find(
        (item) => item.status === SLOT_STATUS.AVAILABLE
      );
      if (block) return slotTarget(block, locale);
    }
    return null;
  }, [visibleDays, locale]);

  const target = picked || nextAvailable;
  const appointmentHref = target
    ? `/appointment?doctorId=${doctorId}&date=${target.date}&time=${target.time}`
    : `/appointment?doctorId=${doctorId}`;

  // Page the window a week at a time. `todayIso` is the floor: the past is never
  // fetched, which is what guarantees 7 days of slots on every visit.
  const goToWindow = (offsetWeeks) => {
    const next = addDaysIso(windowStart, offsetWeeks * 7);
    if (next < todayIso || next > lastWindowStart) return;
    setWindowStart(next);
    // The picked slot belongs to the window being left behind.
    setPicked(null);
  };

  const dayStats = useMemo(
    () => visibleDays.map((day) => ({ day, counts: countSlotsByStatus(day.slots) })),
    [visibleDays]
  );

  // "29 Nov 2026 - 05 Dec 2026": the 7 days actually on screen. The label spans
  // months and years on its own, which is why the window can roll past both.
  const rangeLabel = weekRangeLabel(windowStart, locale);
  const totalsNote =
    windowStart === todayIso
      ? t("tl.next7Days", "over the next 7 days")
      : t("tl.daysAhead", "in the days ahead");

  // Open the window on a day that can actually be booked instead of on a day that
  // is already over: finding that day was the main cost of the old grid.
  const defaultDate = useMemo(() => {
    const bookable = dayStats.find(
      ({ day, counts }) => !day.generated && counts.available > 0
    );
    const free = bookable || dayStats.find(({ counts }) => counts.available > 0);
    const todayInWeek = dayStats.find(({ day }) => day.date === today);
    return (free || todayInWeek || dayStats[0])?.day.date || "";
  }, [dayStats, today]);

  useEffect(() => {
    setActiveDate(defaultDate);
  }, [defaultDate]);

  const active =
    dayStats.find(({ day }) => day.date === activeDate) || dayStats[0] || null;

  // First later day of the same window with a free slot, for the "nothing left
  // today" case.
  const laterDay = useMemo(() => {
    if (!active) return "";
    const next = dayStats.find(
      ({ day, counts }) => day.date > active.day.date && counts.available > 0
    );
    return next?.day.date || "";
  }, [active, dayStats]);

  // Keep the selected pill in view without touching the page scroll:
  // `scrollIntoView` would also move the document on short viewports.
  useEffect(() => {
    const pill = activePillRef.current;
    const strip = pill?.parentElement;
    if (!pill || !strip || typeof strip.scrollTo !== "function") return;
    const left = pill.offsetLeft - (strip.clientWidth - pill.clientWidth) / 2;
    strip.scrollTo({ left: Math.max(0, left), behavior: "smooth" });
  }, [activeDate, days.length]);

  const pillMeta = ({ day, counts }) => {
    if (!day.isWorkDay) return t("tl.dayOff", "Off");
    if (day.isUnavailable) return t("tl.dayClosed", "Closed");
    if (counts.available > 0)
      return t("tl.freeCount", "{n} free", { n: counts.available });
    if (counts.booked > 0) return t("tl.full", "Full");
    // Today, after its last slot: the only day that can still read "Done".
    if (counts.past > 0) return t("tl.done", "Done");
    return t("tl.dayNone", "—");
  };

  // One sentence that answers "why can't I tap anything here?".
  const dayNote = ({ day, counts }) => {
    if (!day.isWorkDay)
      return t("tl.dayOffNote", "The doctor does not consult on this day.");
    if (day.isUnavailable)
      return t("tl.unavailableNote", "The doctor is unavailable on this day.");
    if (day.date < today) return t("tl.pastDayNote", "This day has passed.");
    if (day.generated)
      return t(
        "tl.previewNote",
        "These timings are a preview - choose any 20-minute time on the booking form."
      );
    if (counts.available > 0)
      return counts.booked > 0
        ? t("tl.mixedNote", "{free} free · {booked} booked", {
            free: counts.available,
            booked: counts.booked,
          })
        : t("tl.freeNote", "{n} slots free - tap one to select it", {
            n: counts.available,
          });
    if (counts.booked > 0)
      return t("tl.allBookedNote", "Every slot on this day is already booked.");
    if (counts.past > 0) return t("tl.pastDayNote", "This day has passed.");
    return t("tl.noSlotsNote", "No slots published for this day yet.");
  };

  const statusLabel = (status) =>
    status === SLOT_STATUS.BOOKED
      ? t("tl.booked", "Booked")
      : status === SLOT_STATUS.PAST
      ? t("tl.past", "Time passed")
      : t("tl.available", "Available");

  if (!routeReady) {
    return (
      <div id="timetable-page" className="timetable-section division">
        <div className="container">
          <p className={styles.state}>{t("tl.loading", "Loading timetable...")}</p>
        </div>
      </div>
    );
  }

  if (!doctorId) {
    return (
      <div id="timetable-page" className="timetable-section division">
        <div className="container">
          <div className={styles.notice}>
            <h4 className={styles.noticeTitle}>
              {t("tl.noDoctorTitle", "Pick a doctor first")}
            </h4>
            <p className={styles.noticeText}>
              {t(
                "tl.noDoctorText",
                'Open a doctor profile and use "View available slots" to see that doctor\'s weekly slots.'
              )}
            </p>
            <Link legacyBehavior href="/all-doctors">
              <a className={styles.ctaBtn}>
                {t("tl.browseDoctors", "Browse doctors")}
              </a>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const activeBlocks = active ? groupSlotsIntoBlocks(active.day.slots) : [];
  const pastBlocks = activeBlocks.filter(
    (block) => block.status === SLOT_STATUS.PAST
  );
  const periods = groupBlocksByPeriod(activeBlocks);

  const statusClass = {
    [SLOT_STATUS.AVAILABLE]: styles.chipAvailable,
    [SLOT_STATUS.BOOKED]: styles.chipBooked,
    [SLOT_STATUS.PAST]: styles.chipPast,
  };

  // One 20-minute chip. `meta` only carries what the colour cannot say, so a
  // wall of green times stays scannable.
  const renderChip = (block) => {
    const generated = Boolean(active?.day.generated);
    const selectable = block.status === SLOT_STATUS.AVAILABLE && !generated;
    const candidate = selectable ? slotTarget(block, locale) : null;
    const isSelected = Boolean(picked && sameTarget(picked, candidate));
    const isNextFree = !picked && sameTarget(target, candidate);
    const meta = isSelected
      ? t("tl.selected", "Selected")
      : isNextFree
      ? t("tl.nextFree", "Next free")
      : block.status === SLOT_STATUS.BOOKED || block.status === SLOT_STATUS.PAST
      ? statusLabel(block.status)
      : generated
      ? t("tl.previewBadge", "Preview")
      : "";

    const className = `${styles.chip} ${statusClass[block.status]}${
      selectable ? ` ${styles.chipPickable}` : ""
    }${isSelected ? ` ${styles.chipSelected}` : ""}${
      isNextFree ? ` ${styles.chipNext}` : ""
    }`;
    const content = (
      <>
        <span className={styles.chipTime}>
          {slotRangeLabel(block.startTime, block.endTime)}
        </span>
        {meta ? <span className={styles.chipMeta}>{meta}</span> : null}
      </>
    );
    const blockKey = `${active?.day.date}-${block.startTime}-${block.status}`;

    if (!selectable) {
      return (
        <div key={blockKey} className={className}>
          {content}
        </div>
      );
    }

    return (
      <button
        key={blockKey}
        type="button"
        className={className}
        aria-pressed={isSelected}
        title={t("tl.pickSlot", "Pick {day} at {range}", {
          day: candidate.dayLabel,
          range: candidate.rangeLabel,
        })}
        onClick={() => setPicked(sameTarget(picked, candidate) ? null : candidate)}
      >
        {content}
      </button>
    );
  };

  return (
    <div
      id="timetable-page"
      className={`timetable-section division ${styles.page}`}
    >
      <div className="container">
        <div className={styles.shell}>
          <div className={styles.head}>
            <div className={styles.identity}>
              <span className={styles.eyebrow}>
                {t("tl.eyebrow", "Available slots")}
              </span>
              <h3 className={styles.doctorName}>
                {doctor?.name
                  ? doctorDisplayName(doctor.name)
                  : t("tl.doctorFallback", "Doctor timetable")}
              </h3>
              {doctor?.expertise ? (
                <p className={styles.speciality}>{doctor.expertise}</p>
              ) : null}
              <div className={styles.facts}>
                {doctor?.workDays ? (
                  <span className={styles.fact}>
                    <i className="fas fa-calendar-alt" aria-hidden="true" />
                    {formatWorkDaysLabel(doctor.workDays)}
                  </span>
                ) : null}
                {hoursSummary ? (
                  <span className={styles.fact}>
                    <i className="far fa-clock" aria-hidden="true" />
                    {hoursSummary}
                  </span>
                ) : null}
              </div>
            </div>

            {hasAnySlot ? (
              <div className={styles.totals}>
                <span className={styles.totalFree}>
                  {t("tl.freeCount", "{n} free", { n: totals.available })}
                </span>
                <span className={styles.totalBooked}>
                  {t("tl.bookedCount", "{n} booked", { n: totals.booked })}
                </span>
                <span className={styles.totalNote}>{totalsNote}</span>
              </div>
            ) : null}
          </div>
        </div>


        {loading ? (
          <p className={styles.state}>
            {t("tl.loadingSlots", "Loading the next 7 days of slots...")}
          </p>
        ) : error ? (
          <p className={`${styles.state} ${styles.stateError}`}>{error}</p>
        ) : (
          <section
            className={styles.picker}
            aria-label={t("tl.eyebrow", "Available slots")}
          >
            <div className={styles.toolbar}>
              <span className={styles.range}>{rangeLabel}</span>
              <div className={styles.navButtons}>
                <button
                  type="button"
                  className={styles.navBtn}
                  onClick={() => goToWindow(-1)}
                  disabled={windowStart <= todayIso}
                  aria-label={t("tl.prevWeekAria", "Previous 7 days")}
                >
                  <i className="fas fa-chevron-left" aria-hidden="true" />
                  {t("tl.prev", "Prev")}
                </button>
                <button
                  type="button"
                  className={styles.navBtn}
                  onClick={() => setWindowStart(todayIso)}
                  disabled={windowStart === todayIso}
                  aria-label={t(
                    "tl.todayWindowAria",
                    "Show the next 7 days from today"
                  )}
                >
                  {t("tl.today", "Today")}
                </button>
                <button
                  type="button"
                  className={styles.navBtn}
                  onClick={() => goToWindow(1)}
                  disabled={windowStart >= lastWindowStart}
                  aria-label={t("tl.nextWeekAria", "Next 7 days")}
                >
                  {t("tl.next", "Next")}
                  <i className="fas fa-chevron-right" aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* Seven pills instead of seven scrolling columns: one tap shows a
                day, and the count on each pill says where the free slots are. */}
            <div
              className={styles.strip}
              role="tablist"
              aria-label={t("tl.chooseDay", "Choose a day")}
            >
              {dayStats.map(({ day, counts }) => {
                const isActive = active?.day.date === day.date;
                const isToday = day.date === today;
                return (
                  <button
                    key={day.date}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    aria-controls="timetable-day-panel"
                    ref={isActive ? activePillRef : undefined}
                    className={`${styles.pill}${
                      isActive ? ` ${styles.pillActive}` : ""
                    }${isToday ? ` ${styles.pillToday}` : ""}${
                      day.isWorkDay ? "" : ` ${styles.pillOff}`
                    }`}
                    aria-label={`${isoWeekdayLong(day.date, locale)} ${isoShortDate(
                      day.date,
                      locale
                    )} - ${pillMeta({ day, counts })}`}
                    onClick={() => setActiveDate(day.date)}
                  >
                    <span className={styles.pillDay}>
                      {isoWeekday(day.date, locale)}
                    </span>
                    <span className={styles.pillDate}>
                      {isoDayNumber(day.date)}
                    </span>
                    <span className={styles.pillMeta}>
                      {pillMeta({ day, counts })}
                    </span>
                  </button>
                );
              })}
            </div>


            {active ? (
              <div
                className={styles.panel}
                id="timetable-day-panel"
                role="tabpanel"
                aria-live="polite"
              >
                <div className={styles.panelHead}>
                  <div className={styles.panelHeading}>
                    <h4 className={styles.panelTitle}>
                      {isoWeekdayLong(active.day.date, locale)},{" "}
                      {isoShortDate(active.day.date, locale)}
                    </h4>
                    {active.day.date === today ? (
                      <span className={`${styles.badge} ${styles.badgeToday}`}>
                        {t("tl.today", "Today")}
                      </span>
                    ) : null}
                    {active.day.generated ? (
                      <span className={styles.badge}>
                        {t("tl.previewBadge", "Preview")}
                      </span>
                    ) : null}
                    <p className={styles.panelNote}>{dayNote(active)}</p>
                  </div>

                  {active.counts.available === 0 ? (
                    laterDay ? (
                      <button
                        type="button"
                        className={styles.jump}
                        onClick={() => setActiveDate(laterDay)}
                      >
                        {t("tl.jumpTo", "Next available: {day}", {
                          day: `${isoWeekday(laterDay, locale)} ${isoShortDate(
                            laterDay,
                            locale
                          )}`,
                        })}
                        <i className="fas fa-arrow-right" aria-hidden="true" />
                      </button>
                    ) : windowStart < lastWindowStart ? (
                      <button
                        type="button"
                        className={styles.jump}
                        onClick={() => goToWindow(1)}
                      >
                        {t("tl.nextWeek", "Next 7 days")}
                        <i className="fas fa-arrow-right" aria-hidden="true" />
                      </button>
                    ) : null
                  ) : null}
                </div>

                {/* Elapsed time stays one line: 27 grey chips would be the wall
                    this page is trying to get rid of. */}
                {pastBlocks.map((block) => (
                  <div
                    key={`past-${block.startTime}`}
                    className={styles.pastRow}
                  >
                    <span className={styles.pastLabel}>
                      <i className="far fa-clock" aria-hidden="true" />
                      {t("tl.pastRow", "{n} earlier slots", { n: block.count })}
                    </span>
                    <span className={styles.pastRange}>
                      {slotRangeLabel(block.startTime, block.endTime)}
                    </span>
                  </div>
                ))}

                {periods.length === 0 && pastBlocks.length === 0 ? (
                  <p className={styles.empty}>{dayNote(active)}</p>
                ) : null}

                {periods.map(({ period, blocks: list }) => {
                  const free = list.filter(
                    (block) => block.status === SLOT_STATUS.AVAILABLE
                  ).length;
                  return (
                    <div key={period} className={styles.group}>
                      <div className={styles.groupHead}>
                        <h5 className={styles.groupName}>
                          {t(`tl.${period}`, PERIOD_LABELS[period])}
                        </h5>
                        {free > 0 ? (
                          <span className={styles.groupCount}>
                            {t("tl.freeCount", "{n} free", { n: free })}
                          </span>
                        ) : null}
                      </div>
                      <div className={styles.chips}>{list.map(renderChip)}</div>
                    </div>
                  );
                })}

                <div className={styles.legend}>
                  <span className={styles.legendItem}>
                    <i
                      className={`${styles.dot} ${styles.dotAvailable}`}
                      aria-hidden="true"
                    />
                    {t("tl.available", "Available")}
                  </span>
                  <span className={styles.legendItem}>
                    <i
                      className={`${styles.dot} ${styles.dotBooked}`}
                      aria-hidden="true"
                    />
                    {t("tl.booked", "Booked")}
                  </span>
                  <span className={styles.legendItem}>
                    <i
                      className={`${styles.dot} ${styles.dotPast}`}
                      aria-hidden="true"
                    />
                    {t("tl.past", "Time passed")}
                  </span>
                  <span className={styles.legendNote}>
                    {t(
                      "tl.istNote",
                      "All timings are in IST · each appointment is 20 minutes"
                    )}
                  </span>
                </div>
              </div>
            ) : (
              // Safety net only: the window starts at today, so 7 days normally
              // arrive. An empty payload would otherwise leave a blank page.
              <div
                className={styles.panel}
                id="timetable-day-panel"
                role="tabpanel"
                aria-live="polite"
              >
                <p className={styles.empty}>
                  {t("tl.noDaysLeft", "No days to show - try the next 7 days.")}
                </p>
                {windowStart < lastWindowStart ? (
                  <button
                    type="button"
                    className={styles.jump}
                    onClick={() => goToWindow(1)}
                  >
                    {t("tl.nextWeek", "Next 7 days")}
                    <i className="fas fa-arrow-right" aria-hidden="true" />
                  </button>
                ) : null}
              </div>
            )}
          </section>
        )}


        {!loading && !error ? (
          <div className={styles.bar}>
            <div className={styles.barInfo}>
              <span className={styles.barLabel}>
                {picked
                  ? t("tl.barSelected", "Your slot")
                  : target
                  ? t("tl.barNext", "Next available")
                  : t("tl.barNoneLabel", "No free slot in these days")}
              </span>
              <strong className={styles.barValue}>
                {target
                  ? `${target.dayLabel} · ${target.rangeLabel}`
                  : t("tl.barNone", "Pick a date on the booking form.")}
              </strong>
            </div>
            <div className={styles.barActions}>
              {picked ? (
                <button
                  type="button"
                  className={styles.ghostBtn}
                  onClick={() => setPicked(null)}
                >
                  {t("tl.clear", "Clear")}
                </button>
              ) : null}
              <Link legacyBehavior href={appointmentHref}>
                <a className={`${styles.ctaBtn} ${styles.barCta}`}>
                  {t("tl.book", "Book an appointment")}
                </a>
              </Link>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
};

export default TimetablePage;

