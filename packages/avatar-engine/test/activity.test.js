import test from 'node:test';
import assert from 'node:assert/strict';
import { createActivity, createSwing } from '../src/activity.js';

const A = 4 / 3;
const P = (x, y, visibility = 0.95) => ({ x, y, visibility });
// a person standing in the picture (MediaPipe body points); tweak parts per pose
function standing(o = {}) {
  const b = Array.from({ length: 33 }, () => P(0.5, 0.5, 0.2));
  b[0] = P(0.5, 0.18);
  b[11] = P(0.56, 0.3); b[12] = P(0.44, 0.3);
  b[13] = P(0.58, 0.42); b[14] = P(0.42, 0.42);
  b[15] = P(0.58, 0.53); b[16] = P(0.42, 0.53);
  b[23] = P(0.54, 0.56); b[24] = P(0.46, 0.56);
  b[25] = P(0.54, 0.73); b[26] = P(0.46, 0.73);
  b[27] = P(0.54, 0.9); b[28] = P(0.46, 0.9);
  for (const [k, v] of Object.entries(o)) b[k] = v;
  return b;
}
const squatDown = () => standing({ 23: P(0.54, 0.7), 24: P(0.46, 0.7), 25: P(0.6, 0.74), 26: P(0.4, 0.74), 11: P(0.56, 0.45), 12: P(0.44, 0.45), 15: P(0.6, 0.55), 16: P(0.4, 0.55) });
const jackOpen = () => standing({ 15: P(0.62, 0.1), 16: P(0.38, 0.1), 13: P(0.63, 0.2), 14: P(0.37, 0.2), 27: P(0.64, 0.9), 28: P(0.36, 0.9), 25: P(0.58, 0.73), 26: P(0.42, 0.73) });
const lyingBody = () => standing({ 11: P(0.3, 0.62), 12: P(0.3, 0.66), 23: P(0.55, 0.62), 24: P(0.55, 0.66), 0: P(0.2, 0.62), 25: P(0.7, 0.62), 26: P(0.7, 0.66), 27: P(0.85, 0.62), 28: P(0.85, 0.66) });

function run(act, from, to, step, fn) { for (let t = from; t <= to; t += step) fn(t); return to; }
const fullBody = () => { const a = createActivity(); a.setFull(true); return a; };

test('swing counter: counts back-and-forth, a gap starts again', () => {
  const s = createSwing(3000);
  [0, 1, 0, 1, 0].forEach((v, i) => s.add(i * 200, v));
  assert.equal(s.reversals(0.5), 3);
  s.add(1000, NaN); s.add(1200, 0);
  assert.equal(s.reversals(0.5), 0);
});

test('eyes closed for 2 s at the desk: dozing off; eyes open again: awake', () => {
  const a = createActivity();
  let t = run(a, 0, 1500, 50, t => a.face({ closed: 0.9, smile: 0 }, t));
  assert.equal(a.state(t).dozing, false, 'a long blink is not dozing');
  t = run(a, 1550, 2600, 50, t => a.face({ closed: 0.9, smile: 0 }, t));
  assert.equal(a.state(t).dozing, true);
  assert.ok(a.state(t).labels.includes('😴 Dozing off'));
  // head drops onto the desk: the face is gone, still dozing
  assert.equal(a.state(t + 4000).dozing, true);
  run(a, t + 4100, t + 5200, 50, tt => a.face({ closed: 0.1, smile: 0 }, tt));
  assert.equal(a.state(t + 5200).dozing, false);
});

test('normal blinking never counts as dozing', () => {
  const a = createActivity();
  let closed = false;
  run(a, 0, 10000, 50, t => { closed = t % 3000 < 150; a.face({ closed: closed ? 1 : 0.05 }, t); });
  assert.equal(a.state(10000).dozing, false);
});

test('smile', () => {
  const a = createActivity();
  run(a, 0, 400, 50, t => a.face({ closed: 0, smile: 0.8 }, t));
  assert.equal(a.state(400).smiling, true);
  run(a, 450, 1200, 50, t => a.face({ closed: 0, smile: 0.05 }, t));
  assert.equal(a.state(1200).smiling, false);
});

test('squats are counted', () => {
  const a = fullBody();
  let t = 0;
  for (let rep = 0; rep < 3; rep++) {
    t = run(a, t, t + 600, 50, tt => a.body(standing(), A, tt)) + 50;
    t = run(a, t, t + 600, 50, tt => a.body(squatDown(), A, tt)) + 50;
  }
  t = run(a, t, t + 600, 50, tt => a.body(standing(), A, tt));
  const s = a.state(t);
  assert.deepEqual(s.exercise, { kind: 'squat', reps: 3 });
  assert.ok(s.labels.includes('🏋️ Squats × 3'));
});

test('jumping jacks are counted', () => {
  const a = fullBody();
  let t = 0;
  for (let rep = 0; rep < 4; rep++) {
    t = run(a, t, t + 300, 50, tt => a.body(jackOpen(), A, tt)) + 50;
    t = run(a, t, t + 300, 50, tt => a.body(standing(), A, tt)) + 50;
  }
  assert.deepEqual(a.state(t).exercise, { kind: 'jack', reps: 4 });
});

test('just standing or raising one hand is not exercise', () => {
  const a = fullBody();
  run(a, 0, 3000, 50, t => a.body(standing({ 16: P(0.4, 0.1) }), A, t));
  assert.equal(a.state(3000).exercise, null);
});

test('lying down: resting in bed; eyes closed (or face not seen): sleeping', () => {
  const a = fullBody();
  run(a, 0, 1500, 50, t => { a.body(lyingBody(), A, t); a.face({ closed: 0.05 }, t); });
  let s = a.state(1500);
  assert.equal(s.lying, true); assert.equal(s.sleeping, false);
  assert.ok(s.labels.includes('🛏️ Resting in bed'));
  run(a, 1550, 4500, 50, t => { a.body(lyingBody(), A, t); a.face({ closed: 0.95 }, t); });
  s = a.state(4500);
  assert.equal(s.sleeping, true); assert.equal(s.dozing, false, 'in bed it is sleeping, not dozing');
  run(a, 4550, 6500, 50, t => a.body(standing(), A, t));
  assert.equal(a.state(6500).lying, false, 'got up');
});

test('sweeping: both hands low together, swinging side to side', () => {
  const a = fullBody();
  run(a, 0, 3000, 50, t => {
    const dx = Math.sin(t / 1000 * Math.PI * 2 * 1.0) * 0.06;
    a.body(standing({ 15: P(0.52 + dx, 0.62), 16: P(0.48 + dx, 0.66) }), A, t);
    a.state(t);
  });
  assert.equal(a.state(3000).cleaning, 'sweep');
  // the engine asks for the state every frame
  run(a, 3050, 5000, 50, t => { a.body(standing(), A, t); a.state(t); });
  assert.equal(a.state(5000).cleaning, null);
});

test('walking with arms down (no swinging together) is not sweeping', () => {
  const a = fullBody();
  run(a, 0, 3000, 50, t => a.body(standing({ 15: P(0.6 + Math.sin(t / 300) * 0.03, 0.55), 16: P(0.4 - Math.sin(t / 300) * 0.03, 0.55) }), A, t));
  assert.equal(a.state(3000).cleaning, null);
});

test('wiping the desk: one hand below the chin moving back and forth', () => {
  const a = createActivity();
  const face = { x: 0.66, y: 0.35, s: 0.2 };
  run(a, 0, 3000, 50, t => { a.hands({ right: { x: 0.66 + Math.sin(t / 1000 * Math.PI * 2) * 0.15, y: 0.8 } }, face, t); a.state(t); });
  assert.equal(a.state(3000).cleaning, 'wipe');
});

test('waving up by the head is not wiping', () => {
  const a = createActivity();
  const face = { x: 0.66, y: 0.35, s: 0.2 };
  run(a, 0, 3000, 50, t => a.hands({ right: { x: 0.9 + Math.sin(t / 1000 * Math.PI * 2) * 0.1, y: 0.3 } }, face, t));
  assert.equal(a.state(3000).cleaning, null);
});

test('phone label', () => {
  const a = createActivity();
  a.phone(true);
  assert.ok(a.state(0).labels.includes('📱 On phone'));
});

// ---------- false alarms seen in real videos ----------
test('sitting down on a chair and getting up later is not a squat', () => {
  const a = fullBody();
  let t = run(a, 0, 800, 50, tt => a.body(standing(), A, tt));
  t = run(a, t + 50, t + 4000, 50, tt => a.body(squatDown(), A, tt));
  t = run(a, t + 50, t + 800, 50, tt => a.body(standing(), A, tt));
  assert.equal(a.state(t).exercise, null);
});

test('lifting a knee with arms out is not a jumping jack', () => {
  const a = fullBody();
  const knee = () => standing({ 15: P(0.66, 0.3), 16: P(0.34, 0.3), 25: P(0.6, 0.6), 27: P(0.66, 0.7), 28: P(0.36, 0.9) });
  let t = 0;
  for (let i = 0; i < 4; i++) {
    t = run(a, t, t + 400, 50, tt => a.body(knee(), A, tt)) + 50;
    t = run(a, t, t + 400, 50, tt => a.body(standing(), A, tt)) + 50;
  }
  assert.equal(a.state(t).exercise, null);
});

test('bending down to pick something up is not sweeping', () => {
  const a = fullBody();
  let t = run(a, 0, 1000, 50, tt => { a.body(standing(), A, tt); a.state(tt); });
  t = run(a, t + 50, t + 1500, 50, tt => { a.body(standing({ 15: P(0.52, 0.7), 16: P(0.49, 0.71) }), A, tt); a.state(tt); });
  t = run(a, t + 50, t + 1000, 50, tt => { a.body(standing(), A, tt); a.state(tt); });
  assert.equal(a.state(t).cleaning, null);
});

test('hand jitter far from the camera (full body) is not wiping', () => {
  const a = fullBody();
  const face = { x: 0.66, y: 0.2, s: 0.04 };   // a small face: you stand far away
  run(a, 0, 4000, 50, t => { a.hands({ right: { x: 0.7 + Math.sin(t / 150) * 0.03, y: 0.5 } }, face, t); a.state(t); });
  assert.equal(a.state(4000).cleaning, null);
});

test('switching to upper body clears the exercise label', () => {
  const a = fullBody();
  let t = 0;
  for (let rep = 0; rep < 2; rep++) {
    t = run(a, t, t + 600, 50, tt => a.body(standing(), A, tt)) + 50;
    t = run(a, t, t + 600, 50, tt => a.body(squatDown(), A, tt)) + 50;
  }
  t = run(a, t, t + 600, 50, tt => a.body(standing(), A, tt));
  assert.ok(a.state(t).exercise);
  a.setFull(false);
  assert.equal(a.state(t + 100).exercise, null);
});
