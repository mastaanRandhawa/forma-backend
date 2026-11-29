import { describe, expect, it } from "vitest";
import { buildNutrition, restingEnergy } from "./nutrition.js";
import { buildWeek, OPTIONS, pickWeekdays } from "./plan.js";
import { answersSchema, profileSummary, type Person } from "./profile.js";

const dob = (age: number) => new Date(Date.now() - (age + 0.5) * 365.25 * 86_400_000);
const person: Person = {
  fitnessGoal: "build_muscle", experienceLevel: "intermediate", trainingLocation: "gym",
  trainingFrequencyTarget: 4, sessionLengthTargetMin: 60, biologicalSex: "male", dateOfBirth: dob(30), heightCm: 180, weightKg: 80,
};
const answers = (over: object = {}) => answersSchema.parse(over);
const week = (p: Partial<Person> = {}, a: object = {}, injuries: string[] = [], equipment: string[] = []) =>
  buildWeek({ person: { ...person, ...p }, answers: answers(a), injuries, equipment });
const names = (w: ReturnType<typeof week>) => w.days.flatMap((d) => d.exercises.map((e) => e.names[0]!));

describe("plan", () => {
  it("makes one session per training day, on the preferred days", () => {
    const w = week({ trainingFrequencyTarget: 3 }, { preferredDays: [2, 4, 6] });
    expect(w.days.map((d) => d.weekday)).toEqual([2, 4, 6]);
    expect(pickWeekdays(3, [0])).toEqual([1, 3, 0]);
  });

  it("trains the large muscles at least twice a week from two days up", () => {
    for (const days of [2, 3, 4, 5, 6]) {
      const w = week({ trainingFrequencyTarget: days });
      for (const m of ["chest", "back", "quads", "hamstrings"]) {
        expect(w.days.filter((d) => d.muscles.includes(m)).length, `${m} at ${days} days`).toBeGreaterThanOrEqual(2);
      }
    }
  });

  it("uses heavy, low reps for strength and higher reps for size", () => {
    expect(week({ fitnessGoal: "get_stronger" }).days[0]!.exercises[0]).toMatchObject({ repsMin: 3, repsMax: 5, restSec: 180 });
    expect(week().days[0]!.exercises[0]).toMatchObject({ repsMin: 6, repsMax: 10 });
  });

  it("only uses equipment the user has", () => {
    for (const n of names(week({ trainingLocation: "home" }, {}, [], ["bodyweight"]))) {
      const option = Object.values(OPTIONS).flat().find((o) => o.name === n)!;
      expect(option.kit, n).toBe("bodyweight");
    }
  });

  it("leaves out exercises that bother an injured area", () => {
    expect(names(week({}, {}, ["Knee"]))).not.toContain("Barbell Back Squat");
    expect(names(week({}, {}, ["Lower back"]))).not.toContain("Romanian Deadlift");
  });

  it("fits shorter sessions with fewer exercises", () => {
    const count = (min: number) => week({ sessionLengthTargetMin: min }).days[0]!.exercises.length;
    expect(count(30)).toBeLessThan(count(75));
    expect(count(30)).toBeGreaterThanOrEqual(3);
  });

  it("goes gentle after a health flag", () => {
    const w = week({ fitnessGoal: "get_stronger" }, { healthFlags: ["chest_pain"] });
    expect(w.gentle).toBe(true);
    expect(w.days.flatMap((d) => d.exercises).every((e) => e.sets === 2 && (e.repsMin ?? 10) >= 10)).toBe(true);
    expect(w.cardio.activity).toBe("walk");
  });
});

describe("nutrition", () => {
  it("matches the Mifflin–St Jeor equation", () => {
    expect(restingEnergy(80, 180, 30, "male")).toBe(1780);
    expect(restingEnergy(80, 180, 30, "female")).toBe(1614);
  });

  it("adds a surplus for muscle and a deficit for fat loss", () => {
    const bulk = buildNutrition(person, answers()).targets!;
    const cut = buildNutrition({ ...person, fitnessGoal: "lose_fat" }, answers()).targets!;
    expect(cut.calories).toBeLessThan(bulk.calories);
    expect(cut.calories).toBeGreaterThanOrEqual(1780);
    expect(bulk.proteinGrams).toBe(128);
    expect(cut.proteinGrams).toBe(160);
  });

  it("withholds numbers for minors, pregnancy and eating concerns", () => {
    for (const n of [
      buildNutrition({ ...person, dateOfBirth: dob(16) }, answers()),
      buildNutrition(person, answers({ healthFlags: ["pregnant"] })),
      buildNutrition(person, answers({ eatingConcern: true })),
    ]) {
      expect(n.targets).toBeNull();
    }
  });

});

describe("coach summary", () => {
  it("carries the answers and no identity", () => {
    const s = profileSummary(person, answers({ allergies: ["nuts"] }), [{ tag: "knee", note: "old ACL" }]);
    expect(s).toMatchObject({ goal: "build muscle", allergies: ["nuts"], injuries: ["knee (old ACL)"], age: 30 });
    expect(JSON.stringify(s)).not.toMatch(/email|name|dateOfBirth/);
  });
});
