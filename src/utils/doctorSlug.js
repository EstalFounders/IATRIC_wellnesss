// utils/doctorSlug.js
//
// The public URL of a doctor profile: `/doctor/<name-slug>-<id>`.
//
// The id is the Mongo `_id` and is what the page actually looks the doctor up
// by; the name prefix is there for humans and for search engines, so a shared
// link says who it opens. Keeping the id last has three consequences the rest of
// the app relies on:
//
//   1. Two doctors whose names slug to the same value never collide - the ids
//      differ.
//   2. A doctor can be renamed and every old link still resolves: the page sees
//      that the prefix no longer matches the canonical slug and redirects.
//   3. The id can be recovered from any slug with `doctorIdFromSlug`, without a
//      database lookup.
//
// Zero dependencies on purpose: this is imported by public pages, the sitemap,
// the cards and the structured-data component, none of which should pull in the
// mongoose models or the doctor panel bundle.
import { doctorDisplayName } from "./doctorName";

/** Upper bound for the readable part, before the `-<id>` suffix. */
const MAX_NAME_SLUG = 60;

/**
 * Lower-cased, accent-free, hyphen-separated form of the doctor's name.
 * "Dr. Ashima Narula" -> "dr-ashima-narula".
 *
 * `normalize("NFKD")` + stripping the combining marks turns "José" into "jose"
 * and "Müller" into "muller" instead of dropping the letter, so the URL stays
 * readable and stays ASCII (a raw non-ASCII path segment would be percent-encoded
 * by every browser and social crawler).
 */
/**
 * @param {string|null|undefined} name
 * @returns {string}
 */
const nameToSlug = (name) => {
  const normalized = doctorDisplayName(name)
    .normalize("NFKD")
    // Strip the combining diacritical marks left behind by NFKD.
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    // Keep letters and digits (any script), turn everything else into a gap.
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "");

  if (!normalized) return "";

  // Cut on a word boundary where possible, so the slug does not end mid-word.
  if (normalized.length <= MAX_NAME_SLUG) return normalized;

  const clipped = normalized.slice(0, MAX_NAME_SLUG);
  const lastGap = clipped.lastIndexOf("-");

  return lastGap > 0 ? clipped.slice(0, lastGap) : clipped;
};

/**
 * The full path segment for a doctor: `<name-slug>-<id>`.
 *
 * A doctor with no usable name falls back to `doctor-<id>` - the id is required,
 * so this never returns an empty string for a real record.
 *
 * @param {string|null|undefined} name stored doctor name (title included), may be empty
 * @param {unknown} id the Mongo `_id`
 * @returns {string} e.g. "dr-ashima-narula-6af355504da06e518e5723ad"
 */
export const doctorSlug = (name, id) => {
  const safeId = String(id ?? "").trim();
  const slugName = nameToSlug(name);

  if (!safeId) return slugName || "doctor";
  return slugName ? `${slugName}-${safeId}` : `doctor-${safeId}`;
};

/**
 * The id at the end of a profile slug, or `null` when there is none.
 *
 * A Mongo ObjectId is 24 hex characters, so the last 24 characters are taken
 * when the slug ends in one; anything else is not a slug we produced and is
 * rejected here rather than sent to a query.
 *
 * @param {string} slug the `[slug]` path parameter
 * @returns {string|null}
 */
export const doctorIdFromSlug = (slug) => {
  const value = String(slug ?? "").trim();
  const match = value.match(/([0-9a-f]{24})$/i);
  return match ? match[1].toLowerCase() : null;
};

/**
 * The canonical slug for a doctor document - used by the profile page, the
 * cards, the sitemap and the JSON-LD so all four always agree.
 *
 * @param {{ name?: string, _id?: unknown }|null|undefined} doctor
 * @returns {string}
 */
export const expectedSlug = (doctor) =>
  doctorSlug(doctor?.name, doctor?._id);
