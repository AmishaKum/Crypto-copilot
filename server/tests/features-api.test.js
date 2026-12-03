import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import request from "supertest";
import { app, H, startDb, stopDb, clearDb, loginAgent, mockUpstream, simplePrices } from "./helpers.js";
import { env } from "../src/config/env.js";
import { LESSONS } from "../src/data/lessons.js";

beforeAll(startDb);
afterAll(stopDb);
beforeEach(clearDb);

describe("scam check API", () => {
  it("is public, returns a verdict, and refuses seed phrases", async () => {
    const r = await request(app).post("/api/scam/check").set(H).send({ text: "Pay a withdrawal fee to unlock your profits on binanse-pro.xyz" });
    expect(r.status).toBe(200);
    expect(r.body.verdict).toBe("high");
    expect(r.body.help[0].url).toBe("https://cybercrime.gov.in");
    expect(r.body.ai).toBe(null);
    const secret = await request(app).post("/api/scam/check").set(H).send({ text: "abandon ability able about above absent absorb abstract absurd abuse access accident" });
    expect(secret.body.code).toBe("SECRET_DETECTED");
    expect((await request(app).post("/api/scam/check").set(H).send({ text: "" })).status).toBe(400);
  });
  it("adds an AI explanation without sending contact details", async () => {
    Object.assign(env, { aiApiKey: "k", aiProvider: "gemini", aiModel: "gemini-test-flash" });
    try {
      let body;
      mockUpstream({ generateContent: (u, init) => { body = init.body; return { ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: "Likely a scam." }] } }] }) }; } });
      const r = await request(app).post("/api/scam/check").set(H).send({ text: "Guaranteed 10% daily! WhatsApp +91 98765 43210 or mail boss@scam.io", explain: true });
      expect(r.body.ai.explanation).toBe("Likely a scam.");
      expect(body).not.toMatch(/98765|boss@scam/);
    } finally { env.aiApiKey = ""; }
  });
});

describe("coach API", () => {
  it("scores the user from real activity and unlocks after the checklist", async () => {
    mockUpstream({ "/simple/price": simplePrices(50_000) });
    const { agent } = await loginAgent();
    const first = await agent.get("/api/coach");
    expect(first.body).toMatchObject({ score: 0, unlocked: false, level: "Beginner" });

    for (const id of ["bitcoin-basics", "keys-wallets", "scam-dojo"]) {
      const l = LESSONS.find((x) => x.id === id);
      await agent.post(`/api/academy/lessons/${id}/submit`).set(H).send({ answers: l.quiz.map((q) => q.answer) });
    }
    for (const [coin, usd] of [["bitcoin", 300], ["ethereum", 300], ["solana", 300], ["dogecoin", 200], ["bitcoin", 200]]) {
      expect((await agent.post("/api/portfolio/trades").set(H).send({ coin, side: "buy", usd })).status).toBe(201);
    }
    await agent.post("/api/risk/simulate").set(H).send({ priceUsd: 50_000, portfolios: [{ label: "x", btc: 0.01, cashUsd: 100 }], shocks: [-20] });
    const r = await agent.get("/api/coach");
    expect(r.body.stats).toMatchObject({ trades: 5, riskRuns: 1, lessons: 3 });
    expect(r.body.checklist.filter((c) => !c.done).map((c) => c.id)).toEqual(r.body.score >= 60 ? [] : ["score"]);
    expect(r.body.score).toBeGreaterThan(40);
    expect((await request(app).get("/api/coach")).status).toBe(401);
  });
  it("AI advice needs configuration and sends no personal data", async () => {
    const { agent } = await loginAgent("coach@test.dev");
    mockUpstream({ "/simple/price": simplePrices() });
    expect((await agent.post("/api/coach/advice").set(H)).body.code).toBe("AI_NOT_CONFIGURED");
    Object.assign(env, { aiApiKey: "k", aiProvider: "gemini", aiModel: "gemini-test-flash" });
    try {
      let body;
      mockUpstream({ "/simple/price": simplePrices(), generateContent: (u, init) => { body = init.body; return { ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: "Keep going!" }] } }] }) }; } });
      const r = await agent.post("/api/coach/advice").set(H);
      expect(r.body.advice).toBe("Keep going!");
      expect(body).not.toMatch(/coach@test\.dev/);
    } finally { env.aiApiKey = ""; }
  });
});

describe("real portfolio + tax API", () => {
  const csv = "date,type,symbol,quantity,price_inr,fee_inr,tds_inr,exchange\n2025-05-01,buy,BTC,0.02,5000000,50,0,CoinDCX\n2025-06-01,buy,ETH,1,250000,0,0,WazirX\n2025-10-01,sell,BTC,0.01,7000000,35,700,CoinDCX\nbad,row,,,,,,\n";

  it("imports CSV, skips bad and duplicate rows, and computes holdings and tax", async () => {
    mockUpstream({ "/simple/price": simplePrices(80_000, { bitcoin: { usd: 80_000, inr: 7_000_000, usd_24h_change: 0 } }) });
    const { agent } = await loginAgent();
    const imp = await agent.post("/api/real/import").set(H).send({ csv });
    expect(imp.status).toBe(201);
    expect(imp.body).toMatchObject({ inserted: 3, duplicates: 0, skipped: 1 });
    const again = await agent.post("/api/real/import").set(H).send({ csv });
    expect(again.body).toMatchObject({ inserted: 0, duplicates: 3 });

    const s = (await agent.get("/api/real/summary")).body;
    const y = s.years.find((x) => x.fy === "2025-26");
    // sold 0.01 BTC for 70,000; cost = half of (1,00,000 + 50 fee) = 50,025 -> gain 19,975
    expect(y.gainsPaise).toBe(19_975_00);
    expect(y.totalTaxPaise).toBe(Math.round(19_975_00 * 0.3) + Math.round(Math.round(19_975_00 * 0.3) * 0.04));
    expect(y.tdsPaise).toBe(700_00);
    const btc = s.holdings.find((h) => h.symbol === "BTC");
    expect(btc).toMatchObject({ amount: 0.01, costPaise: 50_025_00, valuePaise: 70_000_00, tracked: true });
    expect(s.disclaimer).toMatch(/not tax advice/i);
  });
  it("adds manual entries, watches addresses, and keeps users isolated", async () => {
    mockUpstream({ "/simple/price": simplePrices(), "/address/": { chain_stats: { funded_txo_sum: 150_000_000, spent_txo_sum: 50_000_000, tx_count: 3 }, mempool_stats: {} } });
    const a = await loginAgent();
    const b = await loginAgent();
    const add = await a.agent.post("/api/real/transactions").set(H).send({ date: "2025-05-05", type: "buy", symbol: "sol", quantity: 2, price: 12000 });
    expect(add.status).toBe(201);
    expect((await a.agent.post("/api/real/transactions").set(H).send({ date: "2999-01-01", type: "buy", symbol: "SOL", quantity: 1, price: 1 })).status).toBe(400);
    expect((await a.agent.post("/api/real/addresses").set(H).send({ address: "not-an-address" })).status).toBe(400);
    expect((await a.agent.post("/api/real/addresses").set(H).send({ address: "bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh", label: "Cold wallet" })).status).toBe(201);

    const s = (await a.agent.get("/api/real/summary")).body;
    expect(s.holdings[0]).toMatchObject({ symbol: "SOL", amount: 2 });
    expect(s.wallets[0]).toMatchObject({ label: "Cold wallet", confirmedSats: 100_000_000 });

    const id = (await a.agent.get("/api/real/transactions")).body.transactions[0]._id;
    expect((await b.agent.get("/api/real/summary")).body.holdings).toHaveLength(0);
    expect((await b.agent.delete(`/api/real/transactions/${id}`).set(H)).status).toBe(404);
    expect((await a.agent.post("/api/real/transactions/delete-all").set(H).send({ confirm: "nope" })).status).toBe(400);
    expect((await a.agent.post("/api/real/transactions/delete-all").set(H).send({ confirm: "DELETE" })).body.deleted).toBe(1);
  });
  it("serves the CSV template publicly and accepts large imports", async () => {
    const t = await request(app).get("/api/real/template.csv");
    expect(t.text).toMatch(/^date,type,symbol,quantity,price_inr/);
    const { agent } = await loginAgent();
    const big = "date,type,symbol,quantity,price_inr\n" + Array.from({ length: 1500 }, (_, i) => `2025-05-01T00:${String(i % 60).padStart(2, "0")}:${String(i % 59).padStart(2, "0")}Z,buy,BTC,0.0${(i % 9) + 1},${5000000 + i}`).join("\n");
    expect(big.length).toBeGreaterThan(20_000);
    const r = await agent.post("/api/real/import").set(H).send({ csv: big });
    expect(r.status).toBe(201);
    expect(r.body.inserted).toBeGreaterThan(1000);
  });
});
