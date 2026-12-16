'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { createContext, ReactNode, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { api, hasSession, logout } from '@/lib/api';
import type { Me } from '@/lib/types';
import PinLock from './PinLock';
import Icon, { IconName } from './Icon';

interface Session {
  me: Me;
  reloadMe: () => Promise<void>;
  signOut: () => Promise<void>;
  /** Refresh the counts shown in the navigation (pending drafts). */
  reloadCounts: () => Promise<void>;
}
const SessionContext = createContext<Session | null>(null);
export const useSession = () => useContext(SessionContext)!;

interface NavItem {
  href: string;
  label: string;
  icon: IconName;
  tab?: string; // label in the phone's bottom bar; items without one live under "More"
}

const NAV: NavItem[] = [
  { href: '/', label: 'Jars', icon: 'jar', tab: 'Jars' },
  { href: '/activity', label: 'Activity', icon: 'activity', tab: 'Activity' },
  { href: '/drafts', label: 'Drafts', icon: 'inbox', tab: 'Drafts' },
  { href: '/insights', label: 'Insights', icon: 'chart', tab: 'Insights' },
  { href: '/goals', label: 'Goals', icon: 'goal' },
  { href: '/recurring', label: 'Subscriptions', icon: 'repeat' },
];
const SETUP: NavItem[] = [
  { href: '/jars', label: 'Split', icon: 'swap' },
  { href: '/settings', label: 'Settings', icon: 'settings' },
];
const MORE_PATHS = ['/goals', '/recurring', '/jars', '/settings'];

const LOCK_AFTER_MS = 5 * 60 * 1000;

/** Auth gate, PIN lock and navigation for every signed-in page. */
export default function AppShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const path = usePathname();
  const [me, setMe] = useState<Me | null>(null);
  const [locked, setLocked] = useState(false);
  const [drafts, setDrafts] = useState(0);
  const hiddenAt = useRef<number | null>(null);

  const reloadMe = useCallback(async () => {
    setMe(await api<Me>('/auth/me'));
  }, []);

  const signOut = useCallback(async () => {
    await logout();
    router.replace('/login');
  }, [router]);

  useEffect(() => {
    if (!hasSession()) {
      router.replace('/login');
      return;
    }
    reloadMe()
      .then(() => setLocked(true))
      .catch(() => router.replace('/login'));
    const onLogout = () => router.replace('/login');
    window.addEventListener('finanse:logout', onLogout);
    return () => window.removeEventListener('finanse:logout', onLogout);
  }, [reloadMe, router]);

  // Lock again when the app has been in the background for a while.
  useEffect(() => {
    const onVis = () => {
      if (document.hidden) hiddenAt.current = Date.now();
      else if (hiddenAt.current && Date.now() - hiddenAt.current > LOCK_AFTER_MS) setLocked(true);
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  // The drafts count in the navigation follows every page change (confirming drafts lowers it).
  const reloadCounts = useCallback(async () => {
    try {
      setDrafts((await api<unknown[]>('/drafts')).length);
    } catch {
      /* the count is a convenience; the page itself reports errors */
    }
  }, []);
  useEffect(() => {
    if (me) void reloadCounts();
  }, [me, path, reloadCounts]);

  if (!me) return <div className="center muted">Loading…</div>;
  if (locked && me.hasPin) return <PinLock onUnlock={() => setLocked(false)} onSignOut={signOut} />;

  return (
    <SessionContext.Provider value={{ me, reloadMe, signOut, reloadCounts }}>
      <div className="shell">
        <aside className="sidebar" aria-label="Main navigation">
          <div className="brand">
            <span className="brand-mark"><Icon name="jar" /></span>
            <span>
              <span className="brand-name">Finanse</span>
              <span className="brand-sub" title={me.email}>{me.email}</span>
            </span>
          </div>
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} className={`nav-item ${path === n.href ? 'active' : ''}`} aria-current={path === n.href ? 'page' : undefined}>
              <Icon name={n.icon} />
              {n.label}
              {n.href === '/drafts' && drafts > 0 && <span className="nav-count">{drafts}</span>}
            </Link>
          ))}
          <div className="nav-group">Setup</div>
          {SETUP.map((n) => (
            <Link key={n.href} href={n.href} className={`nav-item ${path === n.href ? 'active' : ''}`} aria-current={path === n.href ? 'page' : undefined}>
              <Icon name={n.icon} />
              {n.label}
            </Link>
          ))}
          <div className="sidebar-foot">
            <button className="nav-item block" onClick={signOut}>
              <Icon name="lock" />
              Sign out
            </button>
          </div>
        </aside>
        <main className="canvas">{children}</main>
      </div>
      <nav className="tabbar" aria-label="Main navigation">
        {NAV.filter((n) => n.tab).map((n) => (
          <Link key={n.href} href={n.href} className={path === n.href ? 'active' : ''} aria-current={path === n.href ? 'page' : undefined}>
            <Icon name={n.icon} />
            {n.tab}
            {n.href === '/drafts' && drafts > 0 && <span className="dot" aria-label={`${drafts} waiting`}>{drafts}</span>}
          </Link>
        ))}
        <Link href="/settings" className={MORE_PATHS.includes(path) ? 'active' : ''}>
          <Icon name="more" />
          More
        </Link>
      </nav>
    </SessionContext.Provider>
  );
}
