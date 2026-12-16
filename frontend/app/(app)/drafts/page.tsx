'use client';

import { useState } from 'react';
import { api } from '@/lib/api';
import { useApi } from '@/lib/useApi';
import { fmt, toMinor } from '@/lib/money';
import type { Dashboard, Draft } from '@/lib/types';
import { methodIcon, Payment, PaymentCard, paymentLabel } from '@/lib/payment';
import { useSession } from '@/components/AppShell';
import PaymentPicker from '@/components/PaymentPicker';

const ORIGIN = { quick: '✍️ typed', telegram: '📲 Telegram', bank: '🏦 pasted SMS', sms: '📩 auto SMS' } as Record<string, string>;
const MOVE = {
  atm_withdrawal: '🏧 Cash withdrawal: money moved to your pocket, not spent yet. Usually discard it and log the cash spending instead.',
  card_bill_payment: '💳 Credit card bill payment: the purchases are already logged one by one. Usually discard it.',
  own_transfer: '🔁 Transfer between your own accounts. Usually discard it.',
};

function DraftCard({ d, jars, cards, onDone }: { d: Draft; jars: Dashboard['jars']; cards: PaymentCard[]; onDone: () => void }) {
  const { me } = useSession();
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
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function discard() {
    await api(`/drafts/${d._id}`, { method: 'DELETE' });
    onDone();
  }

  const reasons = d.reasons.filter((r) => !r.startsWith('Paid with') && !/^(Cash withdrawal|Credit card bill|Transfer between)/.test(r));

  return (
    <li className="card stack">
      <div className="row between">
        <q className="small">{d.raw}</q>
        <span className="muted small nowrap">{ORIGIN[d.origin] ?? d.origin} · {d.date}</span>
      </div>
      {d.internalMove && <p className="banner small">{MOVE[d.internalMove]}</p>}
      {foreign && (
        <p className="banner small">
          🌍 The bank charged <b>{(d.amount! / 100).toFixed(2)} {d.currency}</b>. Enter what it cost in {me.currency} (check your statement or the bank app).
        </p>
      )}
      <div className="grid3">
        <select value={type} onChange={(e) => setType(e.target.value as Draft['type'])}>
          <option value="expense">Expense</option>
          <option value="income">Income</option>
        </select>
        <input inputMode="decimal" placeholder={foreign ? `Amount in ${me.currency}` : 'Amount'} value={amount} onChange={(e) => setAmount(e.target.value)} />
        <input placeholder={type === 'income' ? 'Source' : 'Destination'} value={counterparty} onChange={(e) => setCounterparty(e.target.value)} />
      </div>
      <div className="row between small">
        <span>
          {methodIcon(payment)} {paymentLabel(payment, cards)}
          {d.balance !== undefined && d.balance !== null && <span className="muted"> · balance after: {fmt(d.balance, me.currency)}</span>}
        </span>
        <button className="link small" onClick={() => setEditPayment(!editPayment)}>{editPayment ? 'Done' : 'Change'}</button>
      </div>
      {editPayment && <PaymentPicker value={payment} onChange={setPayment} cards={cards} />}
      {reasons.length > 0 && <p className="muted small">{reasons.join(' · ')}</p>}
      {type === 'expense' ? (
        <div className="chips">
          {jars.map((j) => (
            <button key={j._id} className={j.key === d.jarKey ? 'chip selected' : 'chip'} onClick={() => confirm(j.key)}>
              {j.icon} {j.name}
            </button>
          ))}
        </div>
      ) : (
        <button className="primary" onClick={() => confirm()}>
          ✅ Confirm {toMinor(amount) ? fmt(toMinor(amount)!, me.currency) : ''} income
        </button>
      )}
      {error && <p className="error">{error}</p>}
      <button className="link small" onClick={discard}>Discard</button>
    </li>
  );
}

export default function DraftsPage() {
  const drafts = useApi<Draft[]>('/drafts');
  const dash = useApi<Dashboard>('/dashboard');
  const cards = useApi<PaymentCard[]>('/payment-cards');
  return (
    <>
      <h1>Drafts</h1>
      <p className="muted">Entries I was not sure about, and every bank SMS. Tap a jar to confirm.</p>
      <ul className="list">
        {drafts.data?.map((d) => (
          <DraftCard key={d._id} d={d} jars={dash.data?.jars ?? []} cards={cards.data ?? []} onDone={drafts.reload} />
        ))}
        {drafts.data?.length === 0 && <p className="muted center-text">All clear 🎉</p>}
      </ul>
    </>
  );
}
