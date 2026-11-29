/**
 * The published work behind the planner's numbers. Each rule in plan.ts and
 * nutrition.ts names one of these ids, and the app lists them to the user.
 * Where we only read a summary of a source, `note` says so.
 */
export const EVIDENCE = {
  acsm2026: {
    title: "Resistance Training Prescription for Muscle Function, Hypertrophy, and Physical Performance in Healthy Adults: An Overview of Reviews",
    source: "American College of Sports Medicine position stand, 2026",
    url: "https://acsm.org/resistance-training-guidelines-update-2026/",
    used: "Each muscle at least twice a week; about 10 weekly sets per muscle for size; about 80% of 1RM for 2–3 sets for strength; training to failure not required.",
    note: "Figures taken from ACSM's published summary, not the full paper.",
  },
  who2020: {
    title: "World Health Organization 2020 guidelines on physical activity and sedentary behaviour",
    source: "Bull et al., British Journal of Sports Medicine 54:1451",
    url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC7719906/",
    used: "150–300 minutes a week of moderate cardio (or 75–150 vigorous), plus muscle strengthening.",
  },
  singer2024: {
    title: "Inter-set rest interval duration and muscle hypertrophy: a Bayesian meta-analysis",
    source: "Singer et al., Frontiers in Sports and Active Living, 2024",
    url: "https://www.frontiersin.org/articles/10.3389/fspor.2024.1429789/full",
    used: "Rest longer than 60 seconds; little extra benefit for size beyond about 90 seconds.",
  },
  issn2017: {
    title: "International Society of Sports Nutrition Position Stand: protein and exercise",
    source: "Jäger et al., JISSN 14:20, 2017",
    url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC5477153/",
    used: "1.4–2.0 g protein per kg a day, spread across meals of about 0.25 g per kg (or 20–40 g).",
  },
  mifflin: {
    title: "Validation of several established equations for resting metabolic rate in obese and nonobese people",
    source: "Mifflin–St Jeor equation validation study, 2003",
    url: "https://pubmed.ncbi.nlm.nih.gov/12963943/",
    used: "Estimate of resting energy use. Activity multipliers on top are a common convention, so treat calories as a starting estimate.",
  },
  helms2014: {
    title: "Evidence-based recommendations for natural bodybuilding contest preparation: nutrition and supplementation",
    source: "Helms et al., JISSN 11:20, 2014",
    url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC4033492/",
    used: "Lose about 0.5–1% of bodyweight a week to keep muscle.",
  },
  iraki2019: {
    title: "Nutrition Recommendations for Bodybuilders in the Off-Season: A Narrative Review",
    source: "Iraki et al., Sports 7:154, 2019",
    url: "https://pubmed.ncbi.nlm.nih.gov/31247944/",
    used: "A 10–20% energy surplus for muscle gain; fat 0.5–1.5 g per kg a day.",
  },
} as const;

export type EvidenceId = keyof typeof EVIDENCE;

export interface Recommendation {
  title: string;
  body: string;
  /** which source backs it; absent means general coaching practice */
  evidence?: EvidenceId;
}
