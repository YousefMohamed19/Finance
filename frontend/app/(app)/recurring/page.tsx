'use client';

import { FormEvent, useState } from 'react';
import { api } from '@/lib/api';
import { useApi } from '@/lib/useApi';
import { fmt, toMinor, today } from '@/lib/money';
import type { Dashboard } from '@/lib/types';
import { useSession } from '@/components/AppShell';

interface Rule {
  _id: string;
  name: string;
  type: 'income' | 'expense';
  amount: number;
  jar?: string;
  interval: 'weekly' | 'monthly' | 'yearly';
  nextDate: string;
  remindDaysBefore: number;
  active: boolean;
}

const PER_MONTH = { weekly: 52 / 12, monthly: 1, yearly: 1 / 12 } as const;
const UNIT = { weekly: 'week', monthly: 'month', yearly: 'year' } as const;

export default function RecurringPage() {
  const { me } = useSession();
  const rules = useApi<Rule[]>('/recurring');
  const dash = useApi<Dashboard>('/dashboard');
  const jars = dash.data?.jars ?? [];
  const [form, setForm] = useState({ name: '', type: 'expense', amount: '', jar: '', interval: 'monthly', startDate: today(), remind: '2' });
  const [error, setError] = useState('');

  async function add(e: FormEvent) {
    e.preventDefault();
    const amount = toMinor(form.amount);
    if (!amount) return setError('Enter an amount');
    const jar = form.jar || jars.find((j) => j.key === 'fun')?._id;
    try {
      await api('/recurring', {
        method: 'POST',
        body: {
          name: form.name,
          type: form.type,
          amount,
          ...(form.type === 'expense' ? { jar } : {}),
          counterparty: form.name,
          interval: form.interval,
          startDate: form.startDate,
          remindDaysBefore: Number(form.remind),
        },
      });
      setForm({ ...form, name: '', amount: '' });
      setError('');
      await rules.reload();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function toggle(r: Rule) {
    await api(`/recurring/${r._id}`, { method: 'PATCH', body: { active: !r.active } });
    await rules.reload();
  }

  async function remove(r: Rule) {
    if (!confirm(`Delete ${r.name}? Past transactions stay.`)) return;
    await api(`/recurring/${r._id}`, { method: 'DELETE' });
    await rules.reload();
  }

  const jarLabel = (id?: string) => {
    const j = jars.find((x) => x._id === id);
    return j ? j.name : 'Split across jars';
  };

  return (
    <>
      <header className="title-row">
        <div>
          <h1>Subscriptions</h1>
          <p className="sub">
            Logged by themselves on their date, with a reminder before each renewal
            {rules.data?.length
              ? ` · ${fmt(rules.data.filter((r) => r.active && r.type === 'expense').reduce((t, r) => t + r.amount * PER_MONTH[r.interval], 0), me.currency)} a month`
              : ''}
          </p>
        </div>
      </header>
      <section className="panel flush" aria-label="Recurring items">
        <ul className="rows">
          {rules.data?.map((r) => (
            <li key={r._id} className={r.active ? '' : 'faded'}>
              <div className="ledger-row" style={{ gridTemplateColumns: 'minmax(0,1fr) auto' }}>
                <span style={{ minWidth: 0 }}>
                  <span className="row-title" style={{ display: 'block' }} dir="auto">{r.name}{!r.active && <span className="pill" style={{ marginLeft: 8 }}>Paused</span>}</span>
                  <span className="row-sub" style={{ display: 'block' }}>
                    {jarLabel(r.jar)} · next {new Date(r.nextDate).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}
                  </span>
                </span>
                <span className="row-figure">
                  <span className={`amount ${r.type === 'income' ? 'in' : 'out'}`} style={{ display: 'block' }}>
                    {r.type === 'income' ? '+' : ''}{fmt(r.amount, me.currency)} <span className="muted small">/ {UNIT[r.interval]}</span>
                  </span>
                  <span className="row-actions">
                    <button className="link small" onClick={() => toggle(r)}>{r.active ? 'Pause' : 'Resume'}</button>
                    <button className="link small danger" onClick={() => remove(r)}>Delete</button>
                  </span>
                </span>
              </div>
            </li>
          ))}
        </ul>
        {rules.data?.length === 0 && <p className="empty" style={{ margin: 20 }}>Nothing recurring yet. Add Netflix, the gym, rent or your salary below.</p>}
      </section>
      <form className="panel stack" onSubmit={add}>
        <h3>Add a recurring item</h3>
        <div className="grid2">
          <input placeholder="Name (Netflix, Gym, Rent, Salary…)" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <input inputMode="decimal" placeholder="Amount" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
        </div>
        <div className="grid3">
          <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
            <option value="expense">Expense</option>
            <option value="income">Income</option>
          </select>
          <select value={form.interval} onChange={(e) => setForm({ ...form, interval: e.target.value })}>
            <option value="weekly">Weekly</option>
            <option value="monthly">Monthly</option>
            <option value="yearly">Yearly</option>
          </select>
          {form.type === 'expense' && (
            <select value={form.jar} onChange={(e) => setForm({ ...form, jar: e.target.value })}>
              <option value="">Fun</option>
              {jars.map((j) => <option key={j._id} value={j._id}>{j.name}</option>)}
            </select>
          )}
        </div>
        <div className="grid2">
          <label>Next date<input type="date" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} /></label>
          <label>Remind days before<input type="number" min={0} max={30} value={form.remind} onChange={(e) => setForm({ ...form, remind: e.target.value })} /></label>
        </div>
        {error && <p className="error">{error}</p>}
        <div><button className="primary">Add</button></div>
      </form>
    </>
  );
}
