import {
  CardiologyIcon,
  CorporateHealthcareIcon,
  Dentistry,
  DermatologistIcon,
  ENTIcon,
  GeneralPhysician,
  GynaecologyIcon,
  HealthCampIcon,
  HomeCareIcon,
  LabInvestigation,
  MedicineDelivery,
  NeurologyIcon,
  NursingCareIcon,
  NutritionistDietitianIcon,
  OphthalmologyIcon,
  OrthopaedicsIcon,
  PediatricsIcon,
  PhysiotherapyIcon,
  Psychiatrist,
  PulmonologyIcon,
} from "../../../public/svgIcon/all-department-svg-icon";
import { FaDna, FaRibbon, FaXRay } from "react-icons/fa";
import { GiJoint, GiKidneys, GiScalpel, GiStomach } from "react-icons/gi";

// Key used for the per-component `ICON_BY_NAME` maps. DB names arrive with runs
// of spaces ("Neurology       (Brain & Spine)"), so they are collapsed first or
// the exact key never matches.
export const normalizeDepartmentName = (name) =>
  String(name || "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

// Fully normalised form used for keyword matching: punctuation disappears and
// "&" becomes "and" so "Dietitian & Nutritionist" / "Dietitian and Nutritionist"
// / "E.N.T" all end up as plain words.
const normalize = (name) =>
  String(name || "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

// The one department -> glyph table every surface reads: the /all-departments
// cards, the homepage speciality strip and the header / drawer "Our Doctors"
// dropdown, so a department never wears two different icons.
//
// Word boundaries are essential: a bare `includes("ent")` would also swallow
// Dentistry, Mental Health and Gastroenterology, and `includes("diet")` would
// hit "Dietician" only by accident. Rules run in order, so the specific names
// (ENT, imaging, general physician, ...) sit above the broader ones (medicine).
// Every glyph is single-colour (`currentColor`), so the brand green comes from
// CSS on each surface.
const KEYWORD_RULES = [
  // ENT before surgery ("ENT surgery") and before dentistry ("dent").
  {
    pattern:
      /\b(ent|e n t|ear|ears|nose|throat|hearing|otolaryngolog\w*|laryngology|larynx|sinus\w*)\b/,
    icon: ENTIcon,
  },
  {
    pattern:
      /\b(neurolog\w*|neurosurg\w*|neuro\w*|brain|brains|spine|spinal|nerve\w*|epilep\w*|migraine|stroke)\b/,
    icon: NeurologyIcon,
  },
  // Imaging before oncology ("radiation therapy" vs "radiology").
  {
    pattern:
      /\b(radiolog\w*|x ?ray\w*|imaging|scan\w*|sonograph\w*|ultrasound|mri|ct)\b/,
    icon: FaXRay,
  },
  {
    pattern:
      /\b(oncolog\w*|cancer\w*|tumou?r\w*|chemo\w*|radiation therapy|palliative)\b/,
    icon: FaRibbon,
  },
  {
    pattern:
      /\b(gastro\w*|stomach|digest\w*|liver|hepat\w*|colon\w*|intestin\w*|piles)\b/,
    icon: GiStomach,
  },
  // Urology and nephrology never share a list, so both may use the kidney.
  {
    pattern: /\b(urolog\w*|urinary|bladder|prostate\w*|kidney stone\w*)\b/,
    icon: GiKidneys,
  },
  {
    pattern: /\b(nephrolog\w*|kidney\w*|renal|dialysis)\b/,
    icon: GiKidneys,
  },
  {
    pattern:
      /\b(endocrinolog\w*|endocrin\w*|thyroid|hormon\w*|diabet\w*|metabolic)\b/,
    icon: FaDna,
  },
  {
    pattern: /\b(rheumatolog\w*|rheumat\w*|arthrit\w*|lupus|autoimmune|joint pain)\b/,
    icon: GiJoint,
  },
  {
    pattern: /\b(ortho\w*|bone\w*|fracture\w*|sports injury|joint replacement)\b/,
    icon: OrthopaedicsIcon,
  },
  {
    pattern: /\b(surg\w*|operation\w*|laparoscop\w*|hernia|appendix)\b/,
    icon: GiScalpel,
  },
  {
    pattern: /\b(cardiolog\w*|cardio\w*|cardiac|heart)\b/,
    icon: CardiologyIcon,
  },
  {
    pattern: /\b(pulmonolog\w*|lung\w*|respirat\w*|asthma|copd|chest)\b/,
    icon: PulmonologyIcon,
  },
  {
    pattern: /\b(gynae\w*|gyneco\w*|obstetric\w*|pregnan\w*|maternity|fertility)\b/,
    icon: GynaecologyIcon,
  },
  {
    pattern: /\b(ophthalmolog\w*|eye\w*|vision|optic\w*|cataract\w*)\b/,
    icon: OphthalmologyIcon,
  },
  {
    pattern: /\b(dermatolog\w*|dermat\w*|skin|cosmetolog\w*|hair|nail\w*)\b/,
    icon: DermatologistIcon,
  },
  {
    pattern:
      /\b(psychiatr\w*|psych\w*|mental\w*|depress\w*|anxiety|counsel\w*|addiction)\b/,
    icon: Psychiatrist,
  },
  {
    pattern:
      /\b(pa?ediatric\w*|pa?ediatrics|child\w*|kids?|neonat\w*|newborn)\b/,
    icon: PediatricsIcon,
  },
  {
    pattern: /\b(dentist\w*|dentistry|dental|tooth|teeth|orthodont\w*)\b/,
    icon: Dentistry,
  },
  {
    pattern: /\b(physiotherap\w*|physio\w*|rehab\w*|chiropract\w*)\b/,
    icon: PhysiotherapyIcon,
  },
  {
    pattern: /\b(dietitian|dietician|nutritionist|nutritional|nutrition|dietetics|diet)\b/,
    icon: NutritionistDietitianIcon,
  },
  {
    pattern: /\b(patholog\w*|laborator\w*|lab|diagnostic\w*|blood test\w*|biopsy)\b/,
    icon: LabInvestigation,
  },
  // General Physician / Internal Medicine before the "medicine" rule below.
  {
    pattern:
      /\b(general physician|physician|internal medicine|general medicine|family medicine|primary care|general practitioner)\b/,
    icon: GeneralPhysician,
  },
  {
    pattern: /\b(medicine\w*|pharmac\w*|pill\w*|tablet\w*|drug\w*|delivery)\b/,
    icon: MedicineDelivery,
  },
  {
    pattern: /\b(nurs\w*|attendant\w*|care ?taker\w*|gda)\b/,
    icon: NursingCareIcon,
  },
  {
    pattern: /\b(home ?care|home ?visit\w*|home nursing)\b/,
    icon: HomeCareIcon,
  },
  {
    pattern: /\b(corporate|occupational|workplace|employee\w*|ohc)\b/,
    icon: CorporateHealthcareIcon,
  },
  {
    pattern: /\b(health ?camp\w*|camp\w*|communit\w*|outreach|awareness)\b/,
    icon: HealthCampIcon,
  },
];

// Returns the matching icon component, or `null` when the name is not a known
// department (the caller then keeps its own default icon).
export const resolveDepartmentIcon = (name) => {
  const key = normalize(name);
  if (!key) return null;
  const rule = KEYWORD_RULES.find(({ pattern }) => pattern.test(key));
  return rule ? rule.icon : null;
};
