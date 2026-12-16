// Live store on Supabase. Login is a 6-digit email code; the email stays inside
// Supabase Auth and no table we read holds it. Rules are enforced again by the
// database (supabase/migrations/0001_community.sql), not only here.
import type { SupabaseClient } from '@supabase/supabase-js';
import { CommunityError, type Comment, type CommunityStore, type NewProfile, type Post, type Profile, type Report } from './types';
import { handleProblem, LIMITS, textProblem } from './rules';

type Row = Record<string, any>;
const PROFILE = 'id, handle, character, top, bottom, role, banned, created_at';

const toProfile = (r: Row): Profile => ({
  id: r.id, handle: r.handle, character: r.character, top: r.top, bottom: r.bottom,
  role: r.role, banned: r.banned, createdAt: r.created_at
});

export async function createSupabaseStore(url: string, anonKey: string): Promise<CommunityStore> {
  const { createClient } = await import('@supabase/supabase-js');
  const sb: SupabaseClient = createClient(url, anonKey, { auth: { persistSession: true, autoRefreshToken: true } });
  const fail = (e: { message?: string } | null, nice?: string): never => {
    const m = e?.message || '';
    if (/has_contact|check constraint/i.test(m)) throw new CommunityError(nice || "That text breaks a rule (no phone numbers, emails or social accounts).");
    if (/duplicate key|unique/i.test(m)) throw new CommunityError('That name is taken. Try another one.');
    if (/row-level security|permission/i.test(m)) throw new CommunityError('You are not allowed to do that (are you suspended?).');
    throw new CommunityError(m || 'Something went wrong. Check your connection and try again.');
  };
  const uid = async () => {
    const { data } = await sb.auth.getUser();
    if (!data.user) throw new CommunityError('Please join first.');
    return data.user.id;
  };
  const imageUrl = (path: string | null) => path ? sb.storage.from('selfies').getPublicUrl(path).data.publicUrl : null;

  async function myProfile(): Promise<Profile | null | undefined> {
    const { data } = await sb.auth.getUser();
    if (!data.user) return undefined;
    const { data: row, error } = await sb.from('profiles').select(PROFILE).eq('id', data.user.id).maybeSingle();
    if (error) fail(error);
    return row ? toProfile(row) : null;
  }

  async function postsFrom(rows: Row[]): Promise<Post[]> {
    const me = await sb.auth.getUser();
    const ids = rows.map(r => r.id);
    let mine = new Set<string>();
    if (me.data.user && ids.length) {
      const { data } = await sb.from('likes').select('post_id').eq('user_id', me.data.user.id).in('post_id', ids);
      mine = new Set((data || []).map(l => l.post_id));
    }
    return rows.map(r => ({
      id: r.id, author: toProfile(r.author), text: r.text, image: imageUrl(r.image_path), createdAt: r.created_at,
      hidden: r.hidden, likes: r.likes?.[0]?.count ?? 0, likedByMe: mine.has(r.id), comments: r.comments?.[0]?.count ?? 0
    }));
  }
  const POST = `id, text, image_path, hidden, created_at, author:profiles!posts_author_id_fkey(${PROFILE}), likes(count), comments(count)`;

  return {
    kind: 'live',
    async sendCode(email) {
      const { error } = await sb.auth.signInWithOtp({ email: email.trim().toLowerCase(), options: { shouldCreateUser: true } });
      if (error) fail(error);
      return {};
    },
    async verifyCode(email, code) {
      const { error } = await sb.auth.verifyOtp({ email: email.trim().toLowerCase(), token: code.trim(), type: 'email' });
      if (error) throw new CommunityError('That code is wrong or has expired. Ask for a new one.');
      return (await myProfile()) ?? null;
    },
    me: myProfile,
    async signOut() { await sb.auth.signOut(); },
    async isHandleFree(handle) {
      const me = (await sb.auth.getUser()).data.user?.id;
      const { data } = await sb.from('profiles').select('id').ilike('handle', handle.trim().replace(/[%_\\]/g, '\\$&')).limit(1);
      return !data?.length || data[0].id === me;
    },
    async saveProfile(np: NewProfile) {
      const problem = handleProblem(np.handle);
      if (problem) throw new CommunityError(problem);
      const id = await uid();
      const { data, error } = await sb.from('profiles')
        .upsert({ id, handle: np.handle.trim(), character: np.character, top: np.top, bottom: np.bottom })
        .select(PROFILE).single();
      if (error) fail(error);
      return toProfile(data!);
    },

    async listPosts() {
      const { data, error } = await sb.from('posts').select(POST).order('created_at', { ascending: false }).limit(100);
      if (error) fail(error);
      return postsFrom(data || []);
    },
    async createPost(text, image) {
      const problem = image && !text.trim() ? null : textProblem(text, LIMITS.post);
      if (problem) throw new CommunityError(problem);
      const id = await uid();
      let image_path: string | null = null;
      if (image) {
        image_path = `${id}/${crypto.randomUUID()}.webp`;
        const up = await sb.storage.from('selfies').upload(image_path, image, { contentType: image.type || 'image/webp' });
        if (up.error) fail(up.error);
      }
      const { data, error } = await sb.from('posts').insert({ author_id: id, text: text.trim(), image_path }).select(POST).single();
      if (error) fail(error);
      return (await postsFrom([data!]))[0];
    },
    async deletePost(postId) {
      const { error } = await sb.from('posts').delete().eq('id', postId);
      if (error) fail(error);
    },
    async toggleLike(postId) {
      const id = await uid();
      const { data: had } = await sb.from('likes').select('post_id').eq('post_id', postId).eq('user_id', id).maybeSingle();
      const { error } = had
        ? await sb.from('likes').delete().eq('post_id', postId).eq('user_id', id)
        : await sb.from('likes').insert({ post_id: postId, user_id: id });
      if (error) fail(error);
      const { count } = await sb.from('likes').select('*', { count: 'exact', head: true }).eq('post_id', postId);
      return { likes: count ?? 0, likedByMe: !had };
    },
    async listComments(postId) {
      const { data, error } = await sb.from('comments')
        .select(`id, post_id, text, created_at, author:profiles!comments_author_id_fkey(${PROFILE})`)
        .eq('post_id', postId).order('created_at');
      if (error) fail(error);
      return (data || []).map((r: Row): Comment => ({ id: r.id, postId: r.post_id, author: toProfile(r.author), text: r.text, createdAt: r.created_at }));
    },
    async addComment(postId, text) {
      const problem = textProblem(text, LIMITS.comment);
      if (problem) throw new CommunityError(problem);
      const id = await uid();
      const { data, error } = await sb.from('comments').insert({ post_id: postId, author_id: id, text: text.trim() })
        .select(`id, post_id, text, created_at, author:profiles!comments_author_id_fkey(${PROFILE})`).single();
      if (error) fail(error);
      return { id: data!.id, postId, author: toProfile((data as Row).author), text: data!.text, createdAt: data!.created_at };
    },

    async report(kind, targetId, reason) {
      const id = await uid();
      const { error } = await sb.from('reports').insert({ kind, target_id: targetId, reason: reason.trim().slice(0, LIMITS.reason) || 'No reason given', reporter_id: id });
      if (error) fail(error);
    },
    async block(profileId) {
      const id = await uid();
      if (profileId === id) throw new CommunityError('You cannot block yourself.');
      const { error } = await sb.from('blocks').upsert({ user_id: id, blocked_id: profileId });
      if (error) fail(error);
    },
    async unblock(profileId) {
      const id = await uid();
      const { error } = await sb.from('blocks').delete().eq('user_id', id).eq('blocked_id', profileId);
      if (error) fail(error);
    },
    async blocked() {
      const id = (await sb.auth.getUser()).data.user?.id;
      if (!id) return [];
      const { data } = await sb.from('blocks').select(`blocked:profiles!blocks_blocked_id_fkey(${PROFILE})`).eq('user_id', id);
      return (data || []).map((r: Row) => toProfile(r.blocked));
    },

    async listReports() {
      const { data, error } = await sb.from('reports')
        .select(`id, kind, target_id, reason, resolved, created_at, reporter:profiles!reports_reporter_id_fkey(${PROFILE})`)
        .eq('resolved', false).order('created_at', { ascending: false });
      if (error) fail(error);
      const rows = data || [];
      const postIds = rows.filter(r => r.kind === 'post').map(r => r.target_id);
      const userIds = rows.filter(r => r.kind === 'user').map(r => r.target_id);
      const posts = postIds.length ? await postsFrom((await sb.from('posts').select(POST).in('id', postIds)).data || []) : [];
      const users = userIds.length ? ((await sb.from('profiles').select(PROFILE).in('id', userIds)).data || []).map(toProfile) : [];
      return rows.map((r: Row): Report => {
        const post = posts.find(p => p.id === r.target_id);
        return { id: r.id, kind: r.kind, targetId: r.target_id, reason: r.reason, reporter: toProfile(r.reporter), createdAt: r.created_at, resolved: r.resolved,
          post, user: r.kind === 'user' ? users.find(u => u.id === r.target_id) : post?.author };
      });
    },
    async setPostHidden(postId, hidden) {
      const { error } = await sb.from('posts').update({ hidden }).eq('id', postId);
      if (error) fail(error);
    },
    async setBanned(profileId, banned) {
      if (profileId === await uid()) throw new CommunityError('You cannot ban yourself.');
      const { error } = await sb.from('profiles').update({ banned }).eq('id', profileId);
      if (error) fail(error);
    },
    async resolveReport(reportId) {
      const { error } = await sb.from('reports').update({ resolved: true }).eq('id', reportId);
      if (error) fail(error);
    }
  };
}
