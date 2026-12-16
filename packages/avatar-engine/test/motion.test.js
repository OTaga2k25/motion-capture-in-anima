import test from 'node:test';
import assert from 'node:assert/strict';
import { Matrix4, Quaternion, Vector3 } from 'three';
import { createAutoFraming } from '../src/framing.js';
import { assignHands, handReference, poseArms, reconcilePalms, wristDirection } from '../src/hands.js';
import { createHeadFilter, faceInputRotation, localHead, neckRotation, poseHead } from '../src/head.js';
import { alignStance, trackLeg } from '../src/legs.js';

const point = (x, y, visibility = 1) => ({ x, y, z: 0, visibility });
function pose() {
  const pts = Array.from({ length: 33 }, () => point(0.5, 0.15));
  for (let i = 0; i < 2; i++) {
    const x = i ? 0.38 : 0.62;
    pts[11 + i] = point(x, 0.3);
    pts[23 + i] = point(x, 0.56);
    pts[25 + i] = point(x, 0.75);
    pts[27 + i] = point(x, 0.95);
  }
  return pts;
}

test('a close face returns to upper body even when both hips have disappeared', () => {
  const auto = createAutoFraming();
  assert.equal(auto.observe(null, null, 'full', 100, 0.3), null);
  assert.equal(auto.observe(null, null, 'full', 420, 0.3), 'desk');
  for (let i = 0; i < 12; i++) assert.equal(auto.observe(pose(), null, 'desk', 500 + i * 100, 0.26), null);
});

const hand = x => ({ label: 'Left', score: 0.9, lm: Array.from({length: 21}, (_, i) => point(x, 0.8 - i * 0.02)) });
test('crossed arms use the nearest matching wrist even with duplicate hand labels', () => {
  const a = hand(0.7), b = hand(0.3);
  const arms = { right: { t: 10, wrist: b.lm[0] }, left: { t: 10, wrist: a.lm[0] } };
  const result = assignHands([b, a], arms, {}, true, 4/3, 20);
  assert.equal(result.left, a);
  assert.equal(result.right, b);
  assert.equal(Object.keys(assignHands([a, a], arms, {}, true, 4/3, 20)).length, 1);
});

test('left and right swap with mirroring when no wrist history is available', () => {
  const h = hand(0.2);
  assert.equal(assignHands([h], {}, {}, true, 1, 0).left, h);
  assert.equal(assignHands([h], {}, {}, false, 1, 0).right, h);
});

test('shoulders supply a hand reference after the face leaves the image', () => {
  const ref = handReference(pose(), { fw: 12, t: 5 }, 640, 480, 900);
  assert.equal(ref.x, 320);
  assert.ok(ref.fw > 50);
});

const armIDs = { left: { wr: 16, ix: 20, pk: 18, sh: 12, el: 14 }, right: { wr: 15, ix: 19, pk: 17, sh: 11, el: 13 } };
test('two raised wrists plus one edge-on hand can form joined palms, one wrist alone cannot', () => {
  const p = pose(), ref = { x: 320, y: 245, fw: 120 };
  for (const i of [15, 16]) {
    p[i] = point(i === 15 ? 0.62 : 0.37, 0.84);
    p[i + 2] = p[i + 4] = point(i === 15 ? 0.56 : 0.42, 0.7);
  }
  const arms = poseArms(p, armIDs, ref, 640, 480, true, 20);
  const joined = reconcilePalms(arms, [hand(0.5)], ref, 640, 480, true, 30);
  assert.ok(joined.left.joined && joined.right.joined);
  assert.ok(joined.left.palm.dot(joined.right.palm) < -0.99);
  p[15].visibility = 0;
  const single = poseArms(p, armIDs, ref, 640, 480, true, 40);
  assert.equal(reconcilePalms(single, [hand(0.5)], ref, 640, 480, true, 50), null);
  const held = reconcilePalms(single, [hand(0.5)], ref, 640, 480, true, 420, joined);
  assert.ok(held.left.joined && held.right.joined);
  assert.equal(reconcilePalms(single, [hand(0.5)], ref, 640, 480, true, 750, held), null);
  assert.equal(reconcilePalms(arms, [hand(0.2), hand(0.8)], ref, 640, 480, true, 80, joined), null);
});

test('palms can meet at chin level with wrists near the image edge, then separate', () => {
  const p = pose(), ref = { x: 336, y: 230, fw: 120 };
  p[15] = point(0.65, 0.89);
  p[16] = point(0.24, 0.94);
  p[17] = p[19] = point(0.59, 0.79);
  p[18] = p[20] = point(0.28, 0.85);
  const h = hand(0.5);
  h.lm[0].y = 0.97;
  h.lm[9].y = 0.8;
  h.lm[12].y = 0.58;
  const run = detections => {
    const arms = poseArms(p, armIDs, ref, 640, 480, true, 10);
    const result = reconcilePalms(arms, detections, ref, 640, 480, true, 20) || arms;
    return Math.abs(result.left.ox - result.right.ox);
  };
  assert.ok(run([h]) < 0.2);
  assert.ok(run([hand(0.2), hand(0.8)]) > 1);
  h.lm[5].x = 0.4;
  h.lm[17].x = 0.6;
  assert.ok(run([h]) > 1);
});

test('distant head follows the ear line and nose, ignoring hidden or reversed ears', () => {
  const points = pose(), world = pose();
  const yaw = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), 0.45);
  for (const [i, x, z] of [[0, 0, 0.12], [7, 0.08, 0], [8, -0.08, 0]]) {
    const p = new Vector3(x, 0, z).applyQuaternion(yaw);
    world[i] = { x: p.x, y: -p.y, z: -p.z };
  }
  assert.ok(poseHead(points, world).angleTo(yaw) < 1e-6);
  points[8].visibility = 0.3;
  assert.equal(poseHead(points, world), null);
  points[8].visibility = 1;
  [world[7], world[8]] = [world[8], world[7]];
  assert.equal(poseHead(points, world), null);
});

test('wrist motion cannot fold back on the forearm', () => {
  const arm = new Vector3(0, 1, 0);
  const result = wristDirection(arm, new Vector3(0.1, -1, 0));
  assert.ok(arm.dot(result) > 0.38);
  assert.ok(Math.abs(result.length() - 1) < 1e-6);
});

const legID = { hp: 23, kn: 25, an: 27 };
function leg(pts, now, previous = {}) {
  return trackLeg(pts, legID, (i, j) => new Vector3(pts[j].x - pts[i].x, pts[i].y - pts[j].y, 0),
    new Quaternion(), 0.26, 4/3, now, previous);
}
test('the visible knee still lifts with a cropped ankle and does not lock the foot', () => {
  const p = pose();
  p[27] = point(0.6, 1.1);
  const straight = leg(p, 1);
  p[25].y = 0.62;
  const lifted = leg(p, 42, straight);
  assert.ok(lifted.legVis && !lifted.ankleSeen && !lifted.support);
  assert.ok(lifted.thigh.z > 0.5 && lifted.shin.y < -0.8);
  p[25].visibility = 0.1;
  assert.ok(leg(p, 140, lifted).legVis);
  assert.ok(!leg(p, 400, lifted).legVis);
});

test('a still foot locks, releases on movement, and cannot stretch the leg', () => {
  const p = pose();
  const first = leg(p, 0);
  assert.ok(!first.support.locked);
  const planted = leg(p, 120, first);
  assert.ok(planted.support.locked);
  const aligned = alignStance(planted, 0.7, 0.36, 0.33);
  assert.ok(Math.abs(aligned.thigh.length() - 1) < 1e-6);
  assert.ok(aligned.thigh.angleTo(planted.thigh) < 0.17);
  p[27].y -= 0.16;
  assert.ok(!leg(p, 180, planted).support);
});

test('a bow keeps the face input upright and a sideways person rotates it', () => {
  const p = pose();
  p[0].y = 0.54; p[2] = point(0.56, 0.44); p[5] = point(0.44, 0.44);
  assert.equal(faceInputRotation(0, p, 640, 480), 0);
  p[2] = point(0.5, 0.38); p[5] = point(0.5, 0.26);
  p[11] = point(0.6, 0.48); p[12] = point(0.6, 0.17);
  assert.equal(faceInputRotation(0, p, 640, 480), 270);
});

test('head filter rejects a single wild turn, resets after absence and undoes image rotation', () => {
  const filter = createHeadFilter();
  const zero = new Quaternion();
  filter.update(new Matrix4().elements, 0, 0);
  assert.equal(filter.update(new Matrix4().makeRotationZ(1.7).elements, 0, 30), null);
  assert.ok(filter.update(new Matrix4().makeRotationZ(-Math.PI / 2).elements, 90, 40).angleTo(zero) < 1e-6);
  assert.ok(filter.update(new Matrix4().makeRotationY(0.6).elements, 0, 800).angleTo(zero) > 0.59);
});

test('recenter subtracts chest rotation in both mirror modes', () => {
  const axis = new Vector3(0, 1, 0);
  const head = new Quaternion().setFromAxisAngle(axis, 0.56);
  for (const mirror of [false, true]) {
    const chest = new Quaternion().setFromAxisAngle(axis, mirror ? -0.35 : 0.35);
    const rest = localHead(head, chest, mirror, new Quaternion()).invert();
    const out = neckRotation(head, chest, mirror, rest, new Quaternion());
    assert.ok(out.angleTo(new Quaternion()) < 1e-6);
  }
});
