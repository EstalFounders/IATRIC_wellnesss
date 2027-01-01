# Site performance: why it loads slowly and the fixes

## Addendum: restoring the trademark loader GIF (approved follow-up)

The performance pass replaced the loader GIF with an inline SVG spinner. The GIF is the
company trademark and must come back. This addendum is the implementation-ready plan.

**Facts (measured):** `public/images/loader.gif` is 488,885 bytes, **1920x1080**, a
real animated GIF (NETSCAPE2.0 loop extension present). It is rendered in
`src/components/Preloader.js` at **250x200**, so ~33x more pixels are encoded than are
displayed. That resolution mismatch — not the GIF format — is where the cost comes from.

**Decisions (confirmed with the user):**
1. Keep the GIF, **resize it to display resolution**; do not switch format.
2. **Idle-load** the GIF after first paint (`requestIdleCallback`, `setTimeout` fallback),
   so a fast visit that dismisses the loader in <250 ms may never download it.
3. While the GIF is not yet loaded, **show the existing inline SVG spinner** as a
   placeholder, then swap to the GIF the moment it has loaded.

### Steps

1. **Regenerate a small GIF.** Create `public/images/loader-small.gif` from the original
   at 480x270 (2x of the 250x200 display box, preserving aspect). Preserve the exact
   animation, loop, and transparency. Do **not** overwrite
   `public/images/loader.gif` — keep the original as the master.
   - Tools available: `img2webp`/`cwebp` are installed, but for GIF resizing use
     ImageMagick (`magick input.gif -coalesce -resize 480x270 -layers Optimize
     output.gif`) or Pillow. Neither is installed locally — install one of them or run
     the conversion in a one-off step, and commit only the resulting `loader-small.gif`.
   - Target: **under ~50 KB**. If the result is larger, lower to 360x202 or reduce
     colors (`-dither None -colors 64`).
   - Record the before/after byte size in the PR.
2. **Point `Preloader.js` at the small GIF and lazy-load it.**
   - Replace the inline `<svg>` (currently the only child of `.overlay`) with:
     - the existing SVG spinner, shown while `gifReady === false`;
     - the GIF shown once `gifReady === true` and the `show` prop is true.
   - Start the GIF fetch only when the overlay first learns it will be visible (the
     component mounts with `show` defaulting to true, so idle-time after mount):
     use `requestIdleCallback` when available, else `setTimeout(fn, 1200)`, and cancel
     the handle on unmount (same pattern as `pages/_app.js`'s appointment prefetch).
   - **Preload technique:** create `new Image()` and set its `src` in the idle callback;
     when `onload` fires set `gifReady = true`, when `onerror` fires leave the SVG
     spinner up (never show a broken image).
   - **Caching assumption:** the GIF is a static brand file served from `/images`, so the
     existing `next.config.js` header (`Cache-Control: max-age=2592000,
     stale-while-revalidate=86400`) covers it. The browser cache means the second and
     later visits have it ready on first paint; the idle-loading is what protects the
     first-ever visit. No new `preload` link is added (it would defeat the idle-load).
   - Keep the overlay markup/classes, `role="status"`, `aria-live="polite"`,
     `aria-label="Loading"` exactly as they are. The GIF is decorative: `alt=""` and
     `aria-hidden="true"`, with the accessible name coming from the overlay.
   - The `show` prop is used by 12 call sites (e.g.
     `src/components/registerDocComponent/lib/DoctorPrescriptionGenerator.js:1305`);
     keep the existing `show` contract unchanged.
3. **Update the stale comment** in `src/components/Preloader.js` (the top comment
   currently says the SVG is used "instead of" the GIF and that the GIF is 489 KB).
4. **Do not remove `loader.gif`** — other code may still reference it in CSS
   (`public/css/style.css` `.loader-inner` was already emptied, `public/demo/style.css:239`
   still references it; leave that as-is).
5. **Validation:**
   - `npx next build` compiles; `grep -c "loader-small" .next/static/**/*.html` is 0
     (it is lazy-loaded, not in the markup).
   - Load a page in Playwright with the network panel: the GIF request only starts after
     first paint, and the `loader.gif` (489 KB) is never requested.
   - Confirm the overlay shows the SVG immediately, then the GIF, then fades out.
   - Check bytes: `loader-small.gif` + `Preloader.js` change.

**Risk:** on a first visit to a slow device the trademark GIF may appear a few hundred
ms after the overlay; the SVG spinner covers that gap by decision (3). If brand requires
the GIF on screen from the very first frame, the fallback is to remove the idle deferral
in step 2 (load it with the overlay) — that is a one-line change and re-introduces one
~30-50 KB request on the critical path.

---


1. **The homepage ships multi-MB JS chunks.** In the dev build, `pages/index.js` has a
   bundle of ~108 MB of inline source text (the whole `_error` page rides with it because
   `pages/index.js` imports `pages/demo-5.js`). In production this compresses down, but
   the root cause still applies: every module reachable from `_app` / `demo-5` / `Layouts`
   / `Header1` / `Footer4` is in the initial chunk. Notable offenders:
   - `src/utils.js:1-3` imports `firebase/storage`, `lib/firebase` (`firebase/app`, `storage`,
     `messaging`) at module scope, so **all of Firebase** is pulled into every page that
     imports any helper from `utils.js` - `pages/_app.js:4`, `src/layout/Layouts.js:2`,
     `src/components/Common/commonUi.js:3`.
   - **mongoose is in the client bundle.** `pages/demo-5.js:2` imports
     `getConsultationPricing` from `src/lib/consultationPricingServer.js`, which imports
     `dbConnect` + `ConsultationFee` + `Doctor`. `pages/index.js:16` imports `pages/demo-5.js`.
     `grep` of the built chunk confirms `mongoose/dist/browser.umd.js` is being bundled into
     the browser and runtime-crashing into the Next bytecode. This is the single biggest
     client-weight contributor after Firebase.
   - `react-icons` barrel imports (`import { FaX } from "react-icons/fa"`) across 57 files
     pull in the whole family tree into the chunk that imports them.
   - `wowjs` is `require()`d in `src/utils.js:31` inside `_app`'s `useEffect` for the loader
     animation, but **no component uses `wow` classes** (grep = 0). It is dead weight.
2. **Homepage hero JPEG is 1.1 MB and used as a CSS `background-image`**
   (`public/css/style.css:1988`, `#hero-5 { background-image: url(../images/hero-5.jpg) }`).
   Because it is a CSS background, `next/image` cannot optimise it and browsers cannot
   pick the right size for the viewport. Also 10 MB `heatlhcamp.jpg`, 12 MB
   `review-author-4.jpg`, 9 MB `gynecologist.jpg` etc. under `public/images/`, 154 MB total.
   The page preloader itself is a 489 KB animated GIF (`public/images/loader.gif`),
   encoded at 1920x1080 but displayed at 250x200 — see the addendum at the top.
3. **A forced 1-second white-overlay preloader sits on every first paint.**
   `pages/_app.js:71-77` renders `<Preloader />` until a 1000 ms `setTimeout` fires, on
   top of `_app.js:184-192` putting the *whole app* in `<NoSsr>`+`<PersistGate>` for
   non-`allowSsr` pages. So time-to-content on those pages = JS download + hydration +
   **1 s**, even after the HTML has already arrived.
4. **8 of ~35 pages are client-only.** Only `/`, `/appointment`, `/doctor-info`,
   `/all-doctors`, `/contacts-2`, `/privacy-policy`, `/terms-of-service` set
   `Page.allowSsr = true`. Every other public page (about-us, all-departments,
   find-doctor, our-blog, gallery, …) ships an empty document shell that has to hydrate
   before anything appears.
5. **All CSS is one blocking bundle.** `styles/globals.css:4-19` `@import`s FontAwesome
   from `use.fontawesome.com`, plus 14 local stylesheets including
   `bootstrap.min.css` (`, `public/demo/style.css`, `style.css` 6546 lines,
   `responsive.css` 6262, `customStyle.css` 3166`. All blocking, all on every page.
6. **Missing webfonts every visit.** `public/css/customStyle.css:7-32` defines
   `@font-face` for `TT Ramillas` from `/fonts/TTRamillas-*.woff2`, but **no such file
   exists** in `public/fonts`. The browser 404s three webfonts on first load, then
   falls back to `serif` with layout shift. The e2e crawler even warns about it
   (`tests/e2e/helpers/site-crawler.ts:90`).
7. **Duplicate single-site timers/handlers and no-`useEffect` effect.** `Layouts.js:19-23`
   registers `scroll` and runs `dataImage()`/`aTagClick()` on every render. Hidden but
   real cost: a new scroll listener per render.
8. **No `compress`, no cache-control in app config.** There is no `compression` or
   explicit `Cache-Control: immutable` for `/_next/static/*` or `/images/*` anywhere in
   `next.config.js`, `server.js` or the deploy. On the VPS in front of Nginx this may
   already be done at the proxy - needs confirmation, not assumption.
9. **Appointment prefetch warms a route the user hasn't asked for** (`_app.js:98-135`),
   pulling the heaviest page's JS on idle for every visitor.

## Plan

Work top-down. Each step is independent; do them in one release or split into PRs.

### Step 1 - Keep server-only code out of the client bundle
- Move `getConsultationPricing` usage out of `pages/demo-5.js`. The page already has
  `getStaticProps`; call the function *only inside* `getStaticProps`, and make sure
  nothing else on the page file path imports it. Verify no component in the tree imports
  `src/lib/consultationPricingServer.js`, `src/lib/db.js`, `src/lib/doctorSheetSync.js`,
  `src/lib/seoServer.js`, `src/lib/invoice/*`, `src/lib/appointmentStatus.js` or
  `lib/firebaseAdmin.js`.
- Break the `pages/index.js -> pages/demo-5.js` import. Move the page body into
  `src/components/HomePage.jsx`, have both `pages/index.js` and `pages/demo-5.js` import
  it, so `index.js` no longer carries `demo-5`'s route.
- After the build, verify with `npx next build` and `npx next info`: first-load JS for `/`
  should drop sharply; `mongodb`, `mongoose`, `firebase-admin`, `dotenv` must not appear in
  `_next/static/chunks/pages/*`.

### Step 2 - Stop shipping Firebase to every page
- In `src/utils.js:1-3`, remove the top-level `firebase/storage` and `lib/firebase`
  imports. Move the helper that needs them (`getDownloadURL`, `ref`, `uploadBytes`,
  `invoice_img_path`, `prescription_img_path`) to a new `src/utils/firebaseStorage.js`,
  and `await import()` that module *inside* the one function that uploads. If only one
  page uses that function, prefer that page importing the helper directly and delete
  it from `utils.js`.
- Audit `lib/firebase.js` importers (`grep -rn "lib/firebase" src pages`). Where only
  auth/messaging is needed, split into `lib/firebaseApp.js` / `lib/firebaseMessaging.js`
  so `getMessaging` and `getToken` are not loaded on pages that don't use them.
- Remove the `wowjs` `require()` from `src/utils.js:31` and delete the `animation()`
  call from `pages/_app.js:72`; no `wow` classes exist in the codebase.
- Replace `react-icons` barrel imports with per-icon deep imports
  (`react-icons/fa/FaPhoneVolume`) in shared layout files (Header/Footer first), then run
  a code-mod if bundle size still matters. Barrel imports have tree-shake issues in
  Next 14 CommonJS-interop contexts.

### Step 3 - Remove the artificial preloader delay
- In `pages/_app.js:71-77`, keep the `<Preloader />` mount but tie it to
  `router.isReady` + `first-render` instead of a fixed 1000 ms, or reduce the timer to
  ~250 ms and let CSS fade out. On `allowSsr` pages the server already sends content, so
  remove the loader entirely there.
- The loader artwork is the trademark GIF: **do not replace it**. Keep the GIF and make
  it cheap + off the critical path — see the addendum at the top of this file. (The
  implementation already done swapped in an SVG spinner; the addendum restores the GIF
  at display resolution with an idle-time load and the SVG as the placeholder.)

### Step 4 - Make more pages server-rendered
For each of these in `pages/`: `about-us.js`, `all-departments.js`, `find-doctor.js`,
`our-blog/index.js`, `our-blog/[slug].js`, `faqs.js`, `gallery.js`, `service-1.js`, add
`Page.allowSsr = true`. Then fix any render-time `window` / `document` / `localStorage`
access the page crashes on. Pattern is already in place in `pages/index.js:36`.
- Run `npm run test:crawl` after each batch (the existing crawler already validates the
  rendered output).
- Once every public page is `allowSsr`, simplify `_app.js:184-192` to render `appTree`
  directly and keep `PersistGate` on the wraps only if store rehydration still needs it
  before first paint.

### Step 5 - Fix images and the hero specifically
- Compress / resize the top offenders in `public/images/`: `hero-5.jpg` (1.1 MB),
  `heatlhcamp.jpg` (22 MB), `review-author-4.jpg` (12 MB), `gynecologist.jpg` (9 MB),
  `orthopedics.jpg` (9 MB), `healthcamp.jpg` (9 MB), `pulmonology.jpg` (7.9 MB),
  `corporate-healthcamp.jpg` (7.5 MB), `dentistry.jpg` (4.9 MB). Target: ≤ 250 KB hero,
  ≤ 150 KB content images at 2x. Keep originals in a private folder or object storage if
  the marketing team needs them.
- Convert `public/css/style.css:1988` `#hero-5 background-image` from a CSS
  background to a `next/image` element in `src/components/Demo-5/Demo5Hero5.js` with
  `priority`, `sizes="100vw"` and explicit `width`/`height`. That way Next generates AVIF/WebP
  and a small viewport variant.
- Also do this for `#hero-4`, `#hero-12`, `#banner-2`, `#info-5..9`, `#statistic1`, and
  `#hero-5`'s `hero-5.jpg` in `public/css/style.css` where they appear *above the fold*.
  Static `public/` assets not behind `next/image` are served as-is.

### Step 6 - Fix or delete the broken TT Ramillas font
Two options; pick one and document it:
- **(A) Ship the font**: place `TTRamillas-Regular.woff2` / `-SemiBold.woff2` /
  `-Bold.woff2` in `public/fonts/`, and add `<link rel="preload" as="font" crossorigin ...>`
  for the Regular weight in `pages/_document.js:11-12` (or move the font-face to
  `next/font/local`). This is the correct fix if it is licensed for the site.
- **(B) Stop requesting it**: remove the three `@font-face` blocks and the MUI
  `fontFamily` override at `pages/_app.js:24-26` / `src/constant.js:90,315`, and update the
  ~30 `font-family: "TT Ramillas"` rules to the nearest available serif. This is the
  correct fix if the font is not licensed.
- Either way, remove the crawler's "known 404" allowance in `tests/e2e/helpers/site-crawler.ts:90`
  so a real webfont 404 is caught in future.

### Step 7 - CSS pipeline
- Move `@import "https://use.fontawesome.com/..."` (`styles/globals.css:4`) out of the CSS
  entry and self-host the handful of icons via `react-icons` or `@fortawesome/fontawesome-free`.
- Remove `@import "../public/demo/style"` if only `/demo-5` needs it; move the demo styles
  into the `/demo-5` route's CSS modules.
- Consider importing only the Bootstrap utilities actually used, or switching the
  `bootstrap.min.css` import to `bootstrap-utilities`/`bootstrap-reboot` and moving the
  custom grid rules the app relies on into `customStyle.css`. This is the biggest CSS win
  but also the riskiest; do it last, behind `npm run test:e2e`.
- Verify the CSS bundle size before/after with `npx next build` output.

### Step 8 - Layouts re-render & listeners
- In `src/layout/Layouts.js:19-23`, add `[]` dependency array; move `stickyNav` inside
  a passive `scroll` listener with `{ passive: true }`, and remove it in cleanup.
- In `src/layout/Layouts.js:54-73`, collapse the `switch` to a lazy import map so only the
  one header/footer actually used by a page is bundled. Header 1 is the default; footer 4
  is the default. Each `case` currently imports all `Header1..6` + `Footer2..5` into every
  layout-bearing route.

### Step 9 - Server / caching
- Confirm with whoever administers the VPS whether Nginx is terminating and gzipping.
  If not, implement `next.config.js` `headers()` for `/_next/static/(.*)` and
  `/images/(.*)` with `Cache-Control: public, max-age=31536000, immutable`, and set
  `compress: true` in `next.config.js` (only relevant if Next itself serves).
- Leave `minimumCacheTTL: 1 year` for `next/image` as is; it is correct.
- Keep `/appointment` prefetch, but drop it from the homepage only if the homepage LCP
  is still high after the above; measure first.

## Validation
- `npx next build` - record first-load JS per route, and confirm `mongodb` / `mongoose`
  are absent from every client chunk.
- `npx next lint` and `npx tsc --noEmit` (or `npm run lint`; `tsc` in this repo via
  `tsgo`/`tsc` is allowed).
- `npm run test:crawl` - exercises all pages against a running dev server; asserts no
  console errors, no 404 assets, and no dead internal links.
- `npm run test:e2e` for behaviour regressions on `/`, `/appointment`, `/doctor-info`.
- PageSpeed Insights + Lighthouse (mobile, throttled) on `/` before and after; report LCP,
  TBT, TTI. Record the numbers in the PR.
- On the homepage, target: first-load JS < ~250 KB gzipped, LCP < 2.5 s on mobile.

## Out of scope (for this plan)
- Migrating to the App Router or Next 15.
- Replacing the legacy CSS (Bootstrap 4 + `wow` + `owl` + `menu.css`) entirely.
- Changing SEO/marketing tag output.
- Any change to Socket.IO / meeting-room code paths.

## Open question
The biggest single decision is **the TT Ramillas font**: is it licensed for this site
(so Step 6 is option A), or is it a placeholder whose license we don't have (Step 6 option
B)? Everything else in the plan can proceed without an answer.
