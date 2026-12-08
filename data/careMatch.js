// careMatch.js
//
// Data behind the homepage "Find the right doctor" block (`Demo5FindDoctor`) and
// its CareMatch dialog.
//
// Two things live here and nothing else:
//   - `careMatchGroups` - symptom buckets the dialog lists, one per panel
//     speciality. `speciality` is the NAME the panel uses today; it is never
//     printed straight and never used as a route value. The component resolves it
//     against `useGlobalData().specialityNames` first, so renaming "Dermatologist"
//     to "Dermatology" in the admin panel keeps every row working instead of
//     dead-ending on an option the booking dropdown no longer offers.
//   - `popularSearches` - the chips under the search bar. Same rule: `symptom` is
//     the English phrase the matcher understands (see
//     `src/customUtils/findDoctorIndex.js`), `key` only picks the translated
//     label (`findDoctor.chip.<key>`), so the Hindi UI shows Hindi chips while the
//     matching stays language independent.
//   - `symptomLibrary` - the same buckets flattened to one row per symptom. The
//     autosuggest list ("Symptoms" group) reads this, so a new phrase is added in
//     exactly one place and every surface picks it up.
//
// Plain data on purpose: no React, no imports, so it can be unit-checked and
// reused by any future surface (footer links, sitemap entries, etc.).

/**
 * Symptom buckets, in the order the CareMatch dialog lists them.
 *
 * `symptoms` are lowercase phrases a patient would actually type. The matcher is
 * word based and tolerant (`specialityNamesMatch`), so "periods", "period pain"
 * and "irregular period" all land on the same bucket.
 */
export const careMatchGroups = [
  {
    key: "general",
    speciality: "General Physician",
    symptoms: [
      "fever",
      "cold",
      "cough",
      "sore throat",
      "flu",
      "body ache",
      "viral infection",
      "weakness",
      "headache",
      "body pain",
      "tiredness",
      "fatigue",
      "sneezing",
      "runny nose",
      "chills",
      "dizziness",
      "dengue",
      "malaria",
      "typhoid",
      "allergy",
      "routine health checkup",
    ],
  },
  {
    key: "skin",
    speciality: "Dermatologist",
    symptoms: [
      "skin rash",
      "acne",
      "pimples",
      "itching",
      "hair fall",
      "eczema",
      "fungal infection",
      "dandruff",
      "dark spots",
      "pigmentation",
      "psoriasis",
      "skin allergy",
      "hair loss",
      "dry skin",
      "nail infection",
      "warts",
      "ringworm",
      "white patches on skin",
      "scar treatment",
      "open pores",
    ],
  },
  {
    key: "women",
    speciality: "Gynaecology & Obstetrics",
    symptoms: [
      "period pain",
      "irregular periods",
      "pregnancy care",
      "white discharge",
      "pcos",
      "vaginal infection",
      "heavy bleeding",
      "missed period",
      "period delay",
      "infertility",
      "pregnancy consultation",
      "post delivery care",
      "itching in private parts",
      "breast lump",
      "menopause",
      "pcod",
    ],
  },
  {
    key: "child",
    speciality: "Pediatrics",
    symptoms: [
      "child fever",
      "child not eating",
      "baby vaccination",
      "crying baby",
      "child cough",
      "child cold",
      "child loose motion",
      "child vomiting",
      "child weight low",
      "child rash",
      "newborn care",
      "child growth problem",
      "vaccination schedule",
    ],
  },
  {
    key: "stomach",
    speciality: "Internal Medicine",
    symptoms: [
      "stomach pain",
      "acidity",
      "gas",
      "constipation",
      "diarrhoea",
      "indigestion",
      "vomiting",
      "loose motion",
      "gastric problem",
      "bloating",
      "piles",
      "fatty liver",
      "jaundice",
      "ulcer",
      "food poisoning",
      "diabetes",
      "high sugar",
      "thyroid problem",
      "uric acid",
      "vitamin deficiency",
      "anaemia",
      "urinary infection",
      "kidney stone",
    ],
  },
  {
    key: "heart",
    speciality: "Cardiology",
    symptoms: [
      "chest pain",
      "high blood pressure",
      "palpitations",
      "cholesterol",
      "heart problem",
      "heart attack",
      "low blood pressure",
      "chest tightness",
      "irregular heartbeat",
      "breathlessness on walking",
      "swelling in legs",
      "high bp",
      "heart checkup",
    ],
  },
  {
    key: "mind",
    speciality: "Psychiatrist",
    symptoms: [
      "anxiety",
      "depression",
      "stress",
      "sleep problem",
      "panic attack",
      "mood swings",
      "insomnia",
      "overthinking",
      "anger issues",
      "addiction",
      "alcohol addiction",
      "memory problem",
      "ocd",
      "bipolar",
      "exam stress",
      "loneliness",
    ],
  },
  {
    key: "bones",
    speciality: "Orthopaedics",
    symptoms: [
      "joint pain",
      "back pain",
      "knee pain",
      "neck pain",
      "sprain",
      "fracture",
      "shoulder pain",
      "ankle pain",
      "heel pain",
      "sciatica",
      "slip disc",
      "arthritis",
      "muscle pain",
      "leg pain",
      "hand pain",
      "wrist pain",
      "hip pain",
      "ligament injury",
      "swelling in joints",
    ],
  },
  {
    key: "eyes",
    speciality: "Ophthalmology",
    symptoms: [
      "eye pain",
      "red eyes",
      "blurred vision",
      "watering eyes",
      "eye infection",
      "eye allergy",
      "double vision",
      "eye itching",
      "cataract",
      "glasses power",
      "eye checkup",
      "swelling in eyes",
    ],
  },
  {
    key: "breathing",
    speciality: "Pulmonology",
    symptoms: [
      "breathing problem",
      "asthma",
      "wheezing",
      "bronchitis",
      "shortness of breath",
      "chronic cough",
      "pneumonia",
      "chest congestion",
      "snoring",
      "sleep apnea",
      "copd",
      "dust allergy",
      "tuberculosis",
    ],
  },
  {
    key: "dental",
    speciality: "Dentistry",
    symptoms: [
      "tooth pain",
      "bleeding gums",
      "cavity",
      "sensitive teeth",
      "toothache",
      "tooth decay",
      "wisdom tooth pain",
      "broken tooth",
      "yellow teeth",
      "bad breath",
      "gum swelling",
      "denture",
      "root canal",
      "mouth ulcer",
    ],
  },
  {
    key: "physio",
    speciality: "Physiotherapy",
    symptoms: [
      "sports injury",
      "frozen shoulder",
      "muscle stiffness",
      "posture problem",
      "neck stiffness",
      "joint stiffness",
      "plantar fasciitis",
      "post surgery physiotherapy",
      "paralysis physiotherapy",
      "physiotherapy for knee pain",
      "physiotherapy for back pain",
    ],
  },
  {
    key: "nutrition",
    speciality: "Nutritionist",
    symptoms: [
      "weight loss",
      "weight gain",
      "obesity",
      "diet plan",
      "diabetes diet",
      "thyroid diet",
      "nutrition for pregnancy",
      "child nutrition",
      "healthy diet plan",
      "pcod diet",
      "muscle building diet",
      "cholesterol diet",
    ],
  },
];

/**
 * Every symptom above as one flat row, in bucket order.
 *
 * The autosuggest "Symptoms" group and the tolerant resolver both read this, so
 * adding a phrase to a bucket is enough for it to appear in the dropdown.
 */
export const symptomLibrary = careMatchGroups.flatMap((group) =>
  group.symptoms.map((symptom) => ({
    symptom,
    speciality: group.speciality,
    group: group.key,
  }))
);

/**
 * "Popular searches" chips. Keep this list short (5-6): it sits under the search
 * bar on phones and has to stay on one or two lines.
 */
export const popularSearches = [
  { key: "fever", symptom: "fever" },
  { key: "cough", symptom: "cough" },
  { key: "skinRash", symptom: "skin rash" },
  { key: "periodPain", symptom: "period pain" },
  { key: "backPain", symptom: "back pain" },
];
