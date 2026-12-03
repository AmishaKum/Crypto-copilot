import { RealTransaction, WatchAddress } from "../models/RealTransaction.js";
import { computeTax, csvToTransactions, txHash, financialYear, CSV_TEMPLATE, UNITS } from "../services/taxService.js";
import { COINS, getCoinPrices } from "../services/marketService.js";
import { getAddressBalance } from "../services/explorerService.js";
import { HttpError } from "../utils/httpError.js";

const MAX_TX = 5000;
const MAX_ADDRESSES = 10;
const idBySymbol = Object.fromEntries(Object.entries(COINS).map(([id, c]) => [c.symbol, id]));

export const template = (req, res) => {
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="crypto-copilot-real-trades-template.csv"');
  res.send(CSV_TEMPLATE);
};

export async function list(req, res) {
  const txs = await RealTransaction.find({ user: req.user._id }).sort({ date: -1 }).limit(MAX_TX).lean();
  res.json({ transactions: txs });
}

async function insertMany(userId, rows, source) {
  if ((await RealTransaction.countDocuments({ user: userId })) + rows.length > MAX_TX) {
    throw new HttpError(400, `You can store up to ${MAX_TX} real transactions.`, "LIMIT");
  }
  const docs = rows.map((r) => ({ ...r, user: userId, source, hash: txHash(String(userId), r) }));
  let inserted = 0;
  try {
    inserted = (await RealTransaction.insertMany(docs, { ordered: false })).length;
  } catch (e) {
    if (e.code !== 11000 && !e.writeErrors) throw e;
    inserted = e.insertedDocs?.length ?? e.result?.insertedCount ?? docs.length - (e.writeErrors?.length || 0);
  }
  return { inserted, duplicates: docs.length - inserted };
}

export async function add(req, res) {
  const b = req.body;
  const row = {
    date: new Date(b.date), type: b.type, symbol: b.symbol.toUpperCase(), units: Math.round(b.quantity * UNITS),
    totalPaise: Math.round((b.total ?? b.price * b.quantity) * 100), feePaise: Math.round((b.fee || 0) * 100),
    tdsPaise: Math.round((b.tds || 0) * 100), exchange: b.exchange || undefined, note: b.note || undefined,
  };
  const r = await insertMany(req.user._id, [row], "manual");
  if (!r.inserted) throw new HttpError(409, "This transaction is already recorded.", "DUPLICATE");
  res.status(201).json(r);
}

export async function importCsv(req, res) {
  const { rows, errors } = csvToTransactions(req.body.csv);
  if (!rows.length) return res.status(400).json({ error: errors[0]?.text || "No valid rows found.", code: "VALIDATION", errors });
  const r = await insertMany(req.user._id, rows, "csv");
  res.status(201).json({ ...r, skipped: errors.length, errors: errors.slice(0, 50) });
}

export async function remove(req, res) {
  const r = await RealTransaction.deleteOne({ _id: req.params.id, user: req.user._id });
  if (!r.deletedCount) throw new HttpError(404, "Transaction not found.", "NOT_FOUND");
  res.json({ ok: true });
}

export async function removeAll(req, res) {
  const r = await RealTransaction.deleteMany({ user: req.user._id });
  res.json({ ok: true, deleted: r.deletedCount });
}

export async function summary(req, res) {
  const [txs, addresses, prices] = await Promise.all([
    RealTransaction.find({ user: req.user._id }).lean(),
    WatchAddress.find({ user: req.user._id }).lean(),
    getCoinPrices().catch(() => null),
  ]);
  const tax = computeTax(txs);
  const inr = (symbol) => prices?.prices?.[idBySymbol[symbol]]?.inr ?? null;
  const holdings = tax.holdings.map((h) => {
    const price = inr(h.symbol);
    const valuePaise = price != null ? Math.round(h.amount * price * 100) : null;
    return { ...h, priceInr: price, valuePaise, unrealizedPaise: valuePaise != null ? valuePaise - h.costPaise : null, tracked: price != null };
  });
  const wallets = await Promise.all(addresses.map(async (a) => {
    try {
      const b = await getAddressBalance(a.address);
      const price = inr("BTC");
      return { ...a, ...b, valuePaise: price != null ? Math.round(((b.confirmedSats + b.pendingSats) / UNITS) * price * 100) : null };
    } catch (e) {
      return { ...a, error: e.message };
    }
  }));
  const valued = holdings.filter((h) => h.valuePaise != null);
  const currentFy = financialYear(new Date());
  res.json({
    holdings, wallets, years: tax.years, disposals: tax.disposals, warnings: tax.warnings, currentFy,
    totals: {
      transactions: txs.length,
      exchangeValuePaise: valued.reduce((s, h) => s + h.valuePaise, 0),
      walletValuePaise: wallets.reduce((s, w) => s + (w.valuePaise || 0), 0),
      costPaise: valued.reduce((s, h) => s + h.costPaise, 0),
      unrealizedPaise: valued.reduce((s, h) => s + h.unrealizedPaise, 0),
      untracked: holdings.filter((h) => !h.tracked).map((h) => h.symbol),
    },
    priceSource: prices?.source || null, priceAsOf: prices?.fetchedAt || null, priceStale: prices ? prices.stale : true,
    disclaimer: "Estimate for education only, based on Section 115BBH (30% + 4% cess, FIFO cost, no loss set-off). Not tax advice; verify with a chartered accountant.",
  });
}

export async function addAddress(req, res) {
  if ((await WatchAddress.countDocuments({ user: req.user._id })) >= MAX_ADDRESSES) throw new HttpError(400, `You can watch up to ${MAX_ADDRESSES} addresses.`, "LIMIT");
  try {
    const a = await WatchAddress.create({ user: req.user._id, address: req.body.address, label: req.body.label || undefined });
    res.status(201).json({ address: a });
  } catch (e) {
    if (e.code === 11000) throw new HttpError(409, "You're already watching this address.", "DUPLICATE");
    throw e;
  }
}

export async function removeAddress(req, res) {
  const r = await WatchAddress.deleteOne({ _id: req.params.id, user: req.user._id });
  if (!r.deletedCount) throw new HttpError(404, "Address not found.", "NOT_FOUND");
  res.json({ ok: true });
}
