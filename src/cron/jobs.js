/**
 * Cron job registry.
 *
 * `scheduler.js` reads this list when the custom server boots (server.js) and
 * schedules every enabled job with node-cron. To add a job, append an entry
 * here - no other file needs to change (just add its env flag to .env).
 *
 * Fields
 *  - name      : identifier used in the `[CRON]` logs and the boot summary.
 *  - envFlag   : .env boolean that turns the job on/off. The job runs only when
 *                the value is exactly "true" (same convention as
 *                LOG_MONITOR_ENABLED); false / missing keeps it off.
 *  - schedule  : node-cron expression (server timezone unless `timezone` set).
 *  - path      : internal API route POSTed when the job fires.
 *  - timeoutMs : optional request timeout, for jobs that take minutes.
 *  - timezone  : optional IANA timezone, e.g. "Asia/Kolkata".
 *  - headers   : optional extra request headers (CRON_SECRET, when set, is added
 *                to every job by scheduler.js).
 */
module.exports = [
  {
    name: "slotGeneration",
    envFlag: "CRON_SLOT_GENERATION_ENABLED",
    schedule: "0 0 * * *", // every day at midnight
    // Pinned so "midnight" is 00:00 IST and not 05:30 IST: the VPS clock is
    // UTC and node-cron reads the process clock when `timezone` is absent -
    // that is exactly what silently moved the reminder job out of the day.
    timezone: "Asia/Kolkata",
    path: "/api/lib/runCronJob",
    // The run walks every doctor day by day and takes minutes.
    timeoutMs: 15 * 60 * 1000,
  },
  {
    name: "consultationReminders",
    envFlag: "CRON_CONSULTATION_REMINDERS_ENABLED",
    // Every 10 minutes, ALL day, in IST. The previous "0,20,40 9-23 * * *" had
    // no `timezone`, so it ran on the UTC clock = 14:30-05:00 IST: every
    // consultation starting before ~15:00 IST never got a reminder (the one
    // delivered reminder was stamped 12:40:01Z, a :40 tick on the UTC clock).
    // The route looks 25 minutes ahead, so an appointment is seen 2-3 times.
    schedule: "*/10 * * * *",
    timezone: "Asia/Kolkata",
    path: "/api/lib/sendConsultationReminder",
    // Up to two sends with 3 attempts each per appointment: a stuck Fast2SMS
    // call must not overlap the next tick.
    timeoutMs: 2 * 60 * 1000,
  },
  {
    name: "doctorSheetSync",
    envFlag: "CRON_DOCTOR_SHEET_SYNC_ENABLED",
    schedule: "0 0 * * *", // every day at midnight
    // Append-only: adds doctors and nursing staff missing from the existing
    // "Doctor Details" sheet (never edits or deletes a row).
    // See src/lib/doctorSheetSync.js
    path: "/api/helperApi?action=syncDoctorSheet",
    timeoutMs: 2 * 60 * 1000,
  },
  {
    name: "invoiceGeneration",
    envFlag: "CRON_INVOICE_GENERATION_ENABLED",
    schedule: "0 0 * * *", // every day at midnight
    // Bills every completed appointment / lab test that has no invoice yet
    // (one invoice per mobile number), stores it, then WhatsApps the patient
    // invoice page. Idempotent - `invoiceId` is stamped on each billed service.
    // See src/lib/invoice/billing.js
    path: "/api/helperApi?action=generateInvoices",
    timeoutMs: 10 * 60 * 1000,
  },
];
