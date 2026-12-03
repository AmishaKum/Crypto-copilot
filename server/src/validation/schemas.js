import { z } from "zod";
import { WATCHABLE, COINS, CHART_DAYS } from "../services/marketService.js";
import { ALERT_KINDS } from "../models/Alert.js";

const email = z.string().trim().toLowerCase().email("must be a valid email").max(254);
const password = z.string().min(8, "must be at least 8 characters").max(128, "is too long");

export const registerSchema = z.object({
  name: z.string().trim().min(1, "is required").max(60),
  email,
  password: password.refine((p) => /[A-Za-z]/.test(p) && /\d/.test(p), "must include a letter and a number"),
});
export const forgotSchema = z.object({ email });
export const resetPasswordSchema = z.object({
  token: z.string().regex(/^[0-9a-f]{64}$/, "is invalid"),
  password: z.string().min(8, "must be at least 8 characters").max(128).refine((p) => /[A-Za-z]/.test(p) && /\d/.test(p), "must include a letter and a number"),
});
export const loginSchema = z.object({ email, password: z.string().min(1, "is required").max(128) });

export const updateMeSchema = z.object({
  name: z.string().trim().min(1).max(60).optional(),
  preferences: z.object({
    currency: z.enum(["USD", "INR"]).optional(),
    aiIncludePortfolio: z.boolean().optional(),
    emailAlerts: z.boolean().optional(),
  }).strict().optional(),
}).strict();
export const changePasswordSchema = z.object({ currentPassword: z.string().min(1).max(128), newPassword: registerSchema.shape.password });
export const deleteAccountSchema = z.object({ password: z.string().min(1).max(128) });
export const coinIdSchema = z.object({ id: z.enum(Object.keys(WATCHABLE)) });

export const chartQuerySchema = z.object({
  days: z.coerce.number().refine((d) => CHART_DAYS.includes(d), `must be one of ${CHART_DAYS.join(", ")}`).default(7),
  currency: z.enum(["USD", "INR"]).default("USD"),
});
export const watchQuerySchema = z.object({ ids: z.string().max(300).default("bitcoin") });

export const txParamSchema = z.object({ txid: z.string().regex(/^[0-9a-fA-F]{64}$/, "must be a 64-character hexadecimal transaction ID") });
export const blockParamSchema = z.object({
  query: z.string().refine((q) => /^\d{1,7}$/.test(q) || /^[0-9a-fA-F]{64}$/.test(q), "must be a block height or 64-character block hash"),
});

const positive = (max) => z.coerce.number().positive("must be greater than 0").max(max).finite();
export const tradeSchema = z.object({
  coin: z.enum(Object.keys(COINS)).default("bitcoin"),
  side: z.enum(["buy", "sell"]),
  amount: positive(1e12).optional(), // coin quantity
  btc: positive(1000).optional(), // legacy alias for amount when trading BTC
  usd: positive(10_000_000).optional(),
}).strict().refine((t) => [t.amount, t.btc, t.usd].filter((v) => v != null).length === 1, "Provide exactly one of amount or usd")
export const resetSchema = z.object({
  confirm: z.literal("RESET", { errorMap: () => ({ message: 'Type "RESET" to confirm' }) }),
  startingUsd: z.coerce.number().min(100).max(1_000_000).default(10_000),
});

export const riskSchema = z.object({
  priceUsd: positive(100_000_000).optional(),
  portfolios: z.array(z.object({
    label: z.string().trim().min(1).max(40),
    btc: z.coerce.number().min(0).max(10_000),
    cashUsd: z.coerce.number().min(0).max(100_000_000),
  })).min(1).max(2),
  shocks: z.array(z.coerce.number().min(-99).max(500)).min(1).max(12),
});

export const alertSchema = z.object({
  kind: z.enum(ALERT_KINDS),
  threshold: z.coerce.number().positive().max(1e12),
  currency: z.enum(["USD", "INR"]).default("USD"),
  enabled: z.boolean().default(true),
});
export const alertUpdateSchema = z.object({ enabled: z.boolean().optional(), threshold: z.coerce.number().positive().max(1e12).optional() }).strict();
export const idParamSchema = z.object({ id: z.string().regex(/^[0-9a-f]{24}$/, "invalid id") });

export const askSchema = z.object({
  message: z.string().trim().min(1, "is required").max(1000, "must be under 1000 characters"),
  history: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(4000) })).max(8).default([]),
  includePortfolio: z.boolean().default(false),
  txid: z.string().regex(/^[0-9a-fA-F]{64}$/, "must be a 64-character transaction ID").optional(),
});

export const quizSchema = z.object({ answers: z.array(z.number().int().min(0).max(10)).max(20) });

export const scamSchema = z.object({
  text: z.string().trim().min(3, "Paste a message, link or address to check").max(3000, "must be under 3000 characters"),
  explain: z.boolean().default(false),
});

const money = z.coerce.number().min(0).max(1e12).finite();
export const realTxSchema = z.object({
  date: z.coerce.date().refine((d) => d <= new Date(Date.now() + 86_400_000), "can't be in the future"),
  type: z.enum(["buy", "sell"]),
  symbol: z.string().trim().regex(/^[A-Za-z0-9]{1,12}$/, "must be a coin symbol like BTC"),
  quantity: z.coerce.number().positive("must be greater than 0").max(1e12),
  price: money.optional(),
  total: money.optional(),
  fee: money.default(0),
  tds: money.default(0),
  exchange: z.string().trim().max(40).optional(),
  note: z.string().trim().max(200).optional(),
}).strict().refine((t) => t.price != null || t.total != null, "Enter the price or the total");
export const csvImportSchema = z.object({ csv: z.string().min(10, "The file is empty").max(1_000_000, "File is too large (max 1 MB)") });
export const watchAddressSchema = z.object({
  address: z.string().trim().regex(/^(bc1[ac-hj-np-z02-9]{11,71}|[13][a-km-zA-HJ-NP-Z1-9]{25,34})$/, "must be a valid Bitcoin address"),
  label: z.string().trim().max(40).optional(),
});
export const confirmDeleteSchema = z.object({ confirm: z.literal("DELETE") });
