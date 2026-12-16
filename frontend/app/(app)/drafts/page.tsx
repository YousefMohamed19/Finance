'use client';

import { useState } from 'react';
import { api } from '@/lib/api';
import { useApi } from '@/lib/useApi';
import { fmt, toMinor } from '@/lib/money';
import type { Dashboard, Draft } from '@/lib/types';
import { Payment, PaymentCard, paymentLabel } from '@/lib/payment';
import { useSession } from '@/components/AppShell';
import PaymentPicker from '@/components/PaymentPicker';

const ORIGIN = { quick: 'Typed', telegram: 'Telegram', bank: 'Pasted SMS', sms: 'Forwarded SMS' } as Record<string, string>;
const MOVE = {
  atm_withdrawal: 'Cash withdrawal: money moved to your pocket, not spent yet. Usually discard it and log the cash spending instead.',
  card_bill_payment: 'Credit card bill payment: the purchases are already logged one by one. Usually discard it.',
  own_transfer: 'Transfer between your own accounts. Usually discard it.',
};

function DraftCard({ d, jars, cards, onDone }: { d: Draft; jars: Dashboard['jars']; cards: PaymentCard[]; onDone: () => void }) {
  const { me, reloadCounts } = useSession();
  const foreign = !!d.currency && d.currency !== 'EGP';
  const [amount, setAmount] = useState(d.amount && !foreign ? String(d.amount / 100) : '');
  const [type, setType] = useState(d.type);
  const [counterparty, setCounterparty] = useState(d.counterparty ?? '');
  const [payment, setPayment] = useState<Payment | null>(d.payment ?? null);
  const [editPayment, setEditPayment] = useState(false);
  const [error, setError] = useState('');

  async function confirm(jarKey?: string) {
    const minor = toMinor(amount);
    if (!minor) return setError(foreign ? `Enter what it cost in ${me.currency}` : 'Enter an amount');
    try {
      await api(`/drafts/${d._id}/confirm`, {
        method: 'POST',
        body: { type, amount: minor, payment, ...(jarKey ? { jarKey } : {}), ...(counterparty ? { counterparty } : {}) },
      });
      onDone();
      void reloadCounts();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function discard() {
    await api(`/drafts/${d._id}`, { method: 'DELETE' });
    onDone();
    void reloadCounts();
  }

  const reasons = d.reasons.filter((r) => !r.startsWith('Paid with') && !/^(Cash withdrawal|Credit card bill|Transfer between)/.test(r));

  return (
    <li className="panel stack">
      <div className="draft-meta">
        <span className="pill">{ORIGIN[d.origin] ?? d.origin}</span>
        <span className="muted small">{d.date}</span>
      </div>
      <p className="draft-raw" dir="auto">{d.raw}</p>
      {d.internalMove && <p className="info-box">{MOVE[d.internalMove]}</p>}
      {foreign && (
        <p className="notice-box">
          The bank charged <b>{(d.amount! / 100).toFixed(2)} {d.currency}</b>. Enter what it cost in {me.currency} (your statement or bank app shows it).
        </p>
      )}
      <div className="grid3">
        <label>
          Type
          <select value={type} onChange={(e) => setType(e.target.value as Draft['type'])}>
            <option value="expense">Expense</option>
            <option value="income">Income</option>
          </select>
        </label>
        <label>
          Amount ({me.currency})
          <input inputMode="decimal" placeholder={foreign ? `In ${me.currency}` : '0'} value={amount} onChange={(e) => setAmount(e.target.value)} />
        </label>
        <label>
          {type === 'income' ? 'From' : 'Paid to'}
          <input dir="auto" placeholder={type === 'income' ? 'Source' : 'Shop, app, person'} value={counterparty} onChange={(e) => setCounterparty(e.target.value)} />
        </label>
      </div>
      <div className="kv" style={{ borderTop: 0, padding: 0 }}>
        <span>
          <span className="muted">Paid with </span>
          {paymentLabel(payment, cards)}
          {d.balance !== undefined && d.balance !== null && <span className="muted"> · balance after {fmt(d.balance, me.currency)}</span>}
        </span>
        <button className="link small" onClick={() => setEditPayment(!editPayment)}>{editPayment ? 'Done' : 'Change'}</button>
      </div>
      {editPayment && <PaymentPicker value={payment} onChange={setPayment} cards={cards} />}
      {reasons.length > 0 && <p className="hint">{reasons.join(' · ')}</p>}
      {type === 'expense' ? (
        <div className="stack" style={{ gap: 8 }}>
          <span className="small muted">Confirm by choosing the jar it came from</span>
          <div className="chips">
            {jars.map((j) => (
              <button key={j._id} className={j.key === d.jarKey ? 'chip selected' : 'chip'} onClick={() => confirm(j.key)}>
                {j.name}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <button className="primary" onClick={() => confirm()}>
          Confirm {toMinor(amount) ? fmt(toMinor(amount)!, me.currency) : ''} income
        </button>
      )}
      {error && <p className="error">{error}</p>}
      <div>
        <button className="link small danger" onClick={discard}>Discard</button>
      </div>
    </li>
  );
}

export default function DraftsPage() {
  const drafts = useApi<Draft[]>('/drafts');
  const dash = useApi<Dashboard>('/dashboard');
  const cards = useApi<PaymentCard[]>('/payment-cards');
  return (
    <>
      <header className="title-row">
        <div>
          <h1>Drafts</h1>
          <p className="sub">
            {drafts.data
              ? drafts.data.length
                ? `${drafts.data.length} to confirm: bank messages and entries the app was not sure about`
                : 'Nothing to confirm'
              : 'Bank messages and entries the app was not sure about'}
          </p>
        </div>
      </header>
      <ul className="list">
        {drafts.data?.map((d) => (
          <DraftCard key={d._id} d={d} jars={dash.data?.jars ?? []} cards={cards.data ?? []} onDone={drafts.reload} />
        ))}
        {drafts.data?.length === 0 && (
          <p className="empty">
            All clear. Bank SMS you paste or forward, and lines the app could not place in a jar, wait here for one tap.
          </p>
        )}
      </ul>
    </>
  );
}
