import { expect, test } from '@playwright/test';

test.describe('protected doctor banking API', () => {
  test('rejects unauthenticated reads', async ({ request }) => {
    const response = await request.get('/api/doctorBankDetails?doctorId=507f1f77bcf86cd799439011');
    expect(response.status()).toBe(401);
    expect(await response.json()).toMatchObject({ success: false });
  });

  test('never exposes banking fields through the public doctor list', async ({ request }) => {
    const response = await request.get('/api/addDoctor');
    expect(response.ok()).toBeTruthy();
    const doctors = await response.json();
    expect(Array.isArray(doctors)).toBeTruthy();
    for (const doctor of doctors) {
      expect(doctor).not.toHaveProperty('panNumber');
      expect(doctor).not.toHaveProperty('bankDetails');
      expect(doctor).not.toHaveProperty('panCardUrl');
    }
  });
});
