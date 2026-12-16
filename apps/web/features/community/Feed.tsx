'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { Character } from '@anime/avatar-engine';
import { LIMITS, textProblem, contactProblem, type CommunityStore, type Post, type Profile } from '@/lib/community';
import AnimeBadge from './AnimeBadge';
import PostCard from './PostCard';
import SelfieCapture from './SelfieCapture';
import styles from './Community.module.css';

interface FeedProps {
  store: CommunityStore;
  me: Profile;
  avatars?: Partial<Record<Character, string>>;
  debug?: boolean;
  onNotice: (text: string) => void;
}

export default function Feed({ store, me, avatars, debug, onNotice }: FeedProps) {
  const [posts, setPosts] = useState<Post[] | null>(null);
  const [text, setText] = useState('');
  const [image, setImage] = useState<{ blob: Blob; url: string } | null>(null);
  const [selfie, setSelfie] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try { setPosts(await store.listPosts()); } catch (e) { setError((e as Error).message); }
  }, [store]);
  useEffect(() => {
    void load();
    // new posts from others appear without reloading the page
    const t = setInterval(() => { if (!document.hidden) void load(); }, 20000);
    return () => clearInterval(t);
  }, [load]);
  useEffect(() => () => { if (image) URL.revokeObjectURL(image.url); }, [image]);

  async function post(e: FormEvent) {
    e.preventDefault();
    const problem = image && !text.trim() ? null : textProblem(text, LIMITS.post);
    if (problem) { setError(problem); return; }
    setBusy(true); setError('');
    try {
      await store.createPost(text, image?.blob ?? null);
      setText(''); setImage(null);
      await load();
    } catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  }

  const warn = text ? contactProblem(text) : null;
  return (
    <div className={styles.feed}>
      <form className={styles.card} onSubmit={post} aria-label="New post">
        <div className={styles.postHead}>
          <AnimeBadge character={me.character} top={me.top} />
          <b className={styles.handle}>{me.handle}</b>
        </div>
        <textarea id="post-text" aria-label="Write a post" value={text} maxLength={LIMITS.post} rows={3}
          placeholder="Share something… only your anime name is shown" onChange={e => setText(e.target.value)} />
        {image && (
          <div className={styles.attached}>
            <img src={image.url} alt="Anime selfie to post" />
            <button type="button" className={styles.link} onClick={() => setImage(null)}>Remove picture</button>
          </div>
        )}
        {warn && <p id="post-warn" className={styles.error}>{warn}</p>}
        <div className={styles.row}>
          <button type="button" id="post-selfie" disabled={me.banned} onClick={() => setSelfie(true)}>📸 Anime selfie</button>
          <span className={styles.muted}>{text.length}/{LIMITS.post}</span>
          <button id="post-send" className={styles.primary} disabled={busy || me.banned || !!warn || (!text.trim() && !image)}>
            {busy ? 'Posting…' : 'Post'}
          </button>
        </div>
        {me.banned && <p className={styles.error}>Your account is suspended by an admin, so you cannot post.</p>}
        {error && <p className={styles.error} role="alert">{error}</p>}
      </form>

      <div className={styles.row}>
        <h2 className={styles.feedTitle}>Group feed</h2>
        <button id="feed-refresh" className={styles.link} onClick={() => void load()}>Refresh</button>
      </div>
      {posts === null && <p className={styles.muted}>Loading…</p>}
      {posts?.length === 0 && <p className={styles.muted}>No posts yet. Say hi!</p>}
      {posts?.map(p => <PostCard key={p.id + p.hidden} store={store} me={me} post={p} onChanged={load} onNotice={onNotice} />)}

      {selfie && (
        <SelfieCapture profile={me} avatars={avatars} debug={debug} onClose={() => setSelfie(false)}
          onUse={blob => setImage({ blob, url: URL.createObjectURL(blob) })} />
      )}
    </div>
  );
}
