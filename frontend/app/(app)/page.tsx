'use client';

import Link from 'next/link';
import { useApi } from '@/lib/useApi';
import { fmt, pct } from '@/lib/money';
import type { Dashboard } from '@/lib/types';
import QuickAdd from '@/components/QuickAdd';
import { useSession } from '@/components/AppShell';
import Icon, { JarGlyph } from '@/components/Icon';
import { api } from '@/lib/api';

interface Notice {
  _id: string;
  message: string;
  read: boolean;
  createdAt: string;
}

/** Strips the leading emoji the server puts on reminder texts; the screen speaks in words. */
const clean = (s: string) => s.replace(/^[\p{Extended_Pictographic}️\s]+/u, '');

/**
 * Home answers one question: how much is in each jar right now, and is anything waiting for me?
 * The total leads, quick add (the most frequent job) sits directly under it, and the jars follow as a ledger.
 */
export default function Home() {
  const { me, reloadCounts } = useSession();
  const { data, reload, error } = useApi<Dashboard>('/dashboard');
  const notes = useApi<Notice[]>('/notifications');

  async function markRead() {
    await api('/notifications/read', { method: 'POST' });
    await Promise.all([notes.reload(), reload()]);
  }

  const unread = notes.data?.filter((n) => !n.read) ?? [];
  const jars = data?.jars ?? [];
  const maxBalance = Math.max(1, ...jars.map((j) => j.balance));
  const negative = jars.filter((j) => j.balance < 0);

  // The one finding: what most needs attention today, in words.
  let finding: React.ReactNode = 'Every pound of income is split across your 7 jars as it arrives.';
  if (negative.length) {
    const j = negative[0];
    finding = (
      <>
        <b>{j.name}</b> is {fmt(-j.balance, me.currency)} over. Move money into it from another jar.
      </>
    );
  } else if (data?.pendingDrafts) {
    finding = (
      <>
        <b>{data.pendingDrafts} {data.pendingDrafts === 1 ? 'entry is' : 'entries are'}</b> waiting in Drafts for one tap.
      </>
    );
  } else if (data && data.total === 0) {
    finding = 'Nothing in the jars yet. Log your salary below, e.g. “salary 25k”.';
  }

  return (
    <>
      <header className="title-row">
        <div>
          <h1>Jars</h1>
          <p className="sub">Money in all 7 jars</p>
        </div>
        <div className="title-actions">
          <Link href="/activity?new=transfer" className="button secondary small">
            <Icon name="swap" /> Move between jars
          </Link>
        </div>
      </header>

      <section className="panel" aria-label="Total and quick add">
        <div className="lead-figure" aria-live="polite">
          {data ? (
            <span className={data.total < 0 ? 'negative-figure' : undefined}>
              {fmt(data.total, '').trim()}
              <span className="unit">{me.currency}</span>
            </span>
          ) : error ? (
            <span className="muted small">Couldn’t load your jars. <button className="link" onClick={reload}>Retry</button></span>
          ) : (
            <span className="skeleton" style={{ width: 180, height: 32 }}>&nbsp;</span>
          )}
        </div>
        <p className="finding">{finding}</p>
        <div style={{ marginTop: 20 }}>
          <QuickAdd
            jars={jars}
            currency={me.currency}
            onSaved={() => {
              void reload();
              void reloadCounts();
            }}
          />
        </div>
      </section>

      {!!data?.pendingDrafts && (
        <Link href="/drafts" className="banner">
          <Icon name="inbox" />
          <span className="grow">
            <b>{data.pendingDrafts} draft{data.pendingDrafts > 1 ? 's' : ''}</b>
            <span className="muted"> · bank messages and entries to confirm</span>
          </span>
          <Icon name="chevron" />
        </Link>
      )}

      <div className="grid-main">
        <section className="panel flush" aria-labelledby="jars-h">
          <div className="panel-head">
            <h3 id="jars-h">Balances</h3>
            <Link href="/jars" className="link small">Split {data ? `v${data.allocationVersion}` : ''}</Link>
          </div>
          <ul className="rows">
            {jars.map((j) => (
              <li key={j._id}>
                <Link href={`/activity?jar=${j._id}`} className="ledger-row">
                  <JarGlyph level={j.balance / maxBalance} negative={j.balance < 0} />
                  <span style={{ minWidth: 0 }}>
                    <span className="row-title" style={{ display: 'block' }}>{j.name}</span>
                    <span className="row-sub" style={{ display: 'block' }}>
                      {pct(j.percentBp)} of income{j.remainder ? ' · gets rounding leftovers' : ''}
                    </span>
                  </span>
                  <span className={`row-figure ${j.balance < 0 ? 'negative-figure' : j.balance === 0 ? 'zero' : ''}`}>
                    {fmt(j.balance, me.currency)}
                  </span>
                </Link>
              </li>
            ))}
            {!data &&
              Array.from({ length: 7 }, (_, i) => (
                <li key={i} className="ledger-row">
                  <span className="skeleton" style={{ width: 22, height: 28 }} />
                  <span className="skeleton" style={{ width: 120, height: 14 }} />
                  <span className="skeleton" style={{ width: 80, height: 14 }} />
                </li>
              ))}
          </ul>
          {data && (
            <div style={{ padding: '0 20px 18px' }}>
              <div className="split" aria-label="Your split">
                {jars.map((j) => (
                  <span key={j._id} style={{ flex: j.percentBp }} title={`${j.name} ${pct(j.percentBp)}`} />
                ))}
              </div>
            </div>
          )}
        </section>

        <section className="panel" aria-labelledby="notes-h">
          <div className="panel-head">
            <h3 id="notes-h">Reminders</h3>
            {unread.length > 0 && <button className="link small" onClick={markRead}>Mark all read</button>}
          </div>
          {unread.length > 0 ? (
            <ul className="plain lines">
              {unread.slice(0, 4).map((n) => (
                <li key={n._id}>
                  <p dir="auto">{clean(n.message)}</p>
                  <p className="small muted" style={{ marginTop: 2 }}>{new Date(n.createdAt).toLocaleString()}</p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="empty small">
              Nothing new. Renewal reminders, the evening “anything spent today?” and monthly reports land here.
            </p>
          )}
          <div className="row wrap" style={{ marginTop: 16 }}>
            <Link href="/recurring" className="button secondary small"><Icon name="repeat" /> Subscriptions</Link>
            <Link href="/goals" className="button secondary small"><Icon name="goal" /> Goals</Link>
          </div>
        </section>
      </div>
    </>
  );
}
