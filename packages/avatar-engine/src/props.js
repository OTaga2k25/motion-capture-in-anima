// 3D props for what you are doing: a bed when you lie down, a broom or a cloth when you
// clean, floating "Z z z" when you doze or sleep, and sparkles when you smile.
// All our own simple toon shapes; nothing comes from the camera picture.

function textSprite(THREE, text, color, size = 128) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  g.font = `900 ${size * 0.8}px "M PLUS Rounded 1c", "Arial Rounded MT Bold", sans-serif`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = size * 0.09; g.strokeStyle = '#ffffff'; g.strokeText(text, size / 2, size / 2);
  g.fillStyle = color; g.fillText(text, size / 2, size / 2);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
}

function starSprite(THREE, color) {
  const s = 128, c = document.createElement('canvas');
  c.width = c.height = s;
  const g = c.getContext('2d');
  g.translate(s / 2, s / 2);
  g.beginPath();
  for (let i = 0; i < 8; i++) {
    const r = i % 2 ? s * 0.12 : s * 0.46, a = i * Math.PI / 4 - Math.PI / 2;
    g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  g.closePath();
  g.fillStyle = color; g.shadowColor = '#ffffff'; g.shadowBlur = s * 0.12; g.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
}

const PALETTE = {
  girl: { frame: 0xf3d6c4, mattress: 0xfffafc, blanket: 0xff9ec0, stripe: 0xffd1e0, pillow: 0xffe3ec, z: '#ff6f9f', star: '#ffd84d' },
  boy: { frame: 0x2b2f3a, mattress: 0xe9edf5, blanket: 0x3a4a6b, stripe: 0xff7a2b, pillow: 0xcfd6e3, z: '#4aa3ff', star: '#9fe8ff' }
};

/**
 * @param THREE three.js
 * @param RoundedBoxGeometry three's RoundedBoxGeometry class
 * @param scene the three.js scene
 */
export function createProps(THREE, RoundedBoxGeometry, scene) {
  const toon = color => new THREE.MeshToonMaterial({ color });
  const box = (w, h, d, r, mat) => new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, r), mat);
  let look = 'girl';

  // ---------- bed: built 1 m long along x, scaled to her length ----------
  const bed = new THREE.Group();
  const mats = { frame: toon(0), mattress: toon(0), blanket: toon(0), stripe: toon(0), pillow: toon(0) };
  const frame = box(1, 0.16, 1, 0.03, mats.frame); frame.position.y = -0.26;
  const legs = [];
  for (const x of [-0.47, 0.47]) for (const z of [-0.4, 0.4]) {
    const l = box(0.06, 0.3, 0.06, 0.02, mats.frame); l.position.set(x, -0.45, z); legs.push(l);
  }
  const head = box(0.06, 0.55, 1, 0.025, mats.frame); head.position.set(-0.5, -0.12, 0);   // headboard
  const mattress = box(0.98, 0.18, 0.96, 0.06, mats.mattress); mattress.position.y = -0.09;
  const pillow = box(0.16, 0.09, 0.5, 0.04, mats.pillow); pillow.position.set(-0.39, 0.04, 0);
  const blanket = box(0.6, 0.34, 1.0, 0.1, mats.blanket); blanket.position.set(0.18, 0.1, 0);
  const stripe = box(0.05, 0.345, 1.01, 0.02, mats.stripe); stripe.position.set(-0.1, 0.1, 0);
  const pillowG = new THREE.Group(); pillowG.add(pillow);
  const blanketG = new THREE.Group(); blanketG.add(blanket, stripe);
  // the bed's top surface sits at y = 0 of the group, so it can be put right under her back
  bed.add(frame, ...legs, head, mattress, pillowG, blanketG);
  bed.visible = false;
  scene.add(bed);

  // ---------- broom and cloth ----------
  const broom = new THREE.Group();
  const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 1.2, 10), toon(0xc8935a));
  stick.position.y = -0.6;
  const bristles = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.26, 4, 1, true), toon(0xf2cf5b));
  bristles.material.side = THREE.DoubleSide;
  bristles.rotation.y = Math.PI / 4; bristles.position.y = -1.27;
  const band = box(0.08, 0.05, 0.08, 0.015, toon(0xe0556f)); band.position.y = -1.15;
  broom.add(stick, bristles, band);
  broom.visible = false;
  scene.add(broom);
  const cloth = box(0.14, 0.035, 0.1, 0.015, toon(0x7fd3ff));
  cloth.visible = false;
  scene.add(cloth);

  // ---------- Z z z and sparkles ----------
  let zs = [], stars = [];
  function makeSprites() {
    for (const s of [...zs, ...stars]) { scene.remove(s); s.material.map.dispose(); s.material.dispose(); }
    const p = PALETTE[look];
    zs = ['Z', 'z', 'Z'].map(ch => textSprite(THREE, ch, p.z));
    stars = [0, 1, 2, 3].map(() => starSprite(THREE, p.star));
    for (const s of [...zs, ...stars]) { s.visible = false; s.renderOrder = 10; scene.add(s); }
  }
  function setLook(character) {
    look = character === 'boy' ? 'boy' : 'girl';
    const p = PALETTE[look];
    for (const k in mats) mats[k].color.setHex(p[k]);
    makeSprites();
  }
  setLook('girl');

  const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3();
  const pos = (rig, n, out) => rig[n] ? rig[n].getWorldPosition(out) : null;

  /**
   * @param st   activity state (see activity.js)
   * @param rig  her bones by VRM name
   * @param opts { t: seconds, full: full-body view, CR, CU: screen right/up in the world, face: her face centre, faceW }
   */
  function update(st, rig, opts) {
    const { t, full, CR, CU } = opts;
    // ----- bed under her when lying (full body only: at the desk there is no room for a bed)
    const lying = !!(st?.lying && full && rig.head && rig.hips);
    bed.visible = lying;
    if (lying) {
      const pts = ['head', 'chest', 'hips', 'leftUpperLeg', 'rightUpperLeg', 'leftFoot', 'rightFoot', 'leftLowerLeg', 'rightLowerLeg']
        .map(n => rig[n] && rig[n].getWorldPosition(new THREE.Vector3())).filter(Boolean);
      const minY = Math.min(...pts.map(p => p.y));
      pos(rig, 'head', _a);
      _b.set(0, 0, 0);
      const feet = ['leftFoot', 'rightFoot'].map(n => pos(rig, n, new THREE.Vector3())).filter(Boolean);
      if (feet.length) { feet.forEach(f => _b.add(f)); _b.multiplyScalar(1 / feet.length); } else pos(rig, 'hips', _b);
      // the bed runs from her head to her feet, level
      _c.subVectors(_b, _a); _c.y = 0;
      const len = Math.max(1.9, _c.length() + 0.6);
      if (_c.lengthSq() < 1e-4) _c.set(1, 0, 0);
      _c.normalize();
      bed.quaternion.setFromUnitVectors(_d.set(1, 0, 0), _c);
      bed.scale.set(len, 1, 1);
      bed.position.set((_a.x + _b.x) / 2, minY - 0.07, (_a.z + _b.z) / 2);
      // pillow under her head; the blanket only while she sleeps
      pillowG.visible = true;
      blanketG.visible = !!st.sleeping;
      // keep the pillow and headboard a fixed real size while the bed stretches
      pillowG.scale.set(1 / len * 1.9, 1, 1);
      head.scale.set(1 / len * 1.9, 1, 1);
    }
    // ----- broom: from her higher hand down past the lower one to the floor
    const sweeping = st?.cleaning === 'sweep' && rig.leftHand && rig.rightHand;
    broom.visible = !!sweeping;
    if (sweeping) {
      pos(rig, 'leftHand', _a); pos(rig, 'rightHand', _b);
      const top = _a.y > _b.y ? _a : _b, low = _a.y > _b.y ? _b : _a;
      _c.subVectors(low, top);
      // hands apart: held in one hand, pointing down and a little out
      if (_c.length() < 0.1 || _c.length() > 0.45) { _c.set(0.2 * Math.sign(top.x || 1), -1, 0.25); top.copy(_b); }
      _c.normalize();
      // a broom points mostly down to the floor
      _c.lerp(_d.set(0, -1, 0), 0.65).normalize();
      broom.quaternion.setFromUnitVectors(_d.set(0, -1, 0), _c);
      broom.position.copy(top).addScaledVector(_c, -0.1);
    }
    // ----- cloth in the wiping hand
    const wipeSide = st?.cleaning === 'wipe' ? (st.wipeSide || 'right') : null;
    cloth.visible = !!(wipeSide && rig[wipeSide + 'Hand']);
    if (cloth.visible) {
      pos(rig, wipeSide + 'Hand', _a); pos(rig, wipeSide + 'MiddleProximal', _b);
      cloth.position.copy(_a).lerp(_b, 0.6);
      cloth.quaternion.copy(rig[wipeSide + 'Hand'].getWorldQuaternion(new THREE.Quaternion()));
    }
    // ----- Z z z floating up from her head
    const sleepy = !!(st?.dozing || st?.sleeping) && rig.head;
    if (sleepy) pos(rig, 'head', _a);
    zs.forEach((s, i) => {
      s.visible = sleepy;
      if (!sleepy) return;
      const ph = (t * 0.45 + i / 3) % 1;
      const sz = (0.09 + ph * 0.08) * (i === 1 ? 0.8 : 1);
      s.scale.set(sz, sz, 1);
      s.material.opacity = Math.min(1, Math.sin(ph * Math.PI) * 1.4);
      // beside her head, drifting up and out (above it they would leave the picture at the desk)
      s.position.copy(_a).addScaledVector(CU, 0.02 + ph * 0.16).addScaledVector(CR, 0.2 + ph * 0.14 + Math.sin(ph * 6 + i) * 0.015);
    });
    // ----- sparkles around her face while smiling
    const happy = !!st?.smiling && opts.face;
    stars.forEach((s, i) => {
      s.visible = happy;
      if (!happy) return;
      const side = i % 2 ? 1 : -1, row = i < 2 ? 0.55 : -0.1;
      const tw = 0.5 + 0.5 * Math.sin(t * 5 + i * 1.7);
      const sz = opts.faceW * (0.3 + tw * 0.22);
      s.scale.set(sz, sz, 1);
      s.material.opacity = 0.65 + tw * 0.35;
      s.position.copy(opts.face).addScaledVector(CR, side * opts.faceW * (0.85 + (i >> 1) * 0.2)).addScaledVector(CU, opts.faceW * row);
    });
  }

  function hideAll() {
    bed.visible = broom.visible = cloth.visible = false;
    for (const s of [...zs, ...stars]) s.visible = false;
  }

  return { update, setLook, hideAll, objects: { bed, broom, cloth } };
}
