import test from 'node:test';
import assert from 'node:assert/strict';
import { handleProblem, contactProblem, textProblem, suggestHandle, LIMITS } from '../lib/community/rules.ts';

test('good made-up names are accepted', () => {
  for (const h of ['MoonBunny21', 'neko_chan', 'Abc']) assert.equal(handleProblem(h), null, h);
});

test('names that could give someone away or confuse people are refused', () => {
  assert.match(handleProblem('ab')!, /at least/);
  assert.match(handleProblem('9lives')!, /Start with a letter/);
  assert.match(handleProblem('rahul_9876543210')!, /numbers/);
  assert.match(handleProblem('Admin_Rina')!, /reserved/);
  assert.match(handleProblem('has space')!, /letters, numbers/);
});

test('phone numbers are caught in all the usual forms', () => {
  for (const t of ['call me 9876543210', 'msg +91 98765 43210', 'my no 987-654-3210', 'ph (987) 654.3210'])
    assert.match(contactProblem(t)!, /phone/, t);
});

test('emails, social handles and chat links are caught', () => {
  assert.match(contactProblem('mail me at riya.k@gmail.com')!, /email/);
  assert.match(contactProblem('follow @riya.draws')!, /social/);
  assert.match(contactProblem('join wa.me/919876')!, /social|phone/);
  assert.match(contactProblem('insta: instagram.com/riya')!, /social/);
});

test('normal posts pass, including small numbers and times', () => {
  for (const t of ['Exam at 9:30 tomorrow, room 204!', 'Scored 87 in maths', 'Who is going to the fest on 12/1?'])
    assert.equal(contactProblem(t), null, t);
});

test('empty and too-long text is refused', () => {
  assert.match(textProblem('   ', LIMITS.post)!, /Write something/);
  assert.match(textProblem('x'.repeat(LIMITS.post + 1), LIMITS.post)!, /under/);
});

test('suggested names always pass the name rules', () => {
  let seed = 1;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 200; i++) assert.equal(handleProblem(suggestHandle(rand)), null);
});
