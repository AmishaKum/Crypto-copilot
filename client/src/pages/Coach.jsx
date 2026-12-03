import { useState } from "react";
import { Link } from "react-router-dom";
import { CheckCircle2, Circle, Gauge, Lightbulb, Sparkles, ThumbsUp, TriangleAlert } from "lucide-react";
import { useApi } from "../lib/useApi";
import { api } from "../lib/api";
import { Badge, Button, Card, CardHeader, EmptyState, ErrorState, PageHeader, Skeleton, cx } from "../components/ui";

const tone = (s) => (s >= 85 ? "text-emerald-600 dark:text-emerald-400" : s >= 70 ? "text-btc-deep dark:text-btc" : s >= 40 ? "text-amber-600 dark:text-amber-400" : "text-rose-600 dark:text-rose-400");

/** Semicircle gauge 0-100. */
export function ScoreGauge({ score, size = 180 }) {
  const r = 70, c = Math.PI * r, off = c * (1 - score / 100);
  return (
    <svg viewBox="0 0 180 104" width={size} height={size * 0.58} role="img" aria-label={`Readiness score ${score} out of 100`}>
      <path d="M20 94 A70 70 0 0 1 160 94" fill="none" stroke="rgb(var(--line))" strokeWidth="14" strokeLinecap="round" />
      <path d="M20 94 A70 70 0 0 1 160 94" fill="none" stroke="var(--series-1)" strokeWidth="14" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={off} style={{ transition: "stroke-dashoffset .6s ease" }} />
      <text x="90" y="86" textAnchor="middle" className="num" style={{ fontSize: 38, fontWeight: 700, fill: "rgb(var(--ink))" }}>{score}</text>
      <text x="90" y="101" textAnchor="middle" style={{ fontSize: 10, fill: "rgb(var(--muted))" }}>out of 100</text>
    </svg>
  );
}

export default function Coach() {
  const { data: d, error, loading, reload } = useApi("/coach");
  const [ai, setAi] = useState({ busy: false, text: null, error: null });
  async function getAdvice() {
    setAi({ busy: true, text: null, error: null });
    try { setAi({ busy: false, text: (await api("/coach/advice", { method: "POST" })).advice, error: null }); }
    catch (e) { setAi({ busy: false, text: null, error: e }); }
  }
  if (loading) return <Skeleton className="h-96" />;
  if (error) return <ErrorState error={error} onRetry={reload} />;

  return (
    <div>
      <PageHeader eyebrow="AI trading coach" title="Investor Readiness Score">
        Built from your lessons, simulated trades and risk checks. It shows whether you're ready to invest real money, and what to work on first.
      </PageHeader>
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="flex flex-col items-center text-center">
          <ScoreGauge score={d.score} />
          <p className={cx("mt-1 font-display text-xl font-bold", tone(d.score))}>{d.level}</p>
          <p className="mt-1 text-sm text-muted">{d.levelText}</p>
          <div className="mt-4">{d.unlocked ? <Badge tone="up"><CheckCircle2 size={12} /> Real-money checklist complete</Badge> : <Badge tone="warn">Checklist not complete yet</Badge>}</div>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader icon={Gauge} title="Score breakdown" />
          <ul className="space-y-4">
            {d.components.map((c) => (
              <li key={c.label}>
                <div className="flex justify-between text-sm"><span className="font-medium">{c.label}</span><span className="num">{c.points}/{c.max}</span></div>
                <div className="mt-1 h-2 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-label={c.label} aria-valuenow={c.points} aria-valuemin={0} aria-valuemax={c.max}>
                  <div className="h-full rounded-full bg-btc" style={{ width: `${(c.points / c.max) * 100}%` }} />
                </div>
                <p className="mt-1 text-xs text-muted">{c.detail}</p>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader icon={Lightbulb} title="What your trades say about you" sub="Patterns found in your simulated trading" />
          {!d.insights.length ? <EmptyState title="Not enough activity yet">Make a few simulated trades and the coach will spot your habits.</EmptyState> : (
            <ul className="space-y-3">
              {d.insights.map((i) => (
                <li key={i.id} className={cx("flex gap-3 rounded-xl border p-3 text-sm", i.tone === "good" ? "border-emerald-500/30 bg-emerald-500/5" : "border-amber-500/30 bg-amber-500/5")}>
                  {i.tone === "good" ? <ThumbsUp size={16} className="mt-0.5 shrink-0 text-emerald-600" aria-hidden /> : <TriangleAlert size={16} className="mt-0.5 shrink-0 text-amber-600" aria-hidden />}
                  <div><p className="font-medium">{i.title}</p><p className="text-muted">{i.text}</p></div>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card>
          <CardHeader icon={CheckCircle2} title="Before investing real money" sub="Complete these to unlock the real-exchange links without warnings" />
          <ul className="space-y-2">
            {d.checklist.map((c) => (
              <li key={c.id}>
                <Link to={c.to} className="flex items-center gap-3 rounded-lg px-2 py-1.5 text-sm hover:bg-surface-2">
                  {c.done ? <CheckCircle2 size={18} className="text-emerald-600" aria-label="Done" /> : <Circle size={18} className="text-muted" aria-label="Not done" />}
                  <span className={c.done ? "text-muted line-through" : ""}>{c.label}</span>
                </Link>
              </li>
            ))}
          </ul>
          {d.recommendations.length > 0 && (
            <>
              <p className="label mt-5">Recommended next steps</p>
              <ul className="mt-2 space-y-1.5 text-sm">
                {d.recommendations.map((r) => <li key={r.text}><Link to={r.to} className="link">→ {r.text}</Link></li>)}
              </ul>
            </>
          )}
        </Card>
      </div>

      <Card className="mt-4">
        <CardHeader icon={Sparkles} title="Personal AI coaching" sub="A short note written from your score and habits. Only scores and counts are sent to the AI." />
        {ai.text ? <div className="space-y-2 whitespace-pre-line text-sm leading-relaxed">{ai.text}</div>
          : ai.error ? <ErrorState error={ai.error} compact />
          : <p className="text-sm text-muted">{d.aiAvailable ? "Get coaching tailored to your results." : "The AI assistant isn't configured on this server, but the score, insights and checklist above still work."}</p>}
        {d.aiAvailable && <Button className="mt-4" onClick={getAdvice} loading={ai.busy}><Sparkles size={15} /> {ai.text ? "Refresh coaching" : "Get my coaching"}</Button>}
        <p className="mt-3 text-[11px] text-muted">Educational guidance based on simulated trading. Not financial advice.</p>
      </Card>
    </div>
  );
}
