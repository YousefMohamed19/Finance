'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useApi } from '@/lib/useApi';
import { fmt } from '@/lib/money';
import { methodIcon, NETWORKS, Payment, PaymentCard, paymentLabel } from '@/lib/payment';

interface Preview {
  type: 'income' | 'expense';
  amount: number | null;
  currency: string;
  counterparty: string | null;
  jarKey: string | null;
  date: string;
  balance: number | null;
  payment: Payment | null;
  skip: string | null;
  internalMove: string | null;
  reasons: string[];
}

/** Cards you own + bank SMS: how the app tells Visa from cash from InstaPay. */
export default function BankSmsSettings({ currency }: { currency: string }) {
  const saved = useApi<PaymentCard[]>('/payment-cards');
  const banks = useApi<string[]>('/payment-cards/banks');
  const status = useApi<{ enabled: boolean; lastReceivedAt: string | null }>('/sms/status');
  const [cards, setCards] = useState<PaymentCard[]>([]);
  const [msg, setMsg] = useState('');
  const [token, setToken] = useState<string | null>(null);
  const [sample, setSample] = useState('');
  const [preview, setPreview] = useState<Preview | null>(null);

  useEffect(() => {
    if (saved.data) setCards(saved.data);
  }, [saved.data]);

  const update = (i: number, patch: Partial<PaymentCard>) => setCards(cards.map((c, j) => (j === i ? { ...c, ...patch } : c)));

  async function saveCards() {
    try {
      const clean = cards.filter((c) => /^\d{4}$/.test(c.last4));
      setCards(await api('/payment-cards', { method: 'PUT', body: { cards: clean } }));
      setMsg('Cards saved');
    } catch (e) {
      setMsg((e as Error).message);
    }
  }

  async function createToken() {
    const res = await api<{ token: string }>('/sms/token', { method: 'POST' });
    setToken(res.token);
    await status.reload();
  }

  async function revoke() {
    await api('/sms/token', { method: 'DELETE' });
    setToken(null);
    await status.reload();
  }

  async function test() {
    if (!sample.trim()) return;
    setPreview(await api<Preview>('/entries/parse-bank', { method: 'POST', body: { text: sample } }));
  }

  const url = typeof window !== 'undefined' ? `${window.location.origin}/api/sms/ingest` : '/api/sms/ingest';

  return (
    <>
      <section className="card stack">
        <h3>💳 Your cards</h3>
        <p className="muted small">
          Bank messages usually only say “card ending 4421”. Add your cards once so every payment shows as “CIB Visa credit” or
          “NBE Meeza debit”. Cards named in an SMS (“Visa credit card ending 4421”) are added here automatically.
        </p>
        <ul className="plain">
          {cards.map((c, i) => (
            <li key={i} className="card-row">
              <input aria-label="Last 4 digits" inputMode="numeric" maxLength={4} placeholder="Last 4" value={c.last4} onChange={(e) => update(i, { last4: e.target.value.replace(/\D/g, '') })} />
              <select aria-label="Network" value={c.network ?? ''} onChange={(e) => update(i, { network: (e.target.value || null) as PaymentCard['network'] })}>
                <option value="">Network</option>
                {NETWORKS.map((n) => <option key={n.value} value={n.value}>{n.label}</option>)}
              </select>
              <select aria-label="Kind" value={c.cardKind ?? ''} onChange={(e) => update(i, { cardKind: (e.target.value || null) as PaymentCard['cardKind'] })}>
                <option value="">Kind</option>
                <option value="credit">Credit</option>
                <option value="debit">Debit</option>
                <option value="prepaid">Prepaid</option>
              </select>
              <select aria-label="Bank" value={c.bank ?? ''} onChange={(e) => update(i, { bank: e.target.value || null })}>
                <option value="">Bank</option>
                {banks.data?.map((b) => <option key={b} value={b}>{b}</option>)}
              </select>
              <input aria-label="Nickname" placeholder="Nickname (optional)" value={c.label ?? ''} onChange={(e) => update(i, { label: e.target.value })} />
              <button className="link small" onClick={() => setCards(cards.filter((_, j) => j !== i))}>Remove</button>
            </li>
          ))}
        </ul>
        <div className="row">
          <button className="ghost small" onClick={() => setCards([...cards, { last4: '', network: null, cardKind: null, bank: null }])}>+ Add card</button>
          <button className="primary small" onClick={saveCards}>Save cards</button>
          {msg && <span className="muted small">{msg}</span>}
        </div>
      </section>

      <section className="card stack">
        <h3>📩 Bank SMS {status.data?.enabled && <span className="tag">auto-import on</span>}</h3>
        <p className="muted small">
          Every bank SMS is read on your own server with simple rules (free, no AI, no API keys). It works out the amount, the
          shop, <b>how you paid</b> (Visa / Mastercard / Meeza card, ATM cash, InstaPay, Vodafone Cash and other wallets, bank
          transfer), the card’s last 4 digits and your balance, then waits in Drafts for one tap. OTP codes and declined payments
          are ignored, and the same SMS is never imported twice.
        </p>
        <p className="small"><b>Three ways to send them:</b></p>
        <ol className="small stack" style={{ margin: 0, paddingLeft: 18 }}>
          <li>Paste the SMS into quick add on the home screen. It is detected automatically.</li>
          <li>Forward or paste it to your Telegram bot.</li>
          <li><b>Automatic:</b> let your phone forward bank SMS here as they arrive.</li>
        </ol>

        {status.data?.enabled && !token && (
          <p className="small">
            Auto-import is on. Last message: {status.data.lastReceivedAt ? new Date(status.data.lastReceivedAt).toLocaleString() : 'none yet'}.
          </p>
        )}
        <div className="row">
          <button className="ghost small" onClick={createToken}>{status.data?.enabled ? 'Make a new token' : 'Turn on auto-import'}</button>
          {status.data?.enabled && <button className="link small" onClick={revoke}>Turn off</button>}
        </div>

        {token && (
          <div className="stack small">
            <p className="banner">Copy this now. It is shown only once. Anyone with it can add drafts to your account.</p>
            <label>URL<input readOnly value={url} onFocus={(e) => e.target.select()} /></label>
            <label>Token<input readOnly value={token} onFocus={(e) => e.target.select()} /></label>
            <label>URL with token (for apps that cannot set headers)<input readOnly value={`${url}?token=${token}`} onFocus={(e) => e.target.select()} /></label>
            <details>
              <summary><b>Android</b>: free SMS-forwarder app</summary>
              <ol>
                <li>Install a free SMS-forwarding app that can send to a webhook URL (for example “SMS Forwarder” from F-Droid or Google Play).</li>
                <li>Add a rule: sender contains your bank’s name (CIB, NBE, BanqueMisr, QNB…) or the wallet (VF-Cash…).</li>
                <li>Method <code>POST</code>, URL above, header <code>Authorization: Bearer {'<token>'}</code> (or use the URL with the token).</li>
                <li>JSON body: <code>{'{"text": "%text%", "from": "%from%"}'}</code>. The placeholder names differ per app. <code>message</code>/<code>sender</code> also work.</li>
              </ol>
            </details>
            <details>
              <summary><b>iPhone</b>: Shortcuts automation</summary>
              <ol>
                <li>Shortcuts → Automation → New → <b>Message</b> → Sender is your bank → Run immediately.</li>
                <li>Action <b>Get Contents of URL</b>: the URL with the token, Method POST, Request Body JSON, field <code>text</code> = <i>Shortcut Input → Content</i>, field <code>from</code> = <i>Sender</i>.</li>
              </ol>
            </details>
            <p className="muted">Your server must be reachable from your phone (a public domain, or the same Wi-Fi).</p>
          </div>
        )}

        <h4>Try a message</h4>
        <textarea rows={3} placeholder="Paste a bank SMS to see what the app reads (nothing is saved)" value={sample} onChange={(e) => setSample(e.target.value)} />
        <button className="ghost small" onClick={test} disabled={!sample.trim()}>Read it</button>
        {preview && (
          <ul className="plain small">
            {preview.skip ? (
              <li>⛔ Ignored: {preview.skip === 'otp' ? 'OTP / verification code' : preview.skip === 'declined' ? 'declined payment' : 'no money movement found'}</li>
            ) : (
              <>
                <li>{preview.type === 'income' ? '⬇️ Money in' : '⬆️ Money out'}: <b>{preview.amount ? `${(preview.amount / 100).toLocaleString()} ${preview.currency}` : '—'}</b></li>
                <li>{methodIcon(preview.payment)} Paid with: <b>{paymentLabel(preview.payment, cards)}</b></li>
                <li>🏪 {preview.type === 'income' ? 'From' : 'At'}: {preview.counterparty ?? '—'} · 🫙 {preview.jarKey ?? 'jar not sure'} · 📅 {preview.date}</li>
                {preview.balance !== null && <li>💰 Balance after: {fmt(preview.balance, currency)}</li>}
                {preview.internalMove && <li>🔁 {preview.reasons[preview.reasons.length - 1]}</li>}
              </>
            )}
          </ul>
        )}
      </section>
    </>
  );
}
