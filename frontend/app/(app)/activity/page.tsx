'use client';

import { FormEvent, Suspense, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { api } from '@/lib/api';
import { useApi } from '@/lib/useApi';
import { fmt, toMinor, today } from '@/lib/money';
import type { Dashboard, Tx } from '@/lib/types';
import { useSession } from '@/components/AppShell';
import PaymentPicker from '@/components/PaymentPicker';
import { hasPayment, METHODS, Payment, PaymentCard, paymentLabel } from '@/lib/payment';
import Icon from '@/components/Icon';

type Kind = 'expense' | 'income' | 'transfer';

function NewEntry({ kind, jars, cards, onDone, onCancel }: { kind: Kind; jars: Dashboard['jars']; cards: PaymentCard[]; onDone: () => void; onCancel: () => void }) {
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(today());
  const [jar, setJar] = useState(jars.find((j) => j.key === 'me')?._id ?? jars[0]?._id ?? '');
  const [toJar, setToJar] = useState(jars[1]?._id ?? '');
  const [counterparty, setCounterparty] = useState('');
  const [note, setNote] = useState('');
  const [payment, setPayment] = useState<Payment | null>(null);
  const [error, setError] = useState('');

  async function submit(e: FormEvent) {
    e.preventDefault();
    const minor = toMinor(amount);
    if (!minor) return setError('Enter an amount');
    const base = { amount: minor, date, ...(note ? { note } : {}) };
    try {
      if (kind === 'transfer') await api('/transactions/transfer', { method: 'POST', body: { ...base, fromJar: jar, toJar } });
      else
        await api(`/transactions/${kind}`, {
          method: 'POST',
          body: { ...base, ...(kind === 'expense' ? { jar } : {}), ...(counterparty ? { counterparty } : {}), ...(payment ? { payment } : {}) },
        });
      onDone();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <form className="panel stack" onSubmit={submit} aria-label={`New ${kind}`}>
      <h3>{kind === 'expense' ? 'New expense' : kind === 'income' ? 'New income' : 'Move money between jars'}</h3>
      <div className="grid2">
        <label>Amount<input inputMode="decimal" autoFocus value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
        <label>Date<input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
      </div>
      {kind !== 'income' && (
        <div className="grid2">
          <label>
            {kind === 'transfer' ? 'From jar' : 'Jar'}
            <select value={jar} onChange={(e) => setJar(e.target.value)}>
              {jars.map((j) => <option key={j._id} value={j._id}>{j.name}</option>)}
            </select>
          </label>
          {kind === 'transfer' && (
            <label>
              To jar
              <select value={toJar} onChange={(e) => setToJar(e.target.value)}>
                {jars.map((j) => <option key={j._id} value={j._id}>{j.name}</option>)}
              </select>
            </label>
          )}
        </div>
      )}
      {kind !== 'transfer' && (
        <label>
          {kind === 'income' ? 'Source (employer, client…)' : 'Destination (shop, Uber, Netflix…)'}
          <input value={counterparty} onChange={(e) => setCounterparty(e.target.value)} />
        </label>
      )}
      {kind !== 'transfer' && (
        <label>
          {kind === 'income' ? 'Received via' : 'Paid with'}
          <PaymentPicker value={payment} onChange={setPayment} cards={cards} />
        </label>
      )}
      <label>Note<input value={note} onChange={(e) => setNote(e.target.value)} /></label>
      {kind === 'income' && <p className="hint">Income is split across your 7 jars by your current split.</p>}
      {error && <p className="error">{error}</p>}
      <div className="row">
        <button className="primary">{kind === 'transfer' ? 'Move' : `Save ${kind}`}</button>
        <button type="button" className="secondary" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

function Activity() {
  const { me, reloadCounts } = useSession();
  const router = useRouter();
  const params = useSearchParams();
  const jarFilter = params.get('jar') ?? '';
  const [kind, setKind] = useState<Kind | null>((params.get('new') as Kind) ?? null);
  const [type, setType] = useState('');
  const [method, setMethod] = useState('');
  const [deleted, setDeleted] = useState(false);
  const cards = useApi<PaymentCard[]>('/payment-cards');
  const dash = useApi<Dashboard>('/dashboard');
  const query = useMemo(() => {
    const q = new URLSearchParams({ limit: '100' });
    if (jarFilter) q.set('jar', jarFilter);
    if (type) q.set('type', type);
    if (deleted) q.set('deleted', 'true');
    if (method) q.set('paymentMethod', method);
    return `/transactions?${q}`;
  }, [jarFilter, type, deleted, method]);
  const list = useApi<{ total: number; items: Tx[] }>(query);
  const jarById = new Map(dash.data?.jars.map((j) => [j._id, j]) ?? []);
  const jar = jarFilter ? jarById.get(jarFilter) : undefined;

  async function toggleDelete(t: Tx) {
    await api(t.deletedAt ? `/transactions/${t._id}/restore` : `/transactions/${t._id}`, { method: t.deletedAt ? 'POST' : 'DELETE' });
    await Promise.all([list.reload(), dash.reload()]);
  }

  function title(t: Tx) {
    if (t.type === 'transfer') return `${jarById.get(t.fromJar!)?.name ?? 'Jar'} → ${jarById.get(t.toJar!)?.name ?? 'Jar'}`;
    return t.counterparty?.name ?? (t.type === 'income' ? 'Income' : 'Expense');
  }

  function sub(t: Tx) {
    const where = t.type === 'expense' ? jarById.get(t.jar!)?.name : t.type === 'income' ? 'Split across jars' : 'Moved between jars';
    return [where, hasPayment(t.payment) ? paymentLabel(t.payment, cards.data ?? []) : null, ORIGIN[t.origin]].filter(Boolean).join(' · ');
  }

  // A jar view shows only what touched that jar: its share of each income, not the whole income.
  function shown(t: Tx) {
    if (jar && t.type === 'income') return t.splits?.find((s) => s.jar === jar._id)?.amount ?? t.amount;
    return t.amount;
  }

  // Group rows by day, newest first; each day keeps its own header.
  const days = new Map<string, Tx[]>();
  for (const t of list.data?.items ?? []) {
    const d = t.date.slice(0, 10);
    days.set(d, [...(days.get(d) ?? []), t]);
  }

  return (
    <>
      <header className="title-row">
        <div>
          <h1>{jar ? jar.name : 'Activity'}</h1>
          <p className="sub">
            {jar
              ? `${fmt(jar.balance, me.currency)} in this jar now`
              : list.data
                ? `${list.data.total} ${list.data.total === 1 ? 'entry' : 'entries'}${type || method ? ' match the filters' : ''}`
                : 'Everything that came in, went out or moved'}
          </p>
        </div>
        <div className="title-actions">
          {(['expense', 'income', 'transfer'] as Kind[]).map((k) => (
            <button key={k} className={kind === k ? 'primary small' : 'secondary small'} onClick={() => setKind(kind === k ? null : k)} aria-pressed={kind === k}>
              {k === 'transfer' ? <Icon name="swap" /> : <Icon name="plus" />}
              {k === 'expense' ? 'Expense' : k === 'income' ? 'Income' : 'Move'}
            </button>
          ))}
        </div>
      </header>

      {kind && dash.data && (
        <NewEntry
          key={kind}
          kind={kind}
          jars={dash.data.jars}
          cards={cards.data ?? []}
          onCancel={() => setKind(null)}
          onDone={() => {
            setKind(null);
            void list.reload();
            void dash.reload();
            void reloadCounts();
          }}
        />
      )}

      <section className="panel flush" aria-label="Entries">
        <div className="panel-head" style={{ flexWrap: 'wrap', paddingBottom: 8 }}>
          <div className="row wrap" style={{ gap: 8 }}>
            {jar && (
              <button className="secondary small" onClick={() => router.replace('/activity')}>
                {jar.name} <Icon name="x" />
              </button>
            )}
            <select aria-label="Type" value={type} onChange={(e) => setType(e.target.value)} style={{ width: 'auto', height: 32 }}>
              <option value="">All types</option>
              <option value="income">Income</option>
              <option value="expense">Expenses</option>
              <option value="transfer">Moves</option>
            </select>
            <select aria-label="Paid with" value={method} onChange={(e) => setMethod(e.target.value)} style={{ width: 'auto', height: 32 }}>
              <option value="">Any payment</option>
              {METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
              <option value="unknown">Not set</option>
            </select>
          </div>
          <label className="row small" style={{ color: 'var(--muted)' }}>
            <input type="checkbox" checked={deleted} onChange={(e) => setDeleted(e.target.checked)} /> Deleted
          </label>
        </div>
        {list.error && (
          <p className="empty" style={{ margin: '0 20px 20px' }}>
            Couldn’t load entries. <button className="link" onClick={list.reload}>Retry</button>
          </p>
        )}
        {[...days.entries()].map(([day, items]) => (
          <div key={day}>
            <div className="small muted" style={{ padding: '14px 20px 4px' }}>{dayLabel(day)}</div>
            <ul className="rows">
              {items.map((t) => (
                <li key={t._id} className={t.deletedAt ? 'faded' : ''}>
                  <div className="ledger-row" style={{ gridTemplateColumns: 'minmax(0,1fr) auto' }}>
                    <span style={{ minWidth: 0 }}>
                      <span className="row-title" style={{ display: 'block' }} dir="auto">{title(t)}</span>
                      <span className="row-sub" style={{ display: 'block' }}>{sub(t)}</span>
                    </span>
                    <span className="row-figure">
                      <span className={`amount ${t.type === 'income' ? 'in' : t.type === 'expense' ? 'out' : ''}`} style={{ display: 'block' }}>
                        {t.type === 'income' ? '+' : t.type === 'expense' ? '−' : ''}
                        {fmt(shown(t), me.currency)}
                      </span>
                      <button className="link small" onClick={() => toggleDelete(t)}>{t.deletedAt ? 'Restore' : 'Delete'}</button>
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        ))}
        {list.data?.items.length === 0 && (
          <p className="empty" style={{ margin: '0 20px 20px' }}>
            {type || method || jarFilter || deleted ? 'Nothing matches these filters.' : 'Nothing logged yet. Add an expense above or type “uber 85” on the Jars screen.'}
          </p>
        )}
        <div style={{ height: 8 }} />
      </section>
    </>
  );
}

const ORIGIN: Record<string, string | null> = { manual: null, quick: null, telegram: 'Telegram', recurring: 'Recurring', bank: 'Bank SMS', sms: 'Bank SMS', draft: null };

function dayLabel(iso: string) {
  const d = new Date(`${iso}T12:00:00`);
  const today = new Date();
  const y = new Date();
  y.setDate(today.getDate() - 1);
  const same = (a: Date, b: Date) => a.toDateString() === b.toDateString();
  if (same(d, today)) return 'Today';
  if (same(d, y)) return 'Yesterday';
  return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: d.getFullYear() === today.getFullYear() ? undefined : 'numeric' });
}

export default function ActivityPage() {
  return (
    <Suspense>
      <Activity />
    </Suspense>
  );
}
