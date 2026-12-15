import test from 'node:test';
import assert from 'node:assert/strict';
import { matchPhones, createPhoneHold } from '../src/phone.js';

const palm = (x, y, t = 1000) => ({ x, y, s: 0.08, t });
const phone = (x, y, w = 0.1, h = 0.2) => ({ score: 0.8, box: { x, y, w, h } });

test('a phone over the palm goes to that hand', () => {
  const r = matchPhones([phone(0.3, 0.5)], { left: palm(0.35, 0.6), right: palm(0.9, 0.6) }, 1000);
  assert.deepEqual(r, { left: true, right: false });
});

test('a phone on the table, away from both hands, is ignored', () => {
  const r = matchPhones([phone(0.6, 0.85)], { left: palm(0.2, 0.4), right: palm(1.1, 0.4) }, 1000);
  assert.deepEqual(r, { left: false, right: false });
});

test('a box far too big for a phone in this hand is ignored', () => {
  const r = matchPhones([phone(0.1, 0.1, 0.8, 0.8)], { left: palm(0.3, 0.3) }, 1000);
  assert.equal(r.left, false);
});

test('a hand not seen for a while cannot hold a phone', () => {
  const r = matchPhones([phone(0.3, 0.5)], { left: palm(0.35, 0.6, 0) }, 1000);
  assert.equal(r.left, false);
});

test('two phones, one in each hand', () => {
  const r = matchPhones([phone(0.3, 0.5), phone(0.85, 0.5)], { left: palm(0.35, 0.6), right: palm(0.9, 0.6) }, 1000);
  assert.deepEqual(r, { left: true, right: true });
});

test('the phone shows after two sightings and hides 1.5 s after the last', () => {
  const h = createPhoneHold();
  h.update({ left: true, right: false }, 0);
  assert.equal(h.on('left'), false, 'one sighting is not enough');
  h.update({ left: true, right: false }, 330);
  assert.equal(h.on('left'), true);
  h.update({ left: false, right: false }, 1000);
  assert.equal(h.on('left'), true, 'a missed detection keeps it');
  h.tick(2000);
  assert.equal(h.on('left'), false);
});
