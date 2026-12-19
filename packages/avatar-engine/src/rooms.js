// The illustrated rooms and the desk drawn in front of the avatar, as SVG markup (our own art).
// Girl: a Japanese pink room (shoji screen, round sakura window, lanterns, falling petals).
// Boy: a sporty smoky room (dark walls, drifting smoke, spotlights, hoop, punching bag, weights).
// Both pictures use viewBox 0 0 400 500 with preserveAspectRatio xMidYMid slice, so they line up.

const r = (n, seed) => { const x = Math.sin(n * 12.9898 + seed * 78.233) * 43758.5453; return x - Math.floor(x); };

// ---------- Japanese pink room pieces ----------
const blossom = (x, y, s, c = '#ffb7cf') => {
  let p = '';
  for (let i = 0; i < 5; i++) {
    const a = i * 72 * Math.PI / 180 - Math.PI / 2, px = x + Math.cos(a) * s * 0.55, py = y + Math.sin(a) * s * 0.55;
    p += `<ellipse cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" rx="${(s * 0.48).toFixed(1)}" ry="${(s * 0.36).toFixed(1)}" fill="${c}" transform="rotate(${i * 72 + 90} ${px.toFixed(1)} ${py.toFixed(1)})"/>`;
  }
  return p + `<circle cx="${x}" cy="${y}" r="${(s * 0.22).toFixed(1)}" fill="#ff7fa8"/>`;
};
let branch = '<path d="M-10 70C40 64 70 40 120 44S190 30 230 18M70 50C80 76 104 92 140 96M150 40C164 58 190 66 214 64" stroke="#7a4b3a" stroke-width="5" fill="none" stroke-linecap="round"/>' +
  '<path d="M120 44C126 30 140 22 150 8M190 30C204 40 222 44 240 40" stroke="#7a4b3a" stroke-width="3" fill="none" stroke-linecap="round"/>';
[[24, 64, 9], [46, 60, 11], [62, 46, 8], [84, 58, 10], [100, 82, 9], [128, 92, 11], [142, 98, 8], [110, 40, 10], [132, 38, 8], [150, 10, 9],
 [158, 50, 10], [178, 62, 9], [200, 64, 11], [214, 58, 8], [196, 28, 9], [222, 18, 10], [236, 40, 9], [172, 24, 8]]
  .forEach(([x, y, s], i) => { branch += blossom(x, y, s, i % 3 ? '#ffb7cf' : '#ffd3e2'); });
let petals = '';
for (let i = 0; i < 12; i++) {
  const x = 20 + r(i, 1) * 360, y = 60 + r(i, 2) * 300, s = 4 + r(i, 3) * 3;
  petals += `<ellipse class="fall" style="animation-delay:-${(r(i, 4) * 9).toFixed(1)}s;animation-duration:${(7 + r(i, 5) * 5).toFixed(1)}s" cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" rx="${s.toFixed(1)}" ry="${(s * 0.6).toFixed(1)}" fill="#ffc2d6" opacity=".85"/>`;
}
const lantern = (x, y, c) => `<g transform="translate(${x} ${y})"><path d="M0-34v14" stroke="#5a3b30" stroke-width="2"/>` +
  `<rect x="-9" y="-22" width="18" height="5" rx="2" fill="#3a2a24"/>` +
  `<ellipse rx="19" ry="24" cy="4" fill="${c}"/>` +
  [-12, -4, 4, 12].map(o => `<path d="M-18 ${4 + o}q18 ${o > 0 ? 4 : -4} 36 0" stroke="#0002" stroke-width="1.4" fill="none"/>`).join('') +
  `<ellipse rx="12" ry="20" cy="4" fill="#fff" opacity=".18"/><rect x="-9" y="26" width="18" height="5" rx="2" fill="#3a2a24"/><path d="M0 31v12" stroke="#e0556f" stroke-width="3"/>` +
  `<circle cy="4" r="34" fill="url(#lanternGlow)" class="tw"/></g>`;
let shoji = '<rect x="10" y="120" width="118" height="250" rx="3" fill="#fff8f4" stroke="#c99a7a" stroke-width="7"/>';
for (let i = 1; i < 4; i++) shoji += `<path d="M${10 + i * 29.5} 120v250" stroke="#c99a7a" stroke-width="3"/>`;
for (let j = 1; j < 6; j++) shoji += `<path d="M10 ${120 + j * 41.7}h118" stroke="#c99a7a" stroke-width="3"/>`;
shoji += '<rect x="10" y="120" width="118" height="250" fill="url(#shojiGlow)"/>';
let windowRound = '<g transform="translate(316 196)"><circle r="62" fill="url(#sky)"/>';
[[-30, 10, 10], [-8, -22, 9], [18, 4, 12], [34, -24, 8], [-22, -40, 8], [6, 30, 9]].forEach(([x, y, s]) => { windowRound += blossom(x, y, s, '#ffcadb'); });
windowRound += '<path d="M-62 0h124M0-62v124" stroke="#c99a7a" stroke-width="3"/><circle r="62" fill="none" stroke="#b9866a" stroke-width="9"/><circle r="56" fill="none" stroke="#e8c4ae" stroke-width="2"/></g>';
const scroll = '<g transform="translate(186 110)"><rect x="-30" y="-6" width="60" height="6" rx="3" fill="#8a5a44"/>' +
  '<rect x="-24" y="0" width="48" height="118" fill="#fff6ea" stroke="#e9cdbb" stroke-width="2"/><rect x="-24" y="0" width="48" height="14" fill="#e88aa8"/><rect x="-24" y="104" width="48" height="14" fill="#e88aa8"/>' +
  '<path d="M-12 62a14 14 0 1 0 6-14" stroke="#5b3b44" stroke-width="5" fill="none" stroke-linecap="round"/><circle cx="12" cy="88" r="4" fill="#d9465f"/>' +
  '<rect x="-30" y="118" width="60" height="6" rx="3" fill="#8a5a44"/></g>';
const daruma = '<g transform="translate(244 286)"><ellipse rx="15" ry="17" fill="#e0465f"/><ellipse cy="-2" rx="9" ry="8" fill="#ffe8d8"/><circle cx="-3" cy="-3" r="1.6" fill="#333"/><circle cx="3" cy="-3" r="1.6" fill="#333"/><path d="M-6 6q6 5 12 0" stroke="#f3c64a" stroke-width="2.5" fill="none"/></g>';
const girlRoom = `
<g class="girl">
  <rect width="400" height="500" fill="url(#wallJ)"/>
  <rect y="300" width="400" height="200" fill="url(#woodJ)"/>
  <rect y="296" width="400" height="8" fill="#c99a7a"/><rect y="88" width="400" height="7" fill="#c99a7a" opacity=".8"/>
  ${shoji}
  ${scroll}
  ${windowRound}
  <rect x="222" y="300" width="64" height="6" rx="2" fill="#b9866a"/>${daruma}
  <g transform="translate(270 300)"><path d="M-8 0h16l-2-16h-12z" fill="#f2e6dc"/>${blossom(0, -24, 7, '#ffb7cf')}${blossom(-9, -18, 5, '#ffd3e2')}${blossom(9, -19, 5, '#ffd3e2')}</g>
  ${branch}
  ${lantern(268, 74, '#ff8fb1')}${lantern(366, 68, '#ffb3c8')}
  <g class="petals">${petals}</g>
</g>`;

// ---------- sporty smoky room pieces ----------
let smoke = '';
for (let i = 0; i < 7; i++) {
  const x = r(i, 7) * 400, y = 80 + r(i, 8) * 320, rx = 90 + r(i, 9) * 80, ry = 40 + r(i, 10) * 40;
  smoke += `<ellipse class="smoke" style="animation-delay:-${(r(i, 11) * 14).toFixed(1)}s" cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" rx="${rx.toFixed(0)}" ry="${ry.toFixed(0)}" fill="url(#smokeG)"/>`;
}
const hoop = '<g transform="translate(300 70)"><rect x="-46" y="-6" width="92" height="64" rx="4" fill="#f4f6fa" stroke="#d64b2a" stroke-width="4"/>' +
  '<rect x="-18" y="18" width="36" height="26" fill="none" stroke="#d64b2a" stroke-width="3"/><ellipse cy="64" rx="22" ry="5" fill="none" stroke="#ff6a2b" stroke-width="4"/>' +
  '<path d="M-20 66l6 30M-10 68l3 30M0 69v30M10 68l-3 30M20 66l-6 30M-16 80h32M-12 92h24" stroke="#e8ecf3" stroke-width="1.6" fill="none"/></g>';
const bag = '<g transform="translate(366 150)"><path d="M0-60v24" stroke="#9aa2b0" stroke-width="3"/><path d="M-6-36h12" stroke="#9aa2b0" stroke-width="3"/>' +
  '<rect x="-24" y="-36" width="48" height="150" rx="22" fill="#c8302a"/><rect x="-24" y="-12" width="48" height="10" fill="#1a1c22"/><rect x="-24" y="80" width="48" height="10" fill="#1a1c22"/>' +
  '<rect x="-16" y="-30" width="9" height="134" rx="4" fill="#fff" opacity=".14"/></g>';
const dumbbell = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})"><rect x="-16" y="-2.5" width="32" height="5" rx="2" fill="#9aa2b0"/>` +
  '<rect x="-22" y="-10" width="7" height="20" rx="2" fill="#2a2e36"/><rect x="15" y="-10" width="7" height="20" rx="2" fill="#2a2e36"/>' +
  '<rect x="-27" y="-7" width="5" height="14" rx="2" fill="#3a404b"/><rect x="22" y="-7" width="5" height="14" rx="2" fill="#3a404b"/></g>';
const rack = `<g><rect x="16" y="250" width="110" height="8" rx="2" fill="#3a404b"/><rect x="16" y="300" width="110" height="8" rx="2" fill="#3a404b"/>` +
  `<rect x="18" y="246" width="6" height="74" fill="#2a2e36"/><rect x="118" y="246" width="6" height="74" fill="#2a2e36"/>` +
  `${dumbbell(44, 240, 0.9)}${dumbbell(96, 240, 0.9)}${dumbbell(44, 290, 1)}${dumbbell(96, 290, 1)}</g>`;
const poster = '<g transform="translate(40 90)"><rect width="78" height="110" rx="3" fill="#1d2027" stroke="#ff6a2b" stroke-width="3"/>' +
  '<circle cx="44" cy="30" r="9" fill="#ff6a2b"/><path d="M42 40l-10 26l14 6l-8 22M42 52l16-6l10 10M32 66l-14 8" stroke="#ff6a2b" stroke-width="6" stroke-linecap="round" stroke-linejoin="round" fill="none"/>' +
  '<path d="M10 100h58" stroke="#ff6a2b" stroke-width="3" opacity=".7"/></g>';
const beams = '<path d="M120 0L60 420h140L150 0z" fill="url(#beam)" opacity=".5"/><path d="M290 0L230 420h150L310 0z" fill="url(#beam)" opacity=".38"/>';
const boyRoom = `
<g class="boy">
  <rect width="400" height="500" fill="url(#wallS)"/>
  <g opacity=".22">${Array.from({ length: 9 }, (_, i) => `<path d="M0 ${110 + i * 34}h400" stroke="#4a505c" stroke-width="1.5"/>`).join('')}</g>
  ${beams}
  <rect y="210" width="400" height="5" fill="#ff6a2b" class="tw"/><rect y="200" width="400" height="24" fill="url(#neonG)" opacity=".55" class="tw"/>
  ${poster}
  ${hoop}
  ${rack}
  ${bag}
  <g class="smokeL">${smoke}</g>
</g>`;

const defs = `<defs>
  <linearGradient id="wallJ" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe4ec"/><stop offset="1" stop-color="#f7b9cc"/></linearGradient>
  <linearGradient id="woodJ" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f1d2c0"/><stop offset="1" stop-color="#e2b49c"/></linearGradient>
  <radialGradient id="shojiGlow" cx=".5" cy=".4" r=".7"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset="1" stop-color="#ffd9e5" stop-opacity="0"/></radialGradient>
  <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#cfe8ff"/><stop offset="1" stop-color="#fff0f5"/></linearGradient>
  <radialGradient id="lanternGlow"><stop offset="0" stop-color="#fff0c8" stop-opacity=".55"/><stop offset="1" stop-color="#fff0c8" stop-opacity="0"/></radialGradient>
  <linearGradient id="wallS" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2f333c"/><stop offset="1" stop-color="#15171c"/></linearGradient>
  <radialGradient id="smokeG"><stop offset="0" stop-color="#b8bcc6" stop-opacity=".22"/><stop offset="1" stop-color="#b8bcc6" stop-opacity="0"/></radialGradient>
  <linearGradient id="beam" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff3df" stop-opacity=".5"/><stop offset="1" stop-color="#fff3df" stop-opacity="0"/></linearGradient>
  <linearGradient id="neonG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff6a2b" stop-opacity="0"/><stop offset=".5" stop-color="#ff6a2b" stop-opacity=".9"/><stop offset="1" stop-color="#ff6a2b" stop-opacity="0"/></linearGradient>
  <radialGradient id="glow"><stop offset="0" stop-color="#fff6c8" stop-opacity=".9"/><stop offset="1" stop-color="#fff6c8" stop-opacity="0"/></radialGradient>
</defs>`;

export const ROOMS_SVG = defs + girlRoom + boyRoom;

// ---------- desks in front of her (upper-body view) ----------
const girlDesk = `
<g class="girl">
  <rect x="-5" y="380" width="410" height="16" rx="4" fill="#e9c3a8"/><rect y="396" width="400" height="104" fill="#d9a98c"/>
  <path d="M0 404h400" stroke="#c9967a" stroke-width="3"/>
  <path d="M150 384L156 322H244L250 384Z" fill="#fbe9ef" stroke="#e6b8c8" stroke-width="2"/>
  <g transform="translate(200 352)" fill="#ff9ec0"><path d="M0 4C-6-6-16 0-8 8L0 14L8 8C16 0 6-6 0 4Z"/></g>
  <g transform="translate(286 380)"><path d="M-11-26h22l-3 26h-16z" fill="#f6f0ea" stroke="#d9c2b0"/><path d="M-11-18h22" stroke="#7fa86a" stroke-width="3"/><path d="M-3-32q3-6 0-10M4-33q3-5 0-9" stroke="#fff" stroke-width="2" fill="none" opacity=".8" class="tw"/></g>
  <g transform="translate(340 380)"><path d="M-9 0h18l3-24q-12-6-24 0z" fill="#f2e6dc" stroke="#e0cbbb"/>${blossom(0, -32, 7, '#ffb7cf')}${blossom(-10, -26, 5, '#ffd3e2')}${blossom(10, -27, 5, '#ffd3e2')}</g>
  <g transform="translate(60 380)"><rect x="-26" y="-8" width="52" height="8" rx="2" fill="#f48fb0"/><rect x="-24" y="-16" width="48" height="8" rx="2" fill="#fff"/><rect x="-27" y="-24" width="50" height="8" rx="2" fill="#c9a4e8"/></g>
  <g transform="translate(104 380)"><rect x="-9" y="-22" width="18" height="22" rx="3" fill="#ffc6d8"/><path d="M-4-22l-3-14M0-22v-17M4-22l4-13" stroke="#7a5a6a" stroke-width="2.5"/></g>
</g>`;
const boyDesk = `
<g class="boy">
  <rect x="-5" y="380" width="410" height="16" rx="3" fill="#3a404b"/><rect y="396" width="400" height="104" fill="#1d2027"/><rect y="396" width="400" height="4" fill="#ff6a2b" opacity=".85"/>
  <path d="M150 384L156 322H244L250 384Z" fill="#23272f" stroke="#0e1014" stroke-width="2"/>
  <path d="M190 344l14 0l-8 10h10l-16 16l5-12h-9z" fill="#ff6a2b"/>
  <g transform="translate(300 380)"><rect x="-12" y="-54" width="24" height="54" rx="8" fill="#e8ecf3"/><rect x="-9" y="-62" width="18" height="10" rx="3" fill="#ff6a2b"/><rect x="-12" y="-34" width="24" height="10" fill="#2a2e36"/></g>
  ${dumbbell(352, 372, 0.9)}
  <g transform="translate(70 380)"><path d="M-22-6a22 22 0 0 1 44 0" stroke="#2a2e36" stroke-width="6" fill="none"/><rect x="-28" y="-14" width="12" height="16" rx="5" fill="#ff6a2b"/><rect x="16" y="-14" width="12" height="16" rx="5" fill="#ff6a2b"/></g>
</g>`;
export const DESK_SVG = girlDesk + boyDesk;
