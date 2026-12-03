import { analyzeScam, SCAM_HELP } from "../services/scamService.js";
import { looksLikeSecret, aiStatus } from "../services/ai/assistantService.js";
import { PROVIDERS } from "../services/ai/providers.js";
import { env } from "../config/env.js";
import { HttpError } from "../utils/httpError.js";

const SYSTEM = `You are a scam-awareness assistant for crypto users in India. You receive a suspicious message and the red flags a rule engine found.
In under 120 words: explain in plain language why it is or isn't likely a scam, what the scammer probably wants, and 2-3 concrete safe next steps.
Never say something is definitely safe. Never ask for personal details. Do not repeat phone numbers, emails or addresses from the message.`;

// Remove contact details before sending text to the AI provider.
const redact = (t) => t.replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "[email]").replace(/\+?\d[\d\s-]{8,}\d/g, "[phone]");

export async function check(req, res) {
  const { text, explain } = req.body;
  if (looksLikeSecret(text)) {
    throw new HttpError(400, "That looks like a seed phrase or private key. It was NOT checked or sent anywhere. Never share it with anyone.", "SECRET_DETECTED");
  }
  const result = analyzeScam(text);
  let ai = null;
  if (explain && aiStatus().configured) {
    try {
      const status = aiStatus();
      const flags = result.flags.map((f) => `- ${f.title}`).join("\n") || "- none";
      const answer = await PROVIDERS[env.aiProvider].complete.call(PROVIDERS[env.aiProvider], {
        apiKey: env.aiApiKey, model: status.model, system: SYSTEM, maxTokens: 400,
        messages: [{ role: "user", content: `MESSAGE:\n${redact(text).slice(0, 2000)}\n\nRULE ENGINE VERDICT: ${result.verdict} (${result.score}/100)\nFLAGS:\n${flags}` }],
      });
      ai = { explanation: answer, model: status.model };
    } catch (e) {
      ai = { error: e.message };
    }
  }
  res.json({ ...result, ai, help: SCAM_HELP, aiAvailable: aiStatus().configured });
}
