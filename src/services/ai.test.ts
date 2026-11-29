import type Anthropic from "@anthropic-ai/sdk";
import { afterEach, describe, expect, it, vi } from "vitest";
import { env } from "../env.js";
import { cannedReply, geminiText, replyText, trainerReply } from "./ai.js";

const thinking = { type: "thinking", thinking: "", signature: "sig" } as Anthropic.ContentBlock;
const text = (t: string) => ({ type: "text", text: t, citations: null }) as Anthropic.ContentBlock;

describe("replyText", () => {
  it("skips a leading thinking block", () => {
    expect(replyText({ content: [thinking, text("Good session. ")], stop_reason: "end_turn" })).toBe("Good session.");
  });
  it("joins several text blocks", () => {
    expect(replyText({ content: [text("Up 2.5 kg"), text(" next week.")], stop_reason: "end_turn" })).toBe("Up 2.5 kg next week.");
  });
  it("treats a refusal as empty so the caller falls back", () => {
    expect(replyText({ content: [text("partial")], stop_reason: "refusal" })).toBe("");
  });
  it("is empty when only thinking came back", () => {
    expect(replyText({ content: [thinking], stop_reason: "max_tokens" })).toBe("");
  });
});

describe("canned replies", () => {
  const trainer = { name: "Kai", coachingDirectness: 0.5, motivationLevel: 0.5, coachingDetail: 0.5, humor: 0.5 };
  const ask = (userMessage: string) => cannedReply({ trainer, history: [], userMessage });

  it("state no numbers about the user", () => {
    for (const m of ["what's today?", "how is my bench progressing", "make it shorter", "my shoulder hurts", "hi"]) {
      expect(ask(m)).not.toMatch(/\d/);
    }
  });
  it("are what trainerReply returns without a key (tests run keyless)", async () => {
    await expect(trainerReply({ trainer, history: [], userMessage: "hi" })).resolves.toBe(ask("hi"));
  });
});

describe("Gemini", () => {
  const ctx = {
    trainer: { name: "Kai", coachingDirectness: 0.5, motivationLevel: 0.5, coachingDetail: 0.5, humor: 0.5 },
    history: [
      { role: "user" as const, content: "hi" },
      { role: "trainer" as const, content: "Hello." },
    ],
    userMessage: "what's today?",
  };
  const ok = (text: string, finishReason = "STOP") =>
    new Response(JSON.stringify({ candidates: [{ finishReason, content: { parts: [{ text }] } }] }));
  const stub = (...results: (Response | Error)[]) => {
    env.GEMINI_API_KEY = "test-key";
    const fetchMock = vi.fn();
    for (const r of results) {
      if (r instanceof Error) fetchMock.mockRejectedValueOnce(r);
      else fetchMock.mockResolvedValueOnce(r);
    }
    vi.stubGlobal("fetch", fetchMock);
    vi.spyOn(console, "error").mockImplementation(() => {});
    return fetchMock;
  };

  afterEach(() => {
    env.GEMINI_API_KEY = "";
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("sends the history with Gemini roles and the key in a header", async () => {
    const fetchMock = stub(ok("Legs today."));
    await expect(trainerReply(ctx)).resolves.toBe("Legs today.");
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain(`/models/${env.GEMINI_MODEL}:generateContent`);
    expect(url).not.toContain("test-key");
    expect((init.headers as Record<string, string>)["x-goog-api-key"]).toBe("test-key");
    const body = JSON.parse(init.body as string);
    expect(body.contents.map((c: { role: string }) => c.role)).toEqual(["user", "model", "user"]);
    expect(body.systemInstruction.parts[0].text).toContain("You are Kai");
  });

  it("leaves thoughts out of the reply", () => {
    const parts = [{ text: "thinking…", thought: true }, { text: "Up 2.5 kg." }];
    expect(geminiText({ candidates: [{ finishReason: "STOP", content: { parts } }] })).toBe("Up 2.5 kg.");
  });

  it("falls back when the prompt or the reply is blocked", async () => {
    expect(geminiText({ promptFeedback: { blockReason: "SAFETY" } })).toBe("");
    stub(ok("partial", "SAFETY"));
    await expect(trainerReply(ctx)).resolves.toBe(cannedReply(ctx));
  });

  it("retries once after a network or server error", async () => {
    const afterNetwork = stub(new Error("socket hang up"), ok("Back."));
    await expect(trainerReply(ctx)).resolves.toBe("Back.");
    expect(afterNetwork).toHaveBeenCalledTimes(2);
    const afterServer = stub(new Response("busy", { status: 503 }), ok("Back."));
    await expect(trainerReply(ctx)).resolves.toBe("Back.");
    expect(afterServer).toHaveBeenCalledTimes(2);
  });

  it("does not retry a rejected key, and falls back", async () => {
    const fetchMock = stub(new Response("API key not valid", { status: 400 }));
    await expect(trainerReply(ctx)).resolves.toBe(cannedReply(ctx));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
