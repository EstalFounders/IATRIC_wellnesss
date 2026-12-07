import { expect, test } from '@playwright/test';

const DEFAULT_IMAGE = `${process.env.NEXT_PUBLIC_SITE_URL ?? 'https://healthpath.co.in'}/Images/healthpath-social-preview.jpeg`;

test.describe('SSR social metadata', () => {
  test('public pages render one coherent preview image and preserve SEO tags', async ({ request }) => {
    // The corresponding public asset must be supplied at
    // public/Images/healthpath-social-preview.jpeg as a fetchable 1200 x 630 JPG.
    const response = await request.get('/');
    expect(response.ok()).toBeTruthy();
    const html = await response.text();

    expect(html).toContain(`<meta property="og:image" content="${DEFAULT_IMAGE}"`);
    expect(html).toContain(`<meta property="og:image:secure_url" content="${DEFAULT_IMAGE}"`);
    expect(html).toContain('<meta property="og:image:width" content="1200"');
    expect(html).toContain('<meta property="og:image:height" content="630"');
    expect(html).toContain('<meta property="og:image:type" content="image/jpeg"');
    expect(html).toContain(`<meta name="twitter:image" content="${DEFAULT_IMAGE}"`);
    expect(html).toContain('<meta name="twitter:card" content="summary_large_image"');
    expect(html).toContain('<title>');
    expect(html).toContain('<link rel="canonical"');
    expect(html).toContain('name="description"');
    expect(html).toContain('index, follow, max-image-preview:large');
    expect(html.match(/property="og:image"/g)).toHaveLength(1);
    expect(html.match(/name="twitter:image"/g)).toHaveLength(1);
  });

  test('private routes retain noindex while using the shared preview default', async ({ request }) => {
    const response = await request.get('/payment/thankyou?appointmentId=seo-test');
    expect(response.ok()).toBeTruthy();
    const html = await response.text();

    expect(html).toContain('<meta name="robots" content="noindex, follow"');
    expect(html).toContain(`<meta property="og:image" content="${DEFAULT_IMAGE}"`);
    expect(html).toContain(`<meta name="twitter:image" content="${DEFAULT_IMAGE}"`);
  });
});
