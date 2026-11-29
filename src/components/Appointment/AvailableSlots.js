import React, { useMemo, useState } from "react";
import { useLanguage } from "../../i18n/LanguageContext";
import { doctorDisplayName } from "../../utils/doctorName";
import {
  addDaysIso,
  isoShortDate,
  isoWeekday,
  istDateOf,
  istTodayIso,
  slotRangeLabel,
} from "../Timetable/lib/weekSchedule";
import styles from "./css/AvailableSlots.module.css";

/**
 * Fallback slot picker.
 *
 * Shown when the patient asked for "Now" but nothing is free today: the booking
 * API answers `status: 304` plus `nextSlots` (pages/api/helper.js), and this
 * component lists them.
 *
 * Each card is one bookable time, so the layout leads with the time and the day
 * it belongs to: the old version repeated "Date: / Time: / Doctor:" label-value
 * triples on every card, three times over, which made three slots read like a
 * table of numbers instead of three chances to see a doctor.
 */
const slotKeyOf = (slot) => slot._id || `${slot.doctorId}-${slot.startTime}`;

const AvailableSlots = ({ slots = [], onBookSlot, message }) => {
  const { t, lang } = useLanguage();
  const locale = lang === "hi" ? "hi-IN" : "en-GB";
  // Slot whose Book button is in flight. Every button disables meanwhile so a
  // double tap cannot send two bookings for the same slot.
  const [bookingSlotId, setBookingSlotId] = useState("");

  const bookSlot = async (slot) => {
    if (bookingSlotId) return;
    setBookingSlotId(slotKeyOf(slot));
    try {
      await onBookSlot(slot);
    } finally {
      setBookingSlotId("");
    }
  };

  const today = istTodayIso();
  const tomorrow = addDaysIso(today, 1);

  // Slots arrive sorted by start time, so one pass keeps the day order too.
  const groups = useMemo(
    () =>
      slots.reduce((acc, slot) => {
        const date = istDateOf(slot.startTime);
        const last = acc[acc.length - 1];
        if (last && last.date === date) last.slots.push(slot);
        else acc.push({ date, slots: [slot] });
        return acc;
      }, []),
    [slots]
  );

  const dayLabel = (date) => {
    const relative =
      date === today
        ? t("avs.today", "Today")
        : date === tomorrow
        ? t("avs.tomorrow", "Tomorrow")
        : "";
    const day = `${isoWeekday(date, locale)}, ${isoShortDate(date, locale)}`;
    return relative ? `${relative} · ${day}` : day;
  };

  return (
    <div className={styles.wrap}>
      <header className={styles.head}>
        <h3 className={styles.title}>
          {t("avs.heading", "Next available appointments")}
        </h3>
        {message ? <p className={styles.message}>{message}</p> : null}
        <p className={styles.hint}>
          {t(
            "avs.hint",
            "Each appointment is 20 minutes. Pick a time below, or change the date in the form."
          )}
        </p>
      </header>

      {slots.length === 0 ? (
        <p className={styles.empty}>
          {t("avs.none", "No slots available at the moment")}
        </p>
      ) : (
        groups.map(({ date, slots: daySlots }) => (
          <section key={date} className={styles.group}>
            <h4 className={styles.groupTitle}>{dayLabel(date)}</h4>
            <div className={styles.cards}>
              {daySlots.map((slot) => {
                const key = slotKeyOf(slot);
                const inFlight = Boolean(bookingSlotId);
                const isThis = bookingSlotId === key;
                return (
                  <article key={key} className={styles.card}>
                    <p className={styles.time}>
                      {slotRangeLabel(slot.startTime, slot.endTime)}
                    </p>
                    {slot.doctorName ? (
                      <p className={styles.doctor}>
                        {t("avs.with", "with {name}", {
                          name: doctorDisplayName(slot.doctorName),
                        })}
                      </p>
                    ) : null}
                    <button
                      type="button"
                      className={styles.book}
                      disabled={inFlight}
                      aria-busy={isThis || undefined}
                      onClick={() => bookSlot(slot)}
                    >
                      {isThis
                        ? t("avs.booking", "Booking...")
                        : t("avs.bookSlot", "Book this slot")}
                    </button>
                  </article>
                );
              })}
            </div>
          </section>
        ))
      )}

      <p className={styles.footNote}>
        {t("avs.istNote", "All timings are in IST · 20-minute consultation")}
      </p>
    </div>
  );
};

export default AvailableSlots;
