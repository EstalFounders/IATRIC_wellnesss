// providerRole.js
// Answers one question for the Service Provider Onboarding Agreement: what is
// this provider's professional role on the platform?
//
// The Doctor schema has no role/position column and the Add Doctor wizard does
// not ask for one - `expertise` ("Speciality" in the wizard) is the only place
// the role is written down. Deriving it keeps the agreement, the Schedule 1
// role checkboxes and the signature block in agreement with the stored record,
// and means onboarding a nurse/nutritionist needs no new form field.
//
// The four roles are the ones the agreement itself names in §1 and Schedule 1.
export const PROVIDER_ROLES = {
  DOCTOR: "Doctor",
  NURSE: "Nurse",
  NUTRITIONIST: "Nutritionist / Dietitian",
  ALLIED: "Allied Healthcare Professional",
};

// First match wins, so the nurse/nutritionist patterns sit above the doctor one
// ("Nursing" must not fall through to the doctor default).
const ROLE_PATTERNS = [
  {
    role: PROVIDER_ROLES.NURSE,
    pattern: /nurs|gnm|bsc\s*nursing|anm\b|midwi/i,
  },
  {
    role: PROVIDER_ROLES.NUTRITIONIST,
    pattern: /diet|dietet|nutrition|nutri\b/i,
  },
  {
    role: PROVIDER_ROLES.ALLIED,
    pattern:
      /physio|physiotherap|psycholog|counsel|therap|yoga|pharmac|occupational|speech|audiolog|optom|social work|physician assistant|lab techn|radiograph|denturist|prosthe/i,
  },
  {
    role: PROVIDER_ROLES.DOCTOR,
    pattern:
      /doctor|physician|surgeon|mbbs|\bmd\b|\bms\b|\bdnb\b|bds|mds|bhms|bams|bums|bsms|dentist|consultant|specialist|gynaec|gynec|paediatr|pediatr|dermat|cardio|ortho|neuro|psychiatr|general medicine|ent\b/i,
  },
];

/** Everything that can carry the role, in priority order. */
const roleSources = (provider) =>
  [
    provider?.expertise,
    provider?.serviceOffered,
    Array.isArray(provider?.educationTraining)
      ? provider.educationTraining.join(" ")
      : provider?.educationTraining,
    provider?.jobTitle,
  ]
    .filter(Boolean)
    .map((value) => String(value));

/**
 * `{ role, categories }`.
 *
 * `role`    - the display label used by the agreement and its signature block.
 * `categories` - which Schedule 1 role boxes to tick. The platform registers
 *             `doctorType` (Company | Individual) providers, so a provider that
 *             matches nothing is treated as a Doctor: that is the default
 *             population of the roster, and an empty checkbox row would print an
 *             unsigned-looking document.
 */
export function deriveProviderRole(provider) {
  const sources = roleSources(provider);

  for (const source of sources) {
    for (const { role, pattern } of ROLE_PATTERNS) {
      if (pattern.test(source)) {
        const categories = { doctor: false, nurse: false, nutritionist: false, allied: false };
        if (role === PROVIDER_ROLES.NURSE) categories.nurse = true;
        else if (role === PROVIDER_ROLES.NUTRITIONIST) categories.nutritionist = true;
        else if (role === PROVIDER_ROLES.ALLIED) categories.allied = true;
        else categories.doctor = true;
        return { role, categories };
      }
    }
  }

  return {
    role: PROVIDER_ROLES.DOCTOR,
    categories: { doctor: true, nurse: false, nutritionist: false, allied: false },
  };
}

export default deriveProviderRole;
