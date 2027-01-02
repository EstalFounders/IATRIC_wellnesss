import mongoose from "mongoose";

import Doctor1Details from "../../src/components/Doctor-1/Doctor1Details";
import Layouts from "../../src/layout/Layouts";
import { dbConnect } from "../../src/lib/db";
import Doctor from "../../src/models/doctorModel";
import { SITE_NAME, absoluteUrl } from "../../src/seo/siteConfig";
import { doctorSpecialityLabel } from "../../src/utils/doctorSpeciality";
import { doctorDisplayName } from "../../src/utils/doctorName";
import { expectedSlug, doctorIdFromSlug } from "../../src/utils/doctorSlug";
import { toHttpsUrl } from "../../src/utils/mediaUrl";
import { isPreviewableImageUrl } from "../../src/customUtils/imageUpload";

const Doctor1 = ({ doctorData = null }) => {
  return (
    <Layouts>
      <Doctor1Details initialDoctor={doctorData} />
    </Layouts>
  );
};

// Fields the public profile renders. Anything not listed here must never reach
// the browser - the signature, the stamp and the internal flags stay server side.
const PUBLIC_FIELDS =
  "name expertise serviceOffered doctorRegistrationNo language workDays " +
  "weeklyAvailability overview workExperience totalyearofexperience " +
  "consultationType location educationTraining profilePictureUrl " +
  "previewImageUrl diplomasCertificatesUrls isActive";

/** Meta description from the profile itself; never an empty tag. */
const buildDescription = (doctor) => {
  const overview = String(doctor?.overview || "").replace(/\s+/g, " ").trim();
  if (overview) {
    return overview.length > 158 ? `${overview.slice(0, 155).trimEnd()}...` : overview;
  }

  const speciality = doctorSpecialityLabel(doctor);
  const years = Number(doctor?.totalyearofexperience) || 0;
  const parts = [doctorDisplayName(doctor?.name) || "A HealthPath doctor"];

  if (speciality) parts.push(`specialises in ${speciality}`);
  if (years > 0) parts.push(`${years}+ years of experience`);

  return `${parts.join(" ")}. Check languages, consultation fees and available slots, then book an online or in-clinic appointment with HealthPath.`;
};

/** One stored URL, when a social crawler can actually fetch it as an image. */
const usableImageUrl = (value) => {
  const stored = String(value || "").trim();

  // A PDF (or another document) cannot be drawn by an image crawler, and a
  // blob:/data: URL is local to one browser. Both mean "no usable image".
  if (!stored || /^(blob|data):/i.test(stored)) return null;
  if (!isPreviewableImageUrl(stored)) return null;

  return toHttpsUrl(stored) || null;
};

/**
 * The image a shared link shows.
 *
 * Order: the purpose-made social card (`previewImageUrl`, set in the doctor's
 * edit form) -> the profile photo -> null, which makes SeoMetadata fall back to
 * the site-wide DEFAULT_OG_IMAGE.
 */
const previewImageFor = (doctor) =>
  usableImageUrl(doctor?.previewImageUrl) ||
  usableImageUrl(doctor?.profilePictureUrl);

/**
 * A public doctor profile at /doctor/<name-slug>-<id>.
 *
 * The id in the URL is the only source of truth. Before this route existed the
 * page lived at /doctor-info and read the doctor out of Redux, so the URL carried
 * nothing and a cold visit (a shared link, a new tab, a refresh) found no doctor,
 * answered 404, and Next surfaced that failed client transition to the user as
 * "Failed to load static props".
 */
export async function getServerSideProps({ params }) {
  const slug = String(params?.slug || "");
  const doctorId = doctorIdFromSlug(slug);

  // Not one of our slugs (no trailing ObjectId): a plain 404.
  if (!doctorId || !mongoose.Types.ObjectId.isValid(doctorId)) {
    return { notFound: true };
  }

  let doctorData = null;

  try {
    await dbConnect();
    doctorData = await Doctor.findOne({ _id: doctorId, isActive: { $ne: false } })
      .select(PUBLIC_FIELDS)
      .lean();
  } catch (error) {
    // Fail closed with a 404, never a 500: a database blip must not look like a
    // server crash to the visitor or to a crawler.
    console.error("doctor/[slug] SSR:", error?.message || error);
    return { notFound: true };
  }

  if (!doctorData) return { notFound: true };

  const canonicalSlug = expectedSlug(doctorData);

  // The name in the URL is out of date (the doctor was renamed, or the link was
  // hand-edited). Send the visitor to the canonical URL for this exact profile.
  if (canonicalSlug && slug !== canonicalSlug) {
    return { redirect: { destination: `/doctor/${canonicalSlug}`, permanent: true } };
  }

  const doctorName = doctorDisplayName(doctorData.name) || "Doctor";
  const speciality = doctorSpecialityLabel(doctorData);
  const image = previewImageFor(doctorData);

  return {
    props: {
      doctorData: JSON.parse(JSON.stringify(doctorData)),
      // Written server-side so og:title / og:image / og:type are in the HTML the
      // social crawler receives - SeoMetadata reads pageProps.seoMetadata first.
      seoMetadata: {
        metaTitle: speciality
          ? `${doctorName} - ${speciality} | ${SITE_NAME}`
          : `${doctorName} | ${SITE_NAME}`,
        metaDescription: buildDescription(doctorData),
        canonical: `${absoluteUrl("/doctor")}/${canonicalSlug}`,
        // A doctor profile is a person, so the preview should read as a profile
        // card. Without an image SeoMetadata falls back to the site-wide one.
        ogType: "profile",
        ...(image ? { image } : {}),
      },
    },
  };
}

Doctor1.allowSsr = true;

export default Doctor1;
