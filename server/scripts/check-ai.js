// Checks the AI configuration in server/.env: key format, available models and a tiny test request.
// Run from the project root:  npm run ai:check
import { env } from "../src/config/env.js";
import { PROVIDERS, rankGeminiModels } from "../src/services/ai/providers.js";
import { aiStatus } from "../src/services/ai/assistantService.js";

const ok = (m) => console.log(`  ✅ ${m}`);
const bad = (m) => console.log(`  ❌ ${m}`);
const info = (m) => console.log(`  ℹ️  ${m}`);

console.log("\nCrypto Copilot AI check\n");
const s = aiStatus();
if (!env.aiApiKey) { bad("AI_API_KEY is empty in server/.env"); process.exit(1); }
ok(`AI_PROVIDER = ${env.aiProvider}`);
info(`AI_API_KEY starts with "${env.aiApiKey.slice(0, 4)}…" (${env.aiApiKey.length} characters)`);
if (env.aiProvider === "gemini" && !env.aiApiKey.startsWith("AIza")) {
  info('Gemini keys from aistudio.google.com/apikey normally start with "AIza". If the test below fails, create a new key there.');
}
info(`Model: ${s.model}${env.aiModel ? "" : " (default)"}`);

if (env.aiProvider === "gemini") {
  try {
    const res = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=200", { headers: { "x-goog-api-key": env.aiApiKey } });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) bad(`Listing models failed (HTTP ${res.status}): ${body.error?.message || "unknown error"}`);
    else {
      const flash = rankGeminiModels(body.models || []);
      ok(`Key accepted. ${flash.length} Flash models available: ${flash.slice(0, 6).join(", ")}`);
      if (env.aiModel && !flash.includes(env.aiModel) && !(body.models || []).some((m) => m.name.endsWith(`/${env.aiModel}`))) {
        bad(`AI_MODEL "${env.aiModel}" is not in your list. Use one of the models above, or leave AI_MODEL empty.`);
      }
    }
  } catch (e) {
    bad(`Could not reach Google: ${e.message}. Check your internet connection.`);
  }
}

try {
  const provider = PROVIDERS[env.aiProvider];
  const text = await provider.complete.call(provider, {
    apiKey: env.aiApiKey, model: s.model, system: "Reply with exactly: OK", maxTokens: 50,
    messages: [{ role: "user", content: "Test" }],
  });
  ok(`Test request worked. Model replied: "${text.trim().slice(0, 60)}"`);
  console.log("\nThe AI assistant should work. Restart `npm run dev` if it was already running.\n");
} catch (e) {
  bad(`Test request failed: ${e.message}`);
  console.log("\nFix the problem above, save server/.env, and run `npm run ai:check` again.\n");
  process.exitCode = 1;
}
