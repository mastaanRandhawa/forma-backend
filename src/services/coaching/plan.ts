/**
 * Builds a week of training from the survey. Pure and deterministic: no AI, so
 * every set and rep can be explained. Exercises are listed by name in order of
 * preference; the caller picks the first one the library and equipment allow.
 */
import { needsClearance, type Answers, type Person } from "./profile.js";
import type { Recommendation } from "./evidence.js";

export type Pattern =
  | "squat" | "hinge" | "lunge" | "h_press" | "v_press" | "h_pull" | "v_pull"
  | "quad_iso" | "ham_iso" | "glute" | "calf" | "side_delt" | "rear_delt" | "biceps" | "triceps"
  | "core_brace" | "core_move" | "power";

type Kit = "barbell" | "dumbbell" | "cable" | "machine" | "kettlebell" | "bands" | "bodyweight" | "pullup_bar";
interface Option { name: string; kit: Kit; /** body areas this one is a poor choice for */ avoid?: string[] }
const o = (name: string, kit: Kit, ...avoid: string[]): Option => ({ name, kit, avoid });

/** Best first. Injury filtering is conservative and not medical advice. */
export const OPTIONS: Record<Pattern, Option[]> = {
  squat: [o("Barbell Back Squat", "barbell", "lower back", "knee", "hip"), o("Back Squat", "barbell", "lower back", "knee", "hip"), o("Leg Press", "machine", "hip"), o("Goblet Squat", "dumbbell", "knee"), o("Dumbbell Goblet Squat", "kettlebell", "knee"), o("Bodyweight Squat", "bodyweight", "knee")],
  hinge: [o("Romanian Deadlift", "barbell", "lower back"), o("Dumbbell Romanian Deadlift", "dumbbell", "lower back"), o("Barbell Hip Thrust", "barbell"), o("Kettlebell Swing", "kettlebell", "lower back"), o("Glute Bridge", "bodyweight")],
  lunge: [o("Bulgarian Split Squat", "dumbbell", "knee", "hip", "ankle"), o("Dumbbell Lunge", "dumbbell", "knee", "hip", "ankle"), o("Reverse Lunge", "dumbbell", "knee", "ankle"), o("Split Squat", "bodyweight", "knee", "ankle"), o("Glute Bridge", "bodyweight")],
  h_press: [o("Barbell Bench Press", "barbell", "shoulder", "wrist"), o("Dumbbell Bench Press", "dumbbell"), o("Machine Chest Press", "machine"), o("Push-Up", "bodyweight", "wrist", "shoulder"), o("Incline Push-Up", "bodyweight", "wrist")],
  v_press: [o("Overhead Press", "barbell", "shoulder", "lower back", "neck"), o("Dumbbell Shoulder Press", "dumbbell", "shoulder", "neck"), o("Machine Shoulder Press", "machine", "shoulder"), o("Incline Dumbbell Press", "dumbbell"), o("Incline Push-Up", "bodyweight", "wrist")],
  h_pull: [o("Seated Cable Row", "cable"), o("Dumbbell Row", "dumbbell"), o("Inverted Row", "barbell", "elbow"), o("Band Pull Apart", "bands")],
  v_pull: [o("Lat Pulldown", "cable"), o("Pull-up", "pullup_bar", "shoulder", "elbow"), o("Chin-Ups", "pullup_bar", "shoulder", "elbow"), o("Band Pull Apart", "bands"), o("Dumbbell Row", "dumbbell")],
  quad_iso: [o("Leg Extension", "machine", "knee"), o("Split Squat", "bodyweight", "knee", "ankle")],
  ham_iso: [o("Seated Leg Curl", "machine"), o("Lying Leg Curl", "machine"), o("Glute Bridge", "bodyweight")],
  glute: [o("Barbell Hip Thrust", "barbell"), o("Glute Bridge", "bodyweight")],
  calf: [o("Standing Calf Raise", "machine", "ankle"), o("Calf Raises - With Bands", "bands", "ankle")],
  side_delt: [o("Lateral Raise", "dumbbell", "shoulder"), o("Lateral Raise - With Bands", "bands", "shoulder")],
  rear_delt: [o("Face Pull", "cable"), o("Reverse Flyes", "dumbbell"), o("Band Pull Apart", "bands")],
  biceps: [o("Barbell Curl", "barbell", "elbow", "wrist"), o("Cable Curl", "cable", "elbow"), o("Dumbbell Curl", "dumbbell", "elbow")],
  triceps: [o("Triceps Pushdown", "cable", "elbow"), o("Bench Dips", "bodyweight", "elbow", "shoulder", "wrist")],
  core_brace: [o("Plank", "bodyweight", "shoulder"), o("Dead Bug", "bodyweight"), o("Side Plank", "bodyweight", "shoulder")],
  core_move: [o("Dead Bug", "bodyweight"), o("Cable Crunch", "cable", "lower back", "neck"), o("Hanging Leg Raise", "pullup_bar", "shoulder", "lower back")],
  power: [o("Kettlebell Swing", "kettlebell", "lower back"), o("Bodyweight Squat", "bodyweight", "knee")],
};

export const MUSCLES: Record<Pattern, string[]> = {
  squat: ["quads", "glutes"], hinge: ["hamstrings", "glutes"], lunge: ["quads", "glutes"], h_press: ["chest"], v_press: ["shoulders"],
  h_pull: ["back"], v_pull: ["back"], quad_iso: ["quads"], ham_iso: ["hamstrings"], glute: ["glutes"], calf: ["calves"],
  side_delt: ["shoulders"], rear_delt: ["shoulders"], biceps: ["biceps"], triceps: ["triceps"], core_brace: ["core"], core_move: ["core"], power: ["glutes"],
};

const TIMED: Pattern[] = ["core_brace"];

interface DayShape { label: string; patterns: Pattern[] }
// order matters: the first two are the day's main lifts, the tail is cut first when time is short
const FULL_A: DayShape = { label: "Full body A", patterns: ["squat", "h_press", "h_pull", "hinge", "core_brace", "side_delt", "biceps"] };
const FULL_B: DayShape = { label: "Full body B", patterns: ["hinge", "h_press", "v_pull", "lunge", "v_press", "core_move", "triceps", "calf"] };
const FULL_C: DayShape = { label: "Full body C", patterns: ["lunge", "h_press", "h_pull", "glute", "v_pull", "rear_delt", "core_brace"] };
const UPPER_A: DayShape = { label: "Upper A", patterns: ["h_press", "h_pull", "v_press", "v_pull", "side_delt", "triceps", "biceps"] };
const LOWER_A: DayShape = { label: "Lower A", patterns: ["squat", "hinge", "lunge", "calf", "core_brace", "ham_iso"] };
const UPPER_B: DayShape = { label: "Upper B", patterns: ["v_pull", "v_press", "h_pull", "h_press", "rear_delt", "biceps", "triceps"] };
const LOWER_B: DayShape = { label: "Lower B", patterns: ["hinge", "squat", "glute", "quad_iso", "core_move", "calf"] };
const PUSH: DayShape = { label: "Push", patterns: ["h_press", "v_press", "side_delt", "triceps", "h_press", "core_brace"] };
const PULL: DayShape = { label: "Pull", patterns: ["h_pull", "v_pull", "rear_delt", "biceps", "h_pull", "core_move"] };
const LEGS: DayShape = { label: "Legs", patterns: ["squat", "hinge", "lunge", "ham_iso", "calf", "core_brace"] };

export function splitFor(days: number, beginner: boolean): { name: string; days: DayShape[] } {
  if (days <= 1) return { name: "Full body", days: [FULL_A] };
  if (days === 2) return { name: "Full body", days: [FULL_A, FULL_B] };
  if (days === 3) return { name: "Full body", days: [FULL_A, FULL_B, FULL_C] };
  // new lifters get at most four lifting days; the rest of the week is cardio
  if (days === 4 || beginner) return { name: "Upper / lower", days: [UPPER_A, LOWER_A, UPPER_B, LOWER_B] };
  if (days === 5) return { name: "Upper / lower + full body", days: [UPPER_A, LOWER_A, UPPER_B, LOWER_B, FULL_C] };
  return { name: "Push / pull / legs", days: [PUSH, PULL, LEGS, { ...PUSH, label: "Push 2" }, { ...PULL, label: "Pull 2" }, { ...LEGS, label: "Legs 2" }] };
}

interface Dose { sets: number; reps: [number, number]; rest: number }
interface Scheme { main: Dose; extra: Dose; effort: string }

export function schemeFor(goal: string, experience: string, gentle: boolean): Scheme {
  if (gentle) return { main: { sets: 2, reps: [10, 12], rest: 120 }, extra: { sets: 2, reps: [12, 15], rest: 90 }, effort: "Keep it easy: stop with 3–4 reps left in you." };
  const beginner = experience === "beginner";
  const mainSets = beginner ? 3 : experience === "advanced" ? 4 : 3;
  const effort = beginner ? "Stop with 2–3 reps left in you; learn the movement first." : "Stop 1–3 reps short of failure.";
  switch (goal) {
    case "get_stronger":
      return { effort, main: { sets: mainSets, reps: beginner ? [5, 8] : [3, 5], rest: 180 }, extra: { sets: 3, reps: [6, 10], rest: 120 } };
    case "build_muscle":
      return { effort, main: { sets: mainSets, reps: [6, 10], rest: 120 }, extra: { sets: beginner ? 2 : 3, reps: [10, 15], rest: 90 } };
    case "athletic_performance":
      return { effort, main: { sets: mainSets, reps: [4, 6], rest: 150 }, extra: { sets: 3, reps: [8, 10], rest: 90 } };
    case "lose_fat":
      return { effort, main: { sets: mainSets, reps: [6, 10], rest: 120 }, extra: { sets: 2, reps: [10, 15], rest: 90 } };
    default:
      return { effort, main: { sets: mainSets, reps: [8, 12], rest: 120 }, extra: { sets: 2, reps: [10, 15], rest: 90 } };
  }
}

export interface PlannedExercise {
  pattern: Pattern;
  /** candidate names, best first */
  names: string[];
  sets: number;
  repsMin: number | null;
  repsMax: number | null;
  durationSec: number | null;
  restSec: number;
  note: string;
}
export interface PlannedDay { label: string; weekday: number; muscles: string[]; minutes: number; exercises: PlannedExercise[] }
export interface WeekPlan {
  splitName: string;
  gentle: boolean;
  days: PlannedDay[];
  weeklySets: Record<string, number>;
  cardio: { activity: string; sessions: number; minutes: number; weekdays: number[] };
}

export interface PlanInput {
  person: Person;
  answers: Answers;
  injuries: string[];
  equipment: string[];
}

function kitFor(input: PlanInput): Set<string> {
  const { person, equipment, answers } = input;
  const all: Kit[] = ["barbell", "dumbbell", "cable", "machine", "kettlebell", "bands", "bodyweight", "pullup_bar"];
  if (person.trainingLocation === "gym" && !equipment.length) return new Set(all);
  const kit = new Set<string>([...equipment, "bodyweight"]);
  if (answers.hasPullUpBar || person.trainingLocation === "gym") kit.add("pullup_bar");
  return kit;
}

/** Spread N training days over the week, using the user's preferred days first. */
export function pickWeekdays(count: number, preferred: number[]): number[] {
  const fallback: Record<number, number[]> = { 1: [1], 2: [1, 4], 3: [1, 3, 5], 4: [1, 2, 4, 5], 5: [1, 2, 3, 5, 6], 6: [1, 2, 3, 4, 5, 6] };
  const chosen = [...new Set(preferred)];
  for (const d of [...(fallback[count] ?? []), 0, 1, 2, 3, 4, 5, 6]) {
    if (chosen.length >= count) break;
    if (!chosen.includes(d)) chosen.push(d);
  }
  // Monday-first so the split reads in order
  return chosen.slice(0, count).sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
}

const WORK_SECONDS = 45;
const WARMUP_MINUTES = 8;
const minutesFor = (e: PlannedExercise) => (e.sets * (WORK_SECONDS + e.restSec)) / 60;

export function buildWeek(input: PlanInput): WeekPlan {
  const { person, answers } = input;
  const gentle = needsClearance(answers);
  const experience = person.experienceLevel ?? "beginner";
  const goal = person.fitnessGoal ?? "general_fitness";
  const days = Math.max(1, Math.min(6, person.trainingFrequencyTarget ?? 3));
  const minutes = person.sessionLengthTargetMin ?? 45;
  const split = splitFor(days, experience === "beginner" || gentle);
  const scheme = schemeFor(goal, experience, gentle);
  const kit = kitFor(input);
  const hurt = new Set(input.injuries.map((i) => i.toLowerCase()));
  const weekdays = pickWeekdays(split.days.length, answers.preferredDays);

  const planned = split.days.map((shape, di): PlannedDay => {
    const patterns: Pattern[] = goal === "athletic_performance" && !gentle ? ["power", ...shape.patterns] : shape.patterns;
    const exercises: PlannedExercise[] = [];
    const used = new Set<string>();
    let spent = WARMUP_MINUTES;
    for (const pattern of patterns) {
      const names = OPTIONS[pattern]
        .filter((c) => kit.has(c.kit) && !c.avoid?.some((area) => hurt.has(area)) && !used.has(c.name))
        .map((c) => c.name);
      if (!names.length) continue;
      const main = exercises.length < 2;
      const dose = main ? scheme.main : scheme.extra;
      const timed = TIMED.includes(pattern) && names[0] !== "Dead Bug";
      const ex: PlannedExercise = {
        pattern,
        names,
        sets: dose.sets,
        repsMin: timed ? null : pattern === "power" ? 8 : dose.reps[0],
        repsMax: timed ? null : pattern === "power" ? 10 : dose.reps[1],
        durationSec: timed ? (experience === "beginner" || gentle ? 20 : 40) : null,
        restSec: dose.rest,
        note: pattern === "power" ? "Move fast and crisp; stop before the speed drops." : scheme.effort,
      };
      // always keep three exercises; after that, only what fits the session
      if (exercises.length >= 3 && spent + minutesFor(ex) > minutes) continue;
      spent += minutesFor(ex);
      used.add(names[0]!);
      exercises.push(ex);
    }
    return {
      label: shape.label,
      weekday: weekdays[di]!,
      muscles: [...new Set(exercises.flatMap((e) => MUSCLES[e.pattern]))],
      minutes: Math.round(spent),
      exercises,
    };
  });

  const weeklySets: Record<string, number> = {};
  for (const d of planned) for (const e of d.exercises) for (const m of MUSCLES[e.pattern]) weeklySets[m] = (weeklySets[m] ?? 0) + e.sets;

  const activity = answers.cardio === "none" ? "walk" : answers.cardio;
  const free = [6, 0, 3, 2, 4, 5, 1].filter((d) => !weekdays.includes(d));
  const sessions = Math.min(Math.max(free.length, 1), goal === "get_stronger" || goal === "build_muscle" ? 2 : 3);
  return {
    splitName: split.name,
    gentle,
    days: planned,
    weeklySets,
    cardio: { activity: gentle ? "walk" : activity, sessions, minutes: gentle ? 20 : 30, weekdays: (free.length ? free : [0]).slice(0, sessions) },
  };
}

/** Advice that applies to the whole plan. */
export function planRecommendations(input: PlanInput, week: WeekPlan): Recommendation[] {
  const { answers, person } = input;
  const out: Recommendation[] = [];
  if (week.gentle) out.push({ title: "Check with a clinician first", body: "This plan stays light until you have medical clearance. Stop if you feel chest pain, faintness or unusual breathlessness." });
  const low = Object.entries(week.weeklySets).filter(([m, n]) => n < 10 && ["chest", "back", "quads", "hamstrings", "glutes"].includes(m)).map(([m]) => m);
  if (person.fitnessGoal === "build_muscle" && low.length && !week.gentle) out.push({ title: "Some muscles are low on sets", body: `Under 10 a week: ${low.join(", ")}. Add time or a day.`, evidence: "acsm2026" });
  out.push({ title: "How to progress", body: "Top of the rep range on every set? Add a little weight." });
  out.push({ title: "Rest between sets", body: "2–3 min on the first two lifts, 90 s on the rest.", evidence: "singer2024" });
  out.push({ title: "Cardio and daily movement", body: `${week.cardio.sessions} × ${week.cardio.minutes} min ${week.cardio.activity === "run" ? "running" : week.cardio.activity === "cycle" ? "cycling" : week.cardio.activity === "row" ? "rowing" : "brisk walking"}. Build to 150 min a week.`, evidence: "who2020" });
  if (answers.sleep === "under_6" || answers.sleep === "6_to_7") out.push({ title: "Sleep", body: "Aim for 7+ hours. After a short night, drop a set." });
  if (answers.stress === "high") out.push({ title: "High stress", body: "In heavy weeks, leave an extra rep or two." });
  if (answers.obstacle === "time") out.push({ title: "Short on time", body: "The first three exercises still count." });
  if (answers.obstacle === "consistency" || answers.obstacle === "motivation") out.push({ title: "Show up", body: "Calendar your sessions. Short beats skipped." });
  if (input.injuries.length) out.push({ title: "Working around pain", body: `Moves that stress the ${input.injuries.join(", ").toLowerCase()} are left out. Still hurts? Swap it, and see a physio.` });
  return out;
}

/** Advice shown with one day's session. */
export function dayRecommendations(input: PlanInput, day: PlannedDay, readiness: number | null): Recommendation[] {
  const out: Recommendation[] = [];
  const lower = day.muscles.some((m) => ["quads", "hamstrings"].includes(m));
  out.push({ title: "Warm up", body: `5 min easy cardio, ${lower ? "hip and ankle circles" : "arm circles"}, then light sets of lift one.` });
  out.push({ title: "Effort", body: day.exercises[0]?.note ?? "Stop short of failure.", evidence: needsClearance(input.answers) ? undefined : "acsm2026" });
  if (readiness !== null && readiness < 50) out.push({ title: "Low readiness today", body: "Drop a set per exercise. Keep the weights." });
  return out;
}
