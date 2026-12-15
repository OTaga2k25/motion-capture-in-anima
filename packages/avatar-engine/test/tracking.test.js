import test from 'node:test';
import assert from 'node:assert/strict';
import { createCapture } from '../src/capture.js';
import { createAutoFraming } from '../src/framing.js';

function camera() {
  const track = Object.assign(new EventTarget(), {
    readyState: 'live',
    stop() { this.readyState = 'ended'; }
  });
  return { track, getTracks: () => [track], getVideoTracks: () => [track] };
}

function setup(getUserMedia, load = async () => {}) {
  const events = [];
  const video = { srcObject: null, async play() {} };
  const capture = createCapture(video, {
    reset() {}, starting() {}, load,
    started: source => events.push(source),
    stopped: reason => events.push(reason)
  }, { getUserMedia });
  return { capture, events, video };
}

test('failed tracker startup releases every camera track', async () => {
  const stream = camera();
  const { capture, video, events } = setup(async () => stream, async () => { throw Error('model unavailable'); });
  await capture.startCamera();
  assert.equal(stream.track.readyState, 'ended');
  assert.equal(video.srcObject, null);
  assert.match(events[0], /model unavailable/);
});

for (const action of ['stopTracking', 'dispose']) {
  test(action + ' releases permission that arrives late', async () => {
    const stream = camera();
    const { capture, video, events } = setup(async () => stream);
    const request = capture.startCamera();
    capture[action]();
    await request;
    assert.equal(stream.track.readyState, 'ended');
    assert.equal(video.srcObject, null);
    assert.ok(!events.includes('cam'));
  });
}

test('a cancelled pending model cannot restart tracking', async () => {
  const stream = camera();
  let finish;
  const { capture, events } = setup(async () => stream,
    () => new Promise(resolve => { finish = resolve; }));
  const request = capture.startCamera();
  await new Promise(resolve => setImmediate(resolve));
  capture.stopTracking();
  finish();
  await request;
  assert.equal(stream.track.readyState, 'ended');
  assert.deepEqual(events, ['Camera off.']);
});

test('a stale camera request cannot replace or disconnect a newer one', async () => {
  const first = camera(), second = camera();
  let allow;
  const pending = new Promise(resolve => { allow = resolve; });
  const requests = [pending, Promise.resolve(second)];
  const { capture, events, video } = setup(() => requests.shift());
  const request = capture.startCamera();
  await capture.startCamera();
  allow(first);
  await request;
  assert.equal(first.track.readyState, 'ended');
  assert.equal(video.srcObject, second);
  assert.deepEqual(events, ['cam']);
  capture.stopTracking();
  assert.equal(second.track.readyState, 'ended');
});

test('device disconnect ends tracking exactly once', async () => {
  const stream = camera();
  const { capture, events, video } = setup(async () => stream);
  await capture.startCamera();
  stream.track.dispatchEvent(new Event('ended'));
  stream.track.dispatchEvent(new Event('ended'));
  assert.equal(events.length, 2);
  assert.match(events[1], /disconnected/);
  assert.equal(video.srcObject, null);
});

function pose(kneeY = 0.73) {
  const points = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.15, z: 0, visibility: 1 }));
  for (const i of [0, 1]) {
    points[11 + i].y = 0.28;
    points[23 + i].y = 0.55;
    points[25 + i].y = kneeY;
    points[27 + i].y = 0.92;
  }
  return points;
}

function sequence() {
  const auto = createAutoFraming();
  let time = 0, scene = 'desk';
  return {
    auto,
    feed(points, frames, world = null, step = 100) {
      for (let i = 0; i < frames; i++) {
        scene = auto.observe(points, world, scene, time) ?? scene;
        time += step;
      }
      return scene;
    }
  };
}

test('occluded knees leave the standing view unchanged', () => {
  const { feed } = sequence();
  const p = pose();
  assert.equal(feed(p, 8, p), 'full');
  for (const i of [25, 26, 27, 28]) p[i].visibility = 0.1;
  assert.equal(feed(p, 20), 'full');
});

test('a sustained seated pose with bent knees switches back, briefly bending does not', () => {
  const { feed } = sequence();
  assert.equal(feed(pose(), 8), 'full');
  const seated = pose(0.62);
  const world = pose(0.55);
  for (const i of [25, 26, 27, 28]) world[i].z = -0.3;
  assert.equal(feed(seated, 9, world), 'full');
  assert.equal(feed(seated, 5, world), 'desk');
  assert.equal(feed(seated, 10), 'desk');
});

test('near a laptop, shoulders rising then descending can switch framing without knees', () => {
  const { feed } = sequence();
  const p = pose();
  for (const i of [25, 26]) p[i].visibility = 0.1;
  p[11].y = p[12].y = 0.15;
  assert.equal(feed(p, 9), 'full');
  p[11].y = p[12].y = 0.45;
  p[23].y = p[24].y = 1.1;
  assert.equal(feed(p, 14), 'desk');
});

test('a gap, missing detection or manual reset clears a pending automatic switch', () => {
  const { feed, auto } = sequence();
  assert.equal(feed(pose(), 2, null, 1000), 'desk');
  assert.equal(feed(pose(), 6), 'desk');
  feed(null, 1);
  assert.equal(feed(pose(), 7), 'desk');
  auto.reset();
  assert.equal(feed(pose(), 7), 'desk');
  assert.equal(feed(pose(), 1), 'full');
});

