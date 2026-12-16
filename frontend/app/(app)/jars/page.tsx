'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useApi } from '@/lib/useApi';
import { pct } from '@/lib/money';
import type { Dashboard } from '@/lib/types';
import Toast from '@/components/Toast';

interface Version {
  _id: string;
  version: number;
  createdAt: string;
  note?: string;
  shares: { jar: string; percentBp: number }[];
}

export default function JarsPage() {
  const dash = useApi<Dashboard>('/dashboard');
  const history = useApi<Version[]>('/jars/allocations');
  const [values, setValues] = useState<Record<string, string>>({});
  const [names, setNames] = useState<Record<string, string>>({});
  const [note, setNote] = useState('');
  const [toast, setToast] = useState<{ message: string; kind: 'ok' | 'error' } | null>(null);

  useEffect(() => {
    if (!dash.data) return;
    setValues(Object.fromEntries(dash.data.jars.map((j) => [j._id, String(j.percentBp / 100)])));
    setNames(Object.fromEntries(dash.data.jars.map((j) => [j._id, j.name])));
  }, [dash.data]);

  const bp = (id: string) => Math.round(Number(values[id] || 0) * 100);
  const total = dash.data?.jars.reduce((s, j) => s + bp(j._id), 0) ?? 0;

  async function save() {
    try {
      const jars = dash.data!.jars;
      for (const j of jars) {
        if (names[j._id] && names[j._id] !== j.name) await api(`/jars/${j._id}`, { method: 'PATCH', body: { name: names[j._id] } });
      }
      if (jars.some((j) => bp(j._id) !== j.percentBp)) {
        await api('/jars/allocation', { method: 'PUT', body: { shares: jars.map((j) => ({ jar: j._id, percentBp: bp(j._id) })), ...(note ? { note } : {}) } });
      }
      setToast({ message: 'Saved. New income uses the new split; old income keeps its split.', kind: 'ok' });
      setNote('');
      await Promise.all([dash.reload(), history.reload()]);
    } catch (err) {
      setToast({ message: (err as Error).message, kind: 'error' });
    }
  }

  const jarName = new Map(dash.data?.jars.map((j) => [j._id, j.name]) ?? []);

  return (
    <>
      <header className="title-row">
        <div>
          <h1>Split</h1>
          <p className="sub">Every income is divided by these percentages. Changing them starts a new version; past income keeps its split.</p>
        </div>
      </header>
      <div className="grid-main">
        <section className="panel flush" aria-labelledby="split-h">
          <div className="panel-head">
            <h3 id="split-h">Percentages</h3>
            <span className={`small total ${total === 10000 ? 'ok' : 'bad'}`}>
              {total === 10000 ? 'Adds up to 100%' : `${pct(total)}: ${total > 10000 ? 'over' : 'under'} by ${pct(Math.abs(10000 - total))}`}
            </span>
          </div>
          <ul className="rows">
            {dash.data?.jars.map((j) => (
              <li key={j._id}>
                <div className="ledger-row" style={{ gridTemplateColumns: 'minmax(0,1fr) auto auto' }}>
                  <span style={{ minWidth: 0 }}>
                    <input aria-label={`Name of ${j.name}`} value={names[j._id] ?? ''} onChange={(e) => setNames({ ...names, [j._id]: e.target.value })} />
                    {j.remainder && <span className="hint" style={{ display: 'block', marginTop: 4 }}>Gets rounding leftovers</span>}
                  </span>
                  <input
                    aria-label={`Percentage for ${j.name}`}
                    className="pct"
                    inputMode="decimal"
                    value={values[j._id] ?? ''}
                    onChange={(e) => setValues({ ...values, [j._id]: e.target.value })}
                  />
                  <span className="muted">%</span>
                </div>
              </li>
            ))}
          </ul>
          <div className="stack" style={{ padding: '4px 20px 20px' }}>
            <input aria-label="Why the change" placeholder="Why the change? (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
            <div><button className="primary" disabled={total !== 10000} onClick={save}>Save split</button></div>
          </div>
        </section>

        <section className="panel" aria-labelledby="hist-h">
          <div className="panel-head"><h3 id="hist-h">History</h3></div>
          <ul className="plain lines">
            {history.data?.map((v) => (
              <li key={v._id}>
                <div className="row between">
                  <b>Version {v.version}</b>
                  <span className="muted small">{new Date(v.createdAt).toLocaleDateString('en-GB')}</span>
                </div>
                {v.note && <p className="small" style={{ marginTop: 2 }}>{v.note}</p>}
                <p className="muted small" style={{ marginTop: 4 }}>{v.shares.map((s) => `${jarName.get(s.jar) ?? '?'} ${pct(s.percentBp)}`).join(' · ')}</p>
              </li>
            ))}
          </ul>
        </section>
      </div>
      {toast && <Toast {...toast} onDone={() => setToast(null)} />}
    </>
  );
}
