// Demo store: everything is saved in this browser only, so the app can be shown without
// any server. The email is kept only in the private "logins" list, never in a profile.
import { CommunityError, type Comment, type CommunityStore, type NewProfile, type Post, type Profile, type Report } from './types';
import { handleProblem, LIMITS, textProblem } from './rules';

interface Db {
  logins: { email: string; userId: string }[];
  codes: { email: string; code: string; until: number }[];
  profiles: Profile[];
  posts: { id: string; authorId: string; text: string; image: string | null; createdAt: string; hidden: boolean }[];
  likes: { postId: string; userId: string }[];
  comments: { id: string; postId: string; authorId: string; text: string; createdAt: string }[];
  reports: { id: string; kind: 'post' | 'user'; targetId: string; reason: string; reporterId: string; createdAt: string; resolved: boolean }[];
  blocks: { userId: string; blockedId: string }[];
  session: string | null;
}

const KEY = 'anime-community-demo-v1';
const id = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
const ago = (min: number) => new Date(Date.now() - min * 60000).toISOString();

// a few made-up students so the demo feed is not empty (all clearly fictional)
function seed(): Db {
  const p = (handle: string, character: 'girl' | 'boy', top: string | null): Profile =>
    ({ id: 'demo-' + handle, handle, character, top, bottom: null, role: 'member', banned: false, createdAt: ago(5000) });
  const a = p('MochiFox42', 'girl', '#ffd1e0'), b = p('SoraKnight17', 'boy', null), c = p('LunaBloom88', 'girl', '#d8e6ff');
  return {
    logins: [], codes: [], session: null, reports: [], blocks: [],
    profiles: [a, b, c],
    posts: [
      { id: 'demo-p1', authorId: a.id, text: 'First day here! Nobody knows it is me and that feels so freeing 🌸', image: null, createdAt: ago(95), hidden: false },
      { id: 'demo-p2', authorId: b.id, text: 'Anyone else studying late tonight? Library closes at 10 so I am in my room.', image: null, createdAt: ago(40), hidden: false },
      { id: 'demo-p3', authorId: c.id, text: 'Tip: try the anime camera with the Pause button. Your camera light really goes off.', image: null, createdAt: ago(12), hidden: false }
    ],
    likes: [{ postId: 'demo-p1', userId: b.id }, { postId: 'demo-p1', userId: c.id }, { postId: 'demo-p3', userId: a.id }],
    comments: [{ id: 'demo-c1', postId: 'demo-p2', authorId: c.id, text: 'Same! Good luck 💪', createdAt: ago(30) }]
  };
}

function blobToDataUrl(b: Blob): Promise<string> {
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = rej; r.readAsDataURL(b); });
}

export function createLocalStore(storage: Storage = localStorage): CommunityStore {
  const load = (): Db => {
    try { const raw = storage.getItem(KEY); if (raw) return JSON.parse(raw); } catch { /* start fresh */ }
    return seed();
  };
  const save = (db: Db) => {
    try { storage.setItem(KEY, JSON.stringify(db)); }
    catch { throw new CommunityError('This browser has no more room for demo data. Delete some posts and try again.'); }
  };
  const meOf = (db: Db) => db.profiles.find(p => p.id === db.session) ?? null;
  const need = (db: Db) => {
    const me = meOf(db);
    if (!me) throw new CommunityError('Please join first.');
    if (me.banned) throw new CommunityError('Your account is suspended by an admin.');
    return me;
  };
  const needAdmin = (db: Db) => { const me = need(db); if (me.role !== 'admin') throw new CommunityError('Admins only.'); return me; };
  const blockedIds = (db: Db, me: Profile | null) => new Set(me ? db.blocks.filter(b => b.userId === me.id).map(b => b.blockedId) : []);
  const author = (db: Db, pid: string) => db.profiles.find(p => p.id === pid)!;
  const toPost = (db: Db, p: Db['posts'][number], me: Profile | null): Post => ({
    id: p.id, author: author(db, p.authorId), text: p.text, image: p.image, createdAt: p.createdAt, hidden: p.hidden,
    likes: db.likes.filter(l => l.postId === p.id).length,
    likedByMe: !!me && db.likes.some(l => l.postId === p.id && l.userId === me.id),
    comments: db.comments.filter(c => c.postId === p.id).length
  });

  return {
    kind: 'demo',
    async sendCode(email) {
      const e = email.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) throw new CommunityError('Enter a valid email address.');
      const db = load();
      const code = String(Math.floor(100000 + Math.random() * 900000));
      db.codes = db.codes.filter(c => c.email !== e && c.until > Date.now());
      db.codes.push({ email: e, code, until: Date.now() + 10 * 60000 });
      save(db);
      return { demoCode: code };
    },
    async verifyCode(email, code) {
      const e = email.trim().toLowerCase(), db = load();
      const ok = db.codes.find(c => c.email === e && c.code === code.trim() && c.until > Date.now());
      if (!ok) throw new CommunityError('That code is wrong or has expired. Ask for a new one.');
      db.codes = db.codes.filter(c => c !== ok);
      let login = db.logins.find(l => l.email === e);
      if (!login) { login = { email: e, userId: 'u-' + id() }; db.logins.push(login); }
      db.session = login.userId;
      save(db);
      return meOf(db);
    },
    async me() {
      const db = load();
      if (!db.session) return undefined;
      return meOf(db);
    },
    async signOut() { const db = load(); db.session = null; save(db); },
    async isHandleFree(handle) {
      const db = load(), h = handle.trim().toLowerCase();
      return !db.profiles.some(p => p.handle.toLowerCase() === h && p.id !== db.session);
    },
    async saveProfile(np: NewProfile) {
      const db = load();
      if (!db.session) throw new CommunityError('Please join first.');
      const problem = handleProblem(np.handle);
      if (problem) throw new CommunityError(problem);
      if (!(await this.isHandleFree(np.handle))) throw new CommunityError('That name is taken. Try another one.');
      let me = meOf(db);
      if (me) Object.assign(me, { handle: np.handle.trim(), character: np.character, top: np.top, bottom: np.bottom });
      else {
        // in the demo, the first student in this browser is the admin, so the admin page can be shown
        const first = !db.profiles.some(p => !p.id.startsWith('demo-'));
        me = { id: db.session, handle: np.handle.trim(), character: np.character, top: np.top, bottom: np.bottom,
          role: first ? 'admin' : 'member', banned: false, createdAt: new Date().toISOString() };
        db.profiles.push(me);
      }
      save(db);
      return me;
    },

    async listPosts() {
      const db = load(), me = meOf(db), bl = blockedIds(db, me), admin = me?.role === 'admin';
      return db.posts
        .filter(p => !bl.has(p.authorId) && (!p.hidden || admin) && (!author(db, p.authorId).banned || admin))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map(p => toPost(db, p, me));
    },
    async createPost(text, image) {
      const db = load(), me = need(db);
      const problem = image && !text.trim() ? null : textProblem(text, LIMITS.post);
      if (problem) throw new CommunityError(problem);
      const p = { id: 'p-' + id(), authorId: me.id, text: text.trim(), image: image ? await blobToDataUrl(image) : null, createdAt: new Date().toISOString(), hidden: false };
      db.posts.push(p);
      save(db);
      return toPost(db, p, me);
    },
    async deletePost(postId) {
      const db = load(), me = need(db), p = db.posts.find(x => x.id === postId);
      if (!p) return;
      if (p.authorId !== me.id && me.role !== 'admin') throw new CommunityError('You can only delete your own posts.');
      db.posts = db.posts.filter(x => x !== p);
      db.likes = db.likes.filter(l => l.postId !== postId);
      db.comments = db.comments.filter(c => c.postId !== postId);
      save(db);
    },
    async toggleLike(postId) {
      const db = load(), me = need(db);
      const i = db.likes.findIndex(l => l.postId === postId && l.userId === me.id);
      if (i >= 0) db.likes.splice(i, 1); else db.likes.push({ postId, userId: me.id });
      save(db);
      return { likes: db.likes.filter(l => l.postId === postId).length, likedByMe: i < 0 };
    },
    async listComments(postId) {
      const db = load(), me = meOf(db), bl = blockedIds(db, me);
      return db.comments.filter(c => c.postId === postId && !bl.has(c.authorId) && !author(db, c.authorId).banned)
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
        .map((c): Comment => ({ id: c.id, postId, author: author(db, c.authorId), text: c.text, createdAt: c.createdAt }));
    },
    async addComment(postId, text) {
      const db = load(), me = need(db);
      const problem = textProblem(text, LIMITS.comment);
      if (problem) throw new CommunityError(problem);
      const c = { id: 'c-' + id(), postId, authorId: me.id, text: text.trim(), createdAt: new Date().toISOString() };
      db.comments.push(c);
      save(db);
      return { id: c.id, postId, author: me, text: c.text, createdAt: c.createdAt };
    },

    async report(kind, targetId, reason) {
      const db = load(), me = need(db);
      const r = reason.trim().slice(0, LIMITS.reason) || 'No reason given';
      if (!db.reports.some(x => x.reporterId === me.id && x.targetId === targetId && !x.resolved))
        db.reports.push({ id: 'r-' + id(), kind, targetId, reason: r, reporterId: me.id, createdAt: new Date().toISOString(), resolved: false });
      save(db);
    },
    async block(profileId) {
      const db = load(), me = need(db);
      if (profileId === me.id) throw new CommunityError('You cannot block yourself.');
      if (!db.blocks.some(b => b.userId === me.id && b.blockedId === profileId)) db.blocks.push({ userId: me.id, blockedId: profileId });
      save(db);
    },
    async unblock(profileId) {
      const db = load(), me = need(db);
      db.blocks = db.blocks.filter(b => !(b.userId === me.id && b.blockedId === profileId));
      save(db);
    },
    async blocked() {
      const db = load(), me = meOf(db);
      return [...blockedIds(db, me)].map(i => author(db, i)).filter(Boolean);
    },

    async listReports() {
      const db = load(), me = needAdmin(db);
      return db.reports.filter(r => !r.resolved).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((r): Report => {
        const post = r.kind === 'post' ? db.posts.find(p => p.id === r.targetId) : undefined;
        return { id: r.id, kind: r.kind, targetId: r.targetId, reason: r.reason, reporter: author(db, r.reporterId), createdAt: r.createdAt, resolved: r.resolved,
          post: post ? toPost(db, post, me) : undefined, user: r.kind === 'user' ? author(db, r.targetId) : post ? author(db, post.authorId) : undefined };
      });
    },
    async setPostHidden(postId, hidden) {
      const db = load(); needAdmin(db);
      const p = db.posts.find(x => x.id === postId); if (p) p.hidden = hidden;
      save(db);
    },
    async setBanned(profileId, banned) {
      const db = load(), me = needAdmin(db);
      if (profileId === me.id) throw new CommunityError('You cannot ban yourself.');
      const p = db.profiles.find(x => x.id === profileId); if (p) p.banned = banned;
      save(db);
    },
    async resolveReport(reportId) {
      const db = load(); needAdmin(db);
      const r = db.reports.find(x => x.id === reportId); if (r) r.resolved = true;
      save(db);
    }
  };
}
