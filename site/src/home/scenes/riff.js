// RiffFinder and RiffFinder Bass: a small ball hops along the neck and shows which note to play, on which string, at which
// fret. The note lights up, its string moves, and the next notes wait as rings. The guitar has six strings, the bass four thick ones.
import { BoxGeometry, CylinderGeometry, Group, Mesh, MeshBasicMaterial, PlaneGeometry, RepeatWrapping, SphereGeometry, TorusGeometry } from 'three';
import { color, drawnTexture } from '../../demos/scene.js';
import { add, ease, mix, paint } from './parts.js';

const SIZE = 16;
const EDGE = 1.6; // the neck goes on past the edges of the picture
const WAITING = 3; // rings shown ahead
const HOP = 1.5;

// open: the pitch of each string, from the lowest, which is the closest to us. thick: their radius. wound: how many have a metal winding.
// riff: [string, fret, beats].
const NECKS = {
  guitar: {
    open: [4, 9, 2, 7, 11, 4], thick: [0.13, 0.11, 0.095, 0.075, 0.06, 0.05], wound: 3,
    frets: [4, 9], deep: 8.8, disc: 0.68, beat: 0.34, tilt: 0.5, turn: 0.07, dots: true,
    // Two bars in A minor pentatonic, up and down the box at the fifth fret.
    riff: [
      [2, 7, 1], [3, 5, 1], [3, 7, 1], [4, 5, 1], [4, 8, 2], [4, 5, 1], [3, 7, 1],
      [5, 5, 1], [5, 8, 1], [5, 5, 1], [4, 8, 1], [3, 7, 1], [3, 5, 1], [2, 7, 2],
      [0, 5, 1], [0, 8, 1], [1, 5, 1], [1, 7, 1], [2, 5, 1], [2, 7, 3],
    ],
  },
  bass: {
    open: [4, 9, 2, 7], thick: [0.36, 0.3, 0.24, 0.19], wound: 4,
    frets: [4, 7], deep: 8.4, disc: 0.92, beat: 0.3, tilt: 0.5, turn: -0.07, dots: false,
    // A groove around A: the root, its octave, then a walk back up.
    riff: [
      [0, 5, 3], [0, 5, 1], [2, 7, 2], [1, 7, 2], [2, 5, 2], [1, 7, 1], [1, 5, 1], [0, 5, 2], [0, 7, 1], [1, 4, 1],
      [1, 5, 3], [1, 5, 1], [3, 7, 2], [2, 7, 2], [3, 5, 2], [2, 7, 1], [2, 5, 1], [1, 7, 2], [1, 5, 2],
    ],
  },
};
const NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];

// Text drawn flat on something, as `size` of the scene.
function sign(text, size, tint) {
  const font = getComputedStyle(document.documentElement).getPropertyValue('--text');
  const map = drawnTexture(128, (ctx) => {
    ctx.font = `700 88px ${font}`;
    ctx.fillStyle = 'white';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 64, 70);
  });
  const plane = new Mesh(new PlaneGeometry(size, size), new MeshBasicMaterial({ map, color: tint, transparent: true, depthWrite: false }));
  plane.rotation.x = -Math.PI / 2;
  return plane;
}

// The grain of wood, along the neck: thin streaks, a few of them darker, and pores.
const wood = () => {
  const map = drawnTexture(512, (ctx) => {
    ctx.fillStyle = '#d8d8d8';
    ctx.fillRect(0, 0, 512, 512);
    for (let n = 0; n < 420; n++) {
      const [y, bend, dark] = [Math.random() * 512, (Math.random() - 0.5) * 14, Math.random() ** 3];
      ctx.strokeStyle = `rgb(${dark > 0.3 || n % 2 ? '0 0 0' : '255 255 255'} / ${0.05 + 0.22 * dark})`;
      ctx.lineWidth = 0.6 + 2.5 * Math.random() ** 2;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(170, y + bend, 340, y - bend, 512, y); // both ends meet when the picture repeats
      ctx.stroke();
    }
    ctx.fillStyle = 'rgb(0 0 0 / 0.3)';
    for (let n = 0; n < 700; n++) ctx.fillRect(Math.random() * 512, Math.random() * 512, 4 + Math.random() * 12, 0.8);
  });
  map.wrapS = map.wrapT = RepeatWrapping;
  map.repeat.set(2, 1);
  return map;
};

function create(stage, { open, thick, wound, frets: [first, last], deep, disc, beat, tilt, turn, dots, riff }) {
  stage.scene.background = color('--ink');
  const middle = SIZE / 2;
  const [sun, steel, sky, apple, night, ink] = ['--sun', '--steel', '--sky', '--apple', '--night', '--ink'].map(color);

  // The whole neck, slightly turned.
  const scene = new Group();
  scene.position.set(middle, 0, middle);
  scene.rotation.y = turn;
  stage.scene.add(scene);

  // Frets get closer and closer together, as on a real neck.
  const reach = (fret) => 1 - 2 ** (-fret / 12);
  const fretX = (fret) => (EDGE - SIZE) / 2 + ((SIZE - EDGE) * (reach(fret) - reach(first - 1))) / (reach(last) - reach(first - 1));
  const noteX = (fret) => mix(fretX(fret - 1), fretX(fret), 0.56);
  const stringZ = (n) => (deep - 1.7) * (0.5 - n / (open.length - 1));

  const long = SIZE + 8;
  add(scene, new BoxGeometry(long, 0.7, deep), paint(dots ? steel.clone().lerp(night, 0.5) : night.clone().lerp(ink, 0.5), { roughness: 0.7, map: wood() }), 0, -0.35, 0);
  for (const side of [-1, 1]) add(scene, new BoxGeometry(long, 0.74, 0.12), paint(dots ? night : sky, { roughness: 0.5 }), 0, -0.35, side * (deep / 2 + 0.06));
  const metal = paint(sky, { roughness: 0.25, metalness: 0.6 });
  for (let fret = first - 2; fret <= last + 1; fret++) {
    add(scene, new CylinderGeometry(0.09, 0.09, deep, 12), metal, fretX(fret), 0.03, 0).rotation.x = Math.PI / 2;
    if (fret < first || fret > last) continue;
    const center = mix(fretX(fret - 1), fretX(fret), 0.5);
    const label = sign(String(fret), 1.1, steel);
    label.position.set(center, 0.02, deep / 2 + 0.6);
    scene.add(label);
    if (![3, 5, 7, 9].includes(fret)) continue;
    // Dots on the guitar, blocks on the bass.
    const inlay = dots ? new CylinderGeometry(0.3, 0.3, 0.04, 32) : new BoxGeometry(1.1, 0.04, deep * 0.62);
    add(scene, inlay, paint(steel.clone().lerp(night, dots ? 0.95 : 0.6)), center, 0.01, 0);
  }

  const winding = drawnTexture(16, (ctx) => {
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, 16, 16);
    ctx.fillStyle = '#777';
    ctx.fillRect(0, 0, 16, 6);
  });
  winding.wrapS = winding.wrapT = RepeatWrapping;
  winding.repeat.set(1, long / (dots ? 0.1 : 0.17));
  const strings = open.map((_, n) => {
    const geometry = new CylinderGeometry(thick[n], thick[n], long, 12, 90).rotateZ(Math.PI / 2);
    const material = paint(sky, { roughness: 0.3, metalness: 0.45, map: n < wound ? winding : null, emissive: sun, emissiveIntensity: 0 });
    const mesh = add(scene, geometry, material, 0, 0.12 + thick[n], stringZ(n));
    return { mesh, rest: geometry.attributes.position.array.slice(), moving: false };
  });

  // One place on the neck for each different note of the riff: a dark disc with its name, that turns green when it is played.
  const places = new Map();
  const notes = [];
  let end = 0;
  for (const [string, fret, beats] of riff) {
    const key = `${string} ${fret}`;
    if (!places.has(key)) {
      const [x, y, z] = [noteX(fret), 0.2 + 2 * thick[string], stringZ(string)];
      const body = add(scene, new CylinderGeometry(disc, disc, 0.14, 40), paint(ink, { emissive: sun, emissiveIntensity: 0 }), x, y, z);
      const ring = add(scene, new TorusGeometry(disc, 0.06, 10, 48), paint(steel, { emissive: sun, emissiveIntensity: 0 }), x, y + 0.07, z);
      ring.rotation.x = Math.PI / 2;
      const name = sign(NAMES[(open[string] + fret) % 12], disc * 1.75, apple);
      name.position.set(x, y + 0.08, z);
      scene.add(name);
      places.set(key, { body, ring, name, x, y, z });
    }
    notes.push({ string, place: places.get(key), at: end, lasts: beats * beat });
    end += beats * beat;
  }
  const ball = add(scene, new SphereGeometry(dots ? 0.27 : 0.36, 24, 16), paint(apple, { roughness: 0.3, emissive: apple, emissiveIntensity: 0.25 }));
  stage.look(middle, middle + 0.75, SIZE - 0.2, tilt);

  return (seconds) => {
    const t = seconds % end;
    const now = notes.findLastIndex(({ at }) => at <= t);
    const { place, at, lasts, string } = notes[now];
    const after = notes[(now + 1) % notes.length].place;

    for (const { body, ring, name } of places.values()) {
      for (const part of [body, ring, name]) part.visible = false;
    }
    // From the farthest to the one being played, so that the closest wins when a note comes back.
    for (let ahead = WAITING; ahead >= 0; ahead--) {
      const { body, ring, name } = notes[(now + ahead) % notes.length].place;
      const near = ahead ? 1 - (ahead - (t - at) / lasts) / (WAITING + 1) : 1; // grows as its turn comes
      body.visible = ring.visible = name.visible = true;
      body.material.emissiveIntensity = ahead ? 0 : 0.95 - 0.35 * ease(t, at, at + lasts);
      ring.material.emissiveIntensity = ahead ? 0.55 * near : 1;
      name.material.color.copy(ahead ? steel : ink).lerp(ahead ? apple : ink, near * 0.8);
      const scale = ahead ? 0.55 + 0.35 * near : 1 + 0.22 * Math.exp(-(t - at) * 9);
      body.scale.set(scale, 1, scale);
      ring.scale.set(scale, scale, 1);
      name.scale.setScalar(scale);
    }

    // The ball leaves at the last moment and lands on time, whatever the length of the note.
    const share = Math.max(0, (t - at - lasts + 0.28) / 0.28);
    const height = 0.35 + 4 * HOP * share * (1 - share);
    ball.scale.setScalar(share ? 1 : Math.exp(-(t - at) * 24)); // it melts into the note, whose name must stay readable
    ball.visible = ball.scale.x > 0.2;
    ball.position.set(mix(place.x, after.x, share), mix(place.y, after.y, share) + height, mix(place.z, after.z, share));

    // Only the part of the string between the finger and the bridge, on the right, moves.
    strings.forEach((line, n) => {
      const played = n === string;
      if (!played && !line.moving) return;
      const swing = played ? (dots ? 0.2 : 0.28) * Math.exp((-(t - at) * 3) / (1 + lasts)) * Math.sin(seconds * (dots ? 46 + n * 5 : 30 + n * 4)) : 0;
      line.mesh.material.emissiveIntensity = played ? 0.5 * Math.exp(-(t - at) * 1.5) : 0;
      const { position } = line.mesh.geometry.attributes;
      const from = place.x;
      for (let v = 0; v < position.count; v++) {
        const along = (line.rest[v * 3] - from) / (long / 2 - from);
        position.setZ(v, line.rest[v * 3 + 2] + (along > 0 ? swing * Math.sin(along * Math.PI) : 0));
      }
      position.needsUpdate = true;
      line.moving = played;
    });
  };
}

const scene = (neck, still) => ({ size: SIZE, light: { daylight: 0.85 }, still, create: (stage) => create(stage, neck) });
export const guitar = scene(NECKS.guitar, 1.5);
export const bass = scene(NECKS.bass, 1.35);
