import SimulatedTrade from "../models/SimulatedTrade.js";
import LearningProgress from "../models/LearningProgress.js";
import { LESSONS } from "../data/lessons.js";
import { COINS, getCoinPrices } from "./marketService.js";
import { getOrCreatePortfolio, summarize } from "./portfolioService.js";

export const FOMO_PCT = 5; // buying after a 24h rise of 5%+
export const PANIC_PCT = -5; // selling after a 24h fall of 5%+
export const CONCENTRATION_PCT = 60; // one coin above 60% of the portfolio
export const REQUIRED_LESSONS = ["bitcoin-basics", "keys-wallets", "scam-dojo"];
export const UNLOCK_SCORE = 60;

const LEVELS = [
  [85, "Ready", "You show the knowledge and habits of a careful investor."],
  [70, "Nearly ready", "Good foundations. Fix the points below before risking real money."],
  [40, "Learning", "You're building skills. Keep practising with virtual money."],
  [0, "Beginner", "Start with the Academy and a few simulated trades."],
];
const lessonTitle = (id) => LESSONS.find((l) => l.id === id)?.title || id;
const DAY = 86_400_000;

/**
 * Pure scoring. Inputs:
 *  trades: [{ side, coin, createdAt, realizedPnlCents, change24hPctAtTrade }]
 *  summary: portfolio summary (holdings with allocationPct, cashPct, startingCashCents, feesPaidCents)
 *  progress: [{ lessonId, completed, bestScore }]
 *  riskRuns: number of risk simulations
 */
export function computeReadiness({ trades, summary, progress, riskRuns = 0, now = Date.now() }) {
  const done = new Set(progress.filter((p) => p.completed).map((p) => p.lessonId));
  const sells = trades.filter((t) => t.side === "sell");
  const tradingDays = new Set(trades.map((t) => new Date(t.createdAt).toISOString().slice(0, 10))).size;
  const fomo = trades.filter((t) => t.side === "buy" && t.change24hPctAtTrade != null && t.change24hPctAtTrade >= FOMO_PCT);
  const panic = sells.filter((t) => t.change24hPctAtTrade != null && t.change24hPctAtTrade <= PANIC_PCT && t.realizedPnlCents < 0);
  const lossSells = sells.filter((t) => t.realizedPnlCents < 0);
  const lastDay = trades.filter((t) => now - new Date(t.createdAt).getTime() < DAY).length;
  const top = (summary.holdings || []).reduce((m, h) => ((h.allocationPct ?? 0) > (m?.allocationPct ?? -1) ? h : m), null);
  const concentrated = top && top.allocationPct > CONCENTRATION_PCT;
  const distinctCoins = new Set(trades.map((t) => t.coin || "bitcoin")).size;
  const feePct = summary.startingCashCents ? (summary.feesPaidCents / summary.startingCashCents) * 100 : 0;
  const cashPct = summary.cashPct ?? 100;

  const c = (label, max, points, detail) => ({ label, max, points: Math.max(0, Math.min(max, Math.round(points))), detail });
  const components = [
    c("Knowledge", 30, (done.size / LESSONS.length) * 20 + (done.has("scam-dojo") ? 10 : 0),
      `${done.size}/${LESSONS.length} lessons completed${done.has("scam-dojo") ? ", Scam Dojo passed" : ""}`),
    c("Practice", 20, Math.min(trades.length, 10) + (tradingDays >= 3 ? 5 : tradingDays >= 2 ? 3 : 0) + (sells.length ? 5 : 0),
      `${trades.length} simulated trades on ${tradingDays} day${tradingDays === 1 ? "" : "s"}`),
    c("Risk management", 25, (trades.length && !concentrated ? 10 : 0) + (trades.length && cashPct >= 10 ? 5 : 0) + (riskRuns > 0 ? 10 : 0),
      `${riskRuns} risk simulation${riskRuns === 1 ? "" : "s"}; ${concentrated ? `${top.symbol} is ${top.allocationPct}% of portfolio` : "no single coin dominates"}`),
    c("Discipline", 25, trades.length ? 25 - fomo.length * 4 - panic.length * 4 - (lastDay > 20 ? 5 : 0) - (feePct > 2 ? 3 : 0) : 0,
      trades.length ? `${fomo.length} FOMO buy${fomo.length === 1 ? "" : "s"}, ${panic.length} panic sell${panic.length === 1 ? "" : "s"}` : "Make trades to measure your habits"),
  ];
  const score = components.reduce((s, x) => s + x.points, 0);
  const [, level, levelText] = LEVELS.find(([min]) => score >= min);

  const insights = [];
  if (fomo.length) insights.push({ id: "fomo", tone: "warn", title: `FOMO buying (${fomo.length}×)`, text: `You bought after the coin had already risen ${FOMO_PCT}%+ in 24 hours. Chasing pumps often means buying near a short-term top.` });
  if (panic.length) insights.push({ id: "panic", tone: "warn", title: `Panic selling (${panic.length}×)`, text: `You sold at a loss right after a ${Math.abs(PANIC_PCT)}%+ drop. Selling in fear locks in losses; decide your exit plan before you buy.` });
  if (concentrated) insights.push({ id: "concentration", tone: "warn", title: `${top.symbol} is ${top.allocationPct}% of your portfolio`, text: "Having most of your money in one coin means one bad event can hurt you badly. Try the Risk Simulator to see the impact." });
  if (lastDay > 20) insights.push({ id: "overtrading", tone: "warn", title: "Overtrading", text: `${lastDay} trades in the last 24 hours. Frequent trading adds fees and emotional decisions.` });
  if (feePct > 2) insights.push({ id: "fees", tone: "warn", title: "Fees are eating returns", text: `Simulated fees are ${feePct.toFixed(1)}% of your starting money. Fewer, planned trades keep more of your gains.` });
  if (lossSells.length >= 3 && lossSells.length > sells.length / 2) insights.push({ id: "losses", tone: "warn", title: "Most sales were at a loss", text: "More than half of your sales lost money. Review why you bought and set rules before trading." });
  if (trades.length >= 5 && !fomo.length && !panic.length) insights.push({ id: "calm", tone: "good", title: "Calm trading", text: "No FOMO buys or panic sells detected. That discipline matters more than picking winners." });
  if (distinctCoins >= 3 && !concentrated) insights.push({ id: "diversified", tone: "good", title: "Diversified", text: `You've practised with ${distinctCoins} different coins without over-concentrating.` });
  if (trades.length && cashPct >= 10 && cashPct <= 70) insights.push({ id: "cash", tone: "good", title: "Keeps a cash buffer", text: `${cashPct}% in cash gives room to act calmly when prices move.` });

  const recommendations = [];
  for (const id of REQUIRED_LESSONS) if (!done.has(id)) recommendations.push({ text: `Complete the lesson "${lessonTitle(id)}"`, to: `/app/academy/${id}` });
  if (trades.length < 5) recommendations.push({ text: `Make at least ${5 - trades.length} more simulated trade${5 - trades.length === 1 ? "" : "s"}`, to: "/app/portfolio" });
  if (!riskRuns) recommendations.push({ text: "Run a crash scenario in the Risk Simulator", to: "/app/risk" });
  if (concentrated) recommendations.push({ text: `Reduce ${top.symbol} below ${CONCENTRATION_PCT}% and spread across coins`, to: "/app/portfolio" });
  if (fomo.length || panic.length) recommendations.push({ text: 'Retake "Understanding volatility" and "Risk management basics"', to: "/app/academy/volatility" });
  for (const l of LESSONS) if (!done.has(l.id) && !REQUIRED_LESSONS.includes(l.id) && recommendations.length < 6) recommendations.push({ text: `Lesson: ${l.title}`, to: `/app/academy/${l.id}` });

  const checklist = [
    ...REQUIRED_LESSONS.map((id) => ({ id: `lesson:${id}`, label: `Pass "${lessonTitle(id)}"`, done: done.has(id), to: `/app/academy/${id}` })),
    { id: "trades", label: "Make 5 or more simulated trades", done: trades.length >= 5, to: "/app/portfolio" },
    { id: "risk", label: "Run the Risk Simulator", done: riskRuns > 0, to: "/app/risk" },
    { id: "score", label: `Reach a Readiness Score of ${UNLOCK_SCORE}`, done: score >= UNLOCK_SCORE, to: "/app/coach" },
  ];
  return {
    score, level, levelText, components, insights, recommendations, checklist,
    unlocked: checklist.every((x) => x.done),
    stats: { trades: trades.length, sells: sells.length, fomo: fomo.length, panic: panic.length, lessons: done.size, riskRuns, distinctCoins },
  };
}

/** Loads a user's data and scores it. */
export async function readinessFor(user) {
  const [portfolio, trades, progress, prices] = await Promise.all([
    getOrCreatePortfolio(user._id),
    SimulatedTrade.find({ user: user._id }).sort({ createdAt: 1 }).lean(),
    LearningProgress.find({ user: user._id }).lean(),
    getCoinPrices().then((d) => d.prices).catch(() => null),
  ]);
  const summary = summarize(portfolio, prices);
  return computeReadiness({ trades, summary, progress, riskRuns: user.stats?.riskRuns || 0 });
}

export const coinSymbol = (id) => COINS[id]?.symbol || id;
