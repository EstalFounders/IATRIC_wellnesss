import { expect, test } from '@playwright/test';
import {
  formatDoctorAvailability,
  formatDoctorTimeWindow,
} from '../src/customUtils/weeklyAvailability';
import {
  countSlotsByStatus,
  groupBlocksByPeriod,
  groupSlotsIntoBlocks,
  SLOT_STATUS,
  slotRangeLabel,
} from '../src/components/Timetable/lib/weekSchedule';
import {
  doctorNetAmount,
  formatConsultationTypePrices,
  formatDoctorNetConsultationPrices,
  toConsultationTypeEntries,
} from '../src/utils/consultationFee';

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

test.describe('timetable slot expiration', () => {
  test('hides expired unbooked slots while retaining booked and future slots', () => {
    const now = Date.parse('2026-12-02T10:40:00.000Z');
    const slots = [
      {
        startTime: '2026-12-02T10:00:00.000Z',
        endTime: '2026-12-02T10:20:00.000Z',
      },
      {
        startTime: '2026-12-02T10:20:00.000Z',
        endTime: '2026-12-02T10:40:00.000Z',
        isBooked: true,
      },
      {
        startTime: '2026-12-02T10:40:00.000Z',
        endTime: '2026-12-02T11:00:00.000Z',
      },
    ];

    const blocks = groupSlotsIntoBlocks(slots, now);
    const displayedBlocks = groupBlocksByPeriod(
      blocks.filter((block) => block.status !== SLOT_STATUS.PAST),
    ).flatMap(({ blocks: periodBlocks }) => periodBlocks);

    expect(blocks.map(({ status }) => status)).toEqual([
      SLOT_STATUS.PAST,
      SLOT_STATUS.BOOKED,
      SLOT_STATUS.AVAILABLE,
    ]);
    expect(displayedBlocks).toHaveLength(2);
    expect(displayedBlocks.map(({ status }) => status)).toEqual([
      SLOT_STATUS.BOOKED,
      SLOT_STATUS.AVAILABLE,
    ]);
    expect(countSlotsByStatus(slots, now)).toEqual({
      available: 1,
      booked: 1,
      past: 1,
    });
  });
});

test('formats On request consultation entries without changing their zero fee', () => {
  const entries = toConsultationTypeEntries([
    { name: 'Audio', price: 0, onRequest: true },
    { name: 'Video', price: 0 },
    { name: 'Clinic', price: 500 },
  ]);

  expect(entries[0]).toMatchObject({ name: 'Audio', price: 0, onRequest: true });
  expect(formatConsultationTypePrices(entries)).toBe(
    'Audio - On request · Video ₹0 · Clinic ₹500',
  );
});

test('formats doctor-panel prices as the net share of each consultation', () => {
  expect(formatDoctorNetConsultationPrices([{ name: 'Audio', price: 500 }], 70)).toBe(
    'Audio ₹350',
  );
  expect(formatDoctorNetConsultationPrices([{ name: 'Audio', price: 500 }], 0)).toBe(
    'Audio ₹500',
  );
  expect(formatDoctorNetConsultationPrices([{ name: 'Audio', price: 500 }])).toBe(
    'Audio ₹500',
  );
});

test('doctor net prices keep onRequest entries and hide unpriced ones', () => {
  const result = formatDoctorNetConsultationPrices(
    [
      { name: 'Audio', price: 500, onRequest: true },
      { name: 'Video', price: 700 },
      { name: 'Clinic', price: null },
    ],
    70,
  );

  expect(result).toBe('Audio - On request · Video ₹490');
  expect(formatDoctorNetConsultationPrices([{ name: 'Clinic', price: null }], 70)).toBe(
    '',
  );
});

test('doctor net amount rounds to the nearest rupee and falls back to gross', () => {
  expect(doctorNetAmount(199, 70)).toBe(139);
  expect(doctorNetAmount(500, 70)).toBe(350);
  expect(doctorNetAmount(500, 0)).toBe(500);
  expect(doctorNetAmount(500, undefined)).toBe(500);
  expect(doctorNetAmount(500, Number.NaN)).toBe(500);
  expect(doctorNetAmount(null, 70)).toBeNull();
  expect(doctorNetAmount('nope', 70)).toBeNull();
});