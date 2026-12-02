import { expect, test } from '@playwright/test';
import {
  formatDoctorAvailability,
  formatDoctorTimeWindow,
} from '../src/customUtils/weeklyAvailability';
import { slotRangeLabel } from '../src/components/Timetable/lib/weekSchedule';

test.describe('doctor availability clock formatting', () => {
  test('renders explicit and legacy hours as IST wall-clock values', () => {
    const explicit = {
      weeklyAvailability: [
        { day: 'Monday', ranges: [{ startTime: '16:00', endTime: '21:00' }] },
      ],
    };
    const legacy = {
      workDays: 'Monday',
      slotStartTime: '1970-01-01T16:00:00.000Z',
      slotEndTime: '1970-01-01T21:00:00.000Z',
    };
    const result = {
      explicit: formatDoctorTimeWindow(explicit),
      legacy: formatDoctorTimeWindow(legacy),
      summary: formatDoctorAvailability(legacy),
      slot: slotRangeLabel(
        '2026-12-02T10:30:00.000Z',
        '2026-12-02T10:50:00.000Z',
      ),
    };

    expect(result.explicit).toBe('4:00 PM – 9:00 PM');
    expect(result.legacy).toBe('4:00 PM – 9:00 PM');
    expect(result.summary).toBe('Mon 4:00 PM-9:00 PM');
    expect(result.slot).toBe('4:00–4:20 PM');
  });

  test('does not depend on the process timezone', () => {
    const originalTimezone = process.env.TZ;
    const doctor = {
      workDays: 'Monday',
      slotStartTime: '1970-01-01T16:00:00.000Z',
      slotEndTime: '1970-01-01T21:00:00.000Z',
    };

    try {
      process.env.TZ = 'UTC';
      const utcLabel = formatDoctorTimeWindow(doctor);
      process.env.TZ = 'America/Los_Angeles';
      expect(formatDoctorTimeWindow(doctor)).toBe(utcLabel);
      expect(utcLabel).toBe('4:00 PM – 9:00 PM');
    } finally {
      if (originalTimezone === undefined) delete process.env.TZ;
      else process.env.TZ = originalTimezone;
    }
  });
});
