// Anime avatar engine: camera tracking (MediaPipe) driving a VRM anime avatar (three.js + three-vrm).
// Moved out of the original single-page app (index.html at the repo root, which stays as it is).
import * as THREE from 'three';
import { createCapture } from './capture.js';
import { createAutoFraming } from './framing.js';
import { matchPhones, createPhoneHold, makePhoneMesh } from './phone.js';
import { createPersonLock, keepOnly, faceSpot, handIsMine, handSizeOk } from './privacy.js';
import { createActivity } from './activity.js';
import { createProps } from './props.js';
import { createHeadFilter, faceInputRotation, localHead, neckRotation, poseHead } from './head.js';
import { trackLeg, alignStance } from './legs.js';
import { assignHands, handReference, poseArms, reconcilePalms, wristDirection } from './hands.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';

export const DEFAULT_AVATARS = {
  // pixiv's sample avatar: anyone may use, change and share it (https://vrm.dev/licenses/1.0/)
  girl: 'https://cdn.jsdelivr.net/gh/pixiv/three-vrm@52e006029a3180f004a3fcbcdbfe2cb8ee193d89/packages/three-vrm/examples/models/VRM1_Constraint_Twist_Sample.vrm',
  // hinzka's VRoid male base with all 52 face shapes, loaded from the author's own repository (its file licence forbids redistribution)
  boy: 'https://raw.githubusercontent.com/hinzka/52blendshapes-for-VRoid-face/756f5abab7d2295ad5b5dbc2cd86972c388c48d2/VRoid_V110_Male_v1.1.3.vrm'
};
export const DEFAULT_MEDIAPIPE = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
export const DEFAULT_MODELS = 'https://storage.googleapis.com/mediapipe-models/';

/**
 * Create the engine.
 * @param {object} opts
 * @param {HTMLElement} opts.container  element whose size sets the picture size (also takes dropped .vrm files)
 * @param {HTMLCanvasElement} opts.canvas  where the avatar is drawn
 * @param {HTMLVideoElement} opts.video  receives the camera (or a chosen video file)
 * @param {'girl'|'boy'} [opts.character]
 * @param {'auto'|'upper'|'full'} [opts.mode]  default 'auto'
 * @param {{girl?: string, boy?: string}} [opts.avatars]  avatar file URLs
 * @param {string} [opts.mediapipeUrl]  where the MediaPipe tasks-vision files are served from
 * @param {string} [opts.modelsUrl]  where the MediaPipe model files are served from
 * @param {{status?: (t: string) => void, loading?: (t: string) => void, meta?: (t: string) => void, tracking?: (kind: 'cam'|'video'|null) => void, avatar?: (info: object) => void}} [opts.on]
 * @param {boolean} [opts.debug]  exposes `engine.debug` for automated tests
 */
// MediaPipe prints normal start-up notes (like "INFO: Created TensorFlow Lite XNNPACK
// delegate for CPU.") through console.error. They are not errors, but Next.js shows
// every console.error as a red error box in development, so those notes are dropped.
let quietInstalled = false;
function quietMediaPipeLogs() {
  if (quietInstalled || typeof console === 'undefined') return;
  quietInstalled = true;
  // the notes come through console.error, console.warn and console.log
  for (const level of ['error', 'warn', 'log']) {
    const orig = console[level].bind(console);
    console[level] = (...args) => {
      const first = typeof args[0] === 'string' ? args[0] : '';
      if (/^(INFO:|[IW]\d{4} |Graph successfully started running|GL version:|OpenGL error checking)/.test(first)) return;
      orig(...args);
    };
  }
}

export function createAvatarEngine(opts) {
  quietMediaPipeLogs();
const on = opts.on || {};
const AV = { ...DEFAULT_AVATARS, ...(opts.avatars || {}) };
const CHARS = { g: { url: AV.girl, label: 'girl avatar' }, b: { url: AV.boy, label: 'boy avatar (22 MB, first time only)' } };
const MP = opts.mediapipeUrl || DEFAULT_MEDIAPIPE;
const MODELS = opts.modelsUrl || DEFAULT_MODELS;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
// smoothing amounts are written for 60 frames a second; adj() gives the same feel at any frame rate
let fsc = 1;
const adj = k => 1 - Math.pow(1 - k, fsc);
let trackingWarning = '';
const say = t => on.status?.(trackingWarning + t);
const loading = t => on.loading?.(t);
const meta = t => on.meta?.(t);
const outfit = { top: null, bottom: null };
let disposed = false, rafId = 0;

// ---------- renderer and the "2D" camera ----------
const stage = opts.container, cv = opts.canvas, vid = opts.video;
const renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true });
// 1.5 looks the same on phones but draws far fewer pixels than 2 or 3
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.outputColorSpace = THREE.SRGBColorSpace;
const scene = new THREE.Scene();
const sun = new THREE.DirectionalLight(0xffffff, Math.PI * 0.85);
sun.position.set(0.6, 1.4, 2.2);
scene.add(sun, new THREE.AmbientLight(0xffffff, 0.45));
// the avatar lives in `body`: upright at the desk, turned to lie on the bed when lying down
const body = new THREE.Group(); scene.add(body);
const oc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.05, 30);
const pc = new THREE.PerspectiveCamera(20, 1, 0.05, 60);
const view = { flat: true, zoom: 0.68, y: 1.3, extra: 0, extraT: 0, a: 0.8, sourceAspect: 0 };
function frame() {
  const w = stage.clientWidth, h = stage.clientHeight;
  if (!w || !h) return;
  renderer.setSize(w, h, false);
  view.a = w / h;
  cam();
}
// fixed framing: the avatar always keeps the same size
function cam() {
  if (scn === 'full') {
    // full body: a flat front view sized like your camera picture, so she stands where you stand
    // Fit the entire input width even when embedded in a narrower, fixed-size stage.
    const a = view.a, fit = Math.max(1, view.sourceAspect / a);
    const z = full.zoom * view.zoom / 0.68 * fit;
    Object.assign(oc, { top: z / 2, bottom: -z / 2, left: -z * a / 2, right: z * a / 2 });
    oc.up.set(0, 1, 0); oc.position.set(0, 0, 8); oc.lookAt(0, 0, 0); oc.updateProjectionMatrix();
    const d = (z / 2) / Math.tan(THREE.MathUtils.degToRad(pc.fov / 2));
    pc.aspect = a; pc.up.set(0, 1, 0); pc.position.set(0, 0, d); pc.lookAt(0, 0, 0); pc.updateProjectionMatrix();
    oc.updateMatrixWorld(); pc.updateMatrixWorld();
    return;
  }
  oc.up.set(0, 1, 0); pc.up.set(0, 1, 0);
  const a = view.a, z = view.zoom + view.extra;
  view.y = headY - view.zoom * 0.1 + view.extra * 0.4;
  Object.assign(oc, { top: z / 2, bottom: -z / 2, left: -z * a / 2, right: z * a / 2 });
  oc.position.set(0, view.y, 6); oc.lookAt(0, view.y, 0); oc.updateProjectionMatrix();
  const d = (z / 2) / Math.tan(THREE.MathUtils.degToRad(pc.fov / 2));
  pc.aspect = a; pc.position.set(0, view.y, d); pc.lookAt(0, view.y, 0); pc.updateProjectionMatrix();
  oc.updateMatrixWorld(); pc.updateMatrixWorld();
}
const ro = new ResizeObserver(frame); ro.observe(stage);
function syncVideoSize() {
  const aspect = mode !== 'demo' && vid.videoHeight ? vid.videoWidth / vid.videoHeight : 0;
  view.sourceAspect = aspect;
  if (aspect) stage.style.setProperty('--capture-aspect', String(aspect));
  else stage.style.removeProperty('--capture-aspect');
  frame();
}
vid.addEventListener('resize', syncVideoSize);

// ---------- avatar ----------
const loader = new GLTFLoader();
loader.register(p => new VRMLoaderPlugin(p));
let faceW = 0.15, faceRef = null;
let vrm = null, rig = {}, rest = {}, flip = 1, arkit = [], hasPreset = new Set(), headY = 1.4;
let scn = 'desk', hipsRest = new THREE.Vector3(0, 0.9, 0), headTop = 1.5, torsoLen = 0.45;
// full-body targets: orientation, where her hips go on screen, and how big the picture is
const full = { mpp: 0, bones: {}, footOff: 0, q: new THREE.Quaternion(), qT: new THREE.Quaternion(), cq: new THREE.Quaternion(), cqT: new THREE.Quaternion(),
  pos: new THREE.Vector3(), posT: new THREE.Vector3(), zoom: 2.1, zoomT: 2.1, t: 0, headQ: null, headFwd: null, headT: 0 };
// the avatar's chest as a box (in the chest bone's own frame), so hands can be kept outside it
let chestBox = null;
const SIDES = ['left', 'right'];
const FINGERS = ['Thumb', 'Index', 'Middle', 'Ring', 'Little'];
const SEG = f => f === 'Thumb' ? ['Metacarpal', 'Proximal', 'Distal'] : ['Proximal', 'Intermediate', 'Distal'];
// finger bends while holding a phone: knuckles nearly straight along its back, then around its edge
const GRIP = { Thumb: [0.35, 0.25, 0.15], Index: [0.15, 1.45, 0.75], Middle: [0.15, 1.5, 0.75], Ring: [0.18, 1.5, 0.75], Little: [0.2, 1.45, 0.7] };
const ARKIT = 'browDownLeft browDownRight browInnerUp browOuterUpLeft browOuterUpRight cheekPuff cheekSquintLeft cheekSquintRight eyeBlinkLeft eyeBlinkRight eyeLookDownLeft eyeLookDownRight eyeLookInLeft eyeLookInRight eyeLookOutLeft eyeLookOutRight eyeLookUpLeft eyeLookUpRight eyeSquintLeft eyeSquintRight eyeWideLeft eyeWideRight jawForward jawLeft jawOpen jawRight mouthClose mouthDimpleLeft mouthDimpleRight mouthFrownLeft mouthFrownRight mouthFunnel mouthLeft mouthLowerDownLeft mouthLowerDownRight mouthPressLeft mouthPressRight mouthPucker mouthRight mouthRollLower mouthRollUpper mouthShrugLower mouthShrugUpper mouthSmileLeft mouthSmileRight mouthStretchLeft mouthStretchRight mouthUpperUpLeft mouthUpperUpRight noseSneerLeft noseSneerRight tongueOut'.split(' ');
const PRESETS = ['blinkLeft', 'blinkRight', 'aa', 'ih', 'ou', 'ee', 'oh', 'happy', 'relaxed', 'surprised', 'angry', 'sad'];

async function loadVRM(url, label) {
  loading(`Loading ${label}…`);
  try {
    const gltf = await loader.loadAsync(url, e => !disposed && loading(e.total
      ? `Loading ${label}… ${Math.round(e.loaded / e.total * 100)}%`
      : `Loading ${label}… ${(e.loaded / 1048576).toFixed(1)} MB`));
    if (disposed) { VRMUtils.deepDispose(gltf.scene); return; }
    const v = gltf.userData.vrm;
    if (!v) throw new Error('that file is not a VRM avatar');
    VRMUtils.removeUnnecessaryVertices(gltf.scene);
    (VRMUtils.combineSkeletons || VRMUtils.removeUnnecessaryJoints)?.(gltf.scene);
    VRMUtils.rotateVRM0(v);
    v.scene.traverse(o => { o.frustumCulled = false; });
    if (vrm) { body.remove(vrm.scene); VRMUtils.deepDispose(vrm.scene); }
    body.position.set(0, 0, 0); body.quaternion.identity(); body.updateMatrixWorld(true);
    vrm = v; body.add(vrm.scene);
    setupRig();
    placeBody();
    paintOutfit('top', outfit.top); paintOutfit('bottom', outfit.bottom);
    on.avatar?.({ name: curChar, perfectSync: arkit.length >= 20 });
    const m = vrm.meta || {};
    const who = m.authors ? m.authors.join(', ') : (m.author || 'unknown');
    meta(`Avatar: ${m.name || m.title || label} by ${who.replace(/\.$/, '')}. ` +
      (arkit.length >= 20 ? `Perfect sync face: ${arkit.length} expression shapes driven directly.` : 'Standard VRM expressions (load a perfect-sync model for full 52-shape faces).'));
    loading('');
  } catch (e) {
    if (disposed) return;
    loading('');
    say('Could not load the avatar: ' + (e && e.message || e) + '. Check your internet connection, or load your own .vrm file.');
  }
}

function setupRig() {
  rig = {}; rest = {};
  flip = vrm.meta?.metaVersion === '0' ? -1 : 1;
  const B = n => vrm.humanoid.getNormalizedBoneNode(n);
  const names = ['hips', 'spine', 'chest', 'upperChest', 'neck', 'head', 'leftEye', 'rightEye'];
  SIDES.forEach(s => {
    names.push(s + 'Shoulder', s + 'UpperArm', s + 'LowerArm', s + 'Hand', s + 'UpperLeg', s + 'LowerLeg', s + 'Foot', s + 'Toes');
    FINGERS.forEach(f => SEG(f).forEach(g => names.push(s + f + g)));
  });
  names.forEach(n => { const b = B(n); if (b) rig[n] = b; });
  const restDir = (n, child) => { const c = rig[child]; if (rig[n] && c && c.position.lengthSq() > 1e-8) rest[n] = c.position.clone().normalize(); };
  SIDES.forEach(s => {
    restDir(s + 'UpperArm', s + 'LowerArm');
    restDir(s + 'LowerArm', s + 'Hand');
    restDir(s + 'Hand', s + 'MiddleProximal');
    restDir(s + 'UpperLeg', s + 'LowerLeg');
    restDir(s + 'LowerLeg', s + 'Foot');
    if (!rest[s + 'Hand'] && rest[s + 'LowerArm']) rest[s + 'Hand'] = rest[s + 'LowerArm'].clone();
    FINGERS.forEach(f => {
      const g = SEG(f);
      restDir(s + f + g[0], s + f + g[1]);
      restDir(s + f + g[1], s + f + g[2]);
      if (rest[s + f + g[1]]) rest[s + f + g[2]] = rest[s + f + g[1]].clone();
    });
  });
  // expressions
  const em = vrm.expressionManager;
  const have = em ? em.expressions.map(e => e.expressionName) : [];
  const lower = new Map(have.map(n => [n.toLowerCase(), n]));
  arkit = ARKIT.filter(n => lower.has(n.toLowerCase())).map(n => [n, lower.get(n.toLowerCase())]);
  hasPreset = new Set(PRESETS.filter(n => have.includes(n)));
  if (vrm.lookAt) { vrm.lookAt.target = null; vrm.lookAt.autoUpdate = false; }
  // frame the bust
  vrm.scene.updateMatrixWorld(true);
  const p = new THREE.Vector3();
  (rig.head || vrm.scene).getWorldPosition(p);
  headY = p.y;
  if (rig.hips) rig.hips.getWorldPosition(hipsRest);
  if (rig.hips && (rig.neck || rig.head)) { const nk = new THREE.Vector3(); (rig.neck || rig.head).getWorldPosition(nk); torsoLen = Math.max(0.2, nk.distanceTo(hipsRest)); }
  // face width of the avatar: from the eyes when they sit apart like real eyes, otherwise from the shoulders
  {
    const a = new THREE.Vector3(), b = new THREE.Vector3();
    let eyeD = 0, shD = 0.22;
    if (rig.leftEye && rig.rightEye) { rig.leftEye.getWorldPosition(a); rig.rightEye.getWorldPosition(b); eyeD = a.distanceTo(b); }
    if (rig.leftUpperArm && rig.rightUpperArm) { rig.leftUpperArm.getWorldPosition(a); rig.rightUpperArm.getWorldPosition(b); shD = a.distanceTo(b); }
    faceW = clamp(eyeD > 0.045 ? eyeD * 2.3 : shD * 0.6, 0.09, 0.3);
  }
  headTop = headY + faceW * 1.1;
  // Translation of the avatar in the camera image should not act as wind.
  // Preserve explicit spring centres supplied by the VRM author.
  for (const joint of vrm.springBoneManager?.joints ?? []) {
    if (!joint.center) joint.center = vrm.scene;
  }
  measureChest();
  frame();
  for (const k in E) delete E[k];
  for (const k in ES) delete ES[k];
}

function placeBody() {
  if (!vrm) return;
  if (scn === 'full') {
    // hips at the body's origin, so turning and placing the body works around the hips
    vrm.scene.position.set(-hipsRest.x, -hipsRest.y, -hipsRest.z);
    idleFull();
    full.pos.copy(full.posT); full.zoom = full.zoomT; full.q.copy(full.qT); full.cq.copy(full.cqT);
    body.position.copy(full.pos); body.quaternion.copy(full.q);
  } else {
    vrm.scene.position.set(0, 0, 0); body.position.set(0, 0, 0); body.quaternion.identity();
  }
  body.updateMatrixWorld(true);
  vrm.springBoneManager?.reset();
}
// standing in the middle facing you, feet near the bottom: used until the body tracker sees you
function idleFull() {
  full.zoomT = Math.max(2.0, (headTop + 0.25) / 0.92);
  full.qT.identity();
  full.cqT.identity();
  full.posT.set(0, -full.zoomT / 2 + hipsRest.y + 0.06, 0);
}
let curChar = 'g';

function measureChest() {
  chestBox = null;
  const cb = rig.chest || rig.spine;
  if (!cb || !rig.leftUpperArm || !rig.rightUpperArm) return;
  vrm.scene.updateMatrixWorld(true);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), nk = new THREE.Vector3(), v = new THREE.Vector3();
  rig.leftUpperArm.getWorldPosition(a); rig.rightUpperArm.getWorldPosition(b);
  (rig.neck || rig.head).getWorldPosition(nk);
  const half = Math.abs(a.x - b.x) / 2, cx = (a.x + b.x) / 2, y0 = hipsRest.y + 0.02, y1 = nk.y;
  const box = { x0: 1e9, x1: -1e9, y0: 1e9, y1: -1e9, f: -1e9, k: -1e9 };
  vrm.scene.traverse(o => {
    if (!o.isMesh || !o.geometry?.attributes?.position) return;
    const pos = o.geometry.attributes.position;
    for (let i = 0; i < pos.count; i += 2) {
      v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
      if (v.y < y0 || v.y > y1 || Math.abs(v.x - cx) > half * 0.85) continue;
      const l = cb.worldToLocal(v.clone()), fz = l.z * flip;
      box.x0 = Math.min(box.x0, l.x); box.x1 = Math.max(box.x1, l.x);
      box.y0 = Math.min(box.y0, l.y); box.y1 = Math.max(box.y1, l.y);
      box.f = Math.max(box.f, fz); box.k = Math.max(box.k, -fz);
    }
  });
  if (box.f > -1e8) chestBox = { ...box, bone: cb };
}
// a hand target inside her chest or belly is moved out in front of it
// whether a point is inside her chest (with a small margin for the sleeve)
function inChest(p, m = 0.03) {
  if (!chestBox) return false;
  const B = chestBox, l = B.bone.worldToLocal(_ic.copy(p)), fz = l.z * flip;
  return l.x > B.x0 - m && l.x < B.x1 + m && l.y > B.y0 - 0.08 && l.y < B.y1 + 0.03 && fz < B.f + m && fz > -B.k - m;
}
const _ic = new THREE.Vector3(), _pl0 = new THREE.Vector3(), _em = new THREE.Vector3();
function pushOut(p) {
  if (!chestBox) return p;
  const B = chestBox, l = B.bone.worldToLocal(p.clone()), m = 0.045, fz = l.z * flip;
  if (l.x > B.x0 - m && l.x < B.x1 + m && l.y > B.y0 - 0.06 && l.y < B.y1 + 0.03 && fz < B.f + m && fz > -B.k - m) {
    l.z = (B.f + m) * flip;
    p.copy(B.bone.localToWorld(l));
  }
  return p;
}

// ---------- tracked state (targets T, smoothed P) ----------
const T = { yaw: 0, pitch: 0, roll: 0, lean: 0, bodyYaw: 0, bodyRoll: 0, gx: 0, gy: 0 };
const P = { ...T };
const E = {}; // expression targets
const ES = {}; // smoothed expressions
let arms = {};
let joinedArms = null;
let lastShoulders = 0;
const hands = { left: { t: 0, c: null }, right: { t: 0, c: null } };
let waveUntil = 0;
const opt = { mirror: true, body: true, phone: opts.phone !== false };
// whole-body limb directions from the body tracker, in your own body frame (used when lying down)
const limbs = { left: { t: 0 }, right: { t: 0 } };
let lastFaceT = null;
let mode = 'demo';

// ---------- bone helpers ----------
const _q = new THREE.Quaternion(), _p = new THREE.Quaternion(), _v = new THREE.Vector3(), _e = new THREE.Euler();
function aim(name, dirWorld, s) {
  const b = rig[name], r = rest[name];
  if (!b || !r || dirWorld.lengthSq() < 1e-8) return;
  b.parent.getWorldQuaternion(_p);
  _v.copy(dirWorld).normalize().applyQuaternion(_p.invert());
  _q.setFromUnitVectors(r, _v);
  b.quaternion.slerp(_q, adj(s));
  b.updateMatrixWorld(true);
}
function rot(name, x, y, z, s = 0.5) {
  const b = rig[name]; if (!b) return;
  _q.setFromEuler(_e.set(x * flip, y, z * flip));
  b.quaternion.slerp(_q, adj(s));
}
const DOWN = new THREE.Vector3(0, -1, 0), _ax = new THREE.Vector3();
// aim a bone along `dir` and turn it about that axis so its rest `restSec` side faces `sec`
const _bx = new THREE.Vector3(), _by = new THREE.Vector3(), _bz = new THREE.Vector3(), _bm = new THREE.Matrix4();
const _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion(), _d = new THREE.Vector3(), _n = new THREE.Vector3();
function basis(dir, sec, out) {
  _bx.copy(dir).normalize();
  _by.copy(sec).addScaledVector(_bx, -sec.dot(_bx));
  if (_by.lengthSq() < 0.02 * sec.lengthSq()) return false;
  _by.normalize(); _bz.crossVectors(_bx, _by);
  out.setFromRotationMatrix(_bm.makeBasis(_bx, _by, _bz));
  return true;
}
function aimB(name, dir, sec, restSec, s) {
  const b = rig[name], r = rest[name];
  if (!b || !r || !dir || dir.lengthSq() < 1e-8) return;
  if (!sec) return aim(name, dir, s);
  b.parent.getWorldQuaternion(_p); _p.invert();
  _d.copy(dir).applyQuaternion(_p); _n.copy(sec).applyQuaternion(_p);
  if (!basis(r, restSec, _qa) || !basis(_d, _n, _qb)) return aim(name, dir, s);
  _q.copy(_qb).multiply(_qa.invert());
  b.quaternion.slerp(_q, adj(s));
  b.updateMatrixWorld(true);
}
function curl(name, ang, s) {
  const b = rig[name], r = rest[name]; if (!b || !r) return;
  _ax.crossVectors(r, DOWN);
  if (_ax.lengthSq() < 1e-6) return;
  _q.setFromAxisAngle(_ax.normalize(), ang);
  b.quaternion.slerp(_q, adj(s));
}
const FWD = new THREE.Vector3(0, 0, 1);
const _F = new THREE.Vector3(), _H = new THREE.Vector3(), _D = new THREE.Vector3(), _S = new THREE.Vector3(), _E2 = new THREE.Vector3(), _st = new THREE.Vector3(), _pl = new THREE.Vector3(), _t1 = new THREE.Vector3();
// a point on the front of the avatar's face at eye level, following the head as it turns
const _hq = new THREE.Quaternion();
function faceCenter(out) {
  if (rig.leftEye && rig.rightEye) { rig.leftEye.getWorldPosition(out); rig.rightEye.getWorldPosition(_t1); out.add(_t1).multiplyScalar(0.5); }
  else if (rig.head) { rig.head.getWorldPosition(out); out.y += faceW * 0.5; }
  if (rig.head) { rig.head.getWorldQuaternion(_hq); out.addScaledVector(_t1.set(0, 0, flip).applyQuaternion(_hq), faceW * 0.55); }
}
// two-bone arm: put the wrist on the target, elbow pointing down and out
const _hint = new THREE.Vector3(), _tS = new THREE.Vector3();
function reach(s, target, handDir, palm, k, elbowHint) {
  const up = rig[s + 'UpperArm'], lo = rig[s + 'LowerArm'], hd = rig[s + 'Hand'];
  if (!up || !lo || !hd) return;
  if (elbowHint) _hint.copy(elbowHint);
  const L1 = lo.position.length(), L2 = hd.position.length();
  up.getWorldPosition(_S);
  _st.subVectors(target, _S);
  const d = clamp(_st.length(), Math.abs(L1 - L2) + 0.02, (L1 + L2) * 0.995);
  _st.normalize();
  const a = (L1 * L1 - L2 * L2 + d * d) / (2 * d), hgt = Math.sqrt(Math.max(0, L1 * L1 - a * a));
  const sd = s === 'left' ? 1 : -1;
  _t1.set(0, 1, 0).applyQuaternion(body.quaternion);
  const hi = clamp(_t1.dot(_tS.subVectors(target, _S)) / (L1 * 0.8), 0, 1);
  // the natural elbow: out to the side and a little back, rising with the hand
  _tS.set(sd * (0.5 + 0.7 * hi), -1 + 0.85 * hi, -0.3).applyQuaternion(body.quaternion);
  _tS.addScaledVector(_st, -_tS.dot(_st)).normalize();
  if (elbowHint) {
    // Only the part of the tracked elbow direction that is sideways to the shoulder-hand line
    // says where the elbow goes. With the hand raised beside the head and the elbow hanging
    // down, almost nothing is left, and noise would swing the elbow across the chest:
    // blend in the natural elbow as the tracked one gets weak.
    _pl.copy(_hint).normalize();
    const along = _pl.dot(_st);
    _pl.addScaledVector(_st, -along);
    // only a folded arm (elbow pointing away from the hand); a straight arm keeps its tracked bend
    if (along < 0) _pl.addScaledVector(_tS, clamp((0.7 - _pl.length()) / 0.7, 0, 1) * 1.2);
  } else _pl.copy(_tS);
  _pl.addScaledVector(_st, -_pl.dot(_st));
  if (_pl.lengthSq() < 1e-6) _pl.set(sd, -1, -0.3).applyQuaternion(body.quaternion).addScaledVector(_st, -_pl.dot(_st));
  _pl.normalize();
  _E2.copy(_S).addScaledVector(_st, a).addScaledVector(_pl, hgt);
  // the elbow or the upper arm inside her chest (chin on your hand, arms crossed): swing the
  // elbow out to the side around the shoulder-hand line until the arm is clear of the body
  const hits = () => inChest(_E2) || inChest(_em.copy(_S).lerp(_E2, 0.6));
  // (at the desk; in full body a hanging arm close beside her is normal)
  if (scn !== 'full' && hits()) {
    _pl0.copy(_pl);
    for (const w of [0.3, 0.55, 0.8, 1]) {
      _pl.copy(_pl0).lerp(_tS, w).normalize();
      _E2.copy(_S).addScaledVector(_st, a).addScaledVector(_pl, hgt);
      if (!hits()) break;
    }
  }
  const upDir = _E2.clone().sub(_S), loDir = _S.clone().addScaledVector(_st, d).sub(_E2);
  aimB(s + 'UpperArm', upDir, loDir, FWD, k);
  const normal = palm?.lengthSq() > 1e-8 ? palm : null;
  aimB(s + 'LowerArm', loDir, normal, DOWN, k);
  aimB(s + 'Hand', wristDirection(loDir, handDir), normal, DOWN, k);
}
// a rotation given in her body frame, applied to a bone (older VRM files face the other way)
const _bq = new THREE.Quaternion(), _qi = new THREE.Quaternion();
function rotQ(name, q, amount, k) {
  const b = rig[name]; if (!b) return;
  _bq.copy(_qi.identity()).slerp(q, amount);
  if (flip < 0) { _bq.x = -_bq.x; _bq.z = -_bq.z; }
  b.quaternion.slerp(_bq, adj(k));
}
const REST_STAND = {
  left: { up: new THREE.Vector3(0.18, -1, 0.02), low: new THREE.Vector3(0.08, -1, 0.1), hand: new THREE.Vector3(0.04, -1, 0.12) },
  right: { up: new THREE.Vector3(-0.18, -1, 0.02), low: new THREE.Vector3(-0.08, -1, 0.1), hand: new THREE.Vector3(-0.04, -1, 0.12) }
};
const REST_LEG = {
  left: { thigh: new THREE.Vector3(0.05, -1, 0), shin: new THREE.Vector3(0.03, -1, -0.02) },
  right: { thigh: new THREE.Vector3(-0.05, -1, 0), shin: new THREE.Vector3(-0.03, -1, -0.02) }
};
const BACK = new THREE.Vector3(0, 0, -1);

function driveLegs(now, whole) {
  const height = full.zoom * view.zoom / 0.68;
  const width = height * (view.sourceAspect || 4 / 3);
  let footError = 0, contacts = 0;
  for (const s of SIDES) {
    const leg = limbs[s], foot = rig[s + 'Foot'], knee = rig[s + 'LowerLeg'], hip = rig[s + 'UpperLeg'];
    const tracked = whole && opt.body && leg.legVis && now - leg.legT < 260;
    const planted = tracked && leg.support?.locked && foot && knee && hip;
    let pose = leg;
    if (planted) {
      const targetX = (opt.mirror ? -1 : 1) * (leg.support.x - 0.5) * width;
      const hipX = hip.getWorldPosition(_t1).x;
      pose = alignStance(leg, targetX - hipX, knee.position.length(), foot.position.length());
    }
    const restLeg = REST_LEG[s], k = tracked ? 0.42 : 0.1;
    aimB(s + 'UpperLeg', tracked ? pose.thigh : l2w(restLeg.thigh), tracked ? pose.bend : l2w(BACK), BACK, k);
    aim(s + 'LowerLeg', tracked ? pose.shin : l2w(restLeg.shin), k);
    if (planted) {
      // Keep the shoe level in world space as the parent shin bends.
      const direction = _t1.set(0, 0, flip).applyQuaternion(body.quaternion);
      _q.setFromAxisAngle(_ax.set(0, 1, 0), Math.atan2(direction.x, direction.z));
      foot.parent.getWorldQuaternion(_p);
      foot.quaternion.slerp(_p.invert().multiply(_q), adj(0.35));
      footError += (0.5 - leg.support.y) * height - foot.getWorldPosition(_t1).y;
      contacts++;
    } else rot(s + 'Foot', 0, 0, 0, 0.2);
  }
  // A lifted or hidden ankle never pulls the whole avatar off the floor.
  if (contacts) full.footOff = clamp(full.footOff + footError / contacts * adj(0.15), -0.16, 0.16);
  else full.footOff *= Math.pow(0.95, fsc);
}

// camera axes (screen right, screen up, toward the viewer) and the avatar's body frame
const CR = new THREE.Vector3(1, 0, 0), CU = new THREE.Vector3(0, 1, 0), CT = new THREE.Vector3(0, 0, 1);
const s2w = (v, o = new THREE.Vector3()) => o.set(0, 0, 0).addScaledVector(CR, v.x).addScaledVector(CU, v.y).addScaledVector(CT, v.z);
const l2w = v => v.clone().applyQuaternion(body.quaternion);
const REST_ARM = {
  left: { up: new THREE.Vector3(0.22, -1, 0.02), low: new THREE.Vector3(0.05, -0.55, 0.9), hand: new THREE.Vector3(0.02, -0.4, 1) },
  right: { up: new THREE.Vector3(-0.22, -1, 0.02), low: new THREE.Vector3(-0.05, -0.55, 0.9), hand: new THREE.Vector3(-0.02, -0.4, 1) }
};

// Distribute a single rotation between head and neck in the same order
// used to read it. VRMs with no neck bone still get the full movement.
function turnHead(pitch, yaw, roll, speed) {
  _fe.set(clamp(pitch, -0.9, 0.9), clamp(yaw, -1.2, 1.2), clamp(roll, -0.7, 0.7), 'YXZ');
  _rq.setFromEuler(_fe);
  const neck = rig.neck ? 0.36 : 0;
  rotQ('neck', _rq, neck, speed);
  rotQ('head', _rq, 1 - neck, speed);
}

// ---------- apply everything to the avatar each frame ----------
function drive(t) {
  for (const n in T) { const d = T[n] - P[n]; P[n] += d * adj(clamp(0.35 + Math.abs(d) * 2, 0.35, 0.8)); }
  const now = performance.now(), whole = scn === 'full';
  if (whole) {
    // your whole body: turn and place her like you are in the camera picture
    // A close-up often loses hips before the face. Hold the last placement
    // through that gap instead of zooming out to a distant standing avatar.
    if (now - full.t > 1500 && (lastFaceT == null || now - lastFaceT > 500)) idleFull();
    full.q.slerp(full.qT, adj(0.3)); full.cq.slerp(full.cqT, adj(0.3)); full.pos.lerp(full.posT, adj(0.3));
    if (Math.abs(full.zoomT - full.zoom) > 0.002) { full.zoom += (full.zoomT - full.zoom) * adj(0.12); cam(); }
    body.quaternion.copy(full.q); body.position.copy(full.pos); body.position.y += full.footOff;
    // hips stay with your hips and legs; the spine bends the rest of the way to your chest
    _rq.copy(full.q).invert().multiply(full.cq);
    rot('hips', 0, 0, 0, 0.2);
    rotQ('spine', _rq, 0.5, 0.5); rotQ('chest', _rq, 0.5, 0.5);
    rot('upperChest', Math.sin(t * 1.7) * 0.008, 0, 0, 0.4);
    if (full.headQ && now - full.headT < 500) {
      neckRotation(full.headQ, full.cq, opt.mirror, fullInverseRest, _rq);
      _fe.setFromQuaternion(_rq, 'YXZ');
      turnHead(_fe.x, _fe.y, _fe.z, 0.5);
    } else if (full.poseHead && now - full.t < 250 && mode !== 'demo') {
      // Pose landmarks give a rough turn, so use less range and more damping.
      neckRotation(full.poseHead, full.cq, opt.mirror, fullInverseRest, _rq);
      _fe.setFromQuaternion(_rq, 'YXZ');
      turnHead(clamp(_fe.x, -0.6, 0.6), clamp(_fe.y, -0.85, 0.85), clamp(_fe.z, -0.5, 0.5), 0.18);
    } else if (mode === 'demo') turnHead(P.pitch, P.yaw, P.roll, 0.3);
    else turnHead(0, 0, 0, 0.18);
  } else {
    body.quaternion.identity();
    const breath = Math.sin(t * 1.7) * 0.018;
    rot('hips', 0, P.bodyYaw * 0.3, 0, 0.4);
    rot('spine', 0.02, P.bodyYaw * 0.3 + P.yaw * 0.08, -P.lean * 0.12 + P.bodyRoll * 0.3, 0.4);
    rot('chest', breath, P.bodyYaw * 0.3 + P.yaw * 0.08, P.bodyRoll * 0.25, 0.4);
    rot('upperChest', breath * 0.5, 0, 0, 0.4);
    // Desk face angles are camera-relative. Subtract the turn already
    // applied to the torso so turning in a chair is not counted twice.
    const yaw = rawHead ? P.yaw * 0.84 - P.bodyYaw * 0.9 : P.yaw;
    const roll = rawHead ? P.roll + P.lean * 0.12 - P.bodyRoll * 0.55 : P.roll;
    turnHead(P.pitch, yaw, roll, 0.6);
  }
  body.updateMatrixWorld(true);
  const cm = (view.flat ? oc : pc).matrixWorld;
  CR.setFromMatrixColumn(cm, 0).normalize(); CU.setFromMatrixColumn(cm, 1).normalize(); CT.setFromMatrixColumn(cm, 2).normalize();
  FWD.set(0, 0, flip); BACK.set(0, 0, -flip);
  vrm.scene.updateMatrixWorld(true);
  faceCenter(_F);
  SIDES.forEach(s => {
    const h = hands[s], lb = limbs[s];
    const waving = mode === 'demo' && s === 'left' && now < waveUntil;
    const poseArm = joinedArms && now - joinedArms[s].t < 300 ? joinedArms[s] : arms[s];
    const arm = opt.body && poseArm && now - poseArm.t < 300 ? poseArm : null;
    const live = waving || (opt.body && h.c && now - h.t < handFresh() && h.hits >= 2);
    const armBody = whole && opt.body && lb.armVis && now - lb.t < 300;
    // Either tracker can lose a hand, particularly when the palms touch.
    // Keep using the other tracker for position even without finger details.
    // At the desk your hands are often below the picture, and the body tracker
    // then guesses wrists that float up by the shoulders. Use it only to bridge
    // a short gap in a hand the hand tracker really saw, never to raise an arm alone.
    const seenHand = h.c && now - h.t < Math.max(700, handFresh() * 2);
    const fallback = whole || (arm?.reliable && seenHand) ? arm : null;
    const target = arm?.joined ? arm : live && h.ox != null ? h : fallback;
    const nearFace = target?.ox != null && Math.hypot(target.ox, target.oy) < 1.5;
    // A hand at the bottom of the picture, well below your face, is resting on the desk or
    // laptop: the camera cannot see how high it is, so she keeps her arm down on the desk.
    const imgY = target === h ? h.img?.y : target?.wrist?.y;
    const atDesk = !whole && !waving && !target?.joined && target?.oy != null && target.oy < -1 && imgY > 0.9;
    const usePalm = target?.ox != null && !atDesk && (!whole || waving || !armBody || nearFace || target.joined);
    rot(s + 'Shoulder', 0, 0, (s === 'left' ? 1 : -1) * (usePalm && !whole ? clamp((target.oy + 0.6) * 0.12, 0, 0.2) : 0), 0.3);
    if (usePalm) {
      const near = clamp(1 - Math.hypot(target.ox, target.oy) / 1.6, 0, 1);
      // measured: these put her palm where yours is next to your face in the camera picture
      const oy = target.oy * (target.oy > 0 ? 1.06 : 0.9), ox = target.ox * (target.oy > 0 ? 1.15 : 1);
      const depth = 0.35 + 0.6 * near + clamp((target.sc - 0.9) * 0.8, 0, 0.6);
      _H.copy(_F).add(s2w({ x: ox * faceW, y: oy * faceW, z: faceW * depth }, _t1));
      const palmLen = rig[s + 'MiddleProximal'] ? rig[s + 'MiddleProximal'].position.length() * 0.75 : faceW * 0.4;
      const hd = s2w(target.dir).normalize(), pm = target.palm ? s2w(target.palm) : null;
      _H.addScaledVector(hd, -palmLen);
      if (!whole) {
        // keep the palm centre about a third of a face inside the screen edge, so the hand stays visible
        const hw = Math.max(0, view.zoom * view.a / 2 - faceW * 0.3), hh = view.zoom / 2 - faceW * 0.6;
        _H.x = clamp(_H.x, -hw, hw); _H.y = Math.min(_H.y, view.y + hh);
      }
      pushOut(_H);
      reach(s, _H, hd, pm, 0.5, armBody ? lb.up : arm?.hint);
    } else if (armBody) {
      const ua = rig[s + 'UpperArm'], la = rig[s + 'LowerArm'], ha = rig[s + 'Hand'];
      if (ua && la && ha) {
        body.updateMatrixWorld(true);
        ua.getWorldPosition(_S);
        _H.copy(_S).addScaledVector(_D.copy(lb.up).normalize(), la.position.length())
          .addScaledVector(_D.copy(lb.low).normalize(), ha.position.length());
        pushOut(_H);
        reach(s, _H, live ? h.dir : lb.hand, live ? h.palm : null, 0.5, lb.up);
      }
    } else {
      const R = whole ? REST_STAND[s] : REST_ARM[s], cv = v => whole ? l2w(v) : v, k = 0.1;
      aim(s + 'UpperArm', cv(R.up), k); aim(s + 'LowerArm', cv(R.low), k); aim(s + 'Hand', cv(R.hand), k);
    }
    // holding the anime phone: a grip around its edge (the camera cannot see fingers behind a phone)
    const gripping = opt.phone && mode !== 'demo' && phoneHold.on(s);
    FINGERS.forEach(f => SEG(f).forEach((g, i) => {
      const c = gripping ? GRIP[f][i] : arm?.joined ? 0.05 : live && h.c ? h.c[f][i] : (f === 'Thumb' ? 0.2 : 0.25 + i * 0.1);
      curl(s + f + g, clamp(c, 0, 1.7) * (f === 'Thumb' ? 0.6 : 1), live ? 0.45 : 0.08);
    }));
  });
  driveLegs(now, whole);

  // expressions
  const em = vrm.expressionManager;
  if (em) {
    for (const n in E) {
      ES[n] = (ES[n] ?? 0) + ((E[n] || 0) - (ES[n] ?? 0)) * adj(/blink/i.test(n) ? 0.8 : 0.6);
      em.setValue(n, clamp(ES[n], 0, 1));
    }
  }
  if (vrm.lookAt) { vrm.lookAt.yaw = P.gx * 22; vrm.lookAt.pitch = P.gy * 14; }
}

// ---------- demo mode: follow the pointer, blink, talk ----------
let nextBlink = 0, blinkAt = -9, talkUntil = 0;
cv.addEventListener('pointermove', e => {
  if (mode !== 'demo') return;
  const r = cv.getBoundingClientRect();
  const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.4;
  T.yaw = x * 1.0; T.pitch = y * 0.7; T.roll = -x * 0.15; T.lean = x * 0.5; T.gx = x * 1.6; T.gy = y * 1.4;
});
cv.addEventListener('pointerdown', () => { if (mode === 'demo') talkUntil = performance.now() + 1800; });
function demo(t) {
  const now = performance.now();
  if (now > nextBlink) { blinkAt = now; nextBlink = now + 2500 + Math.random() * 3000; }
  const b = (now - blinkAt) / 170, bv = b < 1 ? Math.sin(b * Math.PI) : 0;
  const talk = now < talkUntil ? Math.abs(Math.sin(now / 90)) * (0.5 + 0.3 * Math.sin(now / 260)) : 0;
  setPreset({ blinkLeft: bv, blinkRight: bv, aa: talk, oh: talk * 0.3 * (Math.sin(now / 170) > 0.5 ? 1 : 0), relaxed: now < talkUntil ? 0.3 : 0.1 });
  T.bodyRoll = Math.sin(t * 0.6) * 0.02;
  // wave test: raise the hand on the right of the screen and wave it
  if (now < waveUntil) {
    const w = Math.sin(now / 140);
    const o = [0.05, 0.05, 0.05];
    hands.left = { t: now, hits: 9, ox: 1.7 + 0.25 * w, oy: 0.5, sc: 0.8, c: { Thumb: [0.2, 0.1, 0.1], Index: o, Middle: o, Ring: o, Little: o }, dir: new THREE.Vector3(0.35 * w, 1, 0.05), palm: new THREE.Vector3(0, 0, 1) };
    setPreset({ blinkLeft: bv, blinkRight: bv, happy: 0.6 });
  }
}
function setPreset(o) {
  for (const n of PRESETS) if (hasPreset.has(n)) E[n] = o[n] || 0;
}

// ---------- One Euro filter: calm when you are still, quick when you move (Casiez et al., 2012) ----------
class OneEuro {
  constructor(minCut, beta, dCut = 1.0) { this.mc = minCut; this.b = beta; this.dc = dCut; this.x = null; this.dx = 0; this.t = 0; }
  static a(cut, dt) { const r = 2 * Math.PI * cut * dt; return r / (r + 1); }
  f(x, t) {
    if (this.x === null || t - this.t > 0.5 || t <= this.t) { this.x = x; this.dx = 0; this.t = t; return x; }
    const dt = t - this.t; this.t = t;
    this.dx += OneEuro.a(this.dc, dt) * ((x - this.x) / dt - this.dx);
    this.x += OneEuro.a(this.mc + this.b * Math.abs(this.dx), dt) * (x - this.x);
    return this.x;
  }
}
const filters = new Map();
// smooth a list of points (one filter per coordinate); `key` names the stream
function smoothPts(key, pts, minCut, beta, dims = ['x', 'y', 'z']) {
  const t = performance.now() / 1000;
  let fs = filters.get(key);
  if (!fs || fs.length !== pts.length) { fs = pts.map(() => dims.map(() => new OneEuro(minCut, beta))); filters.set(key, fs); }
  return pts.map((p, i) => { const o = { ...p }; dims.forEach((d, k) => { o[d] = fs[i][k].f(p[d], t); }); return o; });
}
function smoothVal(key, v, minCut, beta) {
  let f = filters.get(key); if (!f) { f = new OneEuro(minCut, beta); filters.set(key, f); }
  return f.f(v, performance.now() / 1000);
}
const headFilter = createHeadFilter();

// ---------- MediaPipe tracking ----------
let faceL = null, poseL = null, handL = null, lastT = -1, n = 0;
let base = null, calib = 0, rawHead = null, pose2D = null, poseBase = null, poseCalib = 0;
let mpLib = null, mpFs = null, poseFullL = null, poseFullLoading = false;
// phone finder: Google's object detector, allowed to report only phones; loads in the background
let objL = null, objLoading = false, objLastT = 0;
let phoneStatus = 'off';
function setPhoneStatus(s) { if (s !== phoneStatus) { phoneStatus = s; on.phoneStatus?.(s); } }
async function ensureObj() {
  if (disposed || !opt.phone || !mpLib || objL || objLoading) return;
  objLoading = true;
  setPhoneStatus('loading');
  try {
    // it looks at a zoomed-in square around each hand (IMAGE mode), not the whole picture:
    // the whole picture shrunk to 320 x 320 leaves a hand-held phone only a few pixels big.
    // A phone is often taken for a remote control, so both count.
    objL = await makeTask(mpLib.ObjectDetector, 'object_detector/efficientdet_lite0/int8/1/efficientdet_lite0.tflite',
      { runningMode: 'IMAGE', scoreThreshold: 0.2, maxResults: 4, categoryAllowlist: ['cell phone', 'remote'] });
    setPhoneStatus(objL ? 'ready' : 'off');
  } catch (e) {
    setPhoneStatus('failed: ' + (e?.message || e));
  } finally { objLoading = false; }
}
// a square around each hand, enlarged into this canvas for the phone finder
const cropCv = typeof document !== 'undefined' ? document.createElement('canvas') : null;
if (cropCv) cropCv.width = cropCv.height = 320;
function findPhones(now) {
  const vw = vid.videoWidth, vh = vid.videoHeight;
  if (!objL || !cropCv || !vw || !vh) return;
  const g = cropCv.getContext('2d', { willReadFrequently: false });
  const found = [];
  let best = 0;
  for (const s of SIDES) {
    const h = hands[s];
    if (!h.c || now - h.t > 1000 || !h.img) continue;
    // centre and size in pixels: about six palm lengths, so a phone held at the fingertips fits
    const cx = h.img.x / (vw / vh) * vw, cy = h.img.y * vh;
    const side = clamp(h.img.s * vh * 6, 180, Math.min(vw, vh));
    const x0 = clamp(cx - side / 2, 0, vw - side), y0 = clamp(cy - side / 2, 0, vh - side);
    g.drawImage(vid, x0, y0, side, side, 0, 0, 320, 320);
    let r;
    try { r = objL.detect(cropCv); } catch (e) { continue; }
    for (const d of r.detections || []) {
      const c = d.categories?.[0], bb = d.boundingBox;
      if (!c || !bb) continue;
      best = Math.max(best, c.score);
      const k = side / 320;
      found.push({ score: c.score, box: { x: (x0 + bb.originX * k) / vh, y: (y0 + bb.originY * k) / vh, w: bb.width * k / vh, h: bb.height * k / vh } });
    }
  }
  if (phoneStatus.startsWith('ready') || phoneStatus.startsWith('seen')) setPhoneStatus(best ? `seen ${Math.round(best * 100)}%` : 'ready');
  phoneHold.update(matchPhones(found, { left: hands.left.img, right: hands.right.img }, now), now);
}
let trackerLoad = null;
const makeTask = async (Cls, path, extra) => {
  const o = d => ({ baseOptions: { modelAssetPath: MODELS + path, delegate: d }, runningMode: 'VIDEO', ...extra });
  let task;
  try { task = await Cls.createFromOptions(mpFs, o('GPU')); }
  catch (e) {
    if (disposed) return null;
    task = await Cls.createFromOptions(mpFs, o('CPU'));
  }
  if (!disposed) return task;
  task.close();
  return null;
};
// Keep the lite tracker available while the more accurate full-body model loads.
async function ensureFullPose() {
  if (disposed || !poseL || poseFullL || poseFullLoading) return;
  poseFullLoading = true;
  try { poseFullL = await makeTask(mpLib.PoseLandmarker, 'pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task', { numPoses: 1 }); }
  catch (e) { /* the lite model keeps working */ }
  finally { poseFullLoading = false; }
}
async function loadTrackers() {
  if (!mpLib) {
    try { mpLib = await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ MP + '/vision_bundle.mjs'); }
    catch (e) { mpLib = await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ MP + '/vision_bundle.js'); }
  }
  if (!mpFs) mpFs = await mpLib.FilesetResolver.forVisionTasks(MP + '/wasm');
  if (disposed) return;
  faceL ??= await makeTask(mpLib.FaceLandmarker, 'face_landmarker/face_landmarker/float16/1/face_landmarker.task',
    { numFaces: 1, outputFaceBlendshapes: true, outputFacialTransformationMatrixes: true });
  // Optional trackers fail independently and are retried on the next start.
  if (disposed) return;
  poseL ??= await makeTask(mpLib.PoseLandmarker, 'pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task',
    { numPoses: 1 }).catch(() => null);
  if (disposed) return;
  handL ??= await makeTask(mpLib.HandLandmarker, 'hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task',
    { numHands: 2 }).catch(() => null);
}

// the face tracker wants an upright face: when you lie sideways in the picture, turn the picture first
const fcv = document.createElement('canvas'), fcx = fcv.getContext('2d');
let faceRot = 0;
let faceDims = { w: 4, h: 3 };
function faceInput() {
  faceDims = { w: vid.videoWidth || 4, h: vid.videoHeight || 3 };
  if (!faceRot) return vid;
  const w = vid.videoWidth, h = vid.videoHeight, sw = faceRot % 180 ? h : w, sh = faceRot % 180 ? w : h;
  if (fcv.width !== sw || fcv.height !== sh) { fcv.width = sw; fcv.height = sh; }
  fcx.setTransform(1, 0, 0, 1, sw / 2, sh / 2); fcx.rotate(faceRot * Math.PI / 180); fcx.drawImage(vid, -w / 2, -h / 2);
  faceDims = { w: sw, h: sh };
  return fcv;
}
// A single bad frame should not disable the other trackers. Do not let a
// persistently broken detector keep the camera on under a false "tracking" status.
const detectorErrors = new WeakMap();
function detect(task, image, ts) {
  try {
    const result = task.detectForVideo(image, ts);
    detectorErrors.delete(task);
    return result;
  } catch (error) {
    const consecutive = (detectorErrors.get(task) || 0) + 1;
    detectorErrors.set(task, consecutive);
    if (consecutive < 5) return {};
    if (task === faceL) faceL = null;
    if (task === poseL) poseL = null;
    if (task === poseFullL) poseFullL = null;
    if (task === handL) handL = null;
    task.close();
    throw error;
  }
}

// Running every tracker on every camera frame can take longer than one screen frame on
// slower computers and phones, which makes the avatar lag. The time each pass takes is
// measured; when it is slow, the trackers take turns on alternate frames instead.
let trackMs = 12, heavy = false;
function track() {
  if (!faceL || vid.readyState < 2 || vid.currentTime === lastT) return;
  lastT = vid.currentTime;
  const ts = performance.now();
  const odd = n % 2 === 1;
  try {
    if (scn === 'full') {
      const pl = poseFullL || poseL;
      if (pl) onPoseBody(detect(pl, vid, ts));
      if (!heavy || !odd) onFace(detect(faceL, faceInput(), ts));
      if (opt.body && handL && (!heavy || odd)) onHands(detect(handL, vid, ts));
    } else {
      // the face runs on every frame: a blink lasts only about 0.15 s
      onFace(detect(faceL, faceInput(), ts));
      // Associate fingers with current pose wrists, including on the frame
      // where the two hands touch or cross.
      if (poseL && (opt.body || autoOn) && n % (heavy ? 3 : 2) === 0) onPose(detect(poseL, vid, ts));
      if (opt.body && handL && (!heavy || odd)) onHands(detect(handL, vid, ts));
    }
  } catch (error) {
    stopTracking();
    say('Tracking stopped. Restart to reload the tracker. ' + (error?.message || error));
    return;
  }
  const handInView = SIDES.some(s => hands[s].c && ts - hands[s].t < 1000);
  if (opt.phone && objL && handInView && ts - objLastT > 400) {
    objLastT = ts;
    try { findPhones(ts); } catch (e) { /* skip */ }
  }
  // average pass time; switch with a gap so it does not flip back and forth
  trackMs += (performance.now() - ts - trackMs) * 0.1;
  if (!heavy && trackMs > 22) heavy = true;
  else if (heavy && trackMs < 9) heavy = false;
  n++;
}


const _fe = new THREE.Euler();
let fullInverseRest = null;
const ramp = (v, lo, hi) => clamp((v - lo) / (hi - lo), 0, 1);
const _rq = new THREE.Quaternion();
let baseQ = null, bsNeutral = null, bsCalibN = 0, gazeNeutral = null;
// your resting face: some faces rest half-blinking or with the mouth a little open, so expressions are measured from it
function resetFaceCalib() { bsNeutral = null; bsCalibN = 0; gazeNeutral = null; eyeOpen.Left = eyeOpen.Right = 0; }
function neutralFace() {
  headFilter.reset();
  lastFaceT = rawHead = faceRef = null;
  full.headQ = full.headFwd = null;
  full.headT = 0;
  T.yaw = T.pitch = T.roll = T.lean = T.gx = T.gy = 0;
  for (const key in E) E[key] = 0;
}
// how closed each eye is, from the eyelid gap compared with your own open-eye gap
// (MediaPipe face points: your left eye 386 upper, 374 lower, 362 and 263 corners)
const EYE = { Left: [386, 374, 362, 263], Right: [159, 145, 133, 33] };
const eyeOpen = { Left: 0, Right: 0 };
function eyeClosure(f) {
  const big = faceDims.w > 4, out = {};
  const w = big ? faceDims.w : vid.videoWidth || 640, h = big ? faceDims.h : vid.videoHeight || 480;
  const d = (a, c) => Math.hypot((f[a].x - f[c].x) * w, (f[a].y - f[c].y) * h, (f[a].z - f[c].z) * w);
  for (const side of ['Left', 'Right']) {
    const [up, lo, i, o] = EYE[side], width = d(i, o);
    if (width < 14) continue;          // face too small in the picture to see eyelids
    const ratio = d(up, lo) / width;
    if (!(ratio > 0.01) && !eyeOpen[side]) continue;
    let open = eyeOpen[side];
    // the open-eye gap: jumps up quickly, sinks slowly, and ignores blinks
    if (!open || ratio > open) open = open ? open + (ratio - open) * 0.3 : ratio;
    else if (ratio > open * 0.75) open += (ratio - open) * 0.01;
    eyeOpen[side] = open;
    if (open > 0.05) out[side] = ramp(1 - ratio / open, 0.35, 0.7);
  }
  return out;
}
// ---------- one-person lock ----------
const person = createPersonLock();
const aspectNow = () => (vid.videoWidth || 4) / (vid.videoHeight || 3);
function lockFace(r) {
  const faces = r?.faceLandmarks || [];
  if (faces.length < 1) return r;
  let i;
  if (faceRot) {
    // the face picture is turned (lying down): its points are not in camera space, so take the biggest face
    const sizes = faces.map(f => faceSpot(f, 1)?.s || 0);
    i = sizes.indexOf(Math.max(...sizes));
  } else i = person.face(faces, aspectNow(), performance.now());
  return i < 0 ? keepOnly(r, []) : keepOnly(r, [i]);
}
let myBody = null;   // the locked person's latest body points, for checking whose hands are whose
function lockPose(r) {
  const poses = r?.landmarks || [];
  if (poses.length < 1) return r;
  const i = person.pose(poses, aspectNow(), performance.now());
  if (i >= 0) myBody = { p: poses[i], t: performance.now() };
  return keepOnly(r, i < 0 ? [] : [i]);
}
function lockHands(r) {
  const hs = r?.landmarks || [];
  if (hs.length < 1) return r;
  // Drop weak detections first (often your face or a shadow read as a hand):
  // otherwise the lock, which prefers hands near your face, would pick them over your real ones.
  let good = hs.map((h, i) => i).filter(i => hs[i].length === 21 && (r.handedness?.[i]?.[0]?.score ?? 1) >= 0.5);
  // With your body in view, each hand must belong to one of your arms: near that arm's wrist
  // when the body tracker sees it, otherwise within reach of that arm's shoulder.
  // A classmate's raised hand at the edge of the picture fails both.
  const a = aspectNow(), now = performance.now();
  // someone behind you: their hands look far too small next to your face
  const me = person.locked;
  if (me) good = good.filter(i => handSizeOk(hs[i], a, me.s));
  if (myBody && now - myBody.t < 1000) {
    good = good.filter(i => handIsMine(hs[i][0], myBody.p, a, now - myBody.t, person.locked?.s ?? 0));
  }
  return keepOnly(r, person.hands(good.map(i => hs[i]), a, now).map(k => good[k]));
}
function onFace(r) {
  r = lockFace(r);
  const points = r.faceLandmarks?.[0];
  // Ignore a cropped or phantom head reconstructed above the picture.
  const inside = i => points[i]?.x >= 0 && points[i].x <= 1 && points[i].y >= 0 && points[i].y <= 1;
  if (!points || points.length < 455 || !inside(1) || (!inside(33) && !inside(263))) return;
  const now = performance.now(), matrix = r.facialTransformationMatrixes?.[0]?.data;
  const q = headFilter.update(matrix, faceRot, now);
  if (matrix && !q) return;
  lastFaceT = now;
  const M = opt.mirror ? -1 : 1;
  const fl = smoothPts('face' + faceRot, points, 2.0, 6, ['x', 'y']);
  if (q) {
    rawHead = { nx: (fl[33].x + fl[263].x) / 2, q, t: now };
    if (scn === 'full') {
      full.headQ = q;
      full.headFwd = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
      full.headT = now;
      T.pitch = T.yaw = T.roll = T.lean = 0;
    } else {
      if (!base || !baseQ) { base = { nx: rawHead.nx }; baseQ = q.clone(); }
      if (calib < 20) { base.nx = base.nx * 0.85 + rawHead.nx * 0.15; baseQ.slerp(q, 0.15); calib++; }
      _rq.copy(baseQ).invert().multiply(q);
      _fe.setFromQuaternion(_rq, 'YXZ');
      T.pitch = clamp(_fe.x, -0.8, 0.8);
      T.yaw = clamp(M * _fe.y, -1.1, 1.1);
      T.roll = clamp(M * _fe.z, -0.6, 0.6);
      T.lean = clamp(M * (rawHead.nx - base.nx) * 2.5, -1, 1);
    }
  } else if (rawHead && now - rawHead.t > 500) {
    rawHead = null;
    T.pitch = T.yaw = T.roll = T.lean = 0;
  }

  if (!faceRot) {
    const f = fl, vw = vid.videoWidth || 4, vh = vid.videoHeight || 3;
    const fw = Math.hypot((f[234].x - f[454].x) * vw, (f[234].y - f[454].y) * vh,
      ((f[234].z ?? 0) - (f[454].z ?? 0)) * vw);
    if (fw > vw * 0.015) faceRef = { x: (f[33].x + f[263].x) / 2 * vw, y: (f[33].y + f[263].y) / 2 * vh, fw, t: now };
  }
  const raw = {};
  (r.faceBlendshapes?.[0]?.categories || []).forEach(c => raw[c.categoryName] = smoothVal('bs' + c.categoryName, c.score, 3.0, 3.0));
  if (bsCalibN < 25) {
    bsNeutral = bsNeutral || {};
    for (const k in raw) bsNeutral[k] = bsCalibN ? bsNeutral[k] * 0.85 + raw[k] * 0.15 : raw[k];
    bsCalibN++;
  }
  // each score measured from your resting face: 0 = resting, 1 = fully
  const b = {};
  for (const k in raw) { const n0 = Math.min(bsNeutral?.[k] ?? 0, 0.5); b[k] = clamp((raw[k] - n0) / (1 - n0), 0, 1); }
  // looking down lowers the eyelids a little; that is not a blink. Kept small, because with
  // a laptop camera you always look down a bit and real blinks were being cancelled.
  b.eyeBlinkLeft = clamp((b.eyeBlinkLeft || 0) - 0.15 * (b.eyeLookDownLeft || 0), 0, 1);
  b.eyeBlinkRight = clamp((b.eyeBlinkRight || 0) - 0.15 * (b.eyeLookDownRight || 0), 0, 1);
  // Google's blink score often stops at 0.4-0.6 for a real blink, so the eyelid gap from
  // the face points is measured too, against your own open eyes; the stronger signal wins.
  const lid = eyeClosure(r.faceLandmarks[0]);
  // mirror: the user's left side drives the avatar's right side
  const src = name => opt.mirror ? name.replace(/Left|Right/, m => m === 'Left' ? 'Right' : 'Left') : name;
  const g = name => b[src(name)] || 0;
  const shut = side => Math.max(ramp(g('eyeBlink' + side), 0.1, 0.45), lid[src(side)] ?? 0);
  // for dozing, only a real eyelid closure counts: looking down at a book or phone lowers the
  // lids and lifts Google's blink score a lot, so its score must be very high here
  const shutHard = side => Math.max(ramp(g('eyeBlink' + side), 0.5, 0.9), lid[src(side)] ?? 0);
  activity.face({ closed: Math.min(shutHard('Left'), shutHard('Right')), smile: (g('mouthSmileLeft') + g('mouthSmileRight')) / 2 }, now);
  if (arkit.length >= 20) {
    for (const [std, actual] of arkit) E[actual] = std.startsWith('eyeBlink') ? shut(std.slice(8)) : g(std);
  } else {
    const smile = (g('mouthSmileLeft') + g('mouthSmileRight')) / 2;
    const aa = ramp(g('jawOpen'), 0.05, 0.55);
    const happy = ramp(smile, 0.45, 0.9);
    setPreset({
      blinkLeft: shut('Left') * (1 - happy),
      blinkRight: shut('Right') * (1 - happy),
      aa: aa * (1 - g('mouthFunnel')),
      oh: ramp(g('mouthFunnel'), 0.1, 0.5),
      ou: ramp(g('mouthPucker'), 0.2, 0.7),
      ee: ramp((g('mouthStretchLeft') + g('mouthStretchRight')) / 2 + smile * 0.3, 0.15, 0.6) * (1 - aa * 0.6),
      ih: ramp(g('mouthRollLower'), 0.2, 0.6) * 0.5,
      happy: happy * 0.8,
      relaxed: ramp(smile, 0.15, 0.45) * (1 - happy) * 0.5,
      surprised: ramp(g('browInnerUp') + (g('eyeWideLeft') + g('eyeWideRight')) / 2, 0.55, 1.2),
      angry: ramp((g('browDownLeft') + g('browDownRight')) / 2, 0.3, 0.7),
      sad: ramp((g('mouthFrownLeft') + g('mouthFrownRight')) / 2 + g('browInnerUp') * 0.3, 0.3, 0.7)
    });
  }
  // eye gaze, in screen terms (+x = screen right, +y = down): from the expression scores...
  const gxs = (raw.eyeLookInLeft || 0) - (raw.eyeLookOutLeft || 0) + (raw.eyeLookOutRight || 0) - (raw.eyeLookInRight || 0);
  const gys = (raw.eyeLookDownLeft || 0) + (raw.eyeLookDownRight || 0) - (raw.eyeLookUpLeft || 0) - (raw.eyeLookUpRight || 0);
  let gx = -M * gxs * 0.9, gy = gys * 0.8;
  // ...and, more precisely, from where each iris sits between the eye corners
  if (fl.length >= 478) {
    const P = i => ({ x: fl[i].x * faceDims.w, y: fl[i].y * faceDims.h });
    const a = P(33), z = P(263), ul = Math.hypot(z.x - a.x, z.y - a.y) || 1, u = { x: (z.x - a.x) / ul, y: (z.y - a.y) / ul }, v = { x: -u.y, y: u.x };
    const eye = (o, i, c) => {
      const p = P(o), q = P(i), m = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }, hw = Math.hypot(p.x - q.x, p.y - q.y) / 2 || 1, ir = P(c);
      const dx = ir.x - m.x, dy = ir.y - m.y;
      return [(dx * u.x + dy * u.y) / hw, (dx * v.x + dy * v.y) / hw];
    };
    const er = eye(33, 133, 468), el = eye(263, 362, 473);
    const ix = (er[0] + el[0]) / 2, iy = (er[1] + el[1]) / 2;
    if (!gazeNeutral) gazeNeutral = { x: ix, y: iy };
    else if (bsCalibN < 25) { gazeNeutral.x = gazeNeutral.x * 0.85 + ix * 0.15; gazeNeutral.y = gazeNeutral.y * 0.85 + iy * 0.15; }
    // +ix is toward your left; mirrored, your left is the left of the screen
    gx = 0.65 * clamp(M * (ix - gazeNeutral.x) / 0.28, -1, 1) + 0.35 * gx;
    gy = 0.5 * clamp((iy - gazeNeutral.y) / 0.16, -1, 1) + 0.5 * gy;
  }
  T.gx = clamp(gx, -1, 1);
  T.gy = clamp(gy, -1, 1);
}

// pose landmark indexes for the user's own left and right side
const U = { L: { sh: 11, el: 13, wr: 15, ix: 19, pk: 17 }, R: { sh: 12, el: 14, wr: 16, ix: 20, pk: 18 } };
function onPose(r) {
  r = lockPose(r);
  if (r?.landmarks?.[0]) activity.body(r.landmarks[0], aspectNow(), performance.now());
  if (!r.worldLandmarks?.length) { pose2D = null; autoSee(null); return; }
  const W = smoothPts('poseW', r.worldLandmarks[0], 1.0, 1.5), N = smoothPts('poseN', r.landmarks[0], 1.5, 4, ['x', 'y']).map((p, i) => ({ ...p, visibility: r.landmarks[0][i].visibility }));
  pose2D = N;
  autoSee(r.landmarks[0], r.worldLandmarks[0]);
  if (scn === 'full') return;
  const mx = opt.mirror ? -1 : 1;
  const vw = vid.videoWidth || 4, vh = vid.videoHeight || 3;
  const V = i => new THREE.Vector3(mx * W[i].x, -W[i].y, -W[i].z);
  const map = opt.mirror ? { left: U.R, right: U.L } : { left: U.L, right: U.R };
  const now = performance.now();
  arms = poseArms(N, map, handReference(N, faceRef, vw, vh, now), vw, vh, opt.mirror, now);
  // shoulder line, relative to how you sat at recenter
  const L = map.left.sh, Rr = map.right.sh;
  if (!(N[L].visibility > 0.5 && N[Rr].visibility > 0.5)) return;
  lastShoulders = now;
  const sx = mx * (N[L].x - N[Rr].x) * vw, sy = -(N[L].y - N[Rr].y) * vh;
  const d = V(L).sub(V(Rr));
  const sh = { roll: Math.atan2(sy, Math.abs(sx)) * Math.sign(sx || 1), yaw: Math.atan2(-d.z, Math.abs(d.x)) };
  if (!poseBase || poseCalib < 20) { poseBase = poseBase ? { roll: poseBase.roll * 0.85 + sh.roll * 0.15, yaw: poseBase.yaw * 0.85 + sh.yaw * 0.15 } : sh; poseCalib++; }
  T.bodyRoll = clamp(sh.roll - poseBase.roll, -0.2, 0.2);
  T.bodyYaw = clamp(sh.yaw - poseBase.yaw, -0.35, 0.35);
}

// full body: your pose measured in your own body frame, so it works standing, sitting, bending or lying
const BIDS = { L: { sh: 11, el: 13, wr: 15, hp: 23, kn: 25, an: 27, ix: 19, pk: 17 }, R: { sh: 12, el: 14, wr: 16, hp: 24, kn: 26, an: 28, ix: 20, pk: 18 } };
const _bm2 = new THREE.Matrix4();
function onPoseBody(r) {
  r = lockPose(r);
  if (r?.landmarks?.[0]) activity.body(r.landmarks[0], aspectNow(), performance.now());
  const now = performance.now();
  if (!r.worldLandmarks?.length) { faceRot = 0; pose2D = null; autoSee(null); return; }
  const W = smoothPts('poseW', r.worldLandmarks[0], 1.0, 1.5), N = smoothPts('poseN', r.landmarks[0], 1.5, 4, ['x', 'y']).map((p, i) => ({ ...p, visibility: r.landmarks[0][i].visibility }));
  const V = i => new THREE.Vector3(W[i].x, -W[i].y, -W[i].z);
  const vis = (...ids) => Math.min(...ids.map(i => N[i].visibility ?? 0));
  autoSee(r.landmarks[0], r.worldLandmarks[0]);
  if (scn !== 'full') return;
  const vw = vid.videoWidth || 4, vh = vid.videoHeight || 3, mx = opt.mirror ? -1 : 1;
  pose2D = N;
  if (vis(11, 12) < 0.5) return;
  const hipsSeen = vis(23, 24) > 0.6;
  faceRot = faceInputRotation(faceRot, N, vw, vh);
  if (!hipsSeen) return;
  // skip pictures where the phone is too close or the body is half outside: they give wild poses
  const P2 = i => ({ x: N[i].x * vw, y: N[i].y * vh });
  const ms = { x: (P2(11).x + P2(12).x) / 2, y: (P2(11).y + P2(12).y) / 2 }, mh = { x: (P2(23).x + P2(24).x) / 2, y: (P2(23).y + P2(24).y) / 2 };
  const torsoPx = Math.max(Math.hypot(ms.x - mh.x, ms.y - mh.y), Math.hypot(P2(11).x - P2(12).x, P2(11).y - P2(12).y) * 1.3);
  const inside = [11, 12, 23, 24].every(i => N[i].x > -0.02 && N[i].x < 1.02 && N[i].y > -0.02 && N[i].y < 1.02);
  if (!inside || torsoPx / vh > 0.72 || torsoPx / vh < 0.05) return;
  const mid = (a, b) => V(a).add(V(b)).multiplyScalar(0.5);
  const frames = (L, R) => {
    const up = mid(L.sh, R.sh).sub(mid(L.hp, R.hp)).normalize();
    const sl = V(L.sh).sub(V(R.sh)); sl.addScaledVector(up, -sl.dot(up)).normalize();
    const hl = V(L.hp).sub(V(R.hp)).normalize();
    // Bending forward or reaching sideways rotates the chest much more than
    // the pelvis. Keep the pelvis upright unless the body is lying sideways.
    const vertical = new THREE.Vector3(0, 1, 0).projectOnPlane(hl).normalize();
    const support = clamp((0.85 - Math.abs(up.x)) * 3, 0, 1) * clamp((up.y + 0.2) * 3, 0, 1);
    const pu = up.clone().projectOnPlane(hl).normalize().lerp(vertical, 0.75 * support).normalize();
    return { up, sl, cf: new THREE.Vector3().crossVectors(sl, up), hl, pu, pf: new THREE.Vector3().crossVectors(hl, pu) };
  };
  let L = BIDS.L, R = BIDS.R, f = frames(L, R);
  // which way you face: your face (or your nose in front of your shoulders) says you face the camera;
  // if the body seems turned away from where your face looks, its left and right were mixed up
  const faceDir = now - full.headT < 600 && full.headFwd ? full.headFwd
    : (V(0).z > (V(11).z + V(12).z) / 2 + 0.03 && vis(0) > 0.6 ? new THREE.Vector3(0, 0, 1) : null);
  if (faceDir && f.cf.dot(faceDir) < -0.15) { [L, R] = [R, L]; f = frames(L, R); }
  if (f.cf.lengthSq() < 0.9 || f.pf.lengthSq() < 0.9) return;
  // her frames on screen: mirrored, her left is your right
  const S = v => new THREE.Vector3(mx * v.x, v.y, v.z);
  const basisQ = (lx, uy, fz, out) => out.setFromRotationMatrix(_bm2.makeBasis(S(opt.mirror ? lx.clone().negate() : lx), S(uy), S(fz)));
  basisQ(f.hl, f.pu, f.pf, full.qT);
  basisQ(f.sl, f.up, f.cf, full.cqT);
  full.poseHead = poseHead(N, W);
  // size and place: your torso in the picture sets the zoom, your hips set where she stands
  // The projected torso shortens during a bow. Do not shrink the avatar
  // simply because the person's shoulders move in front of their hips.
  // Leave room for the avatar's longer thighs when the user's knees are
  // just inside the lower edge. A constant minimum avoids zooming on kicks.
  const thighLength = rig.leftLowerLeg?.position.length() || 0.4;
  const measuredZoom = clamp(torsoLen / (torsoPx / vh), 3 * thighLength, 6);
  const bending = Math.abs(f.up.z) > 0.48 && now - full.t < 500;
  full.zoomT = bending ? Math.min(full.zoomT, measuredZoom) : measuredZoom;
  const Z = full.zoomT * view.zoom / 0.68;
  full.posT.set(clamp(mx * (mh.x - vw / 2) / vh * Z, -Z * (vw / vh) * 0.46, Z * (vw / vh) * 0.46), clamp(-(mh.y - vh / 2) / vh * Z, -Z * 0.45, Z * 0.45), 0);
  const fresh = now - full.t < 1500;
  full.t = now;
  // a limb from a to b: its angle on screen comes straight from the picture (what a flat camera shows),
  // its length from the 3D estimate, and only part of the depth guess, which is the least reliable
  // metres per pixel at your body, from the least foreshortened of your torso and shoulder line
  // your scale and bone lengths are constants of your body: average them slowly so limbs never grow or shrink
  const mppNow = Math.min(mid(L.sh, R.sh).distanceTo(mid(L.hp, R.hp)) / Math.max(1, Math.hypot(ms.x - mh.x, ms.y - mh.y)),
    V(L.sh).distanceTo(V(R.sh)) / Math.max(1, Math.hypot(P2(11).x - P2(12).x, P2(11).y - P2(12).y)));
  full.mpp = full.mpp && fresh ? full.mpp * 0.93 + mppNow * 0.07 : mppNow;
  const mpp = full.mpp;
  const boneLen = (a, b, l) => { const k = a + '-' + b, o = full.bones[k]; return full.bones[k] = o && fresh ? o * 0.93 + l * 0.07 : l; };
  const seg = (a, b) => {
    const w = V(b).sub(V(a)), len = boneLen(a, b, w.length() || 0.2);
    const ix = (N[b].x - N[a].x) * vw, iy = -(N[b].y - N[a].y) * vh, il = Math.hypot(ix, iy);
    if (il < 2) return w;
    // on screen: at exactly the angle you are in the picture, and as long as you look when the limb clearly
    // points toward or away from the camera; a limb that looks nearly full length is taken as flat to the camera,
    // and an unsure depth guess fades to flat instead of flipping forward and back
    let planar = Math.min(il * mpp, len);
    if (planar > 0.85 * len) planar = len;
    const z = Math.sqrt(Math.max(0, len * len - planar * planar)) * clamp(w.z / (0.3 * len), -1, 1);
    return new THREE.Vector3(ix / il * planar, iy / il * planar, z);
  };
  // limbs as directions on screen (mirrored); her left arm follows your right arm when mirrored
  const map = opt.mirror ? { left: R, right: L } : { left: L, right: R };
  arms = poseArms(N, map, handReference(N, faceRef, vw, vh, now), vw, vh, opt.mirror, now);
  for (const s of SIDES) {
    const u = map[s], prev = limbs[s], cont = now - prev.t < 700;
    const sm = (o, nw) => o && cont ? o.lerp(nw, 0.8) : nw;
    limbs[s] = {
      t: now,
      armVis: vis(u.el, u.wr) > (prev.armVis ? 0.35 : 0.55),
      ...trackLeg(N, u, (a, b) => S(seg(a, b)), full.qT, torsoPx / vh, vw / vh, now, prev),
      up: sm(prev.up, S(seg(u.sh, u.el))), low: sm(prev.low, S(seg(u.el, u.wr))),
      hand: sm(prev.hand, S(V(u.ix).add(V(u.pk)).multiplyScalar(0.5).sub(V(u.wr)))),
    };
  }
}

const angle = (a, b, c) => { const u = new THREE.Vector3(b.x - a.x, b.y - a.y, b.z - a.z), v = new THREE.Vector3(c.x - b.x, c.y - b.y, c.z - b.z); return u.angleTo(v); };
const CHAIN = { Thumb: [1, 2, 3, 4], Index: [5, 6, 7, 8], Middle: [9, 10, 11, 12], Ring: [13, 14, 15, 16], Little: [17, 18, 19, 20] };
// wrist direction, palm facing and finger bends of one hand, in screen terms (mirrored)
function handPose(lm, w, side) {
  const vw = vid.videoWidth || 4, vh = vid.videoHeight || 3, mx = opt.mirror ? -1 : 1;
  lm = smoothPts('hn' + side, lm, 2.0, 5, ['x', 'y']); w = smoothPts('hw' + side, w, 2.0, 12);
  const H = j => new THREE.Vector3(mx * w[j].x, -w[j].y, -w[j].z);
  const wr = H(0), d3 = H(9).sub(wr);
  const ix = mx * (lm[9].x - lm[0].x) * vw, iy = -(lm[9].y - lm[0].y) * vh, il = Math.hypot(ix, iy) || 1;
  const len = d3.length() || 0.08, hz = clamp(d3.z, -0.6 * len, 0.6 * len), hp = Math.sqrt(Math.max(0, len * len - hz * hz));
  const dir = new THREE.Vector3(ix / il * hp, iy / il * hp, hz);
  const across = new THREE.Vector3().crossVectors(H(5).sub(wr), H(17).sub(wr));
  const palm = (side === 'left' ? across.negate() : across).normalize();
  const c = {};
  for (const fg of FINGERS) {
    const ch = CHAIN[fg], p = [w[0], ...ch.map(j => w[j])];
    c[fg] = [angle(p[0], p[1], p[2]) * (fg === 'Thumb' ? 0.5 : 1), angle(p[1], p[2], p[3]), angle(p[2], p[3], p[4])];
  }
  return { dir, palm, c };
}
// palm centre and size in the picture, measured in picture heights (for matching a phone)
function palmImg(lm) {
  const a = (vid.videoWidth || 4) / (vid.videoHeight || 3);
  return { x: (lm[0].x + lm[5].x + lm[9].x + lm[17].x) / 4 * a, y: (lm[0].y + lm[5].y + lm[9].y + lm[17].y) / 4,
    s: Math.hypot((lm[9].x - lm[0].x) * a, lm[9].y - lm[0].y), t: performance.now() };
}
// How often the hand tracker really runs on this computer. A busy laptop may manage only
// 4-6 times a second; a fixed 0.2 s window then never sees a hand as fresh and the arms stay down.
let handGap = 60, handLastT = 0;
const handFresh = () => Math.min(600, Math.max(210, handGap * 2.6));
function onHands(r) {
  r = lockHands(r);
  { const t0 = performance.now(); if (handLastT && t0 - handLastT < 1500) handGap += (t0 - handLastT - handGap) * 0.2; handLastT = t0; }
  const now = performance.now(), vw = vid.videoWidth || 4, vh = vid.videoHeight || 3;
  const ref = handReference(pose2D, faceRef, vw, vh, now);
  const found = [];
  (r.landmarks || []).forEach((lm, i) => {
    const hd = r.handedness?.[i]?.[0];
    if (lm.length !== 21 || (hd && hd.score < 0.5)) return;
    found.push({ lm, w: r.worldLandmarks?.[i] || lm, label: hd?.categoryName, score: hd?.score ?? 0 });
  });
  const assigned = assignHands(found, arms, hands, opt.mirror, vw / vh, now);
  joinedArms = reconcilePalms(arms, Object.values(assigned), ref, vw, vh, opt.mirror, now, joinedArms);
  for (const side of SIDES) {
    if (!assigned[side]) continue;
    const { lm, w } = assigned[side];
    const prev = hands[side], cont = prev.c && now - prev.t < handFresh() + 40;
    const img = palmImg(lm);
    const hand = hands[side] = {
      ...handPose(lm, w, side), t: now, hits: cont ? prev.hits + 1 : 1, img, wrist: lm[0]
    };
    if (ref) {
      const ease = (a, b) => cont && a != null ? a + (b - a) * 0.78 : b;
      hand.ox = ease(prev.ox, (opt.mirror ? -1 : 1) * (img.x * vh - ref.x) / ref.fw);
      hand.oy = ease(prev.oy, (ref.y - img.y * vh) / ref.fw);
      hand.sc = ease(prev.sc, img.s * vh / ref.fw);
    }
  }
  // hands below your chin moving back and forth: wiping (for the cleaning activity)
  if (faceRef) {
    const fresh = s => hands[s].c && now - hands[s].t < handFresh() && hands[s].img;
    activity.hands({ left: fresh('left') ? hands.left.img : null, right: fresh('right') ? hands.right.img : null },
      { x: faceRef.x / vh, y: faceRef.y / vh, s: faceRef.fw / vh }, now);
  }
}

// ---------- sources: camera or a video file ----------
function resetTracking() {
  mode = 'demo';
  trackingWarning = '';
  autoFraming.reset();
  phoneHold.reset();
  person.reset();
  myBody = null;
  lastT = -1; n = 0; waveUntil = 0;
  filters.clear(); fullInverseRest = null;
  base = baseQ = poseBase = pose2D = null;
  arms = {};
  joinedArms = null;
  lastShoulders = 0;
  calib = poseCalib = faceRot = 0;
  resetFaceCalib();
  neutralFace();
  T.bodyRoll = T.bodyYaw = 0;
  full.t = full.footOff = full.mpp = 0;
  full.poseHead = null;
  full.bones = {};
  full.cqT.identity();
  for (const s of SIDES) {
    hands[s] = { t: 0, c: null };
    limbs[s] = { t: 0 };
  }
  if (scn === 'full') idleFull();
  syncVideoSize();
}

const capture = createCapture(vid, {
  reset: resetTracking,
  starting(kind) {
    clearPause();
    on.starting?.(kind);
    say(kind === 'cam' ? 'Starting camera…' : 'Opening video…');
  },
  load() {
    loading('Loading motion trackers.');
    // A replacement source may arrive while the same models are still loading.
    return trackerLoad ??= loadTrackers().finally(() => { trackerLoad = null; });
  },
  started(kind) {
    mode = kind;
    syncVideoSize();
    loading('');
    const missing = [];
    if (!poseL) missing.push('body');
    if (!handL) missing.push('hand');
    if (missing.length) trackingWarning = 'Missing ' + missing.join(' and ') + ' tracking. Stop and restart to retry. ';
    if (scn === 'full' || autoOn) ensureFullPose();
    ensureObj();
    say(kind === 'video' ? 'Tracking the person in your video.'
      : scn === 'full' ? 'Tracking you now. Stand back so you show from head to feet, with the room lit.'
      : 'Tracking you now. Sit back so your shoulders show, look at the screen, and press Recenter if the head pose looks off.');
    on.tracking?.(kind);
  },
  stopped(message) {
    loading('');
    on.tracking?.(null);
    if (!pausing) say(message);
  }
});
const { startCamera, useVideoFile } = capture;
function stopTracking() { clearPause(); capture.stopTracking(); }

// ---------- privacy pause ----------
// Pausing turns the camera itself off (its light goes out). She sits still with a
// "Be right back" sign. Resuming always needs a tap; it never happens by itself.
let pausedFrom = null, pausing = false;
function clearPause() {
  if (!pausedFrom) return;
  pausedFrom = null;
  on.paused?.(false);
}
function pause(reason = 'button') {
  if (pausedFrom || (mode !== 'cam' && mode !== 'video')) return false;
  const from = mode;
  if (from === 'cam') { pausing = true; capture.stopTracking(); pausing = false; }
  else vid.pause();
  pausedFrom = from;
  mode = 'paused';
  neutralFace();
  for (const s of SIDES) { hands[s] = { t: 0, c: null }; limbs[s] = { t: 0 }; }
  phoneHold.reset();
  say(reason === 'hidden'
    ? 'Camera paused because you left the app. Tap Resume camera when you are back.'
    : 'Camera paused: your camera is off and others see "Be right back". Tap Resume camera to continue.');
  on.paused?.(true, reason);
  return true;
}
async function resume() {
  if (!pausedFrom) return;
  const from = pausedFrom;
  if (from === 'cam') { await startCamera(); return; }   // starting() clears the pause
  pausedFrom = null;
  mode = 'video';
  lastT = -1;
  on.paused?.(false);
  say('Tracking the person in your video.');
  try { await vid.play(); } catch (e) { /* the next tap retries */ }
}
// leaving the tab or app pauses at once, so nothing is tracked while you are away
const onHidden = () => { if (document.hidden) pause('hidden'); };
const onPageHide = () => pause('hidden');
document.addEventListener('visibilitychange', onHidden);
window.addEventListener('pagehide', onPageHide);
async function loadAvatarFile(file) {
  const url = URL.createObjectURL(file);
  try { await loadVRM(url, file.name); }
  finally { URL.revokeObjectURL(url); }
}
const onDragOver = e => e.preventDefault();
const onDrop = e => {
  e.preventDefault();
  const f = [...(e.dataTransfer?.files || [])].find(f => /\.vrm$/i.test(f.name));
  if (f) loadAvatarFile(f);
};
stage.addEventListener('dragover', onDragOver);

stage.addEventListener('drop', onDrop);
function waveTest() {
  if (mode !== 'demo') { say('Wave test works before the camera starts. With the camera on, just raise your hand.'); return; }
  waveUntil = performance.now() + 3500;
}
function recenter() {
  const visible = rawHead && performance.now() - rawHead.t < 500;
  if (scn === 'full') {
    fullInverseRest = visible ? localHead(rawHead.q, full.cq, opt.mirror, new THREE.Quaternion()).invert() : null;
  } else {
    base = visible ? { nx: rawHead.nx } : null;
    baseQ = visible ? rawHead.q.clone() : null;
    calib = visible ? 20 : 0;
  }
  poseBase = null; poseCalib = 0; resetFaceCalib();
  say(visible ? 'Recentered. Hold a relaxed face for a second while it learns your resting face.'
    : 'Bring your face into view, then press Recenter.');
}

// ---------- loop ----------
const clock = new THREE.Clock();
function loop() {
  if (disposed) return;
  rafId = requestAnimationFrame(loop);
  const rawDt = clock.getDelta(), dt = Math.min(rawDt, 0.1), t = clock.elapsedTime;
  // smoothing follows real time, even when a slow phone draws only a few frames a second
  fsc = clamp(rawDt * 60, 0.25, 15);
  if (vrm) {
    if (mode === 'demo') demo(t);
    else if (mode === 'paused') { /* calm and still: no tracking at all */ }
    else {
      track();
      // Brief detection gaps are normal. Longer gaps should ease back to neutral.
      if (lastFaceT != null && performance.now() - lastFaceT > 500) neutralFace();
      if (performance.now() - lastShoulders > 500) T.bodyYaw = T.bodyRoll = 0;
    }
    drive(t);
    vrm.update(dt);
    placePhones();
    updateActivity(t);
  }
  renderer.render(scene, view.flat ? oc : pc);
}
// ---------- phone in hand ----------
const phoneHold = createPhoneHold();
const phones = { left: makePhoneMesh(THREE, RoundedBoxGeometry), right: makePhoneMesh(THREE, RoundedBoxGeometry) };
scene.add(phones.left, phones.right);
// ---------- what you are doing (dozing, smiling, exercise, bed, cleaning) ----------
const activity = createActivity();
const props = createProps(THREE, RoundedBoxGeometry, scene);
props.setLook(curChar === 'b' ? 'boy' : 'girl');
let actKey = '', actState = null;
const _fc = new THREE.Vector3();
function updateActivity(t) {
  const now = performance.now();
  if (mode !== 'cam' && mode !== 'video') {
    if (actKey) { activity.reset(); actKey = ''; actState = null; on.activity?.({ labels: [], key: '' }); }
    props.hideAll();
    return;
  }
  activity.phone(opt.phone && (phoneHold.on('left') || phoneHold.on('right')));
  activity.setFull(scn === 'full');
  const st = actState = activity.state(now);
  if (st.dozing && lastFaceT == null) {
    // head down on the desk: eyes shut, head bowed
    for (const [std, actual] of arkit) if (std.startsWith('eyeBlink')) E[actual] = 1;
    if (hasPreset.has('blinkLeft')) E.blinkLeft = 1;
    if (hasPreset.has('blinkRight')) E.blinkRight = 1;
    if (hasPreset.has('blink')) E.blink = 1;
    T.pitch = 0.5;
  }
  if (rig.head) faceCenter(_fc);
  props.update(st, rig, { t, full: scn === 'full', CR, CU, face: rig.head ? _fc : null, faceW });
  if (st.key !== actKey) { actKey = st.key; on.activity?.(st); }
}
function onObjects(r) {
  const vw = vid.videoWidth || 4, vh = vid.videoHeight || 3;
  const found = (r.detections || []).filter(d => d.categories?.[0]?.categoryName === 'cell phone' && d.boundingBox)
    .map(d => ({ score: d.categories[0].score,
      box: { x: d.boundingBox.originX / vh, y: d.boundingBox.originY / vh, w: d.boundingBox.width / vh, h: d.boundingBox.height / vh } }));
  const now = performance.now();
  phoneHold.update(matchPhones(found, { left: hands.left.img, right: hands.right.img }, now), now);
}
const _pc = new THREE.Vector3(), _pa = new THREE.Vector3(), _pb = new THREE.Vector3(), _pn = new THREE.Vector3(), _pf = new THREE.Vector3(), _px = new THREE.Vector3();
const _pm = new THREE.Matrix4();
function placePhones() {
  phoneHold.tick(performance.now());
  for (const s of SIDES) {
    const ph = phones[s], hd = rig[s + 'Hand'], mid = rig[s + 'MiddleProximal'], ix = rig[s + 'IndexProximal'], lt = rig[s + 'LittleProximal'];
    const show = opt.phone && mode !== 'demo' && phoneHold.on(s) && hd && mid && ix && lt;
    ph.visible = !!show;
    if (!show) continue;
    hd.getWorldPosition(_pc); mid.getWorldPosition(_pf); ix.getWorldPosition(_pa); lt.getWorldPosition(_pb);
    // along the fingers, across the palm, and out of the palm (where the screen faces)
    const palmLen = _pf.distanceTo(_pc);
    const along = _pf.clone().sub(_pc).normalize();
    _px.copy(_pa).sub(_pb).normalize();
    _pn.crossVectors(_px, along).normalize();
    if (s === 'left') _pn.negate();
    // a gripped phone lies across the palm: its long side runs from the index to the little
    // finger, and the fingers wrap around its far edge
    _px.crossVectors(along, _pn).normalize();          // across the palm
    _pm.makeBasis(_t1.crossVectors(_px, _pn).normalize(), _px, _pn);
    ph.quaternion.setFromRotationMatrix(_pm);
    const { W, D } = ph.userData.size;
    // its near edge in the middle of the palm, its far edge under the curled fingers
    ph.position.copy(_pc).addScaledVector(along, palmLen * 0.55 + W / 2).addScaledVector(_pn, D / 2 + 0.016);
  }
}
// ---------- automatic framing ----------
let autoOn = opts.mode === 'auto' || opts.mode == null;
const autoFraming = createAutoFraming();
function autoSee(points, world) {
  if (!autoOn || mode === 'demo') return;
  const now = performance.now();
  const closeFace = faceRef && now - faceRef.t < 250 && vid.videoHeight ? faceRef.fw / vid.videoHeight : 0;
  const next = autoFraming.observe(points, world, scn, now, closeFace);
  if (!next) return;
  // Commit synchronously. A later manual selection always has the last word.
  setScene(next, true);
  say(next === 'full' ? 'Switched to full body.' : 'Switched to upper body.');
}

function setScene(s, quiet) {
  if (s === scn) return;
  scn = s;
  if (s !== 'full') faceRot = 0;
  // Desk hand positions are relative to the face, full-body hands use pose wrists.
  for (const side of SIDES) hands[side] = { t: 0, c: null };
  arms = {};
  joinedArms = null;
  pose2D = faceRef = null;
  limbs.left.armVis = limbs.right.armVis = limbs.left.legVis = limbs.right.legVis = false;
  full.t = 0; full.footOff = 0;
  full.poseHead = null;
  phoneHold.reset();
  if (s === 'full') ensureFullPose();
  placeBody(); cam();
  on.scene?.(s === 'full' ? 'full' : 'upper');
  if (!quiet) say(s === 'full'
    ? 'Full body: prop the phone 2 to 3 metres away so you show from head to feet. Stand, sit, bend, lie down or exercise, and she copies you.'
    : 'Upper body: sit close with your face and shoulders in view.');
}
// ---------- outfit colours: VRoid avatars name their clothes Tops, Bottoms and Shoes ----------
const OUTFIT = { top: /tops?[_ ]|_tops/i, bottom: /bottoms?[_ ]|_bottoms/i };
function outfitMats(part) {
  const out = [];
  vrm?.scene.traverse(o => { if (!o.isMesh) return; (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { if (m && OUTFIT[part].test(m.name || '') && !/outline/i.test(m.name || '')) out.push(m); }); });
  return [...new Set(out)];
}
function paintOutfit(part, hex) {
  for (const m of outfitMats(part)) {
    if (!m.userData.orig) m.userData.orig = { c: m.color?.clone(), s: m.shadeColorFactor?.clone() };
    if (!hex) { if (m.userData.orig.c) m.color.copy(m.userData.orig.c); if (m.userData.orig.s && m.shadeColorFactor) m.shadeColorFactor.copy(m.userData.orig.s); continue; }
    const c = new THREE.Color(hex);
    m.color?.copy(c);
    m.shadeColorFactor?.copy(c).multiplyScalar(0.72);
  }
}
function setOutfit(part, hex) { outfit[part] = hex || null; paintOutfit(part, hex || null); }
function pickChar(c) {
  if (!CHARS[c]) c = 'g';
  curChar = c;
  props.setLook(c === 'b' ? 'boy' : 'girl');
  loadVRM(CHARS[c].url, CHARS[c].label);
}
function dispose() {
  disposed = true;
  cancelAnimationFrame(rafId);
  ro.disconnect();
  stage.removeEventListener('dragover', onDragOver);
  stage.removeEventListener('drop', onDrop);
  capture.dispose();
  document.removeEventListener('visibilitychange', onHidden);
  window.removeEventListener('pagehide', onPageHide);
  vid.removeEventListener('resize', syncVideoSize);
  stage.style.removeProperty('--capture-aspect');
  if (vrm) { body.remove(vrm.scene); VRMUtils.deepDispose(vrm.scene); vrm = null; }
  for (const L of [faceL, poseL, handL, poseFullL, objL]) { try { L?.close(); } catch (e) { } }
  renderer.dispose();
}

if (opts.mode === 'full') { scn = 'full'; }
frame();
loop();
pickChar(opts.character === 'boy' ? 'b' : 'g');

const api = {
  startCamera, useVideoFile, stopTracking, loadAvatarFile, waveTest, recenter, dispose,
  setCharacter: c => pickChar(c === 'boy' ? 'b' : 'g'),
  setMode: m => {
    autoOn = m === 'auto'; autoFraming.reset();
    if (autoOn) { if (mpLib) ensureFullPose(); return; }
    setScene(m === 'full' ? 'full' : 'desk');
  },
  get scene() { return scn === 'full' ? 'full' : 'upper'; },
  setMirror: v => { opt.mirror = !!v; },
  setTrackBody: v => { opt.body = !!v; },
  setFlatCamera: v => { view.flat = !!v; },
  setZoom: z => { view.zoom = +z; cam(); },
  setOutfit,
  /** Show an anime phone in her hand when you hold a phone (default on). */
  setPhone: v => { opt.phone = !!v; if (opt.phone) ensureObj(); else { phoneHold.reset(); setPhoneStatus('off'); } },
  /** 'off', 'loading', 'ready', 'seen 63%' (best phone score near your hands), or 'failed: …' */
  get phoneStatus() { return phoneStatus; },
  /** Privacy pause: turns the camera off; others see her still with "Be right back". */
  pause: () => pause('button'),
  /** Turns the camera back on after a pause. */
  resume,
  get paused() { return !!pausedFrom; },
  /**
   * An anime selfie: only the 3D avatar drawing on a soft background, never the camera picture.
   * Square, `size` pixels, as a WebP (or PNG) Blob.
   */
  snapshot(size = 480, colors = ['#ffe3ec', '#ffc2d6']) {
    renderer.render(scene, view.flat ? oc : pc);   // draw now, so the picture is current
    const out = document.createElement('canvas');
    out.width = out.height = size;
    const g = out.getContext('2d');
    const bg = g.createLinearGradient(0, 0, 0, size);
    bg.addColorStop(0, colors[0]); bg.addColorStop(1, colors[1]);
    g.fillStyle = bg; g.fillRect(0, 0, size, size);
    // the top-centre square of the stage holds her head and shoulders
    const w = cv.width, h = cv.height, s = Math.min(w, h);
    g.drawImage(cv, (w - s) / 2, scn === 'full' ? 0 : Math.max(0, (h - s) * 0.15), s, s, 0, 0, size, size);
    return new Promise(res => out.toBlob(b => b ? res(b) : out.toBlob(res, 'image/png'), 'image/webp', 0.85));
  },
  get tracking() { return mode === 'demo' || mode === 'paused' ? null : mode; }
};
if (opts.debug) {
  const _w = new THREE.Vector3(), _wq = new THREE.Quaternion();
  const W = n => { const b = rig[n]; if (!b) return null; b.getWorldPosition(_w); return _w.clone(); };
  const jitter = (o, s) => JSON.parse(JSON.stringify(o), (k, v) => typeof v === 'number' && (k === 'x' || k === 'y' || k === 'z') ? v + (Math.random() * 2 - 1) * s : v);
  api.debug = { setMode: m => mode = m, mode: () => mode, person, pauseFor: r => pause(r), hidden: () => onHidden(), ready: () => !!vrm, setScene: (s, q) => { autoOn = false; setScene(s, q); }, autoSee, setAuto: v => { autoOn = !!v; autoFraming.reset(); }, pickChar, scn: () => scn,
    pose: res => onPoseBody(res), deskPose: res => onPose(res), feed: (res, fr) => { faceRef = { ...fr, t: performance.now() }; onHands(res); },
    fakePhoneFinder: fn => { objL = { detect: c => fn(c), close() {} }; setPhoneStatus('ready'); }, phoneStatus: () => phoneStatus, findPhones: () => findPhones(performance.now()),
    activity: () => actState, actFace: (info) => activity.face(info, performance.now()), props: () => props.objects,
    objects: res => onObjects(res), phone: s => ({ on: phoneHold.on(s), visible: phones[s].visible, pos: phones[s].visible ? phones[s].getWorldPosition(new THREE.Vector3()).toArray() : null, screen: new THREE.Vector3(0, 0, 1).applyQuaternion(phones[s].quaternion).toArray() }),
    face: res => onFace(res), E: () => ({ ...E }), T: () => ({ ...T }), arkit: () => arkit.length, hands, limbs,
    setE: o => { for (const k in E) E[k] = 0; for (const [std, a] of arkit) if (std in o) E[a] = o[std]; for (const k in o) if (PRESETS.includes(k) && hasPreset.has(k)) E[k] = o[k]; },
    noisyPose: (res, sN, sW) => { const r = JSON.parse(JSON.stringify(res)); r.landmarks = [jitter(res.landmarks[0], sN)]; r.worldLandmarks = [jitter(res.worldLandmarks[0], sW)]; r.landmarks[0].forEach((p, i) => p.visibility = res.landmarks[0][i].visibility); onPoseBody(r); },
    pos: n => { const p = W(n); return p && p.toArray(); },
    headQ: () => { const c = new THREE.Quaternion(); (rig.upperChest || rig.chest).getWorldQuaternion(c); rig.head.getWorldQuaternion(_wq); return c.invert().multiply(_wq).toArray(); },
    screen: n => { const p = W(n); if (!p) return null; p.project(view.flat ? oc : pc); return [p.x, p.y]; },
    // her face centre and palm centre on screen, in her face widths (for the hand accuracy tests)
    handScreen: s => {
      const cam = view.flat ? oc : pc, f = new THREE.Vector3(), r = new THREE.Vector3(), h = W(s + 'Hand'), m = W(s + 'MiddleProximal');
      if (!h || !m) return null;
      faceCenter(f); r.copy(f).addScaledVector(CR, faceW);
      const F = f.clone().project(cam), Rr = r.project(cam), P = h.lerp(m, 0.6).project(cam);
      const asp = (cv.clientWidth || 1) / (cv.clientHeight || 1), u = (Rr.x - F.x) * asp;
      return [(P.x - F.x) * asp / u, (P.y - F.y) / u];
    },
    faceRefNow: () => faceRef, handState: s => ({ ox: hands[s].ox, oy: hands[s].oy, sc: hands[s].sc, t: performance.now() - hands[s].t }),
    elbowInChest: s => { const p = W(s + 'LowerArm'), q = W(s + 'UpperArm'); return p && q ? inChest(p, 0) || inChest(q.lerp(p, 0.6), 0) : null; },
    insideChest: n => { const p = W(n); if (!p || !chestBox) return null; const B = chestBox, l = B.bone.worldToLocal(p.clone()), fz = l.z * flip;
      return l.x > B.x0 && l.x < B.x1 && l.y > B.y0 && l.y < B.y1 && fz < B.f && fz > -B.k; },
    facing: () => new THREE.Vector3(0, 0, 1).applyQuaternion(body.quaternion).z,
    opt: () => ({ ...opt, flat: view.flat, zoom: view.zoom }), faceRot: () => faceRot };
}
return api;
}
