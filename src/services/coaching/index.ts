import { prisma } from "../../prisma.js";
import { readinessFactors } from "../readiness.js";
import { EVIDENCE } from "./evidence.js";
import { buildNutrition } from "./nutrition.js";
import { buildWeek, dayRecommendations, planRecommendations, type PlanInput } from "./plan.js";
import { answersSchema, profileSummary, type Answers } from "./profile.js";

const PLAN_PREFIX = "Your plan";
const PLAN_WEEKS = 8;

export async function loadProfile(userId: string) {
  const [user, row] = await Promise.all([
    prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: { injuries: { where: { active: true } }, equipment: { include: { equipment: true } } },
    }),
    prisma.fitnessProfile.findUnique({ where: { userId } }),
  ]);
  const parsed = row ? answersSchema.safeParse(row.answers) : null;
  const answers: Answers | null = parsed?.success ? parsed.data : null;
  return { user, answers, updatedAt: row?.updatedAt ?? null };
}

const planInput = (p: Awaited<ReturnType<typeof loadProfile>> & { answers: Answers }): PlanInput => ({
  person: p.user,
  answers: p.answers,
  injuries: p.user.injuries.map((i) => i.tag),
  equipment: p.user.equipment.map((e) => e.equipment.key),
});

const activeProgram = (userId: string) =>
  prisma.trainingProgram.findFirst({
    where: { userId, active: true, name: { startsWith: PLAN_PREFIX } },
    orderBy: { createdAt: "desc" },
    include: {
      days: {
        where: { weekIndex: 0 },
        orderBy: { dayIndex: "asc" },
        include: { workout: { include: { exercises: { orderBy: { order: "asc" }, include: { exercise: true } } } } },
      },
    },
  });

/** Build (or rebuild) the user's plan and targets from their survey. Returns false without a survey. */
export async function generatePlan(userId: string): Promise<boolean> {
  const profile = await loadProfile(userId);
  if (!profile.answers) return false;
  const input = planInput({ ...profile, answers: profile.answers });
  const week = buildWeek(input);
  const nutrition = buildNutrition(profile.user, profile.answers);

  const wanted = [...new Set(week.days.flatMap((d) => d.exercises.flatMap((e) => e.names)))];
  const rows = await prisma.exercise.findMany({ where: { ownerUserId: null, name: { in: wanted } }, select: { id: true, name: true, source: true } });
  const byName = new Map<string, string>();
  // hand-curated rows win over imported ones of the same name
  for (const r of rows.sort((a, b) => Number(a.source === "native") - Number(b.source === "native"))) byName.set(r.name, r.id);

  const old = await prisma.trainingProgram.findMany({ where: { userId, name: { startsWith: PLAN_PREFIX } }, include: { days: { select: { workoutId: true } } } });
  const oldWorkouts = [...new Set(old.flatMap((p) => p.days.map((d) => d.workoutId).filter((id): id is string => !!id)))];

  await prisma.$transaction(
    async (tx) => {
      const workouts: string[] = [];
      for (const day of week.days) {
        const used = new Set<string>();
        const exercises = day.exercises.flatMap((e) => {
          const exerciseId = e.names.map((n) => byName.get(n)).find((id) => id && !used.has(id));
          if (!exerciseId) return [];
          used.add(exerciseId);
          return [{ exerciseId, targetSets: e.sets, targetRepsMin: e.repsMin, targetRepsMax: e.repsMax, targetDurationSec: e.durationSec, targetRestSec: e.restSec, notes: e.note }];
        });
        const workout = await tx.workout.create({
          data: {
            userId,
            name: day.label,
            source: "program",
            isTemplate: false,
            targetMuscleKeys: day.muscles,
            estimatedDurationMin: day.minutes,
            exercises: { create: exercises.map((e, order) => ({ ...e, order })) },
          },
        });
        workouts.push(workout.id);
      }

      await tx.trainingProgram.updateMany({ where: { userId }, data: { active: false } });
      await tx.trainingProgram.create({
        data: {
          userId,
          name: `${PLAN_PREFIX} · ${week.splitName}`,
          durationWeeks: PLAN_WEEKS,
          generatedBy: "ai_generated",
          preferredWeekdays: week.days.map((d) => d.weekday),
          startDate: new Date(),
          days: { create: week.days.map((d, i) => ({ weekIndex: 0, dayIndex: i, label: d.label, workoutId: workouts[i]! })) },
        },
      });

      // drop the previous plan's workouts, keeping any that have been trained
      if (oldWorkouts.length) {
        await tx.programDay.deleteMany({ where: { workoutId: { in: oldWorkouts } } });
        await tx.workout.deleteMany({ where: { id: { in: oldWorkouts }, userId, isTemplate: false, sessions: { none: {} } } });
        await tx.trainingProgram.deleteMany({ where: { id: { in: old.map((p) => p.id) } } });
      }

      if (nutrition.targets) {
        const { calories, ...grams } = nutrition.targets;
        const goal = { dailyCalories: calories, ...grams };
        await tx.nutritionGoal.upsert({ where: { userId }, update: goal, create: { userId, ...goal } });
      }
    },
    { timeout: 20_000 },
  );
  return true;
}

/** Everything the app shows about the plan. Null when there is no survey yet. */
export async function readPlan(userId: string, since: Date) {
  const profile = await loadProfile(userId);
  if (!profile.answers) return null;
  const input = planInput({ ...profile, answers: profile.answers });
  const week = buildWeek(input);
  const program = await activeProgram(userId);
  const nutrition = buildNutrition(profile.user, profile.answers);
  const readiness = await readinessFactors(userId);
  const score = readiness.hasRecoveryInput ? readiness.score : null;

  const ids = program?.days.map((d) => d.workoutId).filter((id): id is string => !!id) ?? [];
  const done = ids.length
    ? await prisma.workoutSession.findMany({ where: { userId, status: "completed", workoutId: { in: ids }, startedAt: { gte: since } }, select: { workoutId: true } })
    : [];
  const trained = new Set(done.map((s) => s.workoutId));

  const days = (program?.days ?? []).flatMap((d, i) => {
    if (!d.workout) return [];
    const weekday = program!.preferredWeekdays[i] ?? 1;
    const shape = week.days[i] ?? week.days[0]!;
    return [{ weekday, done: trained.has(d.workout.id), workout: d.workout, recommendations: dayRecommendations(input, { ...shape, muscles: d.workout.targetMuscleKeys }, score) }];
  });

  const profileChanged = Math.max(profile.updatedAt!.getTime(), profile.user.updatedAt.getTime());
  return {
    program: program
      ? { id: program.id, name: program.name, createdAt: program.createdAt, weeks: program.durationWeeks, days, outdated: profile.updatedAt!.getTime() > program.createdAt.getTime() }
      : null,
    profileChangedAt: new Date(profileChanged),
    gentle: week.gentle,
    cardio: week.cardio,
    recommendations: planRecommendations(input, week),
    nutrition,
    evidence: EVIDENCE,
  };
}

/** Facts for the coach's prompt. Empty when there is no survey or the user opted out. */
export async function coachFacts(userId: string): Promise<Record<string, unknown>> {
  const profile = await loadProfile(userId);
  if (!profile.answers || !profile.answers.shareWithCoach) return {};
  const program = await activeProgram(userId);
  const { targets } = buildNutrition(profile.user, profile.answers);
  const weekday = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  return {
    userProfile: profileSummary(profile.user, profile.answers, profile.user.injuries),
    ...(program
      ? {
          currentPlan: program.days.map((d, i) => ({
            day: weekday[program.preferredWeekdays[i] ?? 1],
            session: d.label,
            exercises: d.workout?.exercises.map((e) =>
              e.targetDurationSec ? `${e.exercise.name} ${e.targetSets}×${e.targetDurationSec}s` : `${e.exercise.name} ${e.targetSets}×${e.targetRepsMin}-${e.targetRepsMax}`,
            ),
          })),
        }
      : {}),
    ...(targets ? { nutritionTargets: targets } : {}),
    today: weekday[new Date().getDay()],
  };
}
