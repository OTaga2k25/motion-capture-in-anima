import { MathUtils, Vector3 } from 'three';

const { clamp } = MathUtils;
const down = new Vector3(0, -1, 0);
const forward = new Vector3(0, 0, 1);
const across = new Vector3(1, 0, 0);

function visible(p, confidence) {
  return p?.visibility >= confidence && p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1;
}

// A knee bends behind the thigh. Use the hip axis for a stable bend plane
// even when the two segments are nearly collinear or depth estimates reverse.
function solveKnee(thigh, lower, hips) {
  const bend = across.clone().applyQuaternion(hips).cross(thigh);
  if (bend.lengthSq() < 0.01) {
    bend.copy(forward).negate().applyQuaternion(hips).projectOnPlane(thigh);
  }
  bend.normalize();
  const lateral = thigh.clone().cross(bend);
  const twist = Math.atan2(lower.dot(lateral), Math.max(0.1, lower.dot(bend)));
  // Resist sideways noise near extension but allow a turned out knee.
  const flex = clamp((1 - thigh.dot(lower)) * 3, 0, 1);
  bend.applyAxisAngle(thigh, clamp(twist, -0.8, 0.8) * flex);
  const angle = clamp(Math.atan2(lower.dot(bend), lower.dot(thigh)), 0, 2.55);
  const shin = thigh.clone().multiplyScalar(Math.cos(angle)).addScaledVector(bend, Math.sin(angle));
  return { bend, shin };
}

// Only a low, stationary ankle can support weight. A second foot may be
// lifted or outside the frame. Keep a small dead zone around each contact.
function contact(points, id, torso, now, previous) {
  const hip = points[id.hp], ankle = points[id.an], other = points[id.an === 27 ? 28 : 27];
  if (!visible(ankle, 0.60) || ankle.y - hip.y < torso * 0.95) return null;
  if (visible(other, 0.60) && other.y - ankle.y > torso * 0.13) return null;
  if (previous && Math.hypot(ankle.x - previous.x, ankle.y - previous.y) < torso * 0.055) {
    return { ...previous, locked: now - previous.since >= 100 };
  }
  return { x: ankle.x, y: ankle.y, since: now, locked: false };
}

export function trackLeg(points, id, segment, hips, torso, aspect, now, prev) {
  const knee = points[id.kn], hip = points[id.hp];
  const recent = prev.legVis && now - prev.legT < 250;
  if (!visible(knee, recent ? 0.28 : 0.48)) {
    // Ride through a brief knee occlusion without treating guesses as new data.
    if (!recent) return { legVis: false };
    return { legVis: true, legT: prev.legT, thigh: prev.thigh, shin: prev.shin, bend: prev.bend };
  }
  const ankleSeen = visible(points[id.an], recent && prev.ankleSeen ? 0.35 : 0.55);
  const thigh = segment(id.hp, id.kn).normalize();
  const facing = forward.clone().applyQuaternion(hips);
  // A foreshortened thigh can point directly at the lens. A noisy depth
  // estimate otherwise maps a high knee to a straight standing leg.
  const projected = Math.hypot((knee.x - hip.x) * aspect, knee.y - hip.y) / Math.max(torso, 0.05);
  if (!ankleSeen && Math.abs(facing.z) > 0.65 && projected < 0.58) {
    const lift = clamp((0.58 - projected) / 0.43, 0, 1);
    thigh.z = Math.sign(facing.z) * Math.max(lift, thigh.z * Math.sign(facing.z));
    const length = Math.hypot(thigh.x, thigh.y);
    if (length) {
      const factor = Math.sqrt(Math.max(0, 1 - thigh.z * thigh.z)) / length;
      thigh.x *= factor;
      thigh.y *= factor;
    }
  }
  if (thigh.lengthSq() < 1e-6) thigh.copy(down);
  if (recent) thigh.lerp(prev.thigh, 0.22).normalize();
  // With only a knee in frame, keep tracking the visible thigh. Let the
  // hidden shin hang downward instead of trusting off-camera ankle points.
  const lower = ankleSeen ? segment(id.kn, id.an).normalize() : down.clone();
  if (recent) lower.lerp(prev.shin, ankleSeen ? 0.22 : 0.6).normalize();
  const { bend, shin } = solveKnee(thigh, lower, hips);
  const support = ankleSeen ? contact(points, id, torso, now, recent && prev.support) : null;
  return { legVis: true, legT: now, ankleSeen, thigh, shin, bend, support };
}

// Turn the leg as a unit towards the planted ankle so the knee angle and
// segment lengths are preserved. Bound the correction for mismatched rigs.
export function alignStance(leg, offsetX, upperLength, lowerLength) {
  const reach = -leg.thigh.y * upperLength - leg.shin.y * lowerLength;
  if (reach < 0.1) return leg;
  const actual = leg.thigh.x * upperLength + leg.shin.x * lowerLength;
  const angle = clamp((offsetX - actual) / reach, -0.16, 0.16);
  const turn = v => v.clone().applyAxisAngle(forward, angle);
  return { thigh: turn(leg.thigh), shin: turn(leg.shin), bend: turn(leg.bend) };
}
