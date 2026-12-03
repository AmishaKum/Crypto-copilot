import { Link, useSearchParams } from "react-router-dom";
import { ArrowLeft, Printer } from "lucide-react";
import { useApi } from "../lib/useApi";
import { useAuth } from "../context/AuthContext";
import { inr, signedInr, qty } from "../lib/inr";
import { ErrorState, Skeleton } from "../components/ui";

export default function TaxReport() {
  const fy = useSearchParams()[0].get("fy");
  const { user } = useAuth();
  const { data: d, error, loading } = useApi("/real/summary");
  if (loading) return <div className="p-8"><Skeleton className="h-96" /></div>;
  if (error) return <div className="p-8"><ErrorState error={error} /></div>;
  const y = d.years.find((x) => x.fy === fy) || d.years[0];
  const rows = d.disposals.filter((x) => x.fy === y?.fy);

  return (
    <div className="min-h-screen bg-white text-slate-900">
      <div className="mx-auto max-w-3xl p-8 print:p-0">
        <div className="mb-6 flex items-center justify-between print:hidden">
          <Link to="/app/real" className="inline-flex items-center gap-1 text-sm text-amber-700"><ArrowLeft size={14} /> Back</Link>
          <button onClick={() => window.print()} className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-slate-900"><Printer size={15} /> Print / Save as PDF</button>
        </div>
        <header className="border-b-2 border-amber-500 pb-3">
          <p className="text-sm font-bold">₿ Crypto Copilot</p>
          <h1 className="mt-1 text-2xl font-bold">Crypto (VDA) Tax Summary: FY {y?.fy || "—"}</h1>
          <p className="text-sm text-slate-600">Prepared for {user?.name} on {new Date().toLocaleDateString("en-IN")} · Section 115BBH estimate</p>
        </header>
        {!y ? <p className="mt-6">No sales recorded.</p> : (
          <>
            <table className="mt-6 w-full text-sm">
              <tbody className="[&_td]:border-b [&_td]:border-slate-200 [&_td]:py-1.5">
                <tr><td>Number of sales</td><td className="text-right">{y.sells}</td></tr>
                <tr><td>Total sale value</td><td className="text-right">{inr(y.proceedsPaise)}</td></tr>
                <tr><td>Total cost of acquisition (FIFO)</td><td className="text-right">{inr(y.costPaise)}</td></tr>
                <tr><td>Total gains (taxable)</td><td className="text-right">{inr(y.taxablePaise)}</td></tr>
                <tr><td>Total losses (not deductible, not carried forward)</td><td className="text-right">{inr(y.lossesPaise)}</td></tr>
                <tr><td>Tax at 30%</td><td className="text-right">{inr(y.taxPaise)}</td></tr>
                <tr><td>Health &amp; education cess at 4%</td><td className="text-right">{inr(y.cessPaise)}</td></tr>
                <tr className="font-bold"><td>Total estimated tax</td><td className="text-right">{inr(y.totalTaxPaise)}</td></tr>
                <tr><td>TDS deducted by exchanges (1%), claimable</td><td className="text-right">{inr(y.tdsPaise)}</td></tr>
                <tr className="font-bold"><td>{y.netAfterTdsPaise >= 0 ? "Estimated balance payable" : "Estimated refund due"}</td><td className="text-right">{inr(Math.abs(y.netAfterTdsPaise))}</td></tr>
              </tbody>
            </table>
            <h2 className="mt-8 text-lg font-bold">Transaction-wise gains (Schedule VDA)</h2>
            <table className="mt-2 w-full text-xs">
              <thead><tr className="border-b-2 border-slate-300 text-left"><th className="py-1">Date of transfer</th><th>Asset</th><th className="text-right">Quantity</th><th className="text-right">Sale consideration</th><th className="text-right">Cost of acquisition</th><th className="text-right">Income</th></tr></thead>
              <tbody className="[&_td]:border-b [&_td]:border-slate-100 [&_td]:py-1">
                {rows.map((x) => (
                  <tr key={String(x.txId)}><td>{new Date(x.date).toLocaleDateString("en-IN")}</td><td>{x.symbol}</td><td className="text-right">{qty(x.units / 1e8)}</td><td className="text-right">{inr(x.proceedsPaise)}</td><td className="text-right">{inr(x.costPaise)}</td><td className="text-right">{signedInr(x.gainPaise)}</td></tr>
                ))}
              </tbody>
            </table>
          </>
        )}
        {d.warnings.length > 0 && <div className="mt-6 text-xs text-amber-800">{d.warnings.map((w, i) => <p key={i}>⚠ {w.text}</p>)}</div>}
        <p className="mt-8 text-[11px] leading-relaxed text-slate-500">
          This is an educational estimate generated from transactions you entered or imported. It assumes FIFO cost matching, includes buy-side fees in the cost
          of acquisition, ignores surcharge, and does not cover gifts, airdrops, mining, staking, or crypto-to-crypto swaps. It is not tax advice.
          Please verify with a chartered accountant before filing.
        </p>
      </div>
    </div>
  );
}
