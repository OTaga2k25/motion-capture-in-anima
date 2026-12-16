'use client';

import { useState, type FormEvent } from 'react';
import { LIMITS, contactProblem, timeAgo, type Comment, type CommunityStore, type Post, type Profile } from '@/lib/community';
import AnimeBadge from './AnimeBadge';
import styles from './Community.module.css';

interface PostCardProps {
  store: CommunityStore;
  me: Profile;
  post: Post;
  onChanged: () => void;
  onNotice: (text: string) => void;
}

export default function PostCard({ store, me, post, onChanged, onNotice }: PostCardProps) {
  const [likes, setLikes] = useState({ n: post.likes, mine: post.likedByMe });
  const [open, setOpen] = useState(false);
  const [comments, setComments] = useState<Comment[] | null>(null);
  const [draft, setDraft] = useState('');
  const [menu, setMenu] = useState(false);
  const [error, setError] = useState('');
  const own = post.author.id === me.id, admin = me.role === 'admin';
  const run = async (f: () => Promise<unknown>) => { setError(''); try { await f(); } catch (e) { setError((e as Error).message); } };

  async function toggleComments() {
    const next = !open;
    setOpen(next);
    if (next) await run(async () => setComments(await store.listComments(post.id)));
  }
  async function comment(e: FormEvent) {
    e.preventDefault();
    await run(async () => {
      const c = await store.addComment(post.id, draft);
      setComments(cs => [...(cs || []), c]);
      setDraft('');
    });
  }
  async function report(kind: 'post' | 'user') {
    setMenu(false);
    const reason = window.prompt(kind === 'post' ? 'Why are you reporting this post?' : `Why are you reporting ${post.author.handle}?`, '');
    if (reason === null) return;
    await run(async () => { await store.report(kind, kind === 'post' ? post.id : post.author.id, reason); onNotice('Thanks. An admin will look at it.'); });
  }

  const warn = draft ? contactProblem(draft) : null;
  return (
    <article className={styles.post} data-post={post.id} aria-label={`Post by ${post.author.handle}`}>
      <header className={styles.postHead}>
        <AnimeBadge character={post.author.character} top={post.author.top} />
        <div>
          <b className={styles.handle}>{post.author.handle}</b>
          <span className={styles.muted}> · {timeAgo(post.createdAt)}</span>
          {post.hidden && <span className={styles.tag}>Hidden by admin</span>}
        </div>
        <button className={styles.more} aria-label="More actions" aria-expanded={menu} onClick={() => setMenu(m => !m)}>⋯</button>
        {menu && (
          <div className={styles.menu} role="menu">
            {!own && <button role="menuitem" data-act="report-post" onClick={() => report('post')}>Report post</button>}
            {!own && <button role="menuitem" data-act="report-user" onClick={() => report('user')}>Report {post.author.handle}</button>}
            {!own && <button role="menuitem" data-act="block" onClick={() => { setMenu(false); void run(async () => { await store.block(post.author.id); onNotice(`You blocked ${post.author.handle}. You will not see their posts.`); onChanged(); }); }}>Block {post.author.handle}</button>}
            {(own || admin) && <button role="menuitem" data-act="delete" onClick={() => { setMenu(false); if (window.confirm('Delete this post?')) void run(async () => { await store.deletePost(post.id); onChanged(); }); }}>Delete post</button>}
          </div>
        )}
      </header>
      {post.text && <p className={styles.postText}>{post.text}</p>}
      {post.image && <img src={post.image} alt={`Anime selfie by ${post.author.handle}`} className={styles.postImg} loading="lazy" />}
      <footer className={styles.postFoot}>
        <button data-act="like" aria-pressed={likes.mine} onClick={() => run(async () => { const r = await store.toggleLike(post.id); setLikes({ n: r.likes, mine: r.likedByMe }); })}>
          {likes.mine ? '♥' : '♡'} {likes.n}
        </button>
        <button data-act="comments" aria-expanded={open} onClick={toggleComments}>💬 {comments ? comments.length : post.comments}</button>
      </footer>
      {open && (
        <div className={styles.comments}>
          {comments?.map(c => (
            <div key={c.id} className={styles.comment}>
              <AnimeBadge character={c.author.character} top={c.author.top} size={26} />
              <p><b className={styles.handle}>{c.author.handle}</b> {c.text}</p>
            </div>
          ))}
          <form onSubmit={comment} className={styles.row}>
            <input aria-label="Write a comment" data-act="comment-text" value={draft} maxLength={LIMITS.comment}
              onChange={e => setDraft(e.target.value)} placeholder="Write a comment…" />
            <button data-act="comment-send" className={styles.primary} disabled={!draft.trim() || !!warn}>Send</button>
          </form>
          {warn && <p className={styles.error}>{warn}</p>}
        </div>
      )}
      {error && <p className={styles.error} role="alert">{error}</p>}
    </article>
  );
}
