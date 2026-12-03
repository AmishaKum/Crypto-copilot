import { useState } from "react";
import { ExternalLink, Phone, ShieldAlert, ShieldCheck, ShieldQuestion, Sparkles } from "lucide-react";
import { api } from "../lib/api";
import { Badge, Button, Card, CardHeader, ErrorState, PageHeader, cx } from "../components/ui";

const EXAMPLES = [
  "🎉 Elon Musk BTC giveaway! Send 0.05 BTC to bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh and get 0.1 BTC back instantly. Only 2 hours left!",
  "Hello from WazirX Support. Your wallet will be suspended today. Verify your 12-word recovery phrase at wazirx-secure-verify.xyz",
  "Join our Telegram VIP signals group. Guaranteed 8% daily profit, 100% risk free. Pay a small withdrawal fee to unlock profits.",
];
const VERDICT = {
  high: { label: "High risk", icon: ShieldAlert, cls: "border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300" },
  medium: { label: "Suspicious", icon: ShieldQuestion, cls: "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-200" },
  low: { label: "No common scam signs", icon: ShieldCheck, cls: "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" },
};

export default function ScamCheck({ publicPage }) {
  const [text, setText] = useState("");
  const [explain, setExplain] = useState(true);
  const [res, setRes] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  async function check(e) {
    e?.preventDefault();
    setError(null); setRes(null); setBusy(true);
    try { setRes(await api("/scam/check", { body: { text, explain } })); }
    catch (err) { setError(err); } finally { setBusy(false); }
  }
  const v = res && VERDICT[res.verdict];

  return (
    <div className={publicPage ? "mx-auto max-w-3xl px-4 py-10" : ""}>
      <PageHeader eyebrow="Stay safe" title="Crypto Scam Checker">
        Paste a suspicious message, link, offer or wallet address. We check it for common scam patterns. Nothing you paste is stored.
      </PageHeader>
      <Card>
        <form onSubmit={check} className="space-y-3">
          <label htmlFor="scamtext" className="text-sm font-medium">Message, link or address</label>
          <textarea id="scamtext" rows={6} maxLength={3000} value={text} onChange={(e) => setText(e.target.value)}
            placeholder="e.g. 'Congratulations! You won 0.5 BTC. Pay ₹2,000 processing fee to claim…'"
            className="w-full rounded-xl border border-line bg-surface-2 p-3 text-sm outline-none focus:border-btc focus:ring-2 focus:ring-btc/20" />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-xs text-muted">
              <input type="checkbox" checked={explain} onChange={(e) => setExplain(e.target.checked)} className="accent-[#f7931a]" /> Add an AI explanation (if available)
            </label>
            <span className="text-xs text-muted">{text.length}/3000 · Never paste your own seed phrase or password</span>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" loading={busy} disabled={text.trim().length < 3}><ShieldAlert size={15} /> Check for scams</Button>
            {EXAMPLES.map((ex, i) => <Button key={i} type="button" variant="ghost" size="sm" onClick={() => { setText(ex); setRes(null); }}>Example {i + 1}</Button>)}
          </div>
        </form>
      </Card>

      {error && <div className="mt-4"><ErrorState error={error} /></div>}
      {res && (
        <div className="mt-4 space-y-4 fade-in" aria-live="polite">
          <div className={cx("flex items-start gap-4 rounded-2xl border p-5", v.cls)}>
            <v.icon size={32} className="shrink-0" aria-hidden />
            <div>
              <p className="font-display text-xl font-bold">{v.label} <span className="num text-base font-medium">· {res.score}/100</span></p>
              <p className="mt-1 text-sm">{res.summary}</p>
            </div>
          </div>

          {res.flags.length > 0 && (
            <Card>
              <CardHeader title={`Red flags found (${res.flags.length})`} />
              <ul className="space-y-3">
                {res.flags.map((f, i) => (
                  <li key={f.id + i} className="text-sm"><p className="font-medium">🚩 {f.title}</p><p className="text-muted">{f.why}</p></li>
                ))}
              </ul>
            </Card>
          )}

          {(res.links.length > 0 || res.addresses.length > 0) && (
            <Card>
              <CardHeader title="Links and addresses in the message" />
              <ul className="space-y-1.5 text-sm">
                {res.links.map((l) => (
                  <li key={l.host} className="flex flex-wrap items-center gap-2">
                    <span className="num">{l.host}</span>
                    {l.official ? <Badge tone="up">Official {l.official}</Badge> : l.flagged ? <Badge tone="down">Suspicious</Badge> : <Badge>Unknown site</Badge>}
                  </li>
                ))}
                {res.addresses.map((a) => <li key={a.address} className="num break-all text-xs text-muted">{a.type} address: {a.address}</li>)}
              </ul>
              <p className="mt-2 text-xs text-muted">Even an "official" link can be faked in a message. Type the website address yourself instead of clicking.</p>
            </Card>
          )}

          {res.ai?.explanation && (
            <Card>
              <CardHeader icon={Sparkles} title="AI explanation" sub={res.ai.model} />
              <p className="whitespace-pre-line text-sm leading-relaxed">{res.ai.explanation}</p>
            </Card>
          )}
          {res.ai?.error && <p className="text-xs text-muted">AI explanation unavailable: {res.ai.error}</p>}

          <Card>
            <CardHeader title="If you've already sent money or shared details" />
            <ol className="list-decimal space-y-1 pl-5 text-sm text-muted">
              <li>Stop all contact and don't send anything more, even "fees" to recover money.</li>
              <li>If you shared a seed phrase, move remaining funds to a new wallet immediately.</li>
              <li>Contact your exchange's official support from its app or website.</li>
              <li>Report it to the authorities:</li>
            </ol>
            <div className="mt-3 flex flex-wrap gap-2">
              {res.help.map((h) => (
                <a key={h.url} href={h.url} target={h.url.startsWith("http") ? "_blank" : undefined} rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-line px-3 py-2 text-sm hover:border-btc hover:text-btc">
                  {h.url.startsWith("tel") ? <Phone size={14} /> : <ExternalLink size={14} />} {h.label}
                </a>
              ))}
            </div>
          </Card>
          <p className="text-[11px] text-muted">Automated pattern check: it can miss new scams and can't confirm that anything is safe.</p>
        </div>
      )}
    </div>
  );
}
