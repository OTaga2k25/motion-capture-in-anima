import { Vector3 } from 'three';

// The pose tracker can still see wrists when the detailed hand tracker misses
// fingers. Use the shoulder line as a stable reference if the face is hidden.
export function handReference(points, face, width, height, now) {
  if (face?.fw > 0 && now - face.t < 350) return face;
  const a = points?.[11], b = points?.[12];
  if (!(a?.visibility > 0.5 && b?.visibility > 0.5)) return null;
  const span = Math.hypot((a.x - b.x) * width, (a.y - b.y) * height);
  if (span < 0.08 * height) return null;
  return {
    x: (a.x + b.x) * width / 2,
    y: (a.y + b.y) * height / 2 - 0.5 * span,
    fw: 0.44 * span
  };
}

export function poseArms(points, map, ref, width, height, mirror, now) {
  const mx = mirror ? -1 : 1;
  const arms = {};
  const offset = p => ({ x: mx * (p.x * width - ref.x) / ref.fw, y: (ref.y - p.y * height) / ref.fw });
  for (const side of ['left', 'right']) {
    const { wr, el, sh, ix, pk } = map[side];
    const wrist = points[wr], elbow = points[el];
    if (!(wrist.visibility > 0.43) || wrist.x < 0 || wrist.x > 1 || wrist.y < 0 || wrist.y > 1) continue;
    const arm = arms[side] = { t: now, wrist };
    if (!ref) continue;
    const p = offset(wrist), e = offset(elbow), s = offset(points[sh]);
    const finger = points[ix].visibility > 0.4 && points[pk].visibility > 0.4;
    const i = offset(points[ix]), k = offset(points[pk]);
    const dx = (i.x + k.x) / 2 - p.x, dy = (i.y + k.y) / 2 - p.y;
    const useTip = finger && Math.hypot(dx, dy) > 0.12;
    // With a very close camera, extrapolated wrists can float up near
    // the shoulders. Keep them for matching, but don't drive an arm alone.
    arm.reliable = wrist.visibility > 0.6 && elbow.visibility > 0.5
      && (ref.fw < height * 0.32 || (useTip && wrist.visibility > 0.8));
    arm.dir = useTip ? new Vector3(dx, dy, 0) : new Vector3(p.x - e.x, p.y - e.y, 0.2);
    arm.dir.normalize();
    if (elbow.visibility > 0.5) arm.hint = new Vector3(e.x - s.x, e.y - s.y, -0.25).normalize();
    // The downstream IK solver targets the palm centre, not the wrist.
    arm.ox = p.x + 0.25 * arm.dir.x;
    arm.oy = p.y + 0.25 * arm.dir.y;
    arm.sc = 0.6;
    arm.up = useTip && dy > 0.15 && dy > Math.abs(dx);
  }
  // Close, upright hands can obscure one another. Require two independently
  // observed wrists and fingertips before aligning the palms on the avatar.
  const l = arms.left, r = arms.right;
  if (l?.up && r?.up && Math.hypot(l.ox - r.ox, l.oy - r.oy) < 0.48)
    joinPalms(arms, (l.ox + r.ox) / 2, (l.oy + r.oy) / 2);
  return arms;
}

function joinPalms(arms, x, y) {
  for (const side of ['left', 'right']) {
    const arm = arms[side], sign = side === 'left' ? 1 : -1;
    arm.ox = x + sign * 0.09;
    arm.oy = y;
    arm.dir.set(0, 1, 0);
    arm.palm = new Vector3(-sign, 0, 0);
    arm.joined = true;
  }
}

// When upright palms overlap, the hand detector often returns one narrow
// hand. Require independent evidence of two rising wrists on either side.
export function reconcilePalms(arms, detections, ref, width, height, mirror, now, previous) {
  if (!ref || detections.length > 1) return null;
  if (!detections.length) return previous && now - previous.t < 150 ? previous : null;
  const { left, right } = arms;
  const lm = detections[0].lm;
  const rise = (lm[0].y - lm[12].y) * height;
  const spread = Math.abs(lm[5].x - lm[17].x) * width;
  const centre = (lm[0].x + lm[9].x) / 2;
  const x = (mirror ? -1 : 1) * (centre * width - ref.x) / ref.fw;
  const y = (ref.y - (lm[0].y + lm[9].y) * height / 2) / ref.fw;
  // The wrists may be near the bottom of the frame even with fingertips
  // at the chin. Measure the fingertips separately from the palm centre.
  const tip = (ref.y - lm[12].y * height) / ref.fw;
  if (rise < 0.48 * ref.fw || spread > 0.28 * rise || Math.abs(x) > 0.42
      || tip < -0.9 || y < -2 || y > 0.25) return null;
  const a = left?.wrist, b = right?.wrist;
  const confirmed = a && b && (left.up || right.up) && now - Math.min(left.t, right.t) < 250
    && (a.x - centre) * (b.x - centre) <= 0 && Math.abs(a.y - b.y) * height <= ref.fw
    && [a, b].every(w => Math.abs(w.x - centre) * width <= ref.fw * 1.8
      && Math.abs(w.y - lm[0].y) * height <= ref.fw * 0.85);
  // The edge-on hand is still visible. Bridge a brief loss of either wrist
  // without letting a single hand start or indefinitely sustain a pair.
  if (!confirmed && (!previous || now - previous.confirmedAt > 650)) return null;
  const contact = { t: now, confirmedAt: confirmed ? now : previous.confirmedAt };
  for (const side of ['left', 'right']) {
    contact[side] = { t: now, sc: 0.6, dir: new Vector3(), hint: arms[side]?.hint };
  }
  joinPalms(contact, x, y);
  return contact;
}

// Assign the two detections as a pair so they never overwrite the same arm.
// Pose wrists and recent motion take precedence over a noisy handedness label.
export function assignHands(detections, arms, previous, mirror, aspect, now) {
  const distance = (a, b) => Math.hypot((a.x - b.x) * aspect, a.y - b.y);
  const cost = (hand, side) => {
    const wrist = hand.lm[0], arm = arms[side], prev = previous[side];
    const hasPose = arm?.wrist && now - arm.t < 250;
    const hasHistory = prev?.wrist && now - prev.t < 250;
    const screenLeft = (wrist.x < 0.5) === mirror;
    const labelLeft = (hand.label === 'Left') === mirror;
    const isLeft = side === 'left';
    return (hasPose ? Math.min(0.45, distance(wrist, arm.wrist)) : 0.16)
      + (hasHistory ? 0.4 * Math.min(0.35, distance(wrist, prev.wrist)) : 0.07)
      + (hand.label && isLeft !== labelLeft ? 0.04 * hand.score : 0)
      + (isLeft !== screenLeft ? 0.012 : 0);
  };
  let [a, b] = detections;
  if (!a) return {};
  if (b && a.label === b.label) {
    const span = Math.max(distance(a.lm[0], a.lm[9]), distance(b.lm[0], b.lm[9]));
    const gap = a.lm.reduce((sum, p, i) => sum + distance(p, b.lm[i]), 0) / a.lm.length;
    if (gap <= span * 0.16) {
      if (b.score > a.score) a = b;
      b = null;
    }
  }
  if (!b) return { [cost(a, 'left') <= cost(a, 'right') ? 'left' : 'right']: a };
  return cost(a, 'left') + cost(b, 'right') <= cost(a, 'right') + cost(b, 'left')
    ? { left: a, right: b } : { left: b, right: a };
}

// Prevent a noisy wrist-to-knuckle vector folding the hand back into the arm.
export function wristDirection(forearm, hand) {
  const along = forearm.clone().normalize();
  if (!hand || hand.lengthSq() < 1e-8) return along;
  const dir = hand.clone().normalize(), dot = along.dot(dir);
  const limit = Math.PI * 0.37;
  if (dot >= Math.cos(limit)) return dir;
  dir.addScaledVector(along, -dot);
  if (dir.lengthSq() < 1e-6) return along;
  return along.multiplyScalar(Math.cos(limit)).addScaledVector(dir.normalize(), Math.sin(limit));
}
