// MineMaster: a booster pack opens on a table, six cards come out, and turn over one by one. What each one shows stands up
// from it, built with small cubes. The last card is the rare one. Every drawing is made for this website, none comes from the game.
import { BoxGeometry, Group, Mesh, MeshBasicMaterial, PlaneGeometry } from 'three';
import { color, drawnTexture, glow } from '../../demos/scene.js';
import { box, merged } from '../../demos/parts.js';
import { add, ease, mix, paint } from './parts.js';

const SIZE = 16;
const MIDDLE = SIZE / 2;
const [WIDE, LONG, THICK] = [2.9, 3.9, 0.12]; // a card
const [PACK_WIDE, PACK_LONG, TOP] = [3.7, 5.2, 0.7]; // the pack, and the strip that is torn off
const TORN = 1.2; // seconds: when the pack is torn, when the first card leaves it, when the first one turns over
const DEALT = 2;
const TURNED = 3.7;
const EACH = 0.75; // between two cards that turn over
const GONE = 12;
const LOOP = 13;
const CUBE = 0.34;

// Drawings seen from the front, one letter per cube. g: green, l: light green, w: white, s: gray, n: dark.
const DRAWINGS = [
  ['.lll.', 'lllll', 'llgll', '.gll.', '..n..', '..n..', '..n..'], // a tree
  ['..n..', '.sws.', 'swwws', 'swwss', 'sswss', '.sss.'], // a fruit
  ['......w', '.....ww', '....ww.', 'n..ww..', '.nww...', '.nn....', 'n..n...'], // a sword
  ['sssss', 'snsns', 'sssss', 'ssnss', '.sss.', '.s.s.'], // a small creature
  ['nnnnn', 'nsssn', 'nnwnn', 'nssss', 'nnnnn'], // a chest
  ['..l..', '.lwl.', 'lwllg', 'lllgg', '.lgg.', '..g..'], // a gem
];
const RARE = DRAWINGS.length - 1;

export const size = SIZE;
export const light = { bloom: 0.35, daylight: 0.85 };
export const still = TURNED + DRAWINGS.length * EACH + 1.2;

// Where each card ends up: two rows of three.
const place = (n) => [MIDDLE + ((n % 3) - 1) * 4.3, MIDDLE + (n < 3 ? -2.25 : 2.25)];

export function create({ scene, look }) {
  const [ink, night, green, sun, mist, steel] = ['--ink', '--night', '--green', '--sun', '--mist', '--steel'].map(color);
  scene.background = ink;
  add(scene, new BoxGeometry(SIZE + 20, 0.2, SIZE + 20), paint(ink, { roughness: 1 }), MIDDLE, -0.1, MIDDLE);
  const tints = { g: green, l: sun, w: mist.clone().lerp(steel, 0.35), s: steel.clone().lerp(night, 0.25), n: night.clone().lerp(steel, 0.25) };

  // A picture lying on something, `wide` by `long`.
  const flat = (wide, long, draw) => {
    const map = drawnTexture(256, draw);
    return new Mesh(new PlaneGeometry(wide, long).rotateX(-Math.PI / 2), new MeshBasicMaterial({ map, transparent: true, depthWrite: false }));
  };

  // The pack: its body, and the strip on top.
  const foil = paint(green, { roughness: 0.32, metalness: 0.55 });
  const pack = new Group();
  scene.add(pack);
  add(pack, new BoxGeometry(PACK_WIDE, 0.4, PACK_LONG - TOP), foil, 0, 0, TOP / 2);
  add(pack, new BoxGeometry(PACK_WIDE, 0.12, 0.35), paint(steel, { roughness: 0.3, metalness: 0.6 }), 0, 0, PACK_LONG / 2 + 0.17);
  const front = flat(PACK_WIDE, PACK_LONG - TOP, (ctx) => {
    ctx.strokeStyle = `#${mist.getHexString()}`;
    ctx.lineWidth = 9;
    ctx.lineJoin = 'round';
    // A cube in outline, as on the logo of a card game.
    ctx.stroke(new Path2D('M128 56 200 92V164L128 200 56 164V92ZM56 92 128 128 200 92M128 128V200'));
  });
  front.position.set(0, 0.21, TOP / 2);
  pack.add(front);
  const strip = new Group();
  pack.add(strip);
  add(strip, new BoxGeometry(PACK_WIDE, 0.38, TOP), foil, 0, 0, 0);
  add(strip, new BoxGeometry(PACK_WIDE, 0.12, 0.35), paint(steel, { roughness: 0.3, metalness: 0.6 }), 0, 0, -TOP / 2 - 0.17);

  const back = (ctx) => {
    ctx.strokeStyle = `#${sun.getHexString()}`;
    ctx.lineWidth = 7;
    ctx.stroke(new Path2D('M128 78 176 103V153L128 178 80 153V103ZM80 103 128 128 176 103M128 128V178'));
  };
  const cards = DRAWINGS.map((rows, n) => {
    const rare = n === RARE;
    const card = new Group();
    scene.add(card);
    const edge = paint(steel, { roughness: 0.4, metalness: 0.3, emissive: sun, emissiveIntensity: 0 });
    add(card, new BoxGeometry(WIDE, THICK, LONG), edge);
    add(card, new BoxGeometry(WIDE - 0.28, 0.04, LONG - 0.28), paint(ink), 0, THICK / 2, 0);
    add(card, new BoxGeometry(WIDE - 0.28, 0.04, LONG - 0.28), paint(night), 0, -THICK / 2, 0);
    add(card, new BoxGeometry(WIDE - 0.8, 0.05, 0.22), paint(rare ? sun : steel), 0, THICK / 2 + 0.02, LONG / 2 - 0.5); // its name
    const behind = flat(WIDE, WIDE, back);
    behind.rotation.x = Math.PI;
    behind.position.y = -THICK / 2 - 0.03;
    card.add(behind);

    // The drawing, one mesh per color, standing on the card and leaning back, to face us.
    const model = new Group();
    model.position.set(0, THICK / 2 + 0.2, 0.85);
    model.rotation.x = -0.85;
    card.add(model);
    for (const [letter, tint] of Object.entries(tints)) {
      const cubes = rows.flatMap((row, down) => [...row].flatMap((cell, across) => (cell === letter
        ? [box(CUBE, CUBE, CUBE * 1.6, (across - (row.length - 1) / 2) * CUBE, (rows.length - down - 0.5) * CUBE, 0)] : [])));
      if (cubes.length) add(model, merged(cubes), paint(tint, { roughness: 0.55, emissive: tint, emissiveIntensity: rare ? 0.25 : 0 }));
    }
    const halo = rare && glow(sun, 7, 0);
    if (halo) {
      halo.position.y = 0.6;
      card.add(halo);
    }
    return { card, model, edge, halo };
  });
  look(MIDDLE, MIDDLE - 0.2, SIZE - 0.6, 0.55);

  return (seconds) => {
    const now = seconds % LOOP;
    // The pack comes in from the bottom, is torn, then slides away while the cards go to their places.
    const [comes, torn, leaves] = [ease(now, 0, 0.8), ease(now, TORN, TORN + 0.7), ease(now, DEALT + 0.9, DEALT + 1.7)];
    pack.visible = leaves < 1;
    pack.position.set(MIDDLE, 0.6 + 0.12 * Math.sin(seconds * 3), mix(MIDDLE + 13, MIDDLE, comes) + 14 * leaves);
    pack.rotation.y = 0.06 * Math.sin(now * 26) * ease(now, 0.8, TORN) * (1 - torn); // it shakes just before
    strip.position.set(7 * torn, 3 * torn * (1 - torn), -(PACK_LONG - TOP) / 2 - 5 * torn);
    strip.rotation.y = -2.2 * torn;
    strip.visible = torn < 1;

    const away = ease(now, GONE, GONE + 0.8);
    cards.forEach(({ card, model, edge, halo }, n) => {
      const out = ease(now, DEALT + n * 0.12, DEALT + 0.7 + n * 0.12);
      const at = TURNED + n * EACH + (n === RARE ? 0.35 : 0); // the last one keeps you waiting
      const turn = ease(now, at, at + 0.55);
      const [x, z] = place(n);
      card.visible = now > TORN && away < 1;
      card.position.set(
        mix(MIDDLE, x, out),
        mix(0.6, 0.12, out) + 1.6 * Math.sin(Math.PI * out) + 2 * Math.sin(Math.PI * turn),
        mix(MIDDLE + 0.3, z, out) - 16 * away,
      );
      card.scale.setScalar(mix(0.9, 1, out));
      card.rotation.z = Math.PI * (1 - turn);
      const up = ease(now, at + 0.4, at + 0.8);
      model.visible = up > 0;
      model.scale.set(1, Math.max(0.01, up * (1 + 0.25 * Math.sin(Math.PI * up))), 1);
      model.rotation.y = 0.45 * Math.sin(seconds * 1.1 + n);
      if (halo) {
        edge.color.copy(steel).lerp(sun, up); // nothing gives it away before it turns over
        edge.emissiveIntensity = 0.5 * up;
        halo.material.opacity = up * (0.3 + 0.08 * Math.sin(seconds * 3));
      }
    });
  };
}
