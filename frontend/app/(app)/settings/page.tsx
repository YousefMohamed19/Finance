'use client';

import Link from 'next/link';
import { FormEvent, useState } from 'react';
import { api } from '@/lib/api';
import { useApi } from '@/lib/useApi';
import { useSession } from '@/components/AppShell';
import Toast from '@/components/Toast';
import BankSmsSettings from '@/components/BankSmsSettings';
import Icon, { IconName } from '@/components/Icon';

interface AuditRow {
  _id: string;
  action: string;
  entity: string;
  createdAt: string;
}

export default function SettingsPage() {
  const { me, reloadMe, signOut } = useSession();
  const [toast, setToast] = useState<{ message: string; kind: 'ok' | 'error' } | null>(null);
  const [prefs, setPrefs] = useState({ timezone: me.timezone, currency: me.currency, reminderHour: me.reminderHour, remindersEnabled: me.remindersEnabled });
  const [totp, setTotp] = useState<{ qrDataUrl: string; secret: string } | null>(null);
  const [code, setCode] = useState('');
  const [pin, setPin] = useState('');
  const [link, setLink] = useState<{ code: string; botUsername: string | null; enabled: boolean } | null>(null);
  const [showAudit, setShowAudit] = useState(false);
  const audit = useApi<AuditRow[]>(showAudit ? '/audit?limit=50' : null);

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    try {
      await fn();
      await reloadMe();
      setToast({ message: ok, kind: 'ok' });
    } catch (err) {
      setToast({ message: (err as Error).message, kind: 'error' });
    }
  };

  const savePrefs = (e: FormEvent) => {
    e.preventDefault();
    return run(() => api('/auth/settings', { method: 'PATCH', body: prefs }), 'Settings saved');
  };

  return (
    <>
      <header className="title-row">
        <div>
          <h1>Settings</h1>
          <p className="sub">Signed in as {me.email}</p>
        </div>
      </header>

      <nav className="panel flush" aria-label="More screens">
        <ul className="rows">
          {MORE.map((m) => (
            <li key={m.href}>
              <Link href={m.href} className="ledger-row">
                <Icon name={m.icon} />
                <span style={{ minWidth: 0 }}>
                  <span className="row-title" style={{ display: 'block' }}>{m.label}</span>
                  <span className="row-sub" style={{ display: 'block' }}>{m.sub}</span>
                </span>
                <Icon name="chevron" />
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <div>
        <section className="setting">
          <div className="setting-label">
            <h3>Preferences</h3>
            <p>Currency, time zone and the evening reminder.</p>
          </div>
          <form className="setting-panel" onSubmit={savePrefs}>
            <div className="grid2">
              <label>Time zone<input value={prefs.timezone} onChange={(e) => setPrefs({ ...prefs, timezone: e.target.value })} /></label>
              <label>Currency<input maxLength={3} value={prefs.currency} onChange={(e) => setPrefs({ ...prefs, currency: e.target.value.toUpperCase() })} /></label>
            </div>
            <label className="row inline">
              <input type="checkbox" checked={prefs.remindersEnabled} onChange={(e) => setPrefs({ ...prefs, remindersEnabled: e.target.checked })} />
              Ask “Anything spent today?” every evening at
              <select style={{ width: 'auto', flex: 'none' }} value={prefs.reminderHour} onChange={(e) => setPrefs({ ...prefs, reminderHour: Number(e.target.value) })}>
                {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{String(h).padStart(2, '0')}:00</option>)}
              </select>
            </label>
            <div><button className="primary">Save preferences</button></div>
          </form>
        </section>

        <BankSmsSettings currency={me.currency} />

        <section className="setting">
          <div className="setting-label">
            <h3>Telegram bot {me.telegramLinked && <span className="pill positive">Linked</span>}</h3>
            <p>Send “uber 85” or forward a bank SMS from anywhere. Telegram bots are free; only your linked chat is accepted.</p>
          </div>
          <div className="setting-panel">
            {me.telegramLinked ? (
              <div><button className="secondary" onClick={() => run(() => api('/auth/telegram', { method: 'DELETE' }), 'Telegram unlinked')}>Unlink Telegram</button></div>
            ) : (
              <>
                <div><button className="secondary" onClick={async () => setLink(await api('/auth/telegram/link-code', { method: 'POST' }))}>Get a link code</button></div>
                {link && (link.enabled ? (
                  <p>
                    Send <code>/link {link.code}</code> to {link.botUsername ? <a href={`https://t.me/${link.botUsername}`} target="_blank" rel="noreferrer">@{link.botUsername}</a> : 'your bot'} within 10 minutes, then refresh.
                  </p>
                ) : (
                  <p className="notice-box">The bot is not set up on the server yet. Add TELEGRAM_BOT_TOKEN to backend/.env (see the README).</p>
                ))}
              </>
            )}
          </div>
        </section>

        <section className="setting">
          <div className="setting-label">
            <h3>Two-factor sign-in {me.totpEnabled && <span className="pill positive">On</span>}</h3>
            <p>A 6-digit code from an authenticator app (Google Authenticator, Aegis…) on every sign-in.</p>
          </div>
          <div className="setting-panel">
            {!me.totpEnabled && !totp && (
              <div><button className="secondary" onClick={async () => setTotp(await api('/auth/2fa/setup', { method: 'POST' }))}>Set up</button></div>
            )}
            {totp && !me.totpEnabled && (
              <>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={totp.qrDataUrl} alt="QR code for your authenticator app" width={168} height={168} />
                <p className="hint">Or enter this key: <code>{totp.secret}</code></p>
              </>
            )}
            {(totp || me.totpEnabled) && (
              <div className="row">
                <input aria-label="6-digit code" inputMode="numeric" maxLength={6} placeholder="6-digit code" value={code} onChange={(e) => setCode(e.target.value)} />
                <button
                  className="primary"
                  onClick={() =>
                    run(async () => {
                      await api(me.totpEnabled ? '/auth/2fa/disable' : '/auth/2fa/enable', { method: 'POST', body: { code } });
                      setTotp(null);
                      setCode('');
                    }, me.totpEnabled ? 'Two-factor sign-in turned off' : 'Two-factor sign-in turned on')
                  }
                >
                  {me.totpEnabled ? 'Turn off' : 'Turn on'}
                </button>
              </div>
            )}
          </div>
        </section>

        <section className="setting">
          <div className="setting-label">
            <h3>App PIN {me.hasPin && <span className="pill positive">Set</span>}</h3>
            <p>Asked when the app opens and after 5 minutes in the background.</p>
          </div>
          <div className="setting-panel">
            <div className="row">
              <input aria-label="New PIN" type="password" inputMode="numeric" maxLength={8} placeholder="4–8 digits" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} />
              <button className="primary" disabled={pin.length < 4} onClick={() => run(async () => { await api('/auth/pin', { method: 'POST', body: { pin } }); setPin(''); }, 'PIN saved')}>
                Save PIN
              </button>
            </div>
          </div>
        </section>

        <section className="setting">
          <div className="setting-label">
            <h3>Audit log</h3>
            <p>Every create, edit and delete, including sign-ins.</p>
          </div>
          <div className="setting-panel">
            <div><button className="secondary small" onClick={() => setShowAudit(!showAudit)}>{showAudit ? 'Hide' : 'Show the last 50'}</button></div>
            {showAudit && (
              <ul className="plain">
                {audit.data?.map((a) => (
                  <li key={a._id} className="kv small">
                    <span>{a.action}</span>
                    <span className="muted">{new Date(a.createdAt).toLocaleString()}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        <section className="setting">
          <div className="setting-label">
            <h3>Session</h3>
            <p>Sign out of this device.</p>
          </div>
          <div className="setting-panel"><div><button className="secondary" onClick={signOut}>Sign out</button></div></div>
        </section>
      </div>
      {toast && <Toast {...toast} onDone={() => setToast(null)} />}
    </>
  );
}

const MORE: { href: string; label: string; sub: string; icon: IconName }[] = [
  { href: '/goals', label: 'Goals', sub: 'Car, flat, course: progress and what-if', icon: 'goal' },
  { href: '/recurring', label: 'Subscriptions and recurring', sub: 'Logged automatically, reminded before renewal', icon: 'repeat' },
  { href: '/jars', label: 'Split', sub: 'The percentage each jar gets, and its history', icon: 'swap' },
];
