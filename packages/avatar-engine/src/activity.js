// What you are doing, from the trackers: dozing off at your desk, smiling, on your phone,
// exercising (squats, jumping jacks, with a rep count), lying or sleeping in bed, and
// cleaning (sweeping with both hands low, or wiping with one hand).
// Pure logic: feed it tracker numbers with timestamps (ms); it keeps a little history.
// Positions are in picture heights (x scaled by width / height), y grows downwards.

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** Counts back-and-forth swings of a value over a time window. */
export function createSwing(windowMs = 3000) {
  let pts = [];
  return {
    add(t, v) { pts.push({ t, v }); while (pts.length && t - pts[0].t > windowMs) pts.shift(); },
    /** direction changes where the value moved at least `amp` between turning points */
    reversals(amp) {
      // dir: +1 going up, -1 going down, 0 not decided; hi/lo: extremes since the last turn
      let n = 0, dir = 0, hi = null, lo = null;
      for (const p of pts) {
        // a gap (the hands left the swinging position) starts the count again
        if (!Number.isFinite(p.v)) { n = 0; dir = 0; hi = lo = null; continue; }
        if (hi == null) { hi = lo = p.v; continue; }
        if (dir >= 0) hi = Math.max(hi, p.v);
        if (dir <= 0) lo = Math.min(lo, p.v);
        if (dir >= 0 && p.v <= hi - amp) { if (dir > 0) n++; dir = -1; lo = p.v; }
        else if (dir <= 0 && p.v >= lo + amp) { if (dir < 0) n++; dir = 1; hi = p.v; }
      }
      return n;
    },
    clear() { pts = []; }
  };
}

/** A yes/no that turns on after `onMs` of true and off after `offMs` of false. */
function latch(onMs, offMs) {
  let on = false, since = null;
  return {
    update(v, t) {
      if (v === on) { since = null; return on; }
      if (since == null) since = t;
      if (t - since >= (v ? onMs : offMs)) { on = v; since = null; }
      return on;
    },
    get on() { return on; },
    reset() { on = false; since = null; }
  };
}

const angleAt = (a, b, c, asp) => {
  const ux = (a.x - b.x) * asp, uy = a.y - b.y, vx = (c.x - b.x) * asp, vy = c.y - b.y;
  const d = Math.hypot(ux, uy) * Math.hypot(vx, vy);
  return d > 0 ? Math.acos(clamp((ux * vx + uy * vy) / d, -1, 1)) * 180 / Math.PI : 180;
};

export const LABELS = {
  phone: '📱 On phone', dozing: '😴 Dozing off', smiling: '😊 Smiling', sleeping: '🛏️ Sleeping', lying: '🛏️ Resting in bed',
  squat: '🏋️ Squats', jack: '🤸 Jumping jacks', sweep: '🧹 Sweeping', wipe: '🧽 Wiping'
};

export function createActivity() {
  const eyes = latch(2500, 800);         // both eyes really closed for 2.5 s
  const smile = latch(250, 500);
  const lying = latch(1500, 1200);
  // cleaning has to keep going for a moment before it shows, and goes quickly when you stop
  const sweepL = latch(700, 700), wipeL = latch(800, 700);
  let full = false;
  const sweep = createSwing(3000), wipe = { left: createSwing(3000), right: createSwing(3000) };
  let face = { t: -1e9, closed: 0, smile: 0 }, phone = false, bodyT = -1e9;
  let dozing = false;
  const reps = { squat: 0, jack: 0 }, ex = { squatDown: null, jackOpen: false, last: -1e9, kind: null };

  function face_(info, t) {
    face = { t, closed: info.closed ?? 0, smile: info.smile ?? 0 };
    eyes.update(face.closed > 0.6 ? true : face.closed < 0.35 ? false : eyes.on, t);
    smile.update(face.smile > 0.5 ? true : face.smile < 0.3 ? false : smile.on, t);
  }

  function body(N, asp, t) {
    const v = i => N[i]?.visibility ?? 1;
    if (!N || N.length < 29 || v(11) < 0.5 || v(12) < 0.5) return;
    bodyT = t;
    const ms = { x: (N[11].x + N[12].x) / 2, y: (N[11].y + N[12].y) / 2 };
    const shW = Math.hypot((N[11].x - N[12].x) * asp, N[11].y - N[12].y);
    const hips = v(23) > 0.5 && v(24) > 0.5;
    if (hips) {
      const mh = { x: (N[23].x + N[24].x) / 2, y: (N[23].y + N[24].y) / 2 };
      // lying: the line from shoulders to hips is close to flat, and so are the legs when they show
      const ang = Math.atan2(Math.abs(ms.x - mh.x) * asp, Math.abs(ms.y - mh.y)) * 180 / Math.PI;
      const torso = Math.hypot((ms.x - mh.x) * asp, ms.y - mh.y) || 0.2;
      const kneesOk = !(v(25) > 0.6 && v(26) > 0.6) || Math.abs((N[25].y + N[26].y) / 2 - mh.y) < torso * 0.5;
      lying.update(ang > 65 && kneesOk ? true : ang < 40 ? false : lying.on, t);
    }
    if (lying.on || !full) { sweep.clear(); return; }
    const legs = hips && [25, 26, 27, 28].every(i => v(i) > 0.6);
    // squats: knees bend below about 115 degrees, then straighten past 155
    if (legs) {
      const knee = Math.min(angleAt(N[23], N[25], N[27], asp), angleAt(N[24], N[26], N[28], asp));
      if (knee < 115 && ex.squatDown == null) ex.squatDown = t;
      if (knee > 155 && ex.squatDown != null) {
        // a squat is a quick down and up; sitting on a chair and getting up later is not
        const down = t - ex.squatDown;
        if (down > 250 && down < 2500) { reps.squat++; ex.last = t; ex.kind = 'squat'; }
        ex.squatDown = null;
      }
      // jumping jacks: hands above the shoulders with feet apart, then hands down with feet together
      const hipW = Math.hypot((N[23].x - N[24].x) * asp, N[23].y - N[24].y) || shW * 0.7;
      const feet = Math.hypot((N[27].x - N[28].x) * asp, N[27].y - N[28].y);
      // both hands above your head, and both feet on the floor (a raised knee is not a jumping jack)
      const nose = v(0) > 0.5 ? N[0].y : ms.y - shW * 0.6;
      const handsUp = v(15) > 0.5 && v(16) > 0.5 && N[15].y < nose && N[16].y < nose;
      const handsDown = v(15) > 0.4 && v(16) > 0.4 && N[15].y > ms.y + shW * 0.3 && N[16].y > ms.y + shW * 0.3;
      const level = Math.abs(N[27].y - N[28].y) < hipW * 0.6 && Math.abs(N[25].y - N[26].y) < hipW * 0.6;
      if (handsUp && level && feet > 1.8 * hipW) ex.jackOpen = true;
      if (ex.jackOpen && handsDown && level && feet < 1.3 * hipW) { reps.jack++; ex.jackOpen = false; ex.last = t; ex.kind = 'jack'; }
    }
    // sweeping: both hands below the hips and together (holding a broom), swinging side to side
    const low = hips ? (N[23].y + N[24].y) / 2 : ms.y + shW * 1.6;
    if (v(15) > 0.6 && v(16) > 0.6 && N[15].y > low && N[16].y > low &&
        Math.hypot((N[15].x - N[16].x) * asp, N[15].y - N[16].y) < shW * 0.9) {
      sweep.add(t, ((N[15].x + N[16].x) / 2) * asp / (shW || 1));
    } else sweep.add(t, NaN);
  }

  /** hands near a face at the desk: palms in picture heights, and your face centre and width */
  function hands(palms, faceSpot, t) {
    for (const side of ['left', 'right']) {
      const p = palms[side];
      // wiping (at the desk only): one hand well below your chin, moving back and forth
      // (waving happens up by the head; from far away the hand tracker jitters too much)
      if (!full && p && faceSpot && p.y > faceSpot.y + faceSpot.s * 1.5) wipe[side].add(t, p.x / faceSpot.s);
      else wipe[side].add(t, NaN);
    }
  }

  function state(t) {
    const sweeping = sweepL.update(full && sweep.reversals(0.4) >= 4, t);
    const wiping = !sweeping && wipeL.update(!full && Math.max(wipe.left.reversals(0.6), wipe.right.reversals(0.6)) >= 4, t);
    const faceGone = t - face.t > 2000;
    const isLying = lying.on && t - bodyT < 3000;
    // eyes shut at the desk: dozing; head down on the desk (face gone) keeps dozing
    if (!isLying) {
      if (eyes.on) dozing = true;
      else if (!faceGone && face.closed < 0.35) dozing = false;
    } else dozing = false;
    const sleeping = isLying && (eyes.on || faceGone);
    const exercising = full && t - ex.last < 6000 && !isLying;
    if (t - ex.last > 30000) { reps.squat = 0; reps.jack = 0; }
    const st = {
      phone, dozing, smiling: smile.on && !faceGone, lying: isLying, sleeping,
      exercise: exercising ? { kind: ex.kind, reps: reps[ex.kind] } : null,
      cleaning: sweeping ? 'sweep' : wiping ? 'wipe' : null,
      wipeSide: wipe.left.reversals(0.6) > wipe.right.reversals(0.6) ? 'left' : 'right'
    };
    const labels = [];
    if (st.sleeping) labels.push(LABELS.sleeping); else if (st.lying) labels.push(LABELS.lying);
    if (st.dozing) labels.push(LABELS.dozing);
    if (st.exercise) labels.push(`${LABELS[st.exercise.kind]} × ${st.exercise.reps}`);
    if (st.cleaning) labels.push(LABELS[st.cleaning]);
    if (st.phone) labels.push(LABELS.phone);
    if (st.smiling) labels.push(LABELS.smiling);
    st.labels = labels;
    st.key = labels.join('|');
    return st;
  }

  return {
    face: face_,
    body,
    hands,
    phone(on) { phone = !!on; },
    /** full body view or not: exercise, bed and sweeping need it; wiping is at the desk only */
    setFull(f) {
      if (!!f === full) return;
      full = !!f;
      sweep.clear(); wipe.left.clear(); wipe.right.clear(); sweepL.reset(); wipeL.reset();
      ex.last = -1e9; ex.squatDown = null; ex.jackOpen = false; reps.squat = reps.jack = 0;
    },
    state,
    reset() {
      eyes.reset(); smile.reset(); lying.reset(); sweepL.reset(); wipeL.reset(); sweep.clear();
      wipe.left.clear(); wipe.right.clear(); dozing = false; reps.squat = reps.jack = 0;
      ex.squatDown = null; ex.jackOpen = false; ex.last = -1e9; ex.kind = null;
      face = { t: -1e9, closed: 0, smile: 0 }; bodyT = -1e9; phone = false;
    }
  };
}
