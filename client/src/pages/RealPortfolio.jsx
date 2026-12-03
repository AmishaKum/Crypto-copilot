import { useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Download, FileText, Landmark, Plus, Trash2, Upload, Wallet } from "lucide-react";
import { useApi } from "../lib/useApi";
import { api } from "../lib/api";
import { inr, signedInr, qty } from "../lib/inr";
import { Badge, Button, Card, CardHeader, EmptyState, ErrorState, Field, Input, PageHeader, Segmented, Select, Skeleton, SourceTag, Stat, toneOf, cx } from "../components/ui";

const BASE = import.meta.env.VITE_API_URL || "";
const today = () => new Date().toISOString().slice(0, 10);

function AddTransaction({ onDone }) {
  const blank = { date: today(), type: "buy", symbol: "BTC", quantity: "", price: "", fee: "", tds: "", exchange: "" };
  const [f, setF] = useState(blank);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  async function submit(e) {
    e.preventDefault();
    setBusy(true); setMsg(null);
    try {
      const body = { date: f.date, type: f.type, symbol: f.symbol, quantity: Number(f.quantity), price: Number(f.price), fee: Number(f.fee || 0), tds: Number(f.tds || 0), ...(f.exchange && { exchange: f.exchange }) };
      await api("/real/transactions", { body });
      setF({ ...blank, type: f.type, symbol: f.symbol, exchange: f.exchange });
      setMsg({ ok: "Transaction added." });
      onDone();
    } catch (err) { setMsg({ error: err }); } finally { setBusy(false); }
  }
  return (
    <form onSubmit={submit} className="grid gap-3 sm:grid-cols-4">
      <Field label="Date" id="rdate"><Input id="rdate" type="date" value={f.date} max={today()} onChange={set("date")} /></Field>
      <Field label="Type" id="rtype"><Select id="rtype" value={f.type} onChange={set("type")}><option value="buy">Buy</option><option value="sell">Sell</option></Select></Field>
      <Field label="Coin symbol" id="rsym"><Input id="rsym" value={f.symbol} maxLength={12} onChange={(e) => setF({ ...f, symbol: e.target.value.toUpperCase() })} /></Field>
      <Field label="Quantity" id="rqty"><Input id="rqty" inputMode="decimal" value={f.quantity} onChange={set("quantity")} placeholder="0.01" /></Field>
      <Field label="Price per coin (₹)" id="rprice"><Input id="rprice" inputMode="decimal" value={f.price} onChange={set("price")} placeholder="5200000" /></Field>
      <Field label="Fee (₹)" id="rfee"><Input id="rfee" inputMode="decimal" value={f.fee} onChange={set("fee")} placeholder="0" /></Field>
      <Field label="TDS deducted (₹)" id="rtds" hint="Usually 1% on sells"><Input id="rtds" inputMode="decimal" value={f.tds} onChange={set("tds")} placeholder="0" /></Field>
      <Field label="Exchange (optional)" id="rex"><Input id="rex" value={f.exchange} maxLength={40} onChange={set("exchange")} placeholder="CoinDCX" /></Field>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-4">
        <Button type="submit" loading={busy} disabled={!f.quantity || !f.price}><Plus size={15} /> Add transaction</Button>
        {msg?.ok && <span className="text-sm text-emerald-600" role="status">{msg.ok}</span>}
        {msg?.error && <ErrorState error={msg.error} compact />}
      </div>
    </form>
  );
}

function ImportCsv({ onDone }) {
  const file = useRef(null);
  const [res, setRes] = useState(null);
  const [busy, setBusy] = useState(false);
  async function upload(e) {
    const fl = e.target.files?.[0];
    if (!fl) return;
    setBusy(true); setRes(null);
    try {
      if (fl.size > 1_000_000) throw new Error("File is too large (max 1 MB).");
      const r = await api("/real/import", { body: { csv: await fl.text() } });
      setRes({ ok: r });
      onDone();
    } catch (err) { setRes({ error: err }); } finally { setBusy(false); e.target.value = ""; }
  }
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">Download your trade history from your exchange (CSV), or fill in our template. Columns: date, type (buy/sell), symbol, quantity, price_inr or total_inr, and optional fee_inr, tds_inr, exchange. Duplicate rows are skipped automatically.</p>
      <div className="flex flex-wrap gap-2">
        <input ref={file} type="file" accept=".csv,text/csv" className="hidden" onChange={upload} aria-label="Choose CSV file" />
        <Button onClick={() => file.current?.click()} loading={busy}><Upload size={15} /> Import CSV</Button>
        <a href={`${BASE}/api/real/template.csv`} download className="inline-flex h-10 items-center gap-2 rounded-xl border border-line px-4 text-sm hover:border-btc hover:text-btc"><Download size={15} /> Template</a>
      </div>
      {res?.ok && (
        <div className="rounded-xl bg-emerald-500/10 p-3 text-sm text-emerald-700 dark:text-emerald-300" role="status">
          Imported {res.ok.inserted} transaction(s){res.ok.duplicates ? `, ${res.ok.duplicates} duplicate(s) skipped` : ""}{res.ok.skipped ? `, ${res.ok.skipped} row(s) had errors` : ""}.
          {res.ok.errors?.length > 0 && <ul className="mt-2 list-disc pl-5 text-xs">{res.ok.errors.slice(0, 5).map((e) => <li key={e.line}>Line {e.line}: {e.text}</li>)}</ul>}
        </div>
      )}
      {res?.error && <ErrorState error={res.error} compact />}
    </div>
  );
}

function Wallets({ wallets, onDone }) {
  const [f, setF] = useState({ address: "", label: "" });
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  async function add(e) {
    e.preventDefault();
    setBusy(true); setErr(null);
    try { await api("/real/addresses", { body: { address: f.address.trim(), ...(f.label && { label: f.label }) } }); setF({ address: "", label: "" }); onDone(); }
    catch (x) { setErr(x); } finally { setBusy(false); }
  }
  return (
    <>
      {wallets.length > 0 && (
        <ul className="mb-4 divide-y divide-line">
          {wallets.map((w) => (
            <li key={w._id} className="flex flex-wrap items-center gap-3 py-2.5 text-sm">
              <div className="min-w-0 flex-1">
                <p className="font-medium">{w.label || "Bitcoin wallet"}</p>
                <a href={w.sourceUrl || `https://mempool.space/address/${w.address}`} target="_blank" rel="noopener noreferrer" className="num block truncate text-xs text-muted hover:text-btc">{w.address}</a>
              </div>
              {w.error ? <Badge tone="warn">Balance unavailable</Badge> : (
                <div className="text-right"><p className="num">{qty((w.confirmedSats + w.pendingSats) / 1e8)} BTC</p><p className="text-xs text-muted">{inr(w.valuePaise, 0)}</p></div>
              )}
              <button onClick={async () => { await api(`/real/addresses/${w._id}`, { method: "DELETE" }); onDone(); }} aria-label="Remove address" className="p-1 text-muted hover:text-rose-500"><Trash2 size={15} /></button>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={add} className="grid gap-2 sm:grid-cols-[1fr_160px_auto]">
        <Input aria-label="Bitcoin address" value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} placeholder="Public Bitcoin address (bc1… / 1… / 3…)" className="num" />
        <Input aria-label="Label" value={f.label} maxLength={40} onChange={(e) => setF({ ...f, label: e.target.value })} placeholder="Label (optional)" />
        <Button loading={busy} disabled={!f.address}>Watch</Button>
      </form>
      {err && <div className="mt-2"><ErrorState error={err} compact /></div>}
      <p className="mt-2 text-xs text-muted">Watch-only: we read the public balance from mempool.space. Never enter a private key or seed phrase.</p>
    </>
  );
}

export default function RealPortfolio() {
  const s = useApi("/real/summary");
  const t = useApi("/real/transactions");
  const [tab, setTab] = useState("overview");
  const [fy, setFy] = useState(null);
  const refresh = () => { s.reload(); t.reload(); };
  const d = s.data;
  const year = useMemo(() => d?.years.find((y) => y.fy === (fy || d.years[0]?.fy)), [d, fy]);
  const disposals = d?.disposals.filter((x) => x.fy === year?.fy) || [];

  return (
    <div>
      <PageHeader eyebrow="Real portfolio · read-only" title="Real Portfolio & Tax"
        actions={<Segmented label="Section" options={[["overview", "Overview"], ["transactions", "Transactions"], ["tax", "Tax"]]} value={tab} onChange={setTab} />}>
        Track the crypto you actually own and estimate your Indian crypto tax. We only store the records you add. No exchange logins, keys or money are involved.
      </PageHeader>
      {s.loading && !d ? <Skeleton className="h-64" /> : s.error && !d ? <ErrorState error={s.error} onRetry={s.reload} /> : (
        <>
          {tab === "overview" && (
            <div className="space-y-4">
              <Card>
                <div className="grid grid-cols-2 gap-5 md:grid-cols-4">
                  <Stat label="Exchange holdings" value={inr(d.totals.exchangeValuePaise, 0)} sub="From your recorded trades" />
                  <Stat label="Watched wallets" value={inr(d.totals.walletValuePaise, 0)} sub={`${d.wallets.length} address${d.wallets.length === 1 ? "" : "es"}`} />
                  <Stat label="Cost of holdings" value={inr(d.totals.costPaise, 0)} />
                  <Stat label="Unrealized P&L" value={signedInr(d.totals.unrealizedPaise)} tone={toneOf(d.totals.unrealizedPaise)} />
                </div>
                {d.totals.untracked.length > 0 && <p className="mt-3 text-xs text-muted">No live price for: {d.totals.untracked.join(", ")} (not included in totals).</p>}
                <SourceTag className="mt-3" source={d.priceSource && `${d.priceSource} (INR)`} at={d.priceAsOf} stale={d.priceStale} />
              </Card>
              <Card>
                <CardHeader icon={Landmark} title="Holdings from your trades" sub="Remaining coins after matching sells to buys (FIFO)" />
                {!d.holdings.length ? (
                  <EmptyState title="No real transactions yet">Add trades by hand or import your exchange CSV in the <button className="link" onClick={() => setTab("transactions")}>Transactions</button> tab.</EmptyState>
                ) : (
                  <div className="-mx-5 overflow-x-auto px-5">
                    <table className="w-full min-w-[620px] text-sm [&_td+td]:pl-4 [&_th+th]:pl-4">
                      <thead><tr className="text-left text-xs text-muted"><th className="py-2 font-medium">Coin</th><th className="text-right font-medium">Amount</th><th className="text-right font-medium">Avg cost</th><th className="text-right font-medium">Cost</th><th className="text-right font-medium">Live value</th><th className="text-right font-medium">Unrealized</th></tr></thead>
                      <tbody className="divide-y divide-line">
                        {d.holdings.map((h) => (
                          <tr key={h.symbol}>
                            <td className="py-2.5 font-medium">{h.symbol}</td>
                            <td className="num text-right">{qty(h.amount)}</td>
                            <td className="num text-right">{inr(h.avgCostPaise)}</td>
                            <td className="num text-right">{inr(h.costPaise)}</td>
                            <td className="num text-right">{h.tracked ? inr(h.valuePaise) : <Badge>No price</Badge>}</td>
                            <td className={cx("num text-right", h.unrealizedPaise > 0 && "text-emerald-600 dark:text-emerald-400", h.unrealizedPaise < 0 && "text-rose-600 dark:text-rose-400")}>{signedInr(h.unrealizedPaise)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Card>
              <Card>
                <CardHeader icon={Wallet} title="Watch-only Bitcoin wallets" sub="See the balance of any public Bitcoin address" />
                <Wallets wallets={d.wallets} onDone={refresh} />
              </Card>
            </div>
          )}

          {tab === "transactions" && (
            <div className="space-y-4">
              <Card><CardHeader icon={Upload} title="Import from your exchange" /><ImportCsv onDone={refresh} /></Card>
              <Card><CardHeader icon={Plus} title="Add a transaction" /><AddTransaction onDone={refresh} /></Card>
              <Card>
                <CardHeader title={`Your transactions (${t.data?.transactions.length ?? 0})`}
                  action={t.data?.transactions.length > 0 && <Button size="sm" variant="subtle" onClick={async () => { if (window.confirm("Delete ALL real transactions? This can't be undone.")) { await api("/real/transactions/delete-all", { body: { confirm: "DELETE" } }); refresh(); } }}>Delete all</Button>} />
                {d.warnings.length > 0 && <div className="mb-3 space-y-1">{d.warnings.map((w, i) => <p key={i} className="rounded-lg bg-amber-500/10 p-2 text-xs text-amber-800 dark:text-amber-200">⚠ {w.text}</p>)}</div>}
                {!t.data?.transactions.length ? <EmptyState title="No transactions yet" /> : (
                  <div className="-mx-5 overflow-x-auto px-5">
                    <table className="w-full min-w-[680px] text-sm [&_td+td]:pl-3 [&_th+th]:pl-3">
                      <thead><tr className="text-left text-xs text-muted"><th className="py-2 font-medium">Date</th><th className="font-medium">Type</th><th className="font-medium">Coin</th><th className="text-right font-medium">Quantity</th><th className="text-right font-medium">Total</th><th className="text-right font-medium">Fee</th><th className="text-right font-medium">TDS</th><th className="font-medium">Exchange</th><th><span className="sr-only">Delete</span></th></tr></thead>
                      <tbody className="divide-y divide-line">
                        {t.data.transactions.map((x) => (
                          <tr key={x._id}>
                            <td className="py-2 text-xs">{new Date(x.date).toLocaleDateString("en-IN")}</td>
                            <td><Badge tone={x.type === "buy" ? "up" : "down"}>{x.type}</Badge></td>
                            <td className="font-medium">{x.symbol}</td>
                            <td className="num text-right">{qty(x.units / 1e8)}</td>
                            <td className="num text-right">{inr(x.totalPaise)}</td>
                            <td className="num text-right">{inr(x.feePaise)}</td>
                            <td className="num text-right">{inr(x.tdsPaise)}</td>
                            <td className="text-xs text-muted">{x.exchange || "—"}</td>
                            <td><button onClick={async () => { await api(`/real/transactions/${x._id}`, { method: "DELETE" }); refresh(); }} aria-label="Delete transaction" className="p-1 text-muted hover:text-rose-500"><Trash2 size={14} /></button></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Card>
            </div>
          )}

          {tab === "tax" && (
            <div className="space-y-4">
              {!d.years.length ? (
                <Card><EmptyState icon={FileText} title="No sales recorded yet">Tax applies when you sell or swap crypto. Add your sells in the Transactions tab.</EmptyState></Card>
              ) : (
                <>
                  <Card>
                    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                      <label className="flex items-center gap-2 text-sm">Financial year
                        <Select className="h-9 w-32" value={year.fy} onChange={(e) => setFy(e.target.value)}>{d.years.map((y) => <option key={y.fy} value={y.fy}>FY {y.fy}</option>)}</Select>
                      </label>
                      <Link to={`/app/real/report?fy=${year.fy}`} className="inline-flex h-9 items-center gap-2 rounded-xl bg-btc px-4 text-sm font-semibold text-navy-950 hover:bg-btc-soft"><FileText size={15} /> Tax report (PDF)</Link>
                    </div>
                    <div className="grid grid-cols-2 gap-5 md:grid-cols-4">
                      <Stat label="Sale value" value={inr(year.proceedsPaise, 0)} sub={`${year.sells} sale${year.sells === 1 ? "" : "s"}`} />
                      <Stat label="Taxable gains" value={inr(year.taxablePaise, 0)} />
                      <Stat label="Losses (not deductible)" value={inr(year.lossesPaise, 0)} sub="Can't be set off under 115BBH" />
                      <Stat label="Tax @30% + 4% cess" value={inr(year.totalTaxPaise, 0)} sub={`${inr(year.taxPaise, 0)} + ${inr(year.cessPaise, 0)}`} />
                      <Stat label="TDS already deducted" value={inr(year.tdsPaise, 0)} sub="Claim as credit when filing" />
                      <Stat label="Estimated still payable" value={inr(Math.max(0, year.netAfterTdsPaise), 0)} sub={year.netAfterTdsPaise < 0 ? `Refund of ${inr(-year.netAfterTdsPaise, 0)} may be due` : "After TDS credit"} tone={year.netAfterTdsPaise > 0 ? "down" : undefined} />
                    </div>
                  </Card>
                  <Card>
                    <CardHeader title="Gain or loss on each sale" sub="Cost matched oldest-first (FIFO); buy fees included in cost" />
                    <div className="-mx-5 overflow-x-auto px-5">
                      <table className="w-full min-w-[600px] text-sm [&_td+td]:pl-4 [&_th+th]:pl-4">
                        <thead><tr className="text-left text-xs text-muted"><th className="py-2 font-medium">Date</th><th className="font-medium">Coin</th><th className="text-right font-medium">Quantity</th><th className="text-right font-medium">Sale value</th><th className="text-right font-medium">Cost</th><th className="text-right font-medium">Gain / loss</th></tr></thead>
                        <tbody className="divide-y divide-line">
                          {disposals.map((x) => (
                            <tr key={String(x.txId)}>
                              <td className="py-2 text-xs">{new Date(x.date).toLocaleDateString("en-IN")}</td><td className="font-medium">{x.symbol}</td>
                              <td className="num text-right">{qty(x.units / 1e8)}</td><td className="num text-right">{inr(x.proceedsPaise)}</td><td className="num text-right">{inr(x.costPaise)}</td>
                              <td className={cx("num text-right", x.gainPaise >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400")}>{signedInr(x.gainPaise)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </Card>
                </>
              )}
              <p className="text-xs text-muted">{d.disclaimer}</p>
            </div>
          )}
        </>
      )}
    </div>
  );
}
