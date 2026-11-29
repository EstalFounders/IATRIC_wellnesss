import { dbConnect } from "../../../src/lib/db";
import Appointment from "../../../src/models/appointmentSchema";
import Slot from "../../../src/models/slots";
import { appointment_status } from "../../../src/constant";
import Doctor from "../../../src/models/doctorModel";
import { sendWhatsAppWithRetry } from "./communication";
import {
  WHATSAPP_REMINDER_TEMPLATE_DOCTOR,
  WHATSAPP_REMINDER_TEMPLATE_PATIENT,
} from "../utils/constants";
import { formatPhoneNumber } from "../utils/commonmethod";
import { getConfirmMessageBody } from "../utils/whatsappMessageBodies";
import { doctorDisplayName } from "../../../src/utils/doctorName";

// How far ahead the job looks for consultations. The cron entry runs every 10
// minutes (src/cron/jobs.js, timezone Asia/Kolkata), so a 25 minute window means
// every appointment is seen 2-3 times - one slow or skipped tick can no longer
// lose a reminder, which the old 20-minute window + 20-minute cadence could.
const LOOKAHEAD_MINUTES = 25;

// Simple in-process overlap guard: the handler is fired by the scheduler every
// 10 minutes and the route itself has no timeout of its own.
let isRunning = false;

// Never log a full phone number in the job output.
const maskNumber = (value) => {
  const digits = String(value ?? "").replace(/\D/g, "");
  return digits.length >= 4 ? `******${digits.slice(-4)}` : "******";
};

export default async function handler(req, res) {
  const dryRun = String(req.query?.dryRun ?? "") === "1";

  // The schedule is every 10 minutes; a run still waiting on Fast2SMS must not
  // be joined by the next tick. Dropping a tick is safe - the appointment stays
  // eligible for the next one (reminders are stamped per recipient).
  if (isRunning && !dryRun) {
    console.log("[reminder] previous run still in flight - skipping this tick");
    return res
      .status(200)
      .json({ success: true, message: "Reminder run already in progress." });
  }

  isRunning = true;
  try {
    await dbConnect();

    // `?dryRun=1` runs the same query and reports what would be sent without
    // calling WhatsApp; `?at=<ISO>` re-evaluates another window (dry run only)
    // so the schedule/query can be verified against real appointments safely.
    const requestedAt = dryRun && req.query?.at ? new Date(req.query.at) : null;
    const now =
      requestedAt && !Number.isNaN(requestedAt.getTime())
        ? requestedAt
        : new Date();
    const lookahead = new Date(now.getTime() + LOOKAHEAD_MINUTES * 60 * 1000);

    // 1. Get appointments starting inside the lookahead window.
    //    Match both OPEN (booking created, payment pending) and CONFIRMED
    //    (payment verified) statuses so paid appointments also get reminders.
    //    `reminderSentAt: null` (matches "missing" too) drops fully reminded
    //    appointments; the $or keeps a half-sent one (e.g. only the doctor leg
    //    failed) eligible for the next tick instead of re-sending to the patient.
    const upcomingAppointments = await Appointment.find({
      appointmentTime: { $gte: now, $lte: lookahead },
      reminderSentAt: null,
      status: {
        $in: [
          new RegExp(appointment_status.open, "i"), // 'i' flag for case-insensitive
          new RegExp(appointment_status.confirmed, "i"),
        ],
      },
      $or: [{ patientReminderSentAt: null }, { doctorReminderSentAt: null }],
    });

    const summary = {
      checked: upcomingAppointments.length,
      patientReminders: 0,
      doctorReminders: 0,
      failed: 0,
      skipped: 0,
    };
    const wouldSend = [];

    for (const appointment of upcomingAppointments) {
      const [slot, doctor] = await Promise.all([
        Slot.findById(appointment.slotId),
        Doctor.findById(appointment.doctorId),
      ]);

      if (!slot || !doctor) {
        summary.skipped += 1;
        console.warn(
          "[reminder] skipped, slot or doctor missing for appointment",
          String(appointment._id),
        );
        continue;
      }

      // The reminder template has BOTH `appointment_date` and `appointment_time`.
      // They must always be filled: Fast2SMS renders an empty variable as "*",
      // which is why the doctor used to receive "Date: *". getConfirmMessageBody
      // normalises the value (and falls back to "-" instead of "Invalid Date");
      // `appointment.appointmentTime` covers legacy slots without `startTime`.
      const reminderSchedule = getConfirmMessageBody(
        slot.startTime || appointment.appointmentTime,
        doctor?.name,
        appointment.name,
      );
      const appointmentDate = reminderSchedule.appointment_date;
      const appointmentTime = reminderSchedule.appointment_time;

      const doctorName = doctorDisplayName(doctor?.name);
      const patientNumber = formatPhoneNumber(
        String(appointment.patientMobNo ?? ""),
      );
      const doctorNumber = doctor.mobileNumber
        ? formatPhoneNumber(String(doctor.mobileNumber))
        : null;

      // Stamped independently, so a failing doctor number cannot re-send the
      // patient's reminder on every tick (the old code did exactly that).
      const needsPatient = !appointment.patientReminderSentAt;
      const needsDoctor = !appointment.doctorReminderSentAt;

      if (dryRun) {
        wouldSend.push({
          appointmentId: String(appointment._id),
          appointmentAt: appointment.appointmentTime.toISOString(),
          appointment_date: appointmentDate,
          appointment_time: appointmentTime,
          patient: maskNumber(patientNumber),
          doctor: maskNumber(doctorNumber),
          patientReminder: needsPatient ? "pending" : "already sent",
          doctorReminder: needsDoctor ? "pending" : "already sent",
        });
        continue;
      }

      let patientSent = !needsPatient;
      let doctorSent = !needsDoctor;
      let failed = false;

      if (needsPatient) {
        if (!patientNumber) {
          console.error(
            "[reminder] patient number unusable for appointment",
            String(appointment._id),
          );
          failed = true;
        } else {
          const patientSend = await sendWhatsAppWithRetry(
            patientNumber,
            {
              doctor_name: doctorName,
              patient_name: appointment.name,
              appointment_date: appointmentDate,
              appointment_time: appointmentTime,
              meeting_url: appointment.patientMeetingUrl,
            },
            WHATSAPP_REMINDER_TEMPLATE_PATIENT,
            {
              label: "Patient consultation reminder",
              appointmentId: String(appointment._id),
            },
          );
          if (patientSend.sent) {
            patientSent = true;
            summary.patientReminders += 1;
            // Targeted update: a legacy document with now-optional fields must
            // never block the stamp (same reason paymentService uses updateOne).
            await Appointment.updateOne(
              { _id: appointment._id },
              { $set: { patientReminderSentAt: new Date() } },
            );
          } else {
            console.error(
              "[reminder] patient reminder failed for appointment",
              String(appointment._id),
            );
            failed = true;
          }
        }
      }

      if (needsDoctor) {
        if (!doctorNumber) {
          console.error(
            "[reminder] doctor mobile missing for appointment",
            String(appointment._id),
          );
          failed = true;
        } else {
          const doctorSend = await sendWhatsAppWithRetry(
            doctorNumber,
            {
              doctor_name: doctorName,
              patient_name: appointment.name,
              appointment_date: appointmentDate,
              appointment_time: appointmentTime,
              meeting_url: appointment.doctorMeetingUrl,
            },
            WHATSAPP_REMINDER_TEMPLATE_DOCTOR,
            {
              label: "Doctor consultation reminder",
              appointmentId: String(appointment._id),
            },
          );
          if (doctorSend.sent) {
            doctorSent = true;
            summary.doctorReminders += 1;
            await Appointment.updateOne(
              { _id: appointment._id },
              { $set: { doctorReminderSentAt: new Date() } },
            );
          } else {
            console.error(
              "[reminder] doctor reminder failed for appointment",
              String(appointment._id),
            );
            failed = true;
          }
        }
      }

      if (failed) {
        summary.failed += 1;
      }

      // `reminderSentAt` stays the "nothing left to send" marker the rest of the
      // app reads (super-admin lists, reporting); it is written last.
      if (patientSent && doctorSent) {
        await Appointment.updateOne(
          { _id: appointment._id },
          { $set: { reminderSentAt: new Date() } },
        );
      }
    }

    console.log("[reminder] run summary", summary);
    if (dryRun) {
      console.log("[reminder] dry run - nothing was sent", wouldSend.length);
    }

    return res.status(200).json({
      success: true,
      message: dryRun ? "Dry run: nothing was sent." : "Reminders processed.",
      ...summary,
      ...(dryRun ? { wouldSend } : {}),
    });
  } catch (err) {
    console.error("Reminder Error:", err);
    return res.status(500).json({ success: false, message: "Server error" });
  } finally {
    isRunning = false;
  }
}

