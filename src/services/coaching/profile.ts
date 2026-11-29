/**
 * The onboarding survey beyond what User already stores (goal, experience,
 * schedule, body basics). The health questions are our own short screen in the
 * spirit of the PAR-Q+; they are not that form and do not replace it.
 */
import { z } from "zod";

export const HEALTH_FLAGS = [
  "heart_or_bp",
  "chest_pain",
  "dizziness",
  "chronic_condition",
  "supervised_only",
  "pregnant",
] as const;
export type HealthFlag = (typeof HEALTH_FLAGS)[number];

export const ALLERGIES = ["dairy", "egg", "nuts", "gluten", "soy", "fish", "shellfish"] as const;
export type Allergy = (typeof ALLERGIES)[number];

export const answersSchema = z.object({
  healthFlags: z.array(z.enum(HEALTH_FLAGS)).default([]),
  trainingAge: z.enum(["none", "under_6m", "6_to_24m", "over_2y"]).optional(),
  dailyActivity: z.enum(["seated", "mixed", "on_feet", "physical_job"]).default("mixed"),
  sleep: z.enum(["under_6", "6_to_7", "7_to_8", "over_8"]).optional(),
  stress: z.enum(["low", "moderate", "high"]).optional(),
  cardio: z.enum(["walk", "run", "cycle", "row", "none"]).default("walk"),
  hasPullUpBar: z.boolean().default(false),
  preferredDays: z.array(z.number().int().min(0).max(6)).max(7).default([]),
  diet: z.enum(["omnivore", "vegetarian", "vegan", "pescatarian"]).default("omnivore"),
  allergies: z.array(z.enum(ALLERGIES)).default([]),
  mealsPerDay: z.number().int().min(2).max(5).default(3),
  eatingConcern: z.boolean().default(false),
  obstacle: z.enum(["time", "motivation", "knowledge", "pain", "consistency"]).optional(),
  motivation: z.string().trim().max(300).optional(),
  foodNotes: z.string().trim().max(300).optional(),
  dislikes: z.string().trim().max(300).optional(),
  /** the user may keep their answers out of the AI coach's prompt */
  shareWithCoach: z.boolean().default(true),
});
export type Answers = z.infer<typeof answersSchema>;

export interface Person {
  fitnessGoal: string | null;
  experienceLevel: string | null;
  trainingLocation: string | null;
  trainingFrequencyTarget: number | null;
  sessionLengthTargetMin: number | null;
  biologicalSex: string | null;
  dateOfBirth: Date | null;
  heightCm: number | null;
  weightKg: number | null;
}

export const ageOf = (dob: Date | null, now = new Date()) =>
  dob ? Math.floor((now.getTime() - dob.getTime()) / (365.25 * 86_400_000)) : null;

/** Any of these means "see a clinician first", and the plan stays gentle. */
export const needsClearance = (a: Answers) => a.healthFlags.length > 0;

const words = (s: string) => s.replace(/_/g, " ");

/** A compact description for the coach. No name, email or birth date. */
export function profileSummary(p: Person, a: Answers, injuries: { tag: string; note: string | null }[]) {
  const age = ageOf(p.dateOfBirth);
  const entries: Record<string, unknown> = {
    goal: p.fitnessGoal && words(p.fitnessGoal),
    experience: p.experienceLevel,
    trainingHistory: a.trainingAge && words(a.trainingAge),
    daysPerWeek: p.trainingFrequencyTarget,
    sessionMinutes: p.sessionLengthTargetMin,
    trainsAt: p.trainingLocation,
    age,
    sex: p.biologicalSex && words(p.biologicalSex),
    heightCm: p.heightCm,
    weightKg: p.weightKg,
    healthFlags: a.healthFlags.map(words),
    injuries: injuries.map((i) => (i.note ? `${i.tag} (${i.note})` : i.tag)),
    dailyActivity: words(a.dailyActivity),
    sleepHours: a.sleep && words(a.sleep),
    stress: a.stress,
    preferredCardio: a.cardio,
    dislikes: a.dislikes,
    diet: a.diet,
    allergies: a.allergies,
    foodNotes: a.foodNotes,
    mealsPerDay: a.mealsPerDay,
    eatingConcern: a.eatingConcern || undefined,
    biggestObstacle: a.obstacle,
    why: a.motivation,
  };
  return Object.fromEntries(
    Object.entries(entries).filter(([, v]) => v !== null && v !== undefined && v !== "" && !(Array.isArray(v) && !v.length)),
  );
}
