import { money } from "./format";

export const inr = (paise, decimals = 2) => (paise == null ? "—" : money(paise / 100, "INR", { decimals }));
export const signedInr = (paise) => (paise == null ? "—" : `${paise >= 0 ? "+" : "−"}${inr(Math.abs(paise))}`);
export const qty = (n) => Number(n).toLocaleString("en-IN", { maximumFractionDigits: 8 });
