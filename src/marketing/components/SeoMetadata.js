import Head from "next/head";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/router";
import { api } from "../../constant";
import {
  DEFAULT_OG_IMAGE,
  SITE_NAME,
  absoluteUrl,
  canonicalFor,
} from "../../seo/siteConfig";
import {
  departmentQueryFor,
  getServiceSeoFromQuery,
  serviceQueryFor,
  isServicePubliclyAvailable,
} from "../../seo/servicesSeo";
import { ROUTE_SEO, isPrivateRoute } from "../../seo/staticPagesSeo";

// Panel/admin screens must never be re-titled by marketing metadata.
const SKIP_PREFIXES = [
  "/superAdmin",
  "/registerDoc",
  "/marketing",
  "/meeting",
  "/payment",
  "/api",
];

const keywordsOf = (entry) =>
  String(entry?.keywords || "")
    .split(",")
    .map((word) => word.trim())
    .filter(Boolean);
/**
 * The one writer of per-page metadata.
 *
 * Rendered from pages/_app.js *outside* <NoSsr>, so the tags are in the HTML a
 * crawler receives. Resolution order:
 *   1. pageProps.seoMetadata        - a marketing-panel row (highest priority)
 *   2. the speciality/service registry - /department-single, /service-details
 *   3. ROUTE_SEO[pathname]          - every standalone page
 *   4. the site name                - safe fallback
 *
 * Titles come from exactly one of those, so a page can never ship two <title>
 * tags - which is why pages/_app.js no longer sets a sitewide title.
 */
const SeoMetadata = ({ metadata = null }) => {
  const router = useRouter();
  const pathname = router.pathname || "/";
  // router.query is undefined while a page is being prerendered, so the default
  // lives inside the memo (an inline `|| {}` would re-run it every render).
  const query = router.query;
  const [fetched, setFetched] = useState(null);

  useEffect(() => {
    // Server props win - skip the client fetch entirely when they exist.
    if (metadata || !pathname) return undefined;

    if (SKIP_PREFIXES.some((prefix) => pathname.startsWith(prefix))) {
      setFetched(null);
      return undefined;
    }

    const controller = new AbortController();

    const loadMetadata = async () => {
      try {
        const response = await fetch(
          `${api.marketingSeoMetadata}?path=${encodeURIComponent(pathname)}`,
          { cache: "no-store", signal: controller.signal }
        );
        const data = await response.json();
        setFetched(data?.found ? data.metadata : null);
      } catch (error) {
        // aborted or offline - keep the page's own tags
      }
    };

    loadMetadata();

    return () => controller.abort();
  }, [metadata, pathname]);

  const tags = useMemo(() => {
    const q = query || {};
    const isServiceRoute =
      pathname === "/department-single" || pathname === "/service-details";
    const serviceEntry = isServiceRoute ? getServiceSeoFromQuery(q) : null;
    const routeEntry = ROUTE_SEO[pathname] || null;
    const panelEntry = metadata || fetched;

    // A speciality URL that matches no topic renders "Department Not Found",
    // so it is a soft 404 and must not be indexed.
    const unknownService = isServiceRoute && !serviceEntry;
    const unavailableService = Boolean(serviceEntry) && !isServicePubliclyAvailable(serviceEntry);

    const title =
      panelEntry?.metaTitle ||
      serviceEntry?.title ||
      routeEntry?.title ||
      (unknownService || unavailableService ? "Service unavailable" : SITE_NAME);

    const description =
      panelEntry?.metaDescription ||
      serviceEntry?.description ||
      routeEntry?.description ||
      "";

    const image = panelEntry?.image
      ? /^https?:\/\//i.test(panelEntry.image)
        ? panelEntry.image
        : absoluteUrl(panelEntry.image)
      : DEFAULT_OG_IMAGE;

    // The image's real size and type, when the page knows them.
    //
    // These used to be hardcoded 1200x630 / image/jpeg for every page, which is
    // only true of the site-wide card. A page that supplies its own image (a
    // doctor's photo, for example) is rarely that shape, and telling WhatsApp it
    // is 1200x630 makes it crop the card around a region that does not exist.
    // When no size is supplied the tags are omitted instead of guessed.
    const imageWidth = Number(panelEntry?.imageWidth) || null;
    const imageHeight = Number(panelEntry?.imageHeight) || null;
    const imageType = panelEntry?.imageType || null;
    // Only the bundled default is known to be exactly 1200x630 JPEG.
    const isDefaultImage = image === DEFAULT_OG_IMAGE;

    const keywords = panelEntry?.keywords?.length
      ? panelEntry.keywords
      : keywordsOf(serviceEntry || routeEntry);

    // Canonical: one normalised URL per topic, even though a topic is reachable
    // through several spellings of the query string.
    let canonical;
    if (pathname === "/department-single" && serviceEntry) {
      canonical = `${absoluteUrl(pathname)}?${departmentQueryFor(serviceEntry)}`;
    } else if (pathname === "/service-details" && serviceEntry) {
      canonical = `${absoluteUrl(pathname)}?${serviceQueryFor(serviceEntry)}`;
    } else if (panelEntry?.canonical) {
      canonical = panelEntry.canonical;
    } else if (routeEntry?.canonicalPath) {
      canonical = absoluteUrl(routeEntry.canonicalPath);
    } else {
      canonical = canonicalFor({ pathname, asPath: router.asPath });
    }

    const noindex =
      isPrivateRoute(pathname) ||
      Boolean(routeEntry?.noindex) ||
      Boolean(panelEntry?.noindex) ||
      unknownService ||
      unavailableService;

    return {
      title,
      description,
      keywords,
      canonical,
      noindex,
      image,
      imageWidth,
      imageHeight,
      imageType,
      isDefaultImage,
      // `profile` marks a person (a doctor profile), `website` everything else.
      ogType: panelEntry?.ogType || "website",
    };
  }, [fetched, metadata, pathname, query, router.asPath]);

  const {
    title,
    description,
    keywords,
    canonical,
    noindex,
    image,
    imageWidth,
    imageHeight,
    imageType,
    isDefaultImage,
    ogType,
  } = tags;

  return (
    <Head>
      <title>{title}</title>
      {description ? <meta name="description" content={description} /> : null}
      {keywords.length ? (
        <meta name="keywords" content={keywords.join(", ")} />
      ) : null}
      <meta
        name="robots"
        content={
          noindex ? "noindex, follow" : "index, follow, max-image-preview:large"
        }
      />
      {canonical ? <link rel="canonical" href={canonical} /> : null}

      {/* Open Graph */}
      <meta property="og:site_name" content={SITE_NAME} />
      <meta property="og:locale" content="en_IN" />
      <meta property="og:type" content={ogType} />
      <meta property="og:title" content={title} />
      {description ? (
        <meta property="og:description" content={description} />
      ) : null}
      {canonical ? <meta property="og:url" content={canonical} /> : null}
      <meta property="og:image" content={image} />
      <meta property="og:image:secure_url" content={image} />
      {/* Only the bundled site card is a known 1200x630 JPEG. A page-supplied
          image states its own size/type, and an unknown one is left unsized so
          the crawler measures it instead of cropping to a wrong box. */}
      {imageWidth ? <meta property="og:image:width" content={String(imageWidth)} /> : null}
      {imageHeight ? <meta property="og:image:height" content={String(imageHeight)} /> : null}
      {imageType ? (
        <meta property="og:image:type" content={imageType} />
      ) : isDefaultImage ? (
        <meta property="og:image:type" content="image/jpeg" />
      ) : null}

      {/* Twitter */}
      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:title" content={title} />
      {description ? (
        <meta name="twitter:description" content={description} />
      ) : null}
      <meta name="twitter:image" content={image} />
      {canonical ? <meta name="twitter:url" content={canonical} /> : null}
    </Head>
  );
};

export default SeoMetadata;
