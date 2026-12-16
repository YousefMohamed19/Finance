'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useApi } from '@/lib/useApi';
import { fmt } from '@/lib/money';
import { NETWORKS, Payment, PaymentCard, paymentLabel } from '@/lib/payment';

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
      <section className="setting">
        <div className="setting-label">
          <h3>Your cards</h3>
          <p>
            Bank messages usually say only “card ending 4421”. Add each card once and every payment shows as “CIB Visa credit” or
            “NBE Meeza debit”. A card named in an SMS (“Visa credit card ending 4421”) is added here by itself.
          </p>
        </div>
        <div className="setting-panel">
          {cards.length === 0 && <p className="empty small">No cards yet. Add one, or paste a bank SMS that names it.</p>}
          <div>
            {cards.map((c, i) => (
              <div key={i} className="card-row">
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
                <select aria-label="Bank" className="span2" value={c.bank ?? ''} onChange={(e) => update(i, { bank: e.target.value || null })}>
                  <option value="">Bank</option>
                  {banks.data?.map((b) => <option key={b} value={b}>{b}</option>)}
                </select>
                <input aria-label="Nickname" placeholder="Nickname (optional)" value={c.label ?? ''} onChange={(e) => update(i, { label: e.target.value })} />
                <button className="link small danger" onClick={() => setCards(cards.filter((_, j) => j !== i))}>Remove</button>
              </div>
            ))}
          </div>
          <div className="row wrap">
            <button className="secondary" onClick={() => setCards([...cards, { last4: '', network: null, cardKind: null, bank: null }])}>Add a card</button>
            <button className="primary" onClick={saveCards}>Save cards</button>
            {msg && <span className="muted small" role="status">{msg}</span>}
          </div>
        </div>
      </section>

      <section className="setting">
        <div className="setting-label">
          <h3>Bank SMS {status.data?.enabled && <span className="pill positive">Auto-import on</span>}</h3>
          <p>
            Each bank or wallet SMS is read on your own server with simple rules (free, no AI, no API keys): the amount, the shop,
            how you paid (Visa, Mastercard or Meeza card, ATM cash, InstaPay, Vodafone Cash and other wallets, transfer), the card’s
            last 4 digits and your balance. It waits in Drafts for one tap. OTP codes and declined payments are ignored, and the same
            SMS is never imported twice.
          </p>
        </div>
        <div className="setting-panel">
          <h4>Three ways to send them</h4>
          <ol className="steps">
            <li>Paste the SMS into quick add on the Jars screen. It is recognised by itself.</li>
            <li>Forward or paste it to your Telegram bot.</li>
            <li>Let your phone forward bank SMS here as they arrive (below).</li>
          </ol>

          {status.data?.enabled && !token && (
            <p className="info-box">
              Auto-import is on. Last message received: {status.data.lastReceivedAt ? new Date(status.data.lastReceivedAt).toLocaleString() : 'none yet'}.
            </p>
          )}
          <div className="row wrap">
            <button className="secondary" onClick={createToken}>{status.data?.enabled ? 'Make a new token' : 'Turn on auto-import'}</button>
            {status.data?.enabled && <button className="link danger" onClick={revoke}>Turn off</button>}
          </div>

          {token && (
            <div className="stack">
              <p className="notice-box">Copy these now: the token is shown only once. Anyone who has it can add drafts to your account.</p>
              <label>Address<input readOnly value={url} onFocus={(e) => e.target.select()} /></label>
              <label>Token<input readOnly value={token} onFocus={(e) => e.target.select()} /></label>
              <label>Address with the token (for apps that cannot set headers)<input readOnly value={`${url}?token=${token}`} onFocus={(e) => e.target.select()} /></label>
              <details>
                <summary>Android: a free SMS-forwarder app</summary>
                <ol>
                  <li>Install an SMS-forwarding app that can send to a webhook address (for example “SMS Forwarder”, on F-Droid or Google Play).</li>
                  <li>Add a rule: the sender contains your bank’s name (CIB, NBE, BanqueMisr, QNB…) or the wallet (VF-Cash…).</li>
                  <li>Method <code>POST</code>, the address above, header <code>Authorization: Bearer {'<token>'}</code>, or use the address with the token.</li>
                  <li>JSON body <code>{'{"text": "%text%", "from": "%from%"}'}</code>; each app names its placeholders differently. <code>message</code> and <code>sender</code> work too.</li>
                </ol>
              </details>
              <details>
                <summary>iPhone: a Shortcuts automation</summary>
                <ol>
                  <li>Shortcuts → Automation → New → Message → the sender is your bank → Run immediately.</li>
                  <li>Add “Get Contents of URL”: the address with the token, method POST, request body JSON, field <code>text</code> = the message’s content, field <code>from</code> = its sender.</li>
                </ol>
              </details>
              <p className="hint">Your server must be reachable from your phone: a public domain, or the same Wi-Fi.</p>
            </div>
          )}

          <h4 style={{ marginTop: 8 }}>Try a message</h4>
          <textarea dir="auto" rows={3} aria-label="Bank SMS to try" placeholder="Paste a bank SMS to see what the app reads. Nothing is saved." value={sample} onChange={(e) => setSample(e.target.value)} />
          <div><button className="secondary" onClick={test} disabled={!sample.trim()}>Read it</button></div>
          {preview && (
            <div>
              {preview.skip ? (
                <p className="info-box">
                  Ignored: {preview.skip === 'otp' ? 'a one-time password, not a payment' : preview.skip === 'declined' ? 'the payment was declined' : 'no money movement found'}.
                </p>
              ) : (
                <div>
                  <div className="kv"><span className="muted">{preview.type === 'income' ? 'Money in' : 'Money out'}</span><b>{preview.amount ? `${(preview.amount / 100).toLocaleString('en-US', { minimumFractionDigits: 2 })} ${preview.currency}` : '—'}</b></div>
                  <div className="kv"><span className="muted">Paid with</span><span>{paymentLabel(preview.payment, cards)}</span></div>
                  <div className="kv"><span className="muted">{preview.type === 'income' ? 'From' : 'At'}</span><span dir="auto">{preview.counterparty ?? '—'}</span></div>
                  <div className="kv"><span className="muted">Jar</span><span>{preview.jarKey ?? 'you choose'}</span></div>
                  <div className="kv"><span className="muted">Date</span><span>{preview.date}</span></div>
                  <div className="kv"><span className="muted">Balance after</span><span>{preview.balance !== null ? fmt(preview.balance, currency) : '—'}</span></div>
                  {preview.internalMove && <p className="info-box" style={{ marginTop: 8 }}>{preview.reasons[preview.reasons.length - 1]}</p>}
                </div>
              )}
            </div>
          )}
        </div>
      </section>
    </>
  );
}
