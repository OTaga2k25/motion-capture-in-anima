import test from 'node:test';
import assert from 'node:assert/strict';
import { createPersonLock, keepOnly } from '../src/privacy.js';

const A = 4 / 3;
// a face mesh with only the points the lock reads: eyes 33/263, nose tip 1, cheeks 234/454
function face(cx, cy, w) {
  const f = Array.from({ length: 478 }, () => ({ x: cx, y: cy, z: 0 }));
  f[33] = { x: cx - w * 0.3, y: cy, z: 0 }; f[263] = { x: cx + w * 0.3, y: cy, z: 0 };
  f[1] = { x: cx, y: cy + w * 0.2, z: 0 };
  f[234] = { x: cx - w / 2, y: cy, z: 0 }; f[454] = { x: cx + w / 2, y: cy, z: 0 };
  return f;
}
// body points: nose 0, shoulders 11/12
function body(cx, cy, sw) {
  const p = Array.from({ length: 33 }, () => ({ x: cx, y: cy, visibility: 0.9 }));
  p[0] = { x: cx, y: cy, visibility: 0.9 };
  p[11] = { x: cx + sw / 2, y: cy + sw * 0.6, visibility: 0.9 };
  p[12] = { x: cx - sw / 2, y: cy + sw * 0.6, visibility: 0.9 };
  return p;
}
const hand = (x, y) => [{ x, y, z: 0 }];

test('with nobody locked, the biggest face (nearest the camera) is chosen', () => {
  const L = createPersonLock();
  assert.equal(L.face([face(0.8, 0.3, 0.06), face(0.5, 0.4, 0.15)], A, 0), 1);
});

test('someone walking in behind you does not take over, even when they come closer', () => {
  const L = createPersonLock();
  assert.equal(L.face([face(0.5, 0.4, 0.15)], A, 0), 0);
  // a second person appears on the right; the list order changes; then they come nearer
  assert.equal(L.face([face(0.85, 0.35, 0.08), face(0.5, 0.4, 0.15)], A, 33), 1);
  assert.equal(L.face([face(0.8, 0.35, 0.2), face(0.52, 0.41, 0.15)], A, 66), 1);
});

test('you can move around; the lock follows you', () => {
  const L = createPersonLock();
  L.face([face(0.5, 0.4, 0.15)], A, 0);
  let x = 0.5;
  for (let t = 33; t < 1000; t += 33) { x += 0.01; assert.equal(L.face([face(x, 0.4, 0.15), face(0.1, 0.3, 0.1)], A, t), 0); }
});

test('while you are out of view, only another person is in view: they are ignored', () => {
  const L = createPersonLock();
  L.face([face(0.5, 0.4, 0.15)], A, 0);
  // (within 1 s of losing you, a lone face is taken as you moving fast, unless it was seen beside you)
  assert.equal(L.face([face(0.9, 0.3, 0.12)], A, 1200), -1);
  assert.equal(L.face([face(0.9, 0.3, 0.12)], A, 2500), -1);
});

test('you step out: the person who was beside you stays ignored, even right next to your old spot', () => {
  const L = createPersonLock();
  L.face([face(0.5, 0.4, 0.15)], A, 0);
  for (let t = 33; t < 500; t += 33) L.face([face(0.5, 0.4, 0.15), face(0.66, 0.4, 0.13)], A, t);
  for (let t = 500; t < 2900; t += 33) assert.equal(L.face([face(0.65, 0.4, 0.13)], A, t), -1);
  // you come back
  assert.equal(L.face([face(0.65, 0.4, 0.13), face(0.51, 0.4, 0.15)], A, 2950), 1);
});

test('a duplicate detection on top of you is not treated as another person', () => {
  const L = createPersonLock();
  L.face([face(0.5, 0.4, 0.15)], A, 0);
  L.face([face(0.5, 0.4, 0.15), face(0.52, 0.41, 0.14)], A, 33);
  assert.equal(L.face([face(0.51, 0.4, 0.15)], A, 66), 0);
});

test('alone and tracked without a gap, a big jump (lying down, standing up close) is still you', () => {
  const L = createPersonLock();
  L.face([face(0.5, 0.4, 0.15)], A, 0);
  // a fast move across the picture in one step (the size stays about the same)
  assert.equal(L.face([face(0.15, 0.75, 0.17)], A, 33), 0);
});

test('lying on your side (shoulders overlap in the picture): your body is still tracked', () => {
  const L = createPersonLock();
  L.face([face(0.5, 0.4, 0.15)], A, 0);
  const lying = body(0.45, 0.7, 0.3);
  lying[11] = { x: 0.5, y: 0.7, visibility: 0.9 }; lying[12] = { x: 0.5, y: 0.7, visibility: 0.9 };
  lying[23] = { x: 0.2, y: 0.72, visibility: 0.9 }; lying[24] = { x: 0.2, y: 0.72, visibility: 0.9 };
  assert.equal(L.pose([lying], A, 33), 0);
});

test('the face tracker suddenly returns a much smaller face behind you: ignored', () => {
  const L = createPersonLock();
  for (let t = 0; t < 300; t += 33) L.face([face(0.5, 0.45, 0.16)], A, t);
  assert.equal(L.face([face(0.72, 0.2, 0.07)], A, 330), -1);
  assert.equal(L.face([face(0.51, 0.45, 0.16)], A, 363), 0, 'you again');
});

test('leaning in gradually (your face grows) is still you', () => {
  const L = createPersonLock();
  let s = 0.16;
  for (let t = 0; t < 2000; t += 33) { s *= 1.01; assert.equal(L.face([face(0.5, 0.45, s)], A, t), 0); }
});

test('after 3 s without you, the next person can be tracked', () => {
  const L = createPersonLock();
  L.face([face(0.5, 0.4, 0.15)], A, 0);
  assert.equal(L.face([face(0.9, 0.3, 0.12)], A, 3200), 0);
});

test('body and face agree: the body that belongs to the locked face is chosen', () => {
  const L = createPersonLock();
  L.face([face(0.3, 0.3, 0.12)], A, 0);
  assert.equal(L.pose([body(0.75, 0.35, 0.3), body(0.3, 0.31, 0.26)], A, 30), 1);
});

test('hands: only hands within your reach are kept, at most two', () => {
  const L = createPersonLock();
  L.face([face(0.3, 0.3, 0.1)], A, 0);
  const kept = L.hands([hand(0.35, 0.6), hand(0.95, 0.5), hand(0.2, 0.55), hand(0.98, 0.9)], A, 30);
  assert.deepEqual(kept, [0, 2]);
});

test('keepOnly keeps the chosen entries in every per-person list', () => {
  const r = { landmarks: ['a', 'b', 'c'], worldLandmarks: ['A', 'B', 'C'], handedness: [1, 2, 3], timestamp: 5 };
  assert.deepEqual(keepOnly(r, [0, 2]), { landmarks: ['a', 'c'], worldLandmarks: ['A', 'C'], handedness: [1, 3], timestamp: 5 });
  assert.deepEqual(keepOnly(r, []).landmarks, []);
});

import { handIsMine } from '../src/privacy.js';
// you, sitting in the middle: shoulders at x 0.35/0.6, y 0.85; right wrist raised (screen right), left wrist out of view
const me = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.2 }));
me[11] = { x: 0.6, y: 0.85, visibility: 0.9 }; me[12] = { x: 0.35, y: 0.85, visibility: 0.9 };
me[15] = { x: 0.68, y: 0.3, visibility: 0.9 }; me[16] = { x: 0.3, y: 1.15, visibility: 0.1 };

test('your raised hand is yours', () => assert.equal(handIsMine({ x: 0.69, y: 0.32 }, me, A), true));
test("a classmate's raised hand at the edge of the picture is not yours", () => assert.equal(handIsMine({ x: 0.97, y: 0.4 }, me, A), false));
test('your other hand coming up from below is yours', () => assert.equal(handIsMine({ x: 0.28, y: 0.7 }, me, A), true));
test('a fast-moving hand is still yours while the body points catch up', () => assert.equal(handIsMine({ x: 0.75, y: 0.45 }, me, A, 300), true));

import { handSizeOk } from '../src/privacy.js';
// a hand: wrist at (x, y), palm `size` picture heights long, fingers up
function palm(x, y, size) {
  const h = Array.from({ length: 21 }, () => ({ x, y }));
  h[0] = { x, y }; h[9] = { x, y: y - size }; h[5] = { x: x - size * 0.3 / A, y: y - size * 0.95 }; h[17] = { x: x + size * 0.3 / A, y: y - size * 0.85 };
  return h;
}
test('your own hand next to your face is the right size', () => assert.equal(handSizeOk(palm(0.3, 0.4, 0.13), A, 0.16), true));
test("hands of someone standing behind you are far too small", () => assert.equal(handSizeOk(palm(0.5, 0.15, 0.055), A, 0.16), false));
test('your hand held out towards the camera (bigger) is fine', () => assert.equal(handSizeOk(palm(0.4, 0.5, 0.3), A, 0.16), true));
test('your hand turned sideways still counts by its largest span', () => {
  const h = palm(0.3, 0.4, 0.13); h[9] = { x: 0.3, y: 0.39 };   // pointing at the camera: wrist-to-knuckle looks short
  assert.equal(handSizeOk(h, A, 0.16), true);
});
