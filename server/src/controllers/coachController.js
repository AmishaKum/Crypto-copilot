import { readinessFor } from "../services/coachService.js";
import { aiStatus } from "../services/ai/assistantService.js";
import { PROVIDERS } from "../services/ai/providers.js";
import { env } from "../config/env.js";
import { HttpError } from "../utils/httpError.js";

export const get = async (req, res) => res.json({ ...(await readinessFor(req.user)), aiAvailable: aiStatus().configured });

const SYSTEM = `You are Crypto Copilot's investing coach for beginners. You get a learner's Readiness Score, its components,
behaviour insights from their SIMULATED trades and their checklist. Write a short, warm, specific coaching note (max 170 words):
1) one sentence on where they stand, 2) the 2-3 most important habits to fix or keep, referring to their actual numbers,
3) a concrete next step for this week. No price predictions, no specific coins to buy, no financial advice. Plain language.`;

export async function advice(req, res) {
  const status = aiStatus();
  if (!status.configured) throw new HttpError(503, "AI coaching needs the AI assistant to be configured (AI_PROVIDER and AI_API_KEY).", "AI_NOT_CONFIGURED");
  const r = await readinessFor(req.user);
  // Only scores and aggregate habits are sent - no name, email or trade details.
  const data = {
    score: r.score, level: r.level,
    components: r.components.map(({ label, points, max, detail }) => ({ label, points, max, detail })),
    insights: r.insights.map(({ title, tone }) => ({ title, tone })), checklist: r.checklist.map(({ label, done }) => ({ label, done })), stats: r.stats,
  };
  const provider = PROVIDERS[env.aiProvider];
  const text = await provider.complete.call(provider, {
    apiKey: env.aiApiKey, model: status.model, system: SYSTEM, maxTokens: 500,
    messages: [{ role: "user", content: `LEARNER DATA (simulated trading only):\n${JSON.stringify(data)}` }],
  });
  if (!text.trim()) throw new HttpError(502, "The AI returned an empty answer. Please try again.", "AI_ERROR");
  res.json({ advice: text, model: aiStatus().model, generatedAt: new Date().toISOString() });
}
