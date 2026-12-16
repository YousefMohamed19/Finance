'use client';

import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api } from '@/lib/api';
import { useApi } from '@/lib/useApi';
import { fmt } from '@/lib/money';
import { useSession } from '@/components/AppShell';

interface Source {
  id: string | null;
  name: string;
  total: number;
  byMonth: Record<string, number>;
  trend: 'growing' | 'shrinking' | 'steady' | 'new' | 'stopped';
  changePct: number | null;
}

interface Summary {
  month: string;
  totalIncome: number;
  totalSpent: number;
  jars: { jar: string; name: string; icon: string; inflow: number; spent: number; overspent: boolean }[];
  destinations: { name: string; total: number; count: number }[];
  subscriptions: { id: string; name: string; monthlyCost: number; yearlyCost: number; jar: string; review: boolean }[];
  lines: string[];
}

interface ByPayment {
  key: string;
  label: string;
  total: number;
  count: number;
  sharePct: number;
}

// One data hue (the main series) and one grey (the comparison), as in the rest of the app.
const DATA = '#1d5fbf';
const GREY = '#a3a8b0';
const TREND: Record<Source['trend'], string> = { growing: 'Growing', shrinking: 'Shrinking', steady: 'Steady', new: 'New', stopped: 'Stopped' };
const axis = { fontSize: 12, fill: '#6b6b6b' };
const compact = (v: number) => (Math.abs(v) >= 1000 ? `${Math.round(v / 100) / 10}k` : String(v));

function thisMonth() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export default function InsightsPage() {
  const { me } = useSession();
  const [month, setMonth] = useState(thisMonth());
  const income = useApi<{ months: string[]; sources: Source[] }>('/insights/income-by-source?months=12');
  const summary = useApi<Summary>(`/insights/monthly?month=${month}`);
  const byPayment = useApi<ByPayment[]>(`/insights/spending-by-payment-method?month=${month}`);
  const major = (v: number) => Math.round(v / 100);
  const [saved, setSaved] = useState(false);

  const incomeRows = income.data?.months.map((m) => ({
    month: new Date(`${m}-01T12:00:00`).toLocaleDateString('en-GB', { month: 'short' }),
    Income: major(income.data!.sources.reduce((t, s) => t + (s.byMonth[m] ?? 0), 0)),
  }));
  const jarRows = summary.data?.jars.map((j) => ({ name: j.name, Added: major(j.inflow), Spent: major(j.spent) }));
  const yearTotal = income.data?.sources.reduce((t, s) => t + s.total, 0) ?? 0;

  async function saveReport() {
    await api(`/insights/reports?month=${month}`, { method: 'POST' });
    setSaved(true);
  }

  return (
    <>
      <header className="title-row">
        <div>
          <h1>Insights</h1>
          <p className="sub">Where money comes from, where it goes, and how you pay</p>
        </div>
        <div className="title-actions">
          <input aria-label="Month" type="month" value={month} onChange={(e) => { setMonth(e.target.value); setSaved(false); }} style={{ width: 'auto' }} />
        </div>
      </header>

      <section className="panel" aria-labelledby="month-h">
        <div className="panel-head">
          <h3 id="month-h">{new Date(`${month}-01T12:00:00`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</h3>
          <button className="link small" onClick={saveReport} disabled={saved}>{saved ? 'Saved as a report' : 'Save as a report'}</button>
        </div>
        {summary.data && (
          <div className="kpis" style={{ '--n': 3 } as React.CSSProperties}>
            <div>
              <div className="kpi-label">Came in</div>
              <div className="kpi-value">{fmt(summary.data.totalIncome, me.currency)}</div>
            </div>
            <div>
              <div className="kpi-label">Went out</div>
              <div className="kpi-value">{fmt(summary.data.totalSpent, me.currency)}</div>
            </div>
            <div>
              <div className="kpi-label">Kept</div>
              <div className={`kpi-value ${summary.data.totalIncome - summary.data.totalSpent < 0 ? 'negative-figure' : ''}`}>
                {fmt(summary.data.totalIncome - summary.data.totalSpent, me.currency)}
              </div>
            </div>
          </div>
        )}
        {!!summary.data?.lines.length && (
          <ul className="plain lines" style={{ marginTop: 20 }}>
            {summary.data.lines.map((l, i) => <li key={i} dir="auto">{l.replace(/^[\p{Extended_Pictographic}\uFE0F\s]+/u, '')}</li>)}
          </ul>
        )}
      </section>

      <div className="grid-main">
        <section className="panel" aria-labelledby="jars-h">
          <div className="panel-head">
            <h3 id="jars-h">Each jar this month</h3>
            <span className="row small muted" style={{ gap: 12 }}>
              <span className="row" style={{ gap: 6 }}><i style={{ width: 8, height: 8, background: GREY, borderRadius: 2, display: 'inline-block' }} />Added</span>
              <span className="row" style={{ gap: 6 }}><i style={{ width: 8, height: 8, background: DATA, borderRadius: 2, display: 'inline-block' }} />Spent</span>
            </span>
          </div>
          <div className="chart">
            <ResponsiveContainer width="100%" height={300}>
              <BarChart data={jarRows} layout="vertical" margin={{ left: 8, right: 8 }} barGap={2}>
                <CartesianGrid horizontal={false} stroke="#e5e5e5" strokeDasharray="2 4" />
                <XAxis type="number" tick={axis} axisLine={false} tickLine={false} tickFormatter={compact} />
                <YAxis type="category" dataKey="name" tick={axis} width={110} axisLine={false} tickLine={false} />
                <Tooltip cursor={{ fill: 'rgba(0,0,0,0.04)' }} formatter={(v: number) => `${v.toLocaleString()} ${me.currency}`} />
                <Bar dataKey="Added" fill={GREY} barSize={8} radius={[0, 2, 2, 0]} />
                <Bar dataKey="Spent" fill={DATA} barSize={8} radius={[0, 2, 2, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="panel" aria-labelledby="pay-h">
          <div className="panel-head">
            <h3 id="pay-h">How you paid</h3>
            <span className="sub">{summary.data ? fmt(summary.data.totalSpent, me.currency) : ''}</span>
          </div>
          {byPayment.data?.length ? (
            <ul className="plain" style={{ gap: 14 }}>
              {byPayment.data.map((p) => (
                <li key={p.key} className="stack" style={{ gap: 6 }}>
                  <div className="row between">
                    <span>{p.key === 'unknown' ? 'Not set' : p.label} <span className="muted small">· {p.count}</span></span>
                    <span className="num">{fmt(p.total, me.currency)} <span className="muted small">{p.sharePct}%</span></span>
                  </div>
                  <div className="bar"><div style={{ width: `${p.sharePct}%`, background: p.key === 'unknown' ? GREY : undefined }} /></div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="empty small">No spending this month yet. Card, cash, InstaPay and wallet totals appear here.</p>
          )}
          <h3 style={{ marginTop: 28, marginBottom: 8 }}>Where it went</h3>
          {summary.data?.destinations.length ? (
            <div>
              {summary.data.destinations.slice(0, 6).map((d) => (
                <div key={d.name} className="kv">
                  <span dir="auto">{d.name} <span className="muted small">· {d.count}</span></span>
                  <span>{fmt(d.total, me.currency)}</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="empty small">Shops, apps and people you paid this month appear here.</p>
          )}
        </section>
      </div>

      <section className="panel" aria-labelledby="income-h">
        <div className="panel-head">
          <h3 id="income-h">Income, last 12 months</h3>
          <span className="sub">{fmt(yearTotal, me.currency)} in total</span>
        </div>
        <div className="grid-main">
          <div className="chart">
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={incomeRows} margin={{ left: 0, right: 8, top: 8 }}>
                <CartesianGrid vertical={false} stroke="#e5e5e5" strokeDasharray="2 4" />
                <XAxis dataKey="month" tick={axis} axisLine={false} tickLine={false} interval="preserveStartEnd" />
                <YAxis tick={axis} width={44} axisLine={false} tickLine={false} tickFormatter={compact} />
                <Tooltip cursor={{ fill: 'rgba(0,0,0,0.04)' }} formatter={(v: number) => `${v.toLocaleString()} ${me.currency}`} />
                <Bar dataKey="Income" fill={DATA} radius={[2, 2, 0, 0]} maxBarSize={28} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div>
            <h4 style={{ marginBottom: 4 }}>By source</h4>
            {income.data?.sources.length ? (
              income.data.sources.slice(0, 6).map((s) => (
                <div key={s.name} className="kv">
                  <span dir="auto">
                    {s.name}
                    <span className={`small ${s.trend === 'shrinking' || s.trend === 'stopped' ? 'negative-figure' : 'muted'}`}>
                      {' '}· {TREND[s.trend]}{s.changePct !== null ? ` ${s.changePct > 0 ? '+' : ''}${s.changePct}% vs the 3 months before` : ''}
                    </span>
                  </span>
                  <span>{fmt(s.total, me.currency)}</span>
                </div>
              ))
            ) : (
              <p className="empty small">Salary, freelance clients and side projects appear here once income is logged.</p>
            )}
          </div>
        </div>
      </section>

      {!!summary.data?.subscriptions.length && (
        <section className="panel" aria-labelledby="subs-h">
          <div className="panel-head">
            <h3 id="subs-h">Subscriptions</h3>
            <span className="sub">{fmt(summary.data.subscriptions.reduce((t, x) => t + x.yearlyCost, 0), me.currency)} a year</span>
          </div>
          {summary.data.subscriptions.map((x) => (
            <div key={x.id} className="kv">
              <span>{x.name} <span className="muted small">· {x.jar}</span> {x.review && <span className="pill warning">Review</span>}</span>
              <span>{fmt(x.monthlyCost, me.currency)} / month</span>
            </div>
          ))}
        </section>
      )}
    </>
  );
}
