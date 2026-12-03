// India crypto (VDA) tax estimate under Section 115BBH, for education - not tax advice.
//  - 30% tax on gains from each transfer, plus 4% health & education cess (surcharge ignored).
//  - Only the cost of acquisition is deductible; losses cannot be set off against gains or carried forward.
//  - Cost is matched first-in-first-out (FIFO). Buy fees are added to the cost of acquisition (a common approach; confirm with a CA).
//  - 1% TDS deducted on sells is shown as a credit that can be claimed when filing.
import crypto from "node:crypto";

export const TAX_RATE = 0.3;
export const CESS_RATE = 0.04;
export const UNITS = 100_000_000;

/** Indian financial year label for a date, e.g. 2025-05-10 -> "2025-26". */
export function financialYear(date) {
  const d = new Date(date);
  const y = d.getUTCFullYear();
  const start = d.getUTCMonth() >= 3 ? y : y - 1; // April = month 3
  return `${start}-${String((start + 1) % 100).padStart(2, "0")}`;
}

/** FIFO matching. txs: [{ _id, date, type, symbol, units, totalPaise, feePaise, tdsPaise }] in any order. */
export function computeTax(txs) {
  const sorted = [...txs].sort((a, b) => new Date(a.date) - new Date(b.date) || (a.type === "buy" ? -1 : 1));
  const lots = {}; // symbol -> [{ units, costPaise, date }]
  const disposals = [];
  const warnings = [];
  for (const t of sorted) {
    const book = (lots[t.symbol] ||= []);
    if (t.type === "buy") {
      book.push({ units: t.units, costPaise: t.totalPaise + (t.feePaise || 0), date: t.date });
      continue;
    }
    let remaining = t.units;
    let cost = 0;
    while (remaining > 0 && book.length) {
      const lot = book[0];
      const take = Math.min(remaining, lot.units);
      const part = take === lot.units ? lot.costPaise : Math.round((lot.costPaise * take) / lot.units);
      cost += part;
      lot.units -= take;
      lot.costPaise -= part;
      remaining -= take;
      if (lot.units === 0) book.shift();
    }
    if (remaining > 0) {
      warnings.push({ txId: t._id, text: `Sold ${(remaining / UNITS).toLocaleString("en-IN", { maximumFractionDigits: 8 })} ${t.symbol} more than the recorded buys on ${new Date(t.date).toISOString().slice(0, 10)}. Cost taken as ₹0 for that part; add the missing buy for an accurate figure.` });
    }
    const gain = t.totalPaise - cost; // sale fees are not deductible under 115BBH
    disposals.push({
      txId: t._id, date: t.date, fy: financialYear(t.date), symbol: t.symbol, units: t.units,
      proceedsPaise: t.totalPaise, costPaise: cost, gainPaise: gain, tdsPaise: t.tdsPaise || 0, unmatchedUnits: remaining,
    });
  }

  const years = {};
  for (const d of disposals) {
    const y = (years[d.fy] ||= { fy: d.fy, sells: 0, proceedsPaise: 0, costPaise: 0, gainsPaise: 0, lossesPaise: 0, tdsPaise: 0 });
    y.sells += 1;
    y.proceedsPaise += d.proceedsPaise;
    y.costPaise += d.costPaise;
    if (d.gainPaise > 0) y.gainsPaise += d.gainPaise;
    else y.lossesPaise += -d.gainPaise;
    y.tdsPaise += d.tdsPaise;
  }
  for (const y of Object.values(years)) {
    y.taxablePaise = y.gainsPaise; // losses are ignored, not set off
    y.taxPaise = Math.round(y.taxablePaise * TAX_RATE);
    y.cessPaise = Math.round(y.taxPaise * CESS_RATE);
    y.totalTaxPaise = y.taxPaise + y.cessPaise;
    y.netAfterTdsPaise = y.totalTaxPaise - y.tdsPaise; // estimate still payable (negative = refund due)
  }

  const holdings = Object.entries(lots)
    .map(([symbol, book]) => {
      const units = book.reduce((s, l) => s + l.units, 0);
      const costPaise = book.reduce((s, l) => s + l.costPaise, 0);
      return { symbol, units, amount: units / UNITS, costPaise, avgCostPaise: units ? Math.round((costPaise * UNITS) / units) : 0 };
    })
    .filter((h) => h.units > 0);

  return { years: Object.values(years).sort((a, b) => b.fy.localeCompare(a.fy)), disposals, holdings, warnings };
}

// ---------- CSV import ----------
const ALIASES = {
  date: ["date", "time", "timestamp", "datetime", "trade date", "date time", "created at", "order date"],
  type: ["type", "side", "transaction type", "action", "trade type", "order type"],
  symbol: ["symbol", "coin", "asset", "currency", "market", "pair", "base currency"],
  quantity: ["quantity", "qty", "amount", "volume", "units", "executed quantity", "filled quantity"],
  price: ["price", "price inr", "price_inr", "rate", "avg price", "average price", "price per coin"],
  total: ["total", "total inr", "total_inr", "value", "amount inr", "amount_inr", "inr value", "total value"],
  fee: ["fee", "fees", "fee inr", "fee_inr", "commission", "trading fee"],
  tds: ["tds", "tds inr", "tds_inr"],
  exchange: ["exchange", "platform", "source"],
};

export function parseCsv(text) {
  const rows = [];
  let row = [], cell = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((c) => c.trim() !== "")) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim() !== "")) rows.push(row);
  return rows;
}

const num = (v) => {
  if (v == null || String(v).trim() === "") return null;
  const n = Number(String(v).replace(/[₹,\s]/g, ""));
  return Number.isFinite(n) ? n : NaN;
};
const toPaise = (inr) => Math.round(inr * 100);

export const txHash = (userId, t) =>
  crypto.createHash("sha256").update([userId, new Date(t.date).toISOString(), t.type, t.symbol, t.units, t.totalPaise].join("|")).digest("hex");

/** Converts CSV text into transaction objects. Returns { rows, errors }. */
export function csvToTransactions(text, { maxRows = 2000 } = {}) {
  const table = parseCsv(text.replace(/^﻿/, ""));
  if (table.length < 2) return { rows: [], errors: [{ line: 1, text: "The file needs a header row and at least one transaction." }] };
  const header = table[0].map((h) => h.trim().toLowerCase().replace(/[()]/g, "").replace(/\s+/g, " "));
  const col = Object.fromEntries(Object.entries(ALIASES).map(([k, names]) => [k, header.findIndex((h) => names.includes(h))]));
  const missing = ["date", "type", "symbol", "quantity"].filter((k) => col[k] < 0);
  if (missing.length || (col.price < 0 && col.total < 0)) {
    return { rows: [], errors: [{ line: 1, text: `Missing column(s): ${[...missing, ...(col.price < 0 && col.total < 0 ? ["price or total"] : [])].join(", ")}. Use the template.` }] };
  }
  const rows = [];
  const errors = [];
  for (let i = 1; i < table.length && rows.length < maxRows; i++) {
    const r = table[i];
    const get = (k) => (col[k] >= 0 ? (r[col[k]] ?? "").trim() : "");
    const line = i + 1;
    const date = new Date(get("date"));
    const typeRaw = get("type").toLowerCase();
    const type = /^(buy|b|purchase|bought)$/.test(typeRaw) ? "buy" : /^(sell|s|sold|sale)$/.test(typeRaw) ? "sell" : null;
    const symbol = get("symbol").toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/(INR|USDT|USD)$/, "") || null;
    const qty = num(get("quantity"));
    const price = num(get("price"));
    let total = num(get("total"));
    if (total == null && price != null && qty != null) total = price * qty;
    const fee = num(get("fee")) ?? 0;
    const tds = num(get("tds")) ?? 0;
    const problems = [];
    if (Number.isNaN(date.getTime())) problems.push("invalid date");
    else if (date > new Date(Date.now() + 86_400_000)) problems.push("date is in the future");
    if (!type) problems.push(`type must be buy or sell (got "${typeRaw}")`);
    if (!symbol || symbol.length > 12) problems.push("invalid coin symbol");
    if (!(qty > 0)) problems.push("quantity must be greater than 0");
    if (!(total >= 0) || Number.isNaN(total)) problems.push("price/total must be a number");
    if (Number.isNaN(fee) || fee < 0 || Number.isNaN(tds) || tds < 0) problems.push("fee/TDS must be positive numbers");
    if (problems.length) { errors.push({ line, text: problems.join("; ") }); continue; }
    rows.push({ date, type, symbol, units: Math.round(qty * UNITS), totalPaise: toPaise(total), feePaise: toPaise(fee), tdsPaise: toPaise(tds), exchange: get("exchange").slice(0, 40) || undefined });
  }
  return { rows, errors };
}

export const CSV_TEMPLATE = `date,type,symbol,quantity,price_inr,fee_inr,tds_inr,exchange
2025-04-15,buy,BTC,0.01,5200000,52,0,CoinDCX
2025-06-02,buy,ETH,0.5,260000,65,0,WazirX
2025-11-20,sell,BTC,0.005,7400000,37,370,CoinDCX
`;
