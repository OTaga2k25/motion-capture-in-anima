// One-person lock: the avatar follows one person only. When someone else walks into
// the room, their face, body and hands are ignored, so the avatar never jumps to them.
// Positions are in picture heights (x is scaled by the picture's width / height).

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/** Centre and size of a face (MediaPipe face mesh points): eyes and nose tip, cheek to cheek. */
export function faceSpot(f, aspect) {
  if (!f || f.length < 455) return null;
  const x = (f[33].x + f[263].x + f[1].x) / 3 * aspect, y = (f[33].y + f[263].y + f[1].y) / 3;
  const s = Math.hypot((f[234].x - f[454].x) * aspect, f[234].y - f[454].y);
  return s > 0 ? { x, y, s } : null;
}

/** The same spot from body points: the nose, with a face size taken from the shoulders. */
export function poseSpot(p, aspect) {
  if (!p || p.length < 13) return null;
  const sh = Math.hypot((p[11].x - p[12].x) * aspect, p[11].y - p[12].y);
  const vis = Math.min(p[11].visibility ?? 1, p[12].visibility ?? 1);
  if (vis < 0.3) return null;
  // lying on your side or turned sideways, the shoulders overlap: size from the torso then
  const torso = p.length > 24 ? Math.hypot(((p[11].x + p[12].x) - (p[23].x + p[24].x)) / 2 * aspect, ((p[11].y + p[12].y) - (p[23].y + p[24].y)) / 2) : 0;
  const size = Math.max(sh * 0.45, torso * 0.3);
  if (!(size > 0)) return null;
  // the nose may be outside the picture when you stand close; use the shoulders' middle then
  const noseOk = (p[0].visibility ?? 1) > 0.5;
  const x = noseOk ? p[0].x * aspect : (p[11].x + p[12].x) / 2 * aspect;
  const y = noseOk ? p[0].y : (p[11].y + p[12].y) / 2 - sh * 0.55;
  return { x, y, s: size };
}

/**
 * @param {{ holdMs?: number }} [o] how long the lock is kept while the person is out of view
 */
export function createPersonLock({ holdMs = 3000 } = {}) {
  let lock = null; // { x, y, s, t }
  // other people seen at the same time as you: if one of them is where a face shows up, it is them
  let others = [];
  const fresh = now => lock && now - lock.t < holdMs;
  const keep = (spot, now) => {
    // follow the person smoothly; a size jump (turning, leaning in) is allowed
    lock = lock && fresh(now)
      ? { x: spot.x, y: spot.y, s: lock.s + (spot.s - lock.s) * 0.5, t: now }
      : { ...spot, t: now };
  };
  // everyone except the chosen one is someone else; keep where they are
  function remember(spots, chosen, now, prev) {
    const me = chosen >= 0 ? spots[chosen] : lock;
    // a second detection on top of you is a duplicate of you, not another person
    const seen = spots.filter((sp, i) => sp && i !== chosen && !(me && dist(sp, me) / me.s < 1))
      .map(sp => ({ ...sp, t: now }));
    // people not seen this time stay remembered for a while
    const kept = prev.filter(o => !seen.some(sp => dist(sp, o) / o.s < 1.5));
    return [...seen, ...kept].slice(0, 6);
  }
  // the candidate nearest the locked person, if close enough; with no lock, the biggest (nearest the camera)
  function choose(spots, now, reach, checkSize = false) {
    let best = -1, bestD = Infinity;
    spots.forEach((sp, i) => {
      if (!sp) return;
      const d = fresh(now) ? dist(sp, lock) / lock.s : -sp.s;
      if (d < bestD) { best = i; bestD = d; }
    });
    // a lone person whose position cannot be measured this time is still tracked
    if (best < 0) return spots.length === 1 ? 0 : -1;
    if (fresh(now)) {
      const live = others.filter(o => now - o.t < holdMs);
      const nearOther = Math.min(Infinity, ...live.map(o => dist(spots[best], o) / o.s));
      // too far from you, or nearer someone else who was standing beside you: not you
      // one person, tracked without a gap (under 1 s; slow phones see the body only a few times a second): still you, even if the tracked point jumped
      // (lying down, turning, standing up close to the camera)
      const unbroken = now - lock.t < 1000 && spots.filter(Boolean).length === 1;
      // a face suddenly much smaller or bigger than yours is someone nearer or further away
      // (a person behind you); your own face changes size only gradually
      const ratio = spots[best].s / lock.s;
      const sizeJump = checkSize && now - lock.t < 1000 && (ratio < 0.6 || ratio > 1.7);
      if ((bestD > reach && !unbroken) || nearOther < bestD || sizeJump) { others = remember(spots, -1, now, live); return -1; }
    }
    keep(spots[best], now);
    others = remember(spots, best, now, others.filter(o => now - o.t < holdMs));
    return best;
  }
  return {
    /** Index of the locked person's face, or -1. */
    face: (faces, aspect, now) => choose(faces.map(f => faceSpot(f, aspect)), now, 2.5, true),
    /** Index of the locked person's body, or -1. */
    pose: (poses, aspect, now) => choose(poses.map(p => poseSpot(p, aspect)), now, 3),
    /** Indexes of up to two hands that belong to the locked person (wrists within arm's reach). */
    hands(hands, aspect, now) {
      const near = hands.map((h, i) => ({ i, d: fresh(now) ? dist({ x: h[0].x * aspect, y: h[0].y }, lock) / lock.s : 0 }))
        .filter(h => h.d <= 6)
        .sort((a, b) => a.d - b.d);
      return near.slice(0, 2).map(h => h.i).sort((a, b) => a - b);
    },
    get locked() { return fresh(performance.now()) ? { ...lock } : null; },
    reset() { lock = null; others = []; }
  };
}

/**
 * Whether a detected hand (its wrist point) can belong to this body.
 * @param wrist  the hand's wrist, picture units
 * @param body   the person's body points (MediaPipe pose: 11/12 shoulders, 15/16 wrists)
 * @param ageMs  how old the body points are (the body tracker runs less often than the hand tracker)
 * @param faceSize  the person's face size in picture heights, as a floor for turned shoulders
 */
export function handIsMine(wrist, body, aspect, ageMs = 0, faceSize = 0) {
  const d = (p, q) => Math.hypot((p.x - q.x) * aspect, p.y - q.y);
  const L = body[11], R = body[12];
  if (!L || !R || Math.min(L.visibility ?? 1, R.visibility ?? 1) < 0.5) return true;
  const sw = Math.max(d(L, R), faceSize * 1.6);   // floor for turned shoulders
  if (!(sw > 0.02)) return true;
  // the body points trail a fast-moving hand a little
  const tol = sw * (0.7 + Math.min(1, ageMs / 1000) * 2.5);
  return [[11, 15], [12, 16]].some(([sh, wr]) => {
    const w = body[wr];
    if (w && (w.visibility ?? 1) > 0.6 && w.y < 1 && w.y > 0) return d(wrist, w) <= tol;
    return d(wrist, body[sh]) <= sw * 1.75;   // an arm is about 1.6 shoulder widths long
  });
}

/**
 * Whether a hand is about the right size to be yours. Someone standing behind you is further
 * from the camera, so their hands look much smaller next to your face. Your own palm is
 * roughly 0.7-0.9 of your face width, and more when held towards the camera.
 * The largest palm span is used, so a hand turned sideways is not mistaken for a small one.
 * @param hand  21 hand points (picture units)
 * @param faceSize  your face width in picture heights
 */
export function handSizeOk(hand, aspect, faceSize) {
  if (!(faceSize > 0) || !hand || hand.length < 21) return true;
  const d = (a, b) => Math.hypot((hand[a].x - hand[b].x) * aspect, hand[a].y - hand[b].y);
  const span = Math.max(d(0, 9), d(0, 5), d(0, 17), d(5, 17) * 1.3);
  return span / faceSize >= 0.45;
}

/** A MediaPipe result with only the chosen people's entries in its lists. */
export function keepOnly(result, indexes) {
  if (!result) return result;
  const out = {};
  for (const [k, v] of Object.entries(result)) {
    out[k] = Array.isArray(v) && v.length && k !== 'timestamp' ? indexes.filter(i => i < v.length).map(i => v[i]) : v;
  }
  return out;
}
