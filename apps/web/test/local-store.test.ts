import test from 'node:test';
import assert from 'node:assert/strict';
import { createLocalStore } from '../lib/community/local';
import { CommunityError } from '../lib/community/types';

function memory(): Storage {
  const m = new Map<string, string>();
  return { getItem: k => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: k => void m.delete(k),
    clear: () => m.clear(), key: i => [...m.keys()][i] ?? null, get length() { return m.size; } } as Storage;
}
async function join(s: ReturnType<typeof createLocalStore>, email: string, handle: string) {
  const { demoCode } = await s.sendCode(email);
  await s.verifyCode(email, demoCode!);
  return s.saveProfile({ handle, character: 'girl', top: null, bottom: null });
}

test('joining: wrong code is refused, right code signs in, then a profile is needed', async () => {
  const s = createLocalStore(memory());
  assert.equal(await s.me(), undefined);
  const { demoCode } = await s.sendCode('Riya@Example.com');
  await assert.rejects(s.verifyCode('riya@example.com', '000000'), CommunityError);
  assert.equal(await s.verifyCode('riya@example.com', demoCode!), null);
  assert.equal(await s.me(), null);
});

test('no email, phone or real name appears anywhere other students can see', async () => {
  const st = memory(), s = createLocalStore(st);
  const me = await join(s, 'riya.sharma@college.edu', 'MoonBunny21');
  await s.createPost('hello all', null);
  const visible = JSON.stringify({ me, posts: await s.listPosts(), profile: await s.me() });
  assert.ok(!/riya|sharma|college\.edu|@/i.test(visible.replace(/MoonBunny21/g, '')), visible);
});

test('names must be unique and safe', async () => {
  const s = createLocalStore(memory());
  await join(s, 'a@x.com', 'MoonBunny21');
  await s.signOut();
  const { demoCode } = await s.sendCode('b@x.com');
  await s.verifyCode('b@x.com', demoCode!);
  await assert.rejects(s.saveProfile({ handle: 'moonbunny21', character: 'boy', top: null, bottom: null }), /taken/);
  await assert.rejects(s.saveProfile({ handle: 'raj9876543210', character: 'boy', top: null, bottom: null }), /numbers/);
});

test('posts with phone numbers or emails are refused', async () => {
  const s = createLocalStore(memory());
  await join(s, 'a@x.com', 'MoonBunny21');
  await assert.rejects(s.createPost('call 98765 43210', null), /phone/);
  await assert.rejects(s.addComment('demo-p1', 'mail a@b.com'), /email/);
});

test('likes toggle; comments are added', async () => {
  const s = createLocalStore(memory());
  await join(s, 'a@x.com', 'MoonBunny21');
  const p = await s.createPost('hi', null);
  assert.deepEqual(await s.toggleLike(p.id), { likes: 1, likedByMe: true });
  assert.deepEqual(await s.toggleLike(p.id), { likes: 0, likedByMe: false });
  await s.addComment(p.id, 'nice');
  assert.equal((await s.listComments(p.id)).length, 1);
});

test('blocking hides that student’s posts and comments for me', async () => {
  const s = createLocalStore(memory());
  await join(s, 'a@x.com', 'MoonBunny21');
  await s.block('demo-SoraKnight17');
  const posts = await s.listPosts();
  assert.ok(!posts.some(p => p.author.handle === 'SoraKnight17'));
  await s.unblock('demo-SoraKnight17');
  assert.ok((await s.listPosts()).some(p => p.author.handle === 'SoraKnight17'));
});

test('reports reach the admin; admin can hide posts and suspend; members cannot', async () => {
  const st = memory(), s = createLocalStore(st);
  const admin = await join(s, 'admin@x.com', 'CircleMod');
  assert.equal(admin.role, 'admin');
  await s.signOut();
  const member = await join(s, 'b@x.com', 'SoraFox');
  assert.equal(member.role, 'member');
  await s.report('post', 'demo-p2', 'rude');
  await assert.rejects(s.listReports(), /Admins only/);
  await assert.rejects(s.setPostHidden('demo-p2', true), /Admins only/);
  await s.signOut();
  const { demoCode } = await s.sendCode('admin@x.com'); await s.verifyCode('admin@x.com', demoCode!);
  const reports = await s.listReports();
  assert.equal(reports.length, 1);
  await s.setPostHidden('demo-p2', true);
  await s.setBanned(member.id, true);
  await s.resolveReport(reports[0].id);
  assert.equal((await s.listReports()).length, 0);
  await s.signOut();
  const c = await s.sendCode('b@x.com'); await s.verifyCode('b@x.com', c.demoCode!);
  assert.ok(!(await s.listPosts()).some(p => p.id === 'demo-p2'), 'hidden post is gone for members');
  await assert.rejects(s.createPost('hello', null), /suspended/);
});
