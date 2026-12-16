'use client';

import { emptyPayment, METHODS, NETWORKS, Payment, PaymentCard, WALLETS } from '@/lib/payment';

/** Pick how something was paid: one of your saved cards, a card network, cash, InstaPay, a wallet… */
export default function PaymentPicker({
  value,
  onChange,
  cards,
}: {
  value: Payment | null;
  onChange: (p: Payment | null) => void;
  cards: PaymentCard[];
}) {
  const p = value ?? emptyPayment();
  const set = (patch: Partial<Payment>) => {
    const next = { ...p, ...patch };
    onChange(next.method ? next : null);
  };
  const savedKey = p.method === 'card' && p.last4 ? `card:${p.last4}` : '';
  const choice = savedKey && cards.some((c) => c.last4 === p.last4) ? savedKey : p.method ?? '';

  function pick(v: string) {
    if (!v) return onChange(null);
    if (v.startsWith('card:')) {
      const c = cards.find((x) => x.last4 === v.slice(5))!;
      return onChange({ ...emptyPayment(), method: 'card', last4: c.last4, network: c.network ?? null, cardKind: c.cardKind ?? null, bank: c.bank ?? null });
    }
    onChange({ ...emptyPayment(), method: v as Payment['method'] });
  }

  return (
    <div className="row wrap">
      <select aria-label="Paid with" value={choice} onChange={(e) => pick(e.target.value)}>
        <option value="">Paid with… (optional)</option>
        {cards.length > 0 && (
          <optgroup label="Your cards">
            {cards.map((c) => (
              <option key={c.last4} value={`card:${c.last4}`}>
                💳 {c.label || [c.bank, NETWORKS.find((n) => n.value === c.network)?.label, c.cardKind].filter(Boolean).join(' ') || 'Card'} •{c.last4}
              </option>
            ))}
          </optgroup>
        )}
        {METHODS.map((m) => (
          <option key={m.value} value={m.value}>{m.icon} {m.label}{m.value === 'card' && cards.length ? ' (other)' : ''}</option>
        ))}
      </select>
      {p.method === 'card' && choice === 'card' && (
        <select aria-label="Card network" value={p.network ?? ''} onChange={(e) => set({ network: (e.target.value || null) as Payment['network'] })}>
          <option value="">Network…</option>
          {NETWORKS.map((n) => <option key={n.value} value={n.value}>{n.label}</option>)}
        </select>
      )}
      {p.method === 'wallet' && (
        <select aria-label="Wallet" value={p.wallet ?? ''} onChange={(e) => set({ wallet: e.target.value || null })}>
          <option value="">Which wallet…</option>
          {WALLETS.map((w) => <option key={w} value={w}>{w}</option>)}
        </select>
      )}
    </div>
  );
}
