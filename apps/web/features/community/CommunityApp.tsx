'use client';

import { useCallback, useEffect, useState } from 'react';
import type { Character } from '@anime/avatar-engine';
import { getCommunityStore, type CommunityStore, type Profile } from '@/lib/community';
import AnimeBadge from './AnimeBadge';
import AdminPanel from './AdminPanel';
import Feed from './Feed';
import JoinScreen from './JoinScreen';
import ProfileSetup from './ProfileSetup';
import styles from './Community.module.css';

type Tab = 'feed' | 'me' | 'admin';

export interface CommunityAppProps {
  /** Use a given store (tests); otherwise Supabase when configured, or the demo store. */
  store?: CommunityStore;
  avatars?: Partial<Record<Character, string>>;
  debug?: boolean;
}

/** The anonymous student community: join, anime profile, group feed, safety tools. */
export default function CommunityApp({ store: given, avatars, debug }: CommunityAppProps) {
  const [store, setStore] = useState<CommunityStore | null>(given ?? null);
  // undefined: signed out · null: signed in, no profile yet
  const [me, setMe] = useState<Profile | null | undefined>();
  const [checked, setChecked] = useState(false);
  const [tab, setTab] = useState<Tab>('feed');
  const [editing, setEditing] = useState(false);
  const [blocked, setBlocked] = useState<Profile[]>([]);
  const [notice, setNotice] = useState('');

  useEffect(() => { if (!given) getCommunityStore().then(setStore); }, [given]);
  useEffect(() => {
    if (!store) return;
    store.me().then(p => { setMe(p); setChecked(true); }).catch(() => setChecked(true));
  }, [store]);
  useEffect(() => { if (!notice) return; const t = setTimeout(() => setNotice(''), 4000); return () => clearTimeout(t); }, [notice]);
  const loadBlocked = useCallback(() => { if (store && me) store.blocked().then(setBlocked); }, [store, me]);
  useEffect(() => { if (tab === 'me') loadBlocked(); }, [tab, loadBlocked]);

  if (!store || !checked) return <main className={styles.app}><p className={styles.muted}>Loading…</p></main>;

  return (
    <main className={styles.app}>
      <header className={styles.top}>
        <h1>Anime circle</h1>
        <a href="/studio" className={styles.link}>Anime camera</a>
      </header>
      {store.kind === 'demo' && (
        <p id="demo-banner" className={styles.demoNote}>Demo mode: everything is saved only in this browser. Connect Supabase to go live.</p>
      )}

      {me === undefined && <JoinScreen store={store} onJoined={p => setMe(p)} />}
      {me === null && <ProfileSetup store={store} profile={null} onSaved={p => { setMe(p); setNotice(`Welcome, ${p.handle}!`); }} />}

      {me && (
        <>
          <nav className={styles.tabs} aria-label="Sections">
            <button id="tab-feed" aria-pressed={tab === 'feed'} onClick={() => setTab('feed')}>Feed</button>
            <button id="tab-me" aria-pressed={tab === 'me'} onClick={() => setTab('me')}>Me</button>
            {me.role === 'admin' && <button id="tab-admin" aria-pressed={tab === 'admin'} onClick={() => setTab('admin')}>Admin</button>}
          </nav>

          {tab === 'feed' && <Feed store={store} me={me} avatars={avatars} debug={debug} onNotice={setNotice} />}

          {tab === 'me' && (editing
            ? <ProfileSetup store={store} profile={me} onSaved={p => { setMe(p); setEditing(false); setNotice('Profile saved.'); }} onCancel={() => setEditing(false)} />
            : (
              <section className={styles.card} aria-labelledby="me-title">
                <div className={styles.preview}>
                  <AnimeBadge character={me.character} top={me.top} size={80} />
                  <div>
                    <h2 id="me-title">{me.handle}</h2>
                    <p className={styles.muted}>{me.role === 'admin' ? 'Admin' : 'Member'} · others see only this name and avatar</p>
                  </div>
                </div>
                <div className={styles.row}>
                  <button id="me-edit" onClick={() => setEditing(true)}>Edit profile</button>
                  <button id="me-signout" onClick={async () => { await store.signOut(); setMe(undefined); setTab('feed'); }}>Sign out</button>
                </div>
                <h3>Blocked</h3>
                {blocked.length === 0 && <p className={styles.muted}>You have not blocked anyone.</p>}
                {blocked.map(b => (
                  <div key={b.id} className={styles.row} data-blocked={b.handle}>
                    <AnimeBadge character={b.character} top={b.top} size={28} /> <span>{b.handle}</span>
                    <button className={styles.link} onClick={async () => { await store.unblock(b.id); loadBlocked(); setNotice(`${b.handle} unblocked.`); }}>Unblock</button>
                  </div>
                ))}
                <h3>Your privacy</h3>
                <ul className={styles.muted}>
                  <li>Nobody sees your email, phone number or real name, not even admins in the app.</li>
                  <li>Pictures are anime selfies only. Your camera picture never leaves your device.</li>
                  <li>Phone numbers, emails and social accounts are blocked in posts so you can't give yourself away by mistake.</li>
                </ul>
              </section>
            ))}

          {tab === 'admin' && me.role === 'admin' && <AdminPanel store={store} onNotice={setNotice} />}
        </>
      )}

      {notice && <p id="notice" className={styles.toast} role="status">{notice}</p>}
    </main>
  );
}
