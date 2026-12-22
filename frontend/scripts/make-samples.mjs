// Generates the SAMPLE product illustrations in public/samples/.
// These are deliberately simple, branded placeholders — not product photos — so nobody
// mistakes sample catalogue items for real stock. Replace them via the admin product editor.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'samples');
mkdirSync(out, { recursive: true });

const C = { ink: '#021A2B', navy: '#00345A', teal: '#14707F', mist: '#D2E1EC', sky: '#4FC3D1', paper: '#F4F7F9' };

const frame = (bg, body, label) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 1000" role="img" aria-label="${label} (sample illustration)">
  <rect width="800" height="1000" fill="${bg}"/>
  <g fill="none" stroke="${bg === C.ink || bg === C.navy ? '#ffffff14' : '#00345a14'}" stroke-width="3">
    <rect x="60" y="60" width="680" height="880"/><line x1="60" y1="500" x2="740" y2="500"/><line x1="400" y1="60" x2="400" y2="940"/>
  </g>
  ${body}
  <text x="400" y="905" text-anchor="middle" font-family="Arial, sans-serif" font-size="22" letter-spacing="6" fill="${bg === C.ink || bg === C.navy ? '#ffffff66' : '#00345a66'}">SAMPLE · SKY PADEL</text>
</svg>`;

const racket = (face, rim, handle) => `
  <g transform="translate(400 430) rotate(-18)">
    <rect x="-34" y="190" width="68" height="250" rx="22" fill="${handle}"/>
    <path d="M-60 180 L0 250 L60 180" fill="none" stroke="${rim}" stroke-width="26" stroke-linejoin="round"/>
    <ellipse cx="0" cy="0" rx="200" ry="230" fill="${face}" stroke="${rim}" stroke-width="26"/>
    ${Array.from({ length: 5 }, (_, r) => Array.from({ length: 5 }, (_, c) => `<circle cx="${(c - 2) * 58}" cy="${(r - 2) * 62}" r="11" fill="${rim}" opacity=".55"/>`).join('')).join('')}
  </g>`;

const ball = (cx, cy, r) => `
  <circle cx="${cx}" cy="${cy}" r="${r}" fill="#E6F35A"/>
  <path d="M${cx - r * 0.95} ${cy - r * 0.3} Q${cx} ${cy + r * 0.25} ${cx + r * 0.95} ${cy - r * 0.3}" fill="none" stroke="#fff" stroke-width="${r * 0.09}"/>`;

const files = {
  'racket-control.svg': frame(C.mist, racket(C.navy, C.ink, C.teal), 'Control racket'),
  'racket-power.svg': frame(C.ink, racket(C.teal, C.sky, C.navy), 'Power racket'),
  'balls.svg': frame(C.navy, `<rect x="250" y="230" width="300" height="560" rx="150" fill="${C.ink}" stroke="${C.sky}" stroke-width="8"/>${ball(400, 360, 110)}${ball(400, 510, 110)}${ball(400, 660, 110)}`, 'Padel balls'),
  'tee.svg': frame(C.paper, `<path d="M240 260 L330 220 Q400 270 470 220 L560 260 L650 380 L570 430 L560 400 L560 780 L240 780 L240 400 L230 430 L150 380 Z" fill="${C.navy}"/><text x="400" y="470" text-anchor="middle" font-family="Arial Black, Arial, sans-serif" font-style="italic" font-weight="900" font-size="64" fill="${C.sky}">SKY</text>`, 'Club tee'),
  'cap.svg': frame(C.teal, `<path d="M220 520 Q220 300 400 290 Q580 300 580 520 Z" fill="${C.ink}"/><path d="M200 520 L640 520 Q700 540 690 580 L210 560 Z" fill="${C.navy}"/><circle cx="400" cy="292" r="16" fill="${C.sky}"/>`, 'Club cap'),
  'grip.svg': frame(C.mist, Array.from({ length: 3 }, (_, i) => `<g transform="translate(${280 + i * 120} 250) rotate(${-8 + i * 8})"><rect x="-38" y="0" width="76" height="480" rx="38" fill="${[C.navy, C.teal, C.ink][i]}"/>${Array.from({ length: 9 }, (_, k) => `<line x1="-38" y1="${40 + k * 50}" x2="38" y2="${70 + k * 50}" stroke="#ffffff30" stroke-width="6"/>`).join('')}</g>`).join(''), 'Overgrips'),
  'bag.svg': frame(C.paper, `<rect x="170" y="330" width="460" height="420" rx="70" fill="${C.navy}"/><path d="M300 330 Q300 220 400 220 Q500 220 500 330" fill="none" stroke="${C.ink}" stroke-width="30"/><rect x="170" y="470" width="460" height="26" fill="${C.sky}"/>`, 'Racket bag'),
  'hoodie.svg': frame(C.ink, `<path d="M260 280 Q400 180 540 280 L660 420 L590 470 L570 440 L570 800 L230 800 L230 440 L210 470 L140 420 Z" fill="${C.teal}"/><path d="M330 270 Q400 380 470 270" fill="${C.ink}" opacity=".35"/><rect x="310" y="610" width="180" height="90" rx="18" fill="${C.ink}" opacity=".25"/>`, 'Club hoodie'),
};

for (const [name, svg] of Object.entries(files)) writeFileSync(join(out, name), svg.replace(/\n\s+/g, '\n'));
console.log(`wrote ${Object.keys(files).length} sample illustrations to ${out}`);
