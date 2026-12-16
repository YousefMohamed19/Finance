'use client';

import { FormEvent, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { fmt } from '@/lib/money';
import type { Jar } from '@/lib/types';
import Toast from './Toast';
import { Payment, paymentLabel } from '@/lib/payment';

interface Parsed {
  type: 'income' | 'expense';
  amount: number | null;
  jarKey: string | null;
  counterparty: string | null;
  date: string;
  confidence: number;
  payment: Payment | null;
}

const EXAMPLES = ['uber 85 cash', 'lunch 150 visa yesterday', 'salary 25k', 'اوبر ٨٥'];

/**
 * One-line logging: "uber 85", "got 5000 from freelance client Ahmed".
 * Parsing happens on our own server with simple rules: free, no AI and no API keys.
 * A pasted bank SMS is recognised automatically; the "Bank SMS" switch gives it more room.
 */
export default function QuickAdd({ jars, currency, onSaved }: { jars: Jar[]; currency: string; onSaved: () => void }) {
  const [text, setText] = useState('');
  const [bank, setBank] = useState(false);
  const [preview, setPreview] = useState<Parsed | null>(null);
  const [toast, setToast] = useState<{ message: string; kind: 'ok' | 'warn' | 'error' } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (text.trim().length < 2) {
      setPreview(null);
      return;
    }
    const t = setTimeout(() => {
      api<Parsed>(bank ? '/entries/parse-bank' : '/entries/parse', { method: 'POST', body: { text } })
        .then(setPreview)
        .catch(() => setPreview(null));
    }, 250);
    return () => clearTimeout(t);
  }, [text, bank]);

  async function submit(e?: FormEvent) {
    e?.preventDefault();
    if (!text.trim()) return;
    setBusy(true);
    try {
      const res = await api(bank ? '/entries/bank-message' : '/entries/quick', { method: 'POST', body: { text } });
      setToast(
        res.status === 'saved'
          ? { message: `Saved ${fmt(res.transaction.amount, currency)}${res.transaction.type === 'income' ? ', split across your jars' : ''}`, kind: 'ok' }
          : res.status === 'draft'
            ? { message: res.draft?.origin === 'bank' || bank ? 'Bank message read. Confirm it in Drafts.' : 'Not sure about the jar. It is waiting in Drafts.', kind: 'warn' }
            : { message: res.message, kind: 'warn' },
      );
      setText('');
      setBank(false);
      onSaved();
    } catch (err) {
      setToast({ message: (err as Error).message, kind: 'error' });
    } finally {
      setBusy(false);
    }
  }

  const jar = preview?.jarKey ? jars.find((j) => j.key === preview.jarKey) : null;

  return (
    <form className="quick" onSubmit={submit} aria-label="Quick add">
      {bank ? (
        <textarea
          rows={4}
          dir="auto"
          aria-label="Bank SMS"
          placeholder="Paste a bank or wallet SMS (CIB, NBE, InstaPay, Vodafone Cash…)"
          value={text}
          autoFocus
          onChange={(e) => setText(e.target.value)}
        />
      ) : null}
      <div className="quick-input">
        {!bank && (
          <input
            dir="auto"
            enterKeyHint="done"
            aria-label="What did you spend or receive?"
            placeholder="uber 85 · lunch 150 visa"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        )}
        <button className={`primary ${bank ? 'block' : ''}`} disabled={busy || !text.trim()}>
          {bank ? 'Read message' : 'Add'}
        </button>
      </div>
      <div className="row between wrap" style={{ gap: 8 }}>
        <div className="preview" aria-live="polite">
          {preview ? (
            preview.amount ? (
              <>
                <span>
                  {preview.type === 'income' ? 'Income' : 'Expense'} <b>{fmt(preview.amount, currency)}</b>
                </span>
                {preview.type === 'expense' && <span>{jar ? `from ${jar.name}` : 'jar: you choose'}</span>}
                {preview.type === 'income' && <span>split across all jars</span>}
                {preview.counterparty && <span dir="auto">{preview.counterparty}</span>}
                {preview.payment && <span>{paymentLabel(preview.payment)}</span>}
                <span>{preview.date}</span>
              </>
            ) : (
              <span>Add an amount, e.g. “uber 85”.</span>
            )
          ) : !bank && !text ? (
            <div className="examples">
              {EXAMPLES.map((x) => (
                <button key={x} type="button" dir="auto" onClick={() => setText(x)}>{x}</button>
              ))}
            </div>
          ) : null}
        </div>
        <button type="button" className="link small" onClick={() => setBank(!bank)}>
          {bank ? 'Type one line instead' : 'Paste a bank SMS'}
        </button>
      </div>
      {toast && <Toast {...toast} onDone={() => setToast(null)} />}
    </form>
  );
}
