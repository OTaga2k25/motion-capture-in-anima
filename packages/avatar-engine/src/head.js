import { Matrix4, Quaternion, Vector3 } from 'three';

// At a distance the body model can see a face too small for the face mesh.
// The ear line and nose give a coarse orientation in unmirrored camera space.
export function poseHead(points, world) {
  if (![0, 7, 8].every(i => {
    const p = points[i];
    return p?.visibility > 0.65 && p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1;
  })) return null;
  const position = i => new Vector3(world[i].x, -world[i].y, -world[i].z);
  const left = position(7), right = position(8);
  const side = left.clone().sub(right);
  if (side.lengthSq() < 0.0025) return null;
  side.normalize();
  const front = position(0).sub(left.add(right).multiplyScalar(0.5)).projectOnPlane(side);
  if (front.lengthSq() < 0.0016 || front.z < 0) return null;
  front.normalize();
  const up = front.clone().cross(side);
  if (up.y < 0.15) return null;
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(side, up, front));
}

const degrees = 180 / Math.PI;
const wrap = angle => ((angle + 540) % 360) - 180;

// A bow can bring the nose almost level with the hips. Use the eye line
// instead, corroborated by the shoulders, before rotating the detector input.
export function faceInputRotation(previous, points, width, height) {
  const visible = i => points[i]?.visibility > 0.55;
  if (!visible(2) || !visible(5)) return 0;
  const direction = (a, b) => {
    const dx = (points[a].x - points[b].x) * width;
    const dy = (points[a].y - points[b].y) * height;
    return Math.hypot(dx, dy) < width * 0.012 ? null : Math.atan2(dy, dx) * degrees;
  };
  const eyes = direction(2, 5);
  if (eyes == null) return previous;
  // Hysteresis around diagonal poses prevents alternating frames of
  // landscape and portrait input when a person leans to one side.
  if (Math.abs(wrap(eyes + previous)) < 57) return previous;
  const angle = ((Math.round(-eyes / 90) * 90) + 360) % 360;
  if (angle === 0) return 0;
  const shoulders = visible(11) && visible(12) ? direction(11, 12) : null;
  if (shoulders == null || Math.abs(wrap(shoulders + angle)) > 55) return 0;
  // A turned back can reverse both pairs of labels without a headstand.
  if (angle === 180 && !(visible(0) && points[0].y > (points[11].y + points[12].y) / 2)) return 0;
  return angle;
}

// Convert the detector output to camera space *before* smoothing. A change
// in input orientation must not itself create a head turn.
export function createHeadFilter() {
  const matrix = new Matrix4(), rotation = new Matrix4();
  const input = new Quaternion(), current = new Quaternion(), undo = new Quaternion();
  const z = new Vector3(0, 0, 1);
  let last = null;
  function update(data, inputDegrees, now) {
    if (data?.length !== 16) return null;
    matrix.fromArray(data);
    if (!(matrix.determinant() > 1e-8)) return null;
    input.setFromRotationMatrix(rotation.extractRotation(matrix)).normalize();
    input.premultiply(undo.setFromAxisAngle(z, inputDegrees / degrees));
    // The face detector cannot reliably measure the back of the head.
    if (1 - 2 * (input.x ** 2 + input.y ** 2) < -0.1) return null;
    const elapsed = now - last;
    if (last == null || elapsed > 500) current.copy(input);
    else if (elapsed > 0) {
      const angle = current.angleTo(input);
      if (angle > 1.45 && elapsed < 90) return null;
      const response = 1 - Math.exp(-elapsed * Math.min(0.055, 0.014 + angle * 0.11));
      current.rotateTowards(input, Math.min(angle * response, 0.012 * elapsed));
    }
    last = now;
    return current.clone();
  }
  return { update, reset() { last = null; } };
}

// Reflection in the camera's horizontal axis reverses yaw and roll. Store
// calibration in the person's own frame so a mirror toggle keeps it valid.
function reflected(q) {
  return q.set(q.x, -q.y, -q.z, q.w);
}

export function localHead(pose, chest, mirror, out) {
  out.copy(chest);
  if (mirror) reflected(out);
  return out.invert().multiply(pose);
}

export function neckRotation(pose, chest, mirror, inverseRest, out) {
  localHead(pose, chest, mirror, out);
  if (inverseRest) out.multiply(inverseRest);
  if (mirror) reflected(out);
  // A briefly reversed torso estimate should not snap the neck to its limit.
  const forward = 1 - 2 * (out.x ** 2 + out.y ** 2);
  if (forward < 0) out.slerp(identity, Math.min(1, -forward * 3));
  return out;
}
const identity = new Quaternion();
