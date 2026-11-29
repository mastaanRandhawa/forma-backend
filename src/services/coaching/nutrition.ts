/**
 * Daily targets from the survey. A starting estimate, not a
 * medical diet: no calorie targets for under-18s, pregnancy or anyone who told
 * us about a difficult relationship with food.
 */
import { ageOf, type Answers, type Person } from "./profile.js";
import type { Recommendation } from "./evidence.js";

export interface Targets { calories: number; proteinGrams: number; carbGrams: number; fatGrams: number; fiberGrams: number }
export interface NutritionPlan {
  targets: Targets | null;
  /** why there are no numbers, when there are none */
  withheld: string | null;
  recommendations: Recommendation[];
}

const ACTIVITY: Record<Answers["dailyActivity"], number> = { seated: 1.2, mixed: 1.375, on_feet: 1.5, physical_job: 1.65 };

export function restingEnergy(kg: number, cm: number, age: number, sex: string | null) {
  const s = sex === "male" ? 5 : sex === "female" ? -161 : -78; // unknown: halfway
  return 10 * kg + 6.25 * cm - 5 * age + s;
}

function targetsFor(p: Person, a: Answers): { targets: Targets | null; withheld: string | null; perKg: number } {
  const age = ageOf(p.dateOfBirth);
  const none = (withheld: string) => ({ targets: null, withheld, perKg: 0 });
  if (a.eatingConcern) return none("We don't set calorie or macro numbers for you. A registered dietitian or doctor can help you find an approach that feels safe.");
  if (a.healthFlags.includes("pregnant")) return none("Energy needs change in pregnancy and after birth, so please get targets from your doctor or midwife.");
  if (age !== null && age < 18) return none("We don't set calorie targets for under-18s. Eat regular, varied meals and talk to a parent and doctor about your training.");
  const missing = [!p.weightKg && "weight", !p.heightCm && "height", age === null && "birth year"].filter(Boolean);
  if (missing.length) return none(`Add your ${missing.join(", ")} to get calorie and macro targets.`);

  const kg = p.weightKg!;
  const bmi = kg / (p.heightCm! / 100) ** 2;
  const ree = restingEnergy(kg, p.heightCm!, age!, p.biologicalSex);
  const tdee = ree * (ACTIVITY[a.dailyActivity] + 0.025 * Math.min(p.trainingFrequencyTarget ?? 3, 6));

  const cut = p.fitnessGoal === "lose_fat" && bmi >= 18.5;
  const bulk = p.fitnessGoal === "build_muscle";
  let calories = tdee;
  // deficit: 20%, never faster than 0.75% of bodyweight a week, never below resting use
  if (cut) calories = Math.max(ree, tdee - Math.min(tdee * 0.2, (kg * 0.0075 * 7700) / 7));
  if (bulk) calories = tdee * 1.1;

  // at higher bodyweights, dose protein and fat on the weight at BMI 25
  const ref = bmi > 30 ? 25 * (p.heightCm! / 100) ** 2 : kg;
  const perKg = cut ? 2.0 : 1.6;
  const proteinGrams = Math.round(ref * perKg);
  const fatGrams = Math.round(ref * 0.8);
  const carbGrams = Math.max(0, Math.round((calories - proteinGrams * 4 - fatGrams * 9) / 4));
  return {
    perKg,
    withheld: null,
    targets: { calories: Math.round(calories / 10) * 10, proteinGrams, carbGrams, fatGrams, fiberGrams: Math.round((calories / 1000) * 14) },
  };
}

export function buildNutrition(p: Person, a: Answers): NutritionPlan {
  const { targets, withheld, perKg } = targetsFor(p, a);
  const recommendations: Recommendation[] = [];
  if (targets) {
    recommendations.push({ title: "Protein", body: `${targets.proteinGrams} g a day (${perKg} g per kg), spread across meals.`, evidence: "issn2017" });
    if (p.fitnessGoal === "lose_fat") recommendations.push({ title: "Lose it slowly", body: "At most 0.5–1% of bodyweight a week.", evidence: "helms2014" });
    if (p.fitnessGoal === "build_muscle") recommendations.push({ title: "Small surplus", body: "About 10% above maintenance. Faster gain is mostly fat.", evidence: "iraki2019" });
    recommendations.push({ title: "Adjust after two weeks", body: "If your weight trend is off, change calories by 100–200 a day.", evidence: "mifflin" });
  }
  if (a.diet === "vegan") recommendations.push({ title: "Plant-based basics", body: "Mix legumes, soy and grains. Ask a doctor about B12." });
  return { targets, withheld, recommendations };
}
