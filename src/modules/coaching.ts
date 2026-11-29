/** Survey answers and the plan built from them. */
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../prisma.js";
import { asyncHandler } from "../lib/http.js";
import { validate } from "../middleware/validate.js";
import { requireAuth, type AuthedRequest } from "../middleware/auth.js";
import { badRequest } from "../lib/errors.js";
import { generatePlan, loadProfile, readPlan } from "../services/coaching/index.js";
import { answersSchema } from "../services/coaching/profile.js";

export const coachingRouter = Router();
coachingRouter.use(requireAuth);
const uid = (req: unknown) => (req as AuthedRequest).userId;

coachingRouter.get("/profile", asyncHandler(async (req, res) => {
  res.json({ answers: (await loadProfile(uid(req))).answers });
}));

coachingRouter.put("/profile", validate({ body: answersSchema }), asyncHandler(async (req, res) => {
  const userId = uid(req);
  const answers = req.body as z.infer<typeof answersSchema>;
  await prisma.fitnessProfile.upsert({ where: { userId }, update: { answers }, create: { userId, answers } });
  res.json({ answers });
}));

/** `since` is the start of the user's week, so "done" matches their calendar. */
const planQuery = z.object({ since: z.coerce.date().optional() });
const weekAgo = () => new Date(Date.now() - 7 * 86_400_000);

coachingRouter.get("/plan", validate({ query: planQuery }), asyncHandler(async (req, res) => {
  const since = (req.query as unknown as z.infer<typeof planQuery>).since ?? weekAgo();
  res.json({ plan: await readPlan(uid(req), since) });
}));

coachingRouter.post("/plan", asyncHandler(async (req, res) => {
  const userId = uid(req);
  if (!(await generatePlan(userId))) throw badRequest("Finish the setup questions first");
  res.status(201).json({ plan: await readPlan(userId, weekAgo()) });
}));
