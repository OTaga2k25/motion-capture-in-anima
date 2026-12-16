// Screen landmarks give the camera framing. World landmarks help distinguish
// a bent knee from a straight leg seen in perspective.
function kneeBend(world, side) {
  if (!world) return null;
  const hip = world[23 + side], knee = world[25 + side], ankle = world[27 + side];
  const thigh = [knee.x - hip.x, knee.y - hip.y, knee.z - hip.z];
  const shin = [ankle.x - knee.x, ankle.y - knee.y, ankle.z - knee.z];
  const length = Math.hypot(...thigh) * Math.hypot(...shin);
  if (!length) return null;
  const dot = thigh.reduce((sum, x, i) => sum + x * shin[i], 0);
  return Math.acos(Math.max(-1, Math.min(1, dot / length))) * 180 / Math.PI;
}

export function createAutoFraming() {
  let candidate = null, since = 0, last = 0, standingY = null;

  function reset() {
    candidate = null;
    standingY = null;
    last = 0;
  }

  function classify(points, world, scene) {
    const visible = i => points[i].visibility > 0.55 && points[i].x > 0.02 && points[i].x < 0.98
      && points[i].y > 0.02 && points[i].y < 0.98;
    if (!visible(11) || !visible(12)) return null;
    const shoulderY = (points[11].y + points[12].y) / 2;
    const hipY = (points[23].y + points[24].y) / 2;
    const torso = hipY - shoulderY;
    const hips = visible(23) && visible(24) && torso > 0.08;
    if (hips && visible(25) && visible(26)) {
      const legs = [0, 1].map(side => ({
        drop: (points[25 + side].y - points[23 + side].y) / torso,
        bend: visible(27 + side) ? kneeBend(world, side) : null
      }));
      if (legs.every(l => l.drop > 0.52 && (l.bend == null || l.bend < 50))) return 'full';
      if (legs.every(l => l.drop > -0.35 && l.drop < 0.48 && (l.bend == null || l.bend > 50))) return 'desk';
      return null;
    }
    // Getting up close to a laptop pushes the shoulders to the top of the image.
    if (hips && shoulderY < 0.2 && torso > 0.3) return 'full';
    // Hidden knees alone provide no evidence of sitting. Near the desk, also
    // require a clear descent and the hips to move beyond the bottom edge.
    if (scene === 'full' && standingY != null && shoulderY > Math.max(0.34, standingY + 0.16)
        && hipY > 0.94 && visible(0)) return 'desk';
    return null;
  }

  function observe(points, world, scene, now, faceHeightRatio = 0) {
    if (now - last > 500) candidate = null;
    last = now;
    // A face filling the frame is stronger evidence than extrapolated hip or
    // knee landmarks. Keep a dead band so leaning at a desk won't toggle modes.
    const close = scene === 'full' && faceHeightRatio > 0.25;
    const want = close ? 'desk' : scene === 'desk' && faceHeightRatio > 0.19
      ? null : points ? classify(points, world, scene) : null;
    if (want === 'full') standingY = (points[11].y + points[12].y) / 2;
    if (!want || want === scene) {
      candidate = null;
      return null;
    }
    if (candidate !== want) {
      candidate = want;
      since = now;
      return null;
    }
    if (now - since < (close ? 300 : want === 'full' ? 700 : 850)) return null;
    candidate = null;
    if (want === 'desk') standingY = null;
    return want;
  }

  return { observe, reset };
}
