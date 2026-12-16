'use client';

import { FormEvent, useState } from 'react';
import { api } from '@/lib/api';
import { useApi } from '@/lib/useApi';
import { fmt, toMinor } from '@/lib/money';
import type { Dashboard } from '@/lib/types';
import { useSession } from '@/components/AppShell';

interface Goal {
  _id: string;
  name: string;
  jar: string;
  targetAmount: number;
  targetDate?: string;
  saved: number;
  remaining: number;
  progress: number;
  monthlyRate: number;
  monthsToGo: number | null;
  estimatedDate: string | null;
  onTrack: boolean | null;
}

interface WhatIf {
  from: string;
  to: string;
  monthlyShift: number;
  goals: { goal: string; before: { estimatedDate: string | null }; after: { estimatedDate: string | null }; monthsSooner: number | null }[];
}

export default function GoalsPage() {
  const { me } = useSession();
  const goals = useApi<Goal[]>('/goals');
  const dash = useApi<Dashboard>('/dashboard');
  const jars = dash.data?.jars ?? [];
  const [form, setForm] = useState({ name: '', jar: '', amount: '', date: '' });
  const [error, setError] = useState('');
  const [wi, setWi] = useState({ from: '', to: '', percent: '5' });
  const [whatIf, setWhatIf] = useState<WhatIf | null>(null);

  async function add(e: FormEvent) {
    e.preventDefault();
    const target = toMinor(form.amount);
    const jar = form.jar || jars.find((j) => j.key === 'big')?._id;
    if (!target || !jar) return setError('Name, jar and amount are required');
    try {
      await api('/goals', { method: 'POST', body: { name: form.name, jar, targetAmount: target, ...(form.date ? { targetDate: form.date } : {}) } });
      setForm({ name: '', jar: '', amount: '', date: '' });
      setError('');
      await goals.reload();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function remove(id: string) {
    await api(`/goals/${id}`, { method: 'DELETE' });
    await goals.reload();
  }

  async function runWhatIf(e: FormEvent) {
    e.preventDefault();
    try {
      const from = wi.from || jars.find((j) => j.key === 'fun')?._id;
      const to = wi.to || jars.find((j) => j.key === 'future')?._id;
      const percentBp = Math.round(Number(wi.percent) * 100);
      setWhatIf(await api<WhatIf>(`/goals/what-if?from=${from}&to=${to}&percentBp=${percentBp}`));
      setError('');
    } catch (err) {
      setError((err as Error).message);
    }
  }

  const jarLabel = (id: string) => {
    const j = jars.find((x) => x._id === id);
    return j ? j.name : '';
  };

  return (
    <>
      <header className="title-row">
        <div>
          <h1>Goals</h1>
          <p className="sub">Targets inside a jar, with the month you will reach them at your current pace</p>
        </div>
      </header>
      <ul className="list">
        {goals.data?.map((g) => (
          <li key={g._id} className="panel stack">
            <div className="row between">
              <h3 dir="auto">{g.name}</h3>
              <span className="muted small">{jarLabel(g.jar)}</span>
            </div>
            <div className="bar"><div style={{ width: `${Math.round(g.progress * 100)}%` }} /></div>
            <div className="row between small">
              <span>{fmt(g.saved, me.currency)} of {fmt(g.targetAmount, me.currency)} ({Math.round(g.progress * 100)}%)</span>
              <span className={g.onTrack === false ? 'error' : 'muted'}>
                {g.remaining <= 0
                  ? 'Reached'
                  : g.estimatedDate
                    ? `${g.onTrack === false ? 'Behind: ' : ''}reached about ${g.estimatedDate}`
                    : 'The jar is not growing'}
                {g.targetDate && g.remaining > 0 && ` · target ${g.targetDate.slice(0, 7)}`}
              </span>
            </div>
            <div className="row between">
              <span className="muted small">Growing {fmt(g.monthlyRate, me.currency)}/month</span>
              <button className="link small" onClick={() => remove(g._id)}>Delete</button>
            </div>
          </li>
        ))}
        {goals.data?.length === 0 && <p className="empty">No goals yet. Try “Car, 300,000 by 2028” in Big Purchases.</p>}
      </ul>

      <div className="grid-main">
      <form className="panel stack" onSubmit={add}>
        <h3>New goal</h3>
        <input placeholder="Name (e.g. Car)" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <div className="grid2">
          <select value={form.jar} onChange={(e) => setForm({ ...form, jar: e.target.value })}>
            <option value="">Big Purchases</option>
            {jars.map((j) => <option key={j._id} value={j._id}>{j.name}</option>)}
          </select>
          <input inputMode="decimal" placeholder="Target amount" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
        </div>
        <label>Target date (optional)<input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></label>
        <div><button className="primary">Add goal</button></div>
      </form>

      <form className="panel stack" onSubmit={runWhatIf}>
        <h3>What if I change the split?</h3>
        <div className="grid3">
          <label>
            Move (%)
            <input inputMode="decimal" value={wi.percent} onChange={(e) => setWi({ ...wi, percent: e.target.value })} />
          </label>
          <label>
            From
          <select value={wi.from} onChange={(e) => setWi({ ...wi, from: e.target.value })}>
            <option value="">Fun</option>
            {jars.map((j) => <option key={j._id} value={j._id}>{j.name}</option>)}
          </select>
          </label>
          <label>
            To
          <select value={wi.to} onChange={(e) => setWi({ ...wi, to: e.target.value })}>
            <option value="">Future Project</option>
            {jars.map((j) => <option key={j._id} value={j._id}>{j.name}</option>)}
          </select>
          </label>
        </div>
        <div><button className="secondary">Calculate</button></div>
        {whatIf && (
          <div className="stack">
            <p className="muted small">That moves about {fmt(whatIf.monthlyShift, me.currency)} a month from {whatIf.from} to {whatIf.to}.</p>
            {whatIf.goals.map((g) => (
              <p key={g.goal}>
                <b>{g.goal}</b>: {g.before.estimatedDate ?? 'never'} → {g.after.estimatedDate ?? 'never'}
                {g.monthsSooner ? ` (${Math.abs(g.monthsSooner)} months ${g.monthsSooner > 0 ? 'earlier' : 'later'})` : ''}
              </p>
            ))}
          </div>
        )}
      </form>
      </div>
      {error && <p className="error">{error}</p>}
    </>
  );
}
