'use client';

import { useState, type FormEvent } from 'react';
import type { CommunityStore, Profile } from '@/lib/community';
import styles from './Community.module.css';

interface JoinScreenProps {
  store: CommunityStore;
  onJoined: (profile: Profile | null) => void;
}

/** Step 1: email and a 6-digit code. The email is only for signing in and is never shown. */
export default function JoinScreen({ store, onJoined }: JoinScreenProps) {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [demoCode, setDemoCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function send(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      const r = await store.sendCode(email);
      setDemoCode(r.demoCode ?? null);
      setSent(true);
    } catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  }
  async function verify(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError('');
    try { onJoined(await store.verifyCode(email, code)); }
    catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  }

  return (
    <section className={styles.card} aria-labelledby="join-title">
      <h2 id="join-title">Join anonymously</h2>
      <p className={styles.muted}>
        Other students only ever see your anime avatar and a made-up name. Your email is used to sign
        you in and is never shown to anyone.
      </p>
      {!sent ? (
        <form onSubmit={send} className={styles.form}>
          <label htmlFor="join-email">Email</label>
          <input id="join-email" type="email" inputMode="email" autoComplete="email" required
            value={email} onChange={e => setEmail(e.target.value)} placeholder="you@example.com" />
          <button id="join-send" className={styles.primary} disabled={busy}>{busy ? 'Sending…' : 'Send me a code'}</button>
        </form>
      ) : (
        <form onSubmit={verify} className={styles.form}>
          <p>We sent a 6-digit code to <b>{email}</b>.</p>
          {demoCode && (
            <p id="demo-code" className={styles.demoNote}>
              Demo mode: no email is sent. Your code is <b>{demoCode}</b>.
            </p>
          )}
          <label htmlFor="join-code">Code</label>
          <input id="join-code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required
            value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ''))} placeholder="123456" />
          <button id="join-verify" className={styles.primary} disabled={busy || code.length !== 6}>{busy ? 'Checking…' : 'Join'}</button>
          <button type="button" className={styles.link} onClick={() => { setSent(false); setCode(''); setError(''); }}>Use a different email</button>
        </form>
      )}
      {error && <p className={styles.error} role="alert">{error}</p>}
    </section>
  );
}
