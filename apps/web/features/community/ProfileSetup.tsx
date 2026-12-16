'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { handleProblem, suggestHandle, type Character, type CommunityStore, type Profile } from '@/lib/community';
import AnimeBadge from './AnimeBadge';
import styles from './Community.module.css';

interface ProfileSetupProps {
  store: CommunityStore;
  profile: Profile | null;
  onSaved: (p: Profile) => void;
  onCancel?: () => void;
}

/** Step 2: a made-up name and an anime look. Nothing real is asked for. */
export default function ProfileSetup({ store, profile, onSaved, onCancel }: ProfileSetupProps) {
  const [handle, setHandle] = useState(profile?.handle ?? '');
  const [character, setCharacter] = useState<Character>(profile?.character ?? 'girl');
  const [top, setTop] = useState<string | null>(profile?.top ?? null);
  const [free, setFree] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => { if (!profile) setHandle(suggestHandle()); }, [profile]);
  // check the name a moment after typing stops
  const problem = handle ? handleProblem(handle) : null;
  useEffect(() => {
    setFree(null);
    if (!handle || problem) return;
    const t = setTimeout(() => { store.isHandleFree(handle).then(setFree).catch(() => setFree(null)); }, 350);
    return () => clearTimeout(t);
  }, [handle, problem, store]);

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError('');
    try { onSaved(await store.saveProfile({ handle, character, top, bottom: profile?.bottom ?? null })); }
    catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  }

  return (
    <section className={styles.card} aria-labelledby="setup-title">
      <h2 id="setup-title">{profile ? 'Edit your anime profile' : 'Make your anime profile'}</h2>
      <p className={styles.muted}>Pick a made-up name. Don't use your real name, roll number or anything people could recognise.</p>
      <form onSubmit={save} className={styles.form}>
        <div className={styles.preview}>
          <AnimeBadge character={character} top={top} size={72} />
          <b id="setup-preview-name">{handle || '…'}</b>
        </div>
        <label htmlFor="setup-handle">Made-up name</label>
        <div className={styles.row}>
          <input id="setup-handle" value={handle} maxLength={20} autoComplete="off" spellCheck={false}
            onChange={e => setHandle(e.target.value.replace(/\s/g, ''))} aria-describedby="setup-handle-note" />
          <button type="button" id="setup-suggest" onClick={() => setHandle(suggestHandle())}>Suggest</button>
        </div>
        <p id="setup-handle-note" className={problem || free === false ? styles.error : styles.muted} aria-live="polite">
          {problem ?? (free === false ? 'That name is taken. Try another one.' : free ? 'That name is free.' : 'Letters, numbers and _ (3–20).')}
        </p>
        <fieldset className={styles.choice}>
          <legend>Avatar</legend>
          <label><input type="radio" name="ch" id="setup-girl" checked={character === 'girl'} onChange={() => setCharacter('girl')} /> Girl</label>
          <label><input type="radio" name="ch" id="setup-boy" checked={character === 'boy'} onChange={() => setCharacter('boy')} /> Boy</label>
        </fieldset>
        <label className={styles.row}>
          Top colour
          <input type="color" id="setup-top" value={top ?? (character === 'girl' ? '#ffffff' : '#3f7bff')} onChange={e => setTop(e.target.value)} />
          {top && <button type="button" className={styles.link} onClick={() => setTop(null)}>Original</button>}
        </label>
        <div className={styles.row}>
          <button id="setup-save" className={styles.primary} disabled={busy || !!problem || free === false || !handle}>
            {busy ? 'Saving…' : profile ? 'Save' : 'Start'}
          </button>
          {onCancel && <button type="button" onClick={onCancel}>Cancel</button>}
        </div>
      </form>
      {error && <p className={styles.error} role="alert">{error}</p>}
    </section>
  );
}
