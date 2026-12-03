import { describe, it, expect } from "vitest";
import { computeTax, financialYear, csvToTransactions, parseCsv } from "../src/services/taxService.js";
import { analyzeScam, checkHost } from "../src/services/scamService.js";
import { computeReadiness } from "../src/services/coachService.js";
import { LESSONS } from "../src/data/lessons.js";

const U = 100_000_000;
const tx = (date, type, symbol, qty, totalInr, extra = {}) => ({ _id: `${date}${type}`, date: new Date(date), type, symbol, units: Math.round(qty * U), totalPaise: totalInr * 100, feePaise: 0, tdsPaise: 0, ...extra });

describe("India crypto tax (115BBH)", () => {
  it("financial year runs April to March", () => {
    expect(financialYear("2025-04-01")).toBe("2025-26");
    expect(financialYear("2026-03-31")).toBe("2025-26");
    expect(financialYear("2026-04-01")).toBe("2026-27");
  });
  it("matches FIFO, adds buy fees to cost, taxes 30% + 4% cess, and does not set off losses", () => {
    const r = computeTax([
      tx("2025-05-01", "buy", "BTC", 1, 100_000, { feePaise: 1_000_00 }), // cost 1,01,000
      tx("2025-06-01", "buy", "BTC", 1, 200_000),
      tx("2025-07-01", "sell", "BTC", 1, 150_000, { tdsPaise: 1_500_00 }), // first lot: gain 49,000
      tx("2025-08-01", "buy", "ETH", 1, 50_000),
      tx("2025-09-01", "sell", "ETH", 1, 30_000, { tdsPaise: 300_00 }), // loss 20,000 (ignored)
    ]);
    const y = r.years[0];
    expect(y.fy).toBe("2025-26");
    expect(y.gainsPaise).toBe(49_000_00);
    expect(y.lossesPaise).toBe(20_000_00);
    expect(y.taxablePaise).toBe(49_000_00);
    expect(y.taxPaise).toBe(14_700_00);
    expect(y.cessPaise).toBe(588_00);
    expect(y.totalTaxPaise).toBe(15_288_00);
    expect(y.tdsPaise).toBe(1_800_00);
    expect(r.holdings).toEqual([expect.objectContaining({ symbol: "BTC", amount: 1, costPaise: 200_000_00 })]);
  });
  it("splits lots proportionally and warns when selling more than bought", () => {
    const r = computeTax([tx("2025-05-01", "buy", "SOL", 4, 40_000), tx("2025-06-01", "sell", "SOL", 1, 15_000), tx("2025-07-01", "sell", "SOL", 5, 75_000)]);
    expect(r.disposals[0]).toMatchObject({ costPaise: 10_000_00, gainPaise: 5_000_00 });
    expect(r.disposals[1]).toMatchObject({ costPaise: 30_000_00, unmatchedUnits: 2 * U });
    expect(r.warnings).toHaveLength(1);
  });
});

describe("CSV import", () => {
  it("parses quoted cells and exchange-style headers", () => {
    expect(parseCsv('a,"b,c","d ""q"""\n1,2,3')).toEqual([["a", "b,c", 'd "q"'], ["1", "2", "3"]]);
    const { rows, errors } = csvToTransactions('Date,Side,Market,Qty,Price,Fee,TDS\n2025-05-01,BUY,BTCINR,0.5,"5,000,000",25,0\n2025-06-01,SELL,ETHINR,abc,250000,0,0\nnot-a-date,BUY,BTC,1,1,0,0');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ type: "buy", symbol: "BTC", units: 50_000_000, totalPaise: 250_000_000, feePaise: 2500 });
    expect(errors.map((e) => e.line)).toEqual([3, 4]);
  });
  it("reports missing columns", () => {
    expect(csvToTransactions("foo,bar\n1,2").errors[0].text).toMatch(/Missing column/);
  });
});

describe("scam checker", () => {
  it("flags classic scams as high risk", () => {
    const r = analyzeScam("URGENT! Elon Musk giveaway: send 0.1 BTC to bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh and receive 0.2 BTC back. Guaranteed!");
    expect(r.verdict).toBe("high");
    expect(r.flags.map((f) => f.id)).toEqual(expect.arrayContaining(["giveaway", "guaranteed", "impersonation", "urgency", "pay_address"]));
    expect(analyzeScam("Support here. Your wallet will be suspended. Share your 12 word recovery phrase to verify.").verdict).toBe("high");
    expect(analyzeScam("Join our Telegram VIP signals group, 5% daily profit").verdict).toBe("high");
  });
  it("detects look-alike and risky domains but trusts official ones", () => {
    expect(checkHost("binnance.com").flags[0].id).toBe("lookalike");
    expect(checkHost("coindcx-rewards.xyz").flags.map((f) => f.id)).toEqual(expect.arrayContaining(["lookalike", "risky_tld"]));
    expect(checkHost("www.binance.com")).toMatchObject({ official: "binance.com", flags: [] });
  });
  it("is low for ordinary messages", () => {
    const r = analyzeScam("Hi, are we still meeting for lunch tomorrow?");
    expect(r).toMatchObject({ verdict: "low", score: 0 });
  });
});

describe("readiness score", () => {
  const base = { startingCashCents: 1_000_000, feesPaidCents: 0, cashPct: 40, holdings: [{ symbol: "BTC", allocationPct: 30 }, { symbol: "ETH", allocationPct: 30 }] };
  const t = (side, change, pnl = 0, day = 1, coin = "bitcoin") => ({ side, coin, change24hPctAtTrade: change, realizedPnlCents: pnl, createdAt: new Date(Date.UTC(2026, 0, day)) });
  const all = LESSONS.map((l) => ({ lessonId: l.id, completed: true }));

  it("scores a new user low and keeps Buy-for-real locked", () => {
    const r = computeReadiness({ trades: [], summary: { ...base, holdings: [], cashPct: 100 }, progress: [], riskRuns: 0 });
    expect(r.score).toBe(0);
    expect(r.level).toBe("Beginner");
    expect(r.unlocked).toBe(false);
  });
  it("rewards knowledge, practice and discipline and unlocks the checklist", () => {
    const trades = [t("buy", 1, 0, 1), t("buy", 0, 0, 2, "ethereum"), t("buy", -1, 0, 3, "solana"), t("sell", 1, 500, 3), t("buy", 2, 0, 4), t("buy", 0, 0, 5), t("sell", 0, 100, 6), t("buy", 1, 0, 7), t("buy", 0, 0, 8), t("buy", 0, 0, 9)];
    const r = computeReadiness({ trades, summary: base, progress: all, riskRuns: 2, now: Date.UTC(2026, 1, 1) });
    expect(r.score).toBe(100);
    expect(r.level).toBe("Ready");
    expect(r.unlocked).toBe(true);
    expect(r.insights.map((i) => i.id)).toEqual(expect.arrayContaining(["calm", "diversified", "cash"]));
  });
  it("detects FOMO, panic selling and concentration", () => {
    const trades = [t("buy", 9), t("buy", 12), t("sell", -8, -2000)];
    const r = computeReadiness({ trades, summary: { ...base, holdings: [{ symbol: "DOGE", allocationPct: 85 }] }, progress: [], riskRuns: 0, now: Date.UTC(2026, 1, 1) });
    expect(r.stats).toMatchObject({ fomo: 2, panic: 1 });
    expect(r.insights.map((i) => i.id)).toEqual(expect.arrayContaining(["fomo", "panic", "concentration"]));
    expect(r.components.find((c) => c.label === "Discipline").points).toBe(25 - 12);
    expect(r.recommendations.some((x) => /DOGE/.test(x.text))).toBe(true);
  });
});
