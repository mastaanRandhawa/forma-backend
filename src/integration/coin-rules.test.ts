import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import { prisma } from "../prisma.js";
import { app, cleanupUsers, dbTests, exerciseBySlug, makeUser, type TestUser } from "./helpers.js";

describe.skipIf(!dbTests)("coins can't be had for nothing", () => {
  afterAll(cleanupUsers);

  const api = (u: TestUser, method: "get" | "post" | "put", path: string) => request(app)[method](`/api/v1${path}`).set(u.auth);
  const balance = async (u: TestUser) => (await prisma.wallet.findUniqueOrThrow({ where: { userId: u.id } })).balance;
  const earned = async (u: TestUser, prefix: string) =>
    prisma.walletTransaction.count({ where: { wallet: { userId: u.id }, key: { startsWith: prefix } } });

  /** A live session with `sets` logged sets, started `minutesAgo`. Not finished yet. */
  async function start(u: TestUser, sets: number, minutesAgo: number) {
    const exercise = await exerciseBySlug((await prisma.exercise.findFirstOrThrow({ where: { ownerUserId: null }, orderBy: { slug: "asc" } })).slug);
    const s = (await api(u, "post", "/sessions").send({})).body;
    if (sets) {
      const perf = (await api(u, "post", `/sessions/${s.id}/performances`).send({ exerciseId: exercise.id, order: 0 })).body;
      for (let i = 1; i <= sets; i++) {
        await api(u, "put", `/sessions/${s.id}/performances/${perf.id}/sets/${i}`).send({ reps: 8, weightKg: 40, completed: true }).expect((r) => expect(r.status).toBeLessThan(300));
      }
    }
    await prisma.workoutSession.update({ where: { id: s.id }, data: { createdAt: new Date(Date.now() - minutesAgo * 60_000) } });
    return s.id as string;
  }
  const finish = async (u: TestUser, id: string) => (await api(u, "post", `/sessions/${id}/finish`).send({})).body;

  it("pays nothing for an empty workout, however long it was open", async () => {
    const u = await makeUser("coins-empty");
    const before = await balance(u);
    expect((await finish(u, await start(u, 0, 60))).rewards.coins).toBe(0);
    expect(await balance(u)).toBe(before);
  });

  it("pays nothing for a workout finished within five minutes, even on a retry later", async () => {
    const u = await makeUser("coins-quick");
    const id = await start(u, 3, 1);
    expect((await finish(u, id)).rewards.coins).toBe(0);
    await prisma.workoutSession.update({ where: { id }, data: { createdAt: new Date(Date.now() - 3_600_000) , finishedAt: new Date(Date.now() - 3_540_000) } });
    expect((await finish(u, id)).rewards.coins).toBe(0);
  });

  it("pays a real workout once, and only twice a day even when finished together or deleted", async () => {
    const u = await makeUser("coins-real");
    const first = await start(u, 3, 10);
    expect((await finish(u, first)).rewards.lines.map((l: { label: string }) => l.label)).toContain("Workout complete");
    const paid = await balance(u);
    await finish(u, first);
    expect(await balance(u)).toBe(paid);

    await request(app).delete(`/api/v1/sessions/${first}`).set(u.auth).expect((r) => expect(r.status).toBeLessThan(300));
    const ids = [await start(u, 3, 10), await start(u, 3, 10), await start(u, 3, 10)];
    await Promise.all(ids.map((id) => finish(u, id)));
    expect(await earned(u, "workout:")).toBe(2);
  });

  it("pays nothing for logged history, even if finish is called on it", async () => {
    const u = await makeUser("coins-logged");
    const exercise = await prisma.exercise.findFirstOrThrow({ where: { ownerUserId: null } });
    const set = { reps: 8, weightKg: 40 };
    const logged = await api(u, "post", "/sessions/log").send({ startedAt: new Date(Date.now() - 86_400_000), performances: [{ exerciseId: exercise.id, sets: [set, set, set] }] });
    expect(logged.status).toBe(201);
    await prisma.workoutSession.update({ where: { id: logged.body.id }, data: { createdAt: new Date(Date.now() - 3_600_000) } });
    expect((await finish(u, logged.body.id)).rewards.coins).toBe(0);
    expect(await earned(u, "workout")).toBe(0);
  });

  it("pays at most two goals a day", async () => {
    const u = await makeUser("coins-goals");
    const before = await balance(u);
    const goals = [];
    for (let i = 0; i < 6; i++) goals.push((await api(u, "post", "/goals").send({ key: `g${i}`, label: "g", target: 1, unit: "x", cadence: "daily" })).body);
    await Promise.all(goals.map((g) => api(u, "post", `/goals/${g.id}/log`).send({ value: 1 })));
    expect(await balance(u)).toBe(before + 60);
  });
});
