// customUtils/findDoctorIndex.js
//
// Search rules behind the homepage "Find the right doctor" block
// (`src/components/Demo-5/Demo5FindDoctor.js`).
//
// One query box has to answer three different questions - "which speciality do
// my symptoms belong to?", "which speciality is this word?" and "is this a
// doctor's name?" - and each answer has to land on a page that already knows how
// to preselect itself. The booking page is that page: it reads
// `?speciality=<name>` (resolved against `specialityNames`, see
// `AppointmentPage.js`) and `?doctorId=<id>`, and `#appointment-form` scrolls
// the form into view. So this module only ever produces one of those two links -
// it never invents a route the rest of the app does not already support.
//
// Reuse, not a new matcher: `specialityNamesMatch` from the public filter bar
// already folds word forms (dermatologist = dermatology), tolerates near-miss
// spellings and refuses raw substrings ("ent" must not match "patient"). The same
// rules make "periods" and "period pain" meet, so symptoms get the same
// tolerance for free. Fuse is installed in the repo but unused; the roster is a
// handful of doctors, so token matching is both enough and predictable.
//
// Speciality names are NEVER hard-coded into a link. `data/careMatch.js` carries
// the panel name we know about today, `resolveSpeciality` maps it onto whatever
// the live `specialityNames` list actually offers, and only that live value is
// put in the URL - a panel rename therefore keeps every chip and every CareMatch
// row working instead of dead-ending on an option the dropdown no longer has.
import { symptomLibrary } from "../../data/careMatch";
import {
  doctorExperienceYears,
  isDoctorAvailableOn,
  matchesSpeciality,
  specialityNamesMatch,
} from "../components/filterbar/filterDoctors";
import { doctorDisplayName } from "../utils/doctorName";
import { doctorSpecialityLabel } from "../utils/doctorSpeciality";

/** Booking form - a named doctor, or a slot with "any doctor in this speciality". */
const APPOINTMENT_PATH = "/appointment";
const BOOKING_ANCHOR = "appointment-form";

/** Symptom results page - lists the doctors who can treat the visitor. */
const FIND_DOCTOR_PATH = "/find-doctor";

/** Everything we know how to say, flattened to one symptom -> speciality list. */
export const SYMPTOM_SPECIALITY = symptomLibrary;

const normalize = (value) => String(value ?? "").trim().toLowerCase();

const asArray = (value) => {
  if (Array.isArray(value)) return value;
  if (typeof value === "string" && value.trim()) return [value];
  return [];
};

/**
 * The panel name for a speciality, matched tolerantly against the live list.
 * Returns "" when the list carries no equivalent - callers must then fall back
 * (never build a URL from the unresolved name).
 */
export const resolveSpeciality = (name, specialityNames = []) =>
  asArray(specialityNames)
    .map((entry) => String(entry ?? "").trim())
    .filter(Boolean)
    .find((entry) => specialityNamesMatch([entry], name)) || "";

/** The panel speciality a free-text symptom belongs to ("" when unknown). */
export const symptomSpeciality = (query) => {
  const match = SYMPTOM_SPECIALITY.find((row) =>
    specialityNamesMatch([row.symptom], query)
  );
  return match ? match.speciality : "";
};

/**
 * Route for one suggestion row / chip.
 *   doctor    -> /appointment?doctorId=<id>#appointment-form
 *   anything else with a resolved speciality -> /appointment?speciality=<name>#appointment-form
 *   no resolution -> /all-doctors (the listing never 404s)
 */
export const findDoctorPath = (row) => {
  if (row?.kind === "doctor" && row.doctorId) {
    return `${APPOINTMENT_PATH}?doctorId=${encodeURIComponent(
      row.doctorId
    )}#${BOOKING_ANCHOR}`;
  }
  if (row?.speciality) {
    return `${APPOINTMENT_PATH}?speciality=${encodeURIComponent(
      row.speciality
    )}#${BOOKING_ANCHOR}`;
  }
  return "/all-doctors";
};

/**
 * Route for one suggestion row / chip on the symptom-first flow (`/find-doctor`).
 *
 *   doctor     -> /appointment?doctorId=<id>#appointment-form (the visitor named
 *                 a doctor, so book that doctor directly)
 *   symptom    -> /find-doctor?q=<query> (the results page resolves the symptom
 *                 and lists the doctors who can treat it)
 *   speciality -> /find-doctor?speciality=<name>
 *   no resolution -> /all-doctors (the listing never 404s)
 *
 * `query` is the free text the visitor typed (used for the `q` param so the
 * results page can echo "results for <query>"); chips pass the symptom phrase
 * because they have no typed query.
 */
export const findDoctorResultsPath = (row, query = "") => {
  if (row?.kind === "doctor" && row.doctorId) {
    return `${APPOINTMENT_PATH}?doctorId=${encodeURIComponent(
      row.doctorId
    )}#${BOOKING_ANCHOR}`;
  }

  const term = String(query ?? "").trim() || row?.label || "";

  if (row?.kind === "symptom" && term) {
    return `${FIND_DOCTOR_PATH}?q=${encodeURIComponent(term)}`;
  }

  if (row?.speciality) {
    return `${FIND_DOCTOR_PATH}?speciality=${encodeURIComponent(row.speciality)}`;
  }

  return "/all-doctors";
};

/**
 * Everything the matcher needs, prepared once per roster change.
 *
 * `specialityNames` comes from `useGlobalData()` (panel-curated, pinned names
 * included), `doctors` from `useDoctors()` (redux-cached). Both may be empty on
 * the very first paint - the index then simply offers nothing and the component
 * falls back to the full listing.
 */
export const buildFindDoctorIndex = ({
  doctors = [],
  specialityNames = [],
} = {}) => ({
  specialities: asArray(specialityNames)
    .map((name) => String(name ?? "").trim())
    .filter(Boolean),
  doctors: (Array.isArray(doctors) ? doctors : [])
    .filter(Boolean)
    .map((doctor) => ({
      id: String(doctor._id || doctor.id || ""),
      name: doctorDisplayName(doctor.name),
      // Name + specialities in one string: "skin" finds the dermatologist even
      // when his stored name has nothing to do with it.
      haystack: normalize(
        [
          doctor.name,
          ...asArray(doctor.expertise),
          ...asArray(doctor.serviceOffered),
        ]
          .filter(Boolean)
          .join(" ")
      ),
      // Row chrome: "General Physician", the "30+ yrs exp." suffix and the
      // thumbnail - the same accessors DoctorCard and the profile page use.
      speciality: doctorSpecialityLabel(doctor),
      experienceYears: doctorExperienceYears(doctor),
      photo: String(doctor.profilePictureUrl || ""),
    }))
    .filter((doctor) => doctor.id && doctor.name),
});

const dedupe = (rows) => {
  const seen = new Set();
  return rows.filter((row) => {
    const key = `${row.kind}:${normalize(row.label)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

/**
 * How well `phrase` answers `target`, lower is better:
 *   0 exact phrase, 1 phrase starts with the text, 2 one whole word matches,
 *   3 a word starts with the text, 4 tolerant near-miss spelling ("ashima"),
 *   -1 no match.
 *
 * The tolerant step is `specialityNamesMatch`, i.e. the same word/fold/edit-distance
 * rules the filter bar uses, so one matcher cannot accept a spelling the other
 * rejects.
 */
const rankMatch = (phrase, target) => {
  const text = normalize(phrase);
  if (!text || !target) return -1;
  if (text === target) return 0;
  if (text.startsWith(target)) return 1;

  const phraseWords = text.split(/[^a-z0-9]+/).filter(Boolean);
  if (phraseWords.includes(target)) return 2;
  if (phraseWords.some((word) => word.startsWith(target))) return 3;
  if (specialityNamesMatch([text], target)) return 4;

  return -1;
};

/**
 * Best-matching values: rank first, then the curated order of the source list.
 *
 * Source order (not shortest-first) is what makes "pain" offer chest/back/knee
 * pain - the phrases a patient means - instead of whichever phrase happens to be
 * the shortest.
 */
const rankValues = (values, target) =>
  (Array.isArray(values) ? values : [])
    .map((value, position) => ({
      value,
      position,
      rank: rankMatch(value, target),
    }))
    .filter((entry) => entry.rank >= 0)
    .sort((a, b) => a.rank - b.rank || a.position - b.position)
    .map((entry) => entry.value);

/** Row caps per group, mirroring the reference dropdown (3 / 3 / 2). */
export const SUGGESTION_LIMITS = { symptoms: 3, specialities: 3, doctors: 2 };

/**
 * Grouped suggestions for the search dropdown:
 *
 *   symptoms     -> full phrases from `data/careMatch.js` ("Fever cough")
 *   specialities -> live `specialityNames` the visitor can browse
 *   doctors      -> roster matches, carrying the photo / experience the row shows
 *
 * A query shorter than two characters returns nothing on purpose: the panel would
 * otherwise flash the whole library on the first keystroke.
 */
export const matchFindDoctorGroups = (query, index, limits = SUGGESTION_LIMITS) => {
  const target = normalize(query);
  const caps = { ...SUGGESTION_LIMITS, ...(limits || {}) };
  const empty = { symptoms: [], specialities: [], doctors: [] };

  if (!index || target.length < 2) return empty;

  const symptoms = rankValues(
    symptomLibrary.map((row) => row.symptom),
    target
  )
    .slice(0, caps.symptoms)
    .map((phrase) => {
      const row = symptomLibrary.find(
        (entry) => normalize(entry.symptom) === normalize(phrase)
      );
      return {
        kind: "symptom",
        label: row.symptom,
        group: row.group,
        // Resolved against the live list so no URL ever carries a name the
        // speciality dropdown no longer offers; "" means "let the caller decide".
        speciality: resolveSpeciality(row.speciality, index.specialities),
      };
    });

  const specialities = rankValues(index.specialities, target)
    .slice(0, caps.specialities)
    .map((name) => ({ kind: "speciality", label: name, speciality: name }));

  const tokens = target.split(/\s+/).filter(Boolean);
  const doctors = index.doctors
    .map((doctor, position) => ({ doctor, position }))
    .filter(({ doctor }) =>
      tokens.every((token) => doctor.haystack.includes(token))
    )
    // A doctor whose *name* contains the text outranks one matched only through
    // a speciality tag; the roster order decides the rest.
    .sort(
      (a, b) =>
        Number(!normalize(a.doctor.name).includes(target)) -
          Number(!normalize(b.doctor.name).includes(target)) ||
        a.position - b.position
    )
    .slice(0, caps.doctors)
    .map(({ doctor }) => ({
      kind: "doctor",
      label: doctor.name,
      doctorId: doctor.id,
      speciality: doctor.speciality,
      experienceYears: doctor.experienceYears,
      photo: doctor.photo,
    }));

  const rows = dedupe([...symptoms, ...specialities, ...doctors]);

  return {
    symptoms: rows.filter((row) => row.kind === "symptom"),
    specialities: rows.filter((row) => row.kind === "speciality"),
    doctors: rows.filter((row) => row.kind === "doctor"),
  };
};

/** One flat list, in dropdown order - what keyboard navigation walks. */
export const flattenSuggestions = (groups) =>
  groups
    ? [...groups.symptoms, ...groups.specialities, ...groups.doctors]
    : [];

/**
 * The speciality a typed complaint resolves to, for filtering a listing in place.
 * `speciality` falls back to the panel name when the live list has no equivalent
 * (a bucket added before the panel gets the speciality), so the caller can still
 * match raw tags.
 */
export const resolveSymptomFilter = (query, specialityNames = []) => {
  const target = normalize(query);
  if (target.length < 2) return null;

  const phrase = rankValues(
    symptomLibrary.map((row) => row.symptom),
    target
  )[0];
  if (!phrase) return null;

  const row = symptomLibrary.find(
    (entry) => normalize(entry.symptom) === normalize(phrase)
  );

  return {
    symptom: row.symptom,
    group: row.group,
    speciality: resolveSpeciality(row.speciality, specialityNames) || row.speciality,
  };
};

/**
 * Suggestions for the dropdown, grouped in the order a patient expects:
 * symptom first ("cough"), then the speciality itself ("derma"), then doctors
 * ("ashima"). At most `limit` doctors; one symptom row is enough (a phrase cannot
 * belong to two buckets).
 */
export const matchFindDoctorQuery = (query, index, limit = 3) =>
  flattenSuggestions(
    matchFindDoctorGroups(query, index, {
      symptoms: 1,
      specialities: limit,
      doctors: limit,
    })
  );

/**
 * The single row a submit (or a chip) should navigate to, or null.
 *
 * `matchFindDoctorQuery` already returns the best order, so the first row wins.
 * A resolved symptom is preferred over a bare speciality word because the
 * symptom row carries the resolved speciality the URL needs.
 */
export const resolveFindDoctorQuery = (query, index) =>
  matchFindDoctorQuery(query, index)[0] || null;

/**
 * Active doctors who can treat a resolved speciality, for the `/find-doctor`
 * results page.
 *
 * `matchesSpeciality` folds the structured `serviceOffered` tags AND the
 * free-text `expertise`, so a doctor added today (Add Doctor writes `expertise`
 * while the services field is off) is still listed here - unlike the booking
 * page's `matchesServiceOffered`. An empty `speciality` returns every active
 * doctor, which the page uses for its "browse everyone" state.
 */
export const doctorsForSpeciality = (
  doctors,
  speciality,
  { onlyActive = true } = {}
) => {
  const list = Array.isArray(doctors) ? doctors.filter(Boolean) : [];
  const target = String(speciality ?? "").trim();

  return list
    .filter((doctor) => !onlyActive || doctor.isActive !== false)
    .filter((doctor) => (target ? matchesSpeciality(doctor, target) : true));
};

/**
 * The safe "assess and refer" bucket. When a typed complaint can't be pinned to
 * a speciality (or the pinned one has no active doctors), these are the doctors
 * a patient should still be able to see and book - a generalist can evaluate the
 * symptom and route onward, so the results page never dead-ends on an empty grid.
 */
export const FALLBACK_SPECIALITIES = ["General Physician", "Internal Medicine"];

/** Every active doctor - the last resort that keeps `/find-doctor` non-empty. */
export const allActiveDoctors = (doctors) =>
  (Array.isArray(doctors) ? doctors.filter(Boolean) : []).filter(
    (doctor) => doctor.isActive !== false
  );

/** Non-null roster, active and inactive alike - the pool the results page sorts. */
export const allDoctors = (doctors) =>
  Array.isArray(doctors) ? doctors.filter(Boolean) : [];

const addDays = (date, days) => {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
};

/**
 * Days from now (0 = today) until the doctor's next working, non-blocked day.
 * `Infinity` when no working day is found inside `horizon` (no schedule stored,
 * a fully blocked week, ...). This is the same schedule signal DoctorCard's
 * "Available Today" pill already uses - no per-doctor slot lookups here.
 */
export const daysUntilAvailable = (doctor, now = new Date(), horizon = 7) => {
  for (let offset = 0; offset <= horizon; offset += 1) {
    if (isDoctorAvailableOn(doctor, addDays(now, offset))) return offset;
  }
  return Number.POSITIVE_INFINITY;
};

/**
 * Nearest available -> last available ordering for the results grid.
 *
 * Active doctors first, each ordered by how soon they next work (today, then
 * tomorrow, ...). Doctors with no upcoming day, and every `isActive === false`
 * (profile disabled / offline) doctor, sink to the end - still listed, but after
 * everyone bookable. Ties keep the incoming (API) order, so the grid is stable.
 */
export const sortDoctorsByAvailability = (doctors, now = new Date()) => {
  const list = allDoctors(doctors);

  return list
    .map((doctor, index) => ({
      doctor,
      index,
      active: doctor.isActive !== false,
      distance: daysUntilAvailable(doctor, now),
    }))
    .sort((a, b) => {
      if (a.active !== b.active) return a.active ? -1 : 1;
      if (a.distance !== b.distance) return a.distance - b.distance;
      return a.index - b.index;
    })
    .map((entry) => entry.doctor);
};

/**
 * Doctors to show when the visitor's text can't be resolved to a working
 * speciality: everyone tagged General Physician or Internal Medicine.
 *
 * Names are resolved against the live list (`resolveSpeciality`) so a panel
 * rename still matches, with the raw fallback name kept when the list is not
 * loaded yet (first paint) - `matchesSpeciality` then matches the tag directly.
 * Returns `{ specialities, doctors }`; doctors are de-duplicated because a
 * generalist is often tagged both GP and Internal Medicine.
 */
export const fallbackDoctors = (doctors, specialityNames = [], { onlyActive = true } = {}) => {
  const specialities = [];
  FALLBACK_SPECIALITIES.forEach((name) => {
    const resolved = resolveSpeciality(name, specialityNames) || name;
    if (!specialities.includes(resolved)) specialities.push(resolved);
  });

  const seen = new Set();
  const matches = [];
  specialities.forEach((speciality) => {
    doctorsForSpeciality(doctors, speciality, { onlyActive }).forEach((doctor) => {
      const key = String(
        doctor._id || doctor.id || doctor.email || doctor.name || ""
      );
      if (key && !seen.has(key)) {
        seen.add(key);
        matches.push(doctor);
      }
    });
  });

  return { specialities, doctors: matches };
};
