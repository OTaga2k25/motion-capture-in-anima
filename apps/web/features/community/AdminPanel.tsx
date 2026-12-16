'use client';

import { useCallback, useEffect, useState } from 'react';
import { timeAgo, type CommunityStore, type Report } from '@/lib/community';
import AnimeBadge from './AnimeBadge';
import styles from './Community.module.css';

/** Reports from students: hide posts, suspend accounts, or dismiss. Admins see made-up names only, too. */
export default function AdminPanel({ store, onNotice }: { store: CommunityStore; onNotice: (t: string) => void }) {
  const [reports, setReports] = useState<Report[] | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    try { setReports(await store.listReports()); } catch (e) { setError((e as Error).message); }
  }, [store]);
  useEffect(() => { void load(); }, [load]);
  const act = async (f: () => Promise<void>, msg: string) => {
    setError('');
    try { await f(); onNotice(msg); await load(); } catch (e) { setError((e as Error).message); }
  };

  return (
    <section className={styles.card} aria-labelledby="admin-title">
      <h2 id="admin-title">Reports</h2>
      <p className={styles.muted}>Admins also see only made-up names. Real emails stay private in the login service.</p>
      {reports?.length === 0 && <p id="admin-empty">Nothing to review. 🎉</p>}
      {reports?.map(r => (
        <div key={r.id} className={styles.report} data-report={r.id}>
          <p>
            <b>{r.kind === 'post' ? 'Post' : 'User'} reported</b> by {r.reporter.handle} · {timeAgo(r.createdAt)}
            <br /><span className={styles.muted}>Reason: {r.reason}</span>
          </p>
          {r.user && (
            <p className={styles.postHead}>
              <AnimeBadge character={r.user.character} top={r.user.top} size={28} /> <b>{r.user.handle}</b>
              {r.user.banned && <span className={styles.tag}>Suspended</span>}
            </p>
          )}
          {r.post && <blockquote className={styles.quote}>{r.post.text || '(picture only)'}{r.post.hidden && <span className={styles.tag}>Hidden</span>}</blockquote>}
          <div className={styles.row}>
            {r.post && (
              <button data-act="hide" onClick={() => act(() => store.setPostHidden(r.post!.id, !r.post!.hidden), r.post!.hidden ? 'Post shown again.' : 'Post hidden.')}>
                {r.post.hidden ? 'Show post' : 'Hide post'}
              </button>
            )}
            {r.user && (
              <button data-act="ban" onClick={() => act(() => store.setBanned(r.user!.id, !r.user!.banned), r.user!.banned ? `${r.user!.handle} can post again.` : `${r.user!.handle} is suspended.`)}>
                {r.user.banned ? 'Lift suspension' : 'Suspend account'}
              </button>
            )}
            <button data-act="dismiss" className={styles.link} onClick={() => act(() => store.resolveReport(r.id), 'Report closed.')}>Close report</button>
          </div>
        </div>
      ))}
      {error && <p className={styles.error} role="alert">{error}</p>}
    </section>
  );
}
