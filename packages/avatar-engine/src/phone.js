// Phone in hand: Google's object detector finds a phone in the camera picture, and
// the phone is given to the hand that is holding it. Only the word "cell phone" and a
// box are used; nothing from the real picture is drawn. She holds our own anime phone.

/**
 * Which tracked hand holds each detected phone.
 * @param {Array<{box:{x:number,y:number,w:number,h:number}, score:number}>} phones  boxes in 0..1 picture units
 * @param {{left?:{x:number,y:number,s:number,t:number}, right?:{x:number,y:number,s:number,t:number}}} palms
 *        palm centre and palm size (wrist to middle knuckle) in 0..1 picture units, and when it was seen
 * @param {number} now
 * @returns {{left:boolean, right:boolean}}
 */
export function matchPhones(phones, palms, now) {
  const held = { left: false, right: false };
  for (const p of phones) {
    let best = null, bestD = Infinity;
    for (const side of ['left', 'right']) {
      const h = palms[side];
      if (!h || now - h.t > 600 || !(h.s > 0)) continue;
      // a phone is a few palms long: ignore boxes far too big or small for this hand
      const long = Math.max(p.box.w, p.box.h);
      if (long < 0.7 * h.s || long > 7 * h.s) continue;
      // gap from the palm to the box (0 when the palm is over the phone), in palm sizes
      const gx = Math.max(p.box.x - h.x, 0, h.x - (p.box.x + p.box.w));
      const gy = Math.max(p.box.y - h.y, 0, h.y - (p.box.y + p.box.h));
      const d = Math.hypot(gx, gy) / h.s;
      if (d < 1.2 && d < bestD) { best = side; bestD = d; }
    }
    if (best) held[best] = true;
  }
  return held;
}

/** Turns on after two sightings within a second, off after 1.5 s without one. */
export function createPhoneHold() {
  const st = { left: { on: false, hits: 0, seen: 0 }, right: { on: false, hits: 0, seen: 0 } };
  return {
    update(held, now) {
      for (const side of ['left', 'right']) {
        const s = st[side];
        if (held[side]) {
          s.hits = now - s.seen < 1000 ? s.hits + 1 : 1;
          s.seen = now;
          if (s.hits >= 2) s.on = true;
        } else if (now - s.seen > 1500) { s.on = false; s.hits = 0; }
      }
    },
    /** Re-check the time even when the detector did not run. */
    tick(now) {
      for (const side of ['left', 'right']) if (now - st[side].seen > 1500) { st[side].on = false; st[side].hits = 0; }
    },
    on: side => st[side].on,
    reset() { for (const side of ['left', 'right']) Object.assign(st[side], { on: false, hits: 0, seen: 0 }); }
  };
}

/** Our anime phone: a rounded pastel case, a dark glossy screen with a soft glow, and a camera dot. */
export function makePhoneMesh(THREE, RoundedBoxGeometry, color = 0xff8fb1) {
  const W = 0.07, H = 0.145, D = 0.009;
  const g = new THREE.Group();
  g.name = 'anime-phone';
  const caseMat = new THREE.MeshToonMaterial({ color });
  const body = new THREE.Mesh(new RoundedBoxGeometry(W, H, D, 4, 0.009), caseMat);
  g.add(body);
  // screen on the +z face
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(W * 0.86, H * 0.9),
    new THREE.MeshBasicMaterial({ color: 0x2b3157 }));
  scr.position.z = D / 2 + 0.0006;
  g.add(scr);
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(W * 0.6, H * 0.35),
    new THREE.MeshBasicMaterial({ color: 0x8fb8ff, transparent: true, opacity: 0.35 }));
  glow.position.set(-W * 0.08, H * 0.18, D / 2 + 0.0009);
  glow.rotation.z = 0.5;
  g.add(glow);
  // camera dot on the back
  const lens = new THREE.Mesh(new THREE.CircleGeometry(0.006, 16), new THREE.MeshBasicMaterial({ color: 0x222233 }));
  lens.position.set(-W * 0.3, H * 0.38, -D / 2 - 0.0006);
  lens.rotation.y = Math.PI;
  g.add(lens);
  g.userData.size = { W, H, D };
  g.visible = false;
  return g;
}
