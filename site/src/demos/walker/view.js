// Draws Walker in 3D, seen from the side. The rules are in game.js: nothing here changes them.
import {
  BoxGeometry, CapsuleGeometry, CylinderGeometry, Group, Mesh, MeshBasicMaterial, PlaneGeometry, SphereGeometry,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { color, createStage, drawnTexture, glow, metal, neon, paint } from '../scene.js';

const FIELD = 6; // metres seen across a square view
const MARK = 5; // metres between two signs
const EYE = 0.95; // height the camera looks at

function solid(geometry, material, x = 0, y = 0, z = 0) {
  const mesh = new Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  return mesh;
}

// Text on a flat rectangle that faces the camera.
function sign(text, size, value) {
  const map = drawnTexture(256, (ctx) => {
    ctx.fillStyle = `#${value.getHexString()}`;
    ctx.font = `800 ${text.length > 3 ? 84 : 110}px ${getComputedStyle(document.documentElement).getPropertyValue('--text')}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 128, 134);
  });
  return new Mesh(new PlaneGeometry(size, size), new MeshBasicMaterial({ map, transparent: true, depthWrite: false }));
}

// A rounded bar from one point to another, laid along y so that it can be turned.
function limb(length, radius, material) {
  const group = new Group();
  group.add(solid(new CapsuleGeometry(radius, length, 6, 16), material, 0, -length / 2));
  return group;
}

// The body around its frame: x forwards, y up, 0 being the middle of the hips.
function buildBody(body, weight, hips) {
  const group = new Group();
  const shell = metal(color('--steel'), { metalness: 0.45, roughness: 0.4 });
  const dark = metal(color('--night'));
  const eye = neon(color('--sun'), 2.2);
  const face = (x, y, radius) => {
    const visor = solid(new RoundedBoxGeometry(radius * 0.5, radius * 0.42, radius * 1.5, 3, radius * 0.18), eye, x + radius * 0.75, y + radius * 0.1);
    group.add(solid(new SphereGeometry(radius, 32, 24), shell, x, y), visor);
  };
  let middle;
  if (body === 'person') {
    group.add(
      solid(new RoundedBoxGeometry(0.36, 0.48, 0.4, 5, 0.14), shell, 0, 0.36),
      solid(new RoundedBoxGeometry(0.3, 0.2, 0.34, 5, 0.09), dark, 0, 0.05),
      solid(new CylinderGeometry(0.05, 0.05, 0.14, 16), dark, 0, 0.62),
    );
    face(0, 0.78, 0.15);
    middle = [0, 0.36];
  } else if (body === 'animal') {
    const trunk = solid(new CapsuleGeometry(0.21, 0.85, 8, 24).rotateZ(Math.PI / 2), shell, 0, 0.18);
    const neck = solid(new CapsuleGeometry(0.09, 0.3, 6, 16), dark, 0.63, 0.38);
    neck.rotation.z = -0.8;
    const tail = solid(new CapsuleGeometry(0.03, 0.32, 4, 12), dark, -0.74, 0.32);
    tail.rotation.z = 0.8;
    group.add(trunk, neck, tail);
    face(0.8, 0.55, 0.15);
    middle = [0, 0.18];
  } else {
    group.add(solid(new SphereGeometry(0.38, 40, 28), shell, 0, 0.34));
    group.add(solid(new RoundedBoxGeometry(0.1, 0.13, 0.4, 3, 0.05), eye, 0.32, 0.45));
    middle = [0, 0.34];
  }
  // The weight: a disc on the side, as on a barbell, larger when heavier.
  const radius = 0.075 + weight / 1300;
  const side = body === 'ball' ? 0.4 : body === 'animal' ? 0.23 : 0.22;
  const disc = (r, depth, material, z) => solid(new CylinderGeometry(r, r, depth, 40).rotateX(Math.PI / 2), material, middle[0], middle[1], z);
  const text = sign(String(weight), radius * 1.75, color('--apple'));
  text.position.set(middle[0], middle[1], side + 0.052);
  group.add(disc(radius + 0.018, 0.05, eye, side), disc(radius, 0.08, dark, side + 0.005), text);
  for (const [x, y] of hips) group.add(solid(new CylinderGeometry(0.075, 0.075, 0.4, 24).rotateX(Math.PI / 2), dark, x, y));
  return group;
}

// null without 3D support.
export function createWalkerView(canvas) {
  const stage = createStage(FIELD, 2048, { bloom: 0.3, daylight: 0.8 });
  if (!stage) return null;
  const { scene, look, render } = stage;
  const world = new Group(); // moves back as the walker moves forwards
  world.position.y = -EYE;
  scene.add(world);

  const night = color('--night');
  const floor = new Mesh(new PlaneGeometry(80, 9).rotateX(-Math.PI / 2), paint(night.clone().lerp(color('--ink'), 0.75), { roughness: 1, envMapIntensity: 0.3 }));
  floor.receiveShadow = true;
  floor.position.y = -0.02;
  const edge = new Mesh(new BoxGeometry(80, 0.03, 0.03), neon(color('--sun'), 1.6));
  edge.position.set(0, -0.02, 0.9);
  world.add(floor, edge);

  // Lines every metre, signs every five. They jump ahead by whole signs, so the ground never ends.
  const track = new Group();
  const line = paint(night.clone().lerp(color('--steel'), 0.35), { roughness: 1 });
  for (let metre = -20; metre <= 20; metre++) {
    const strong = metre % MARK === 0;
    const mark = new Mesh(new PlaneGeometry(strong ? 0.06 : 0.025, 1.8).rotateX(-Math.PI / 2), line);
    mark.position.set(metre, -0.012, 0);
    mark.receiveShadow = true;
    track.add(mark);
  }
  world.add(track);
  const posts = new Map(); // metre: its sign, made the first time it comes into view
  function post(metre) {
    const group = new Group();
    const text = sign(`${metre} m`, 0.8, color('--mist'));
    text.position.set(0, 2.02, 0.04);
    group.add(
      solid(new CylinderGeometry(0.025, 0.025, 1.9, 12), metal(color('--steel')), 0, 0.95),
      solid(new RoundedBoxGeometry(0.72, 0.36, 0.05, 3, 0.02), metal(color('--ink')), 0, 2.02),
      text,
    );
    group.position.set(metre, 0, -1.3);
    world.add(group);
    posts.set(metre, group);
  }

  let walker = null; // the drawing of the one that walks
  function setWalker(game, body) {
    if (walker) {
      world.remove(walker.group);
      walker.group.traverse((part) => {
        part.geometry?.dispose();
        part.material?.map?.dispose();
        part.material?.dispose();
      });
    }
    const group = new Group();
    const hips = Array.from({ length: game.first - 3 }, (_, n) => 3 + n);
    // Positions of the hips in the frame of the body, measured on the walker standing straight.
    const [cx, cy] = [(game.x[0] + game.x[1]) / 2, (game.y[0] + game.y[1]) / 2];
    const trunk = buildBody(body, game.weight, hips.map((n) => [game.x[n] - cx, 0]));
    group.add(trunk);
    const { thigh, shin, foot } = game.leg;
    const legs = Array.from({ length: game.count }, (_, n) => {
      const near = n % 2 === 0;
      const skin = metal(near ? color('--mist') : color('--steel').lerp(night, 0.45), { metalness: 0.35, roughness: 0.4 });
      const joint = near ? neon(color('--sun'), 1.5) : metal(color('--green'));
      const parts = [limb(thigh, 0.062, skin), limb(shin, 0.047, skin), new Group()];
      const ball = solid(new SphereGeometry(0.066, 20, 16), joint);
      parts[1].add(ball);
      parts[2].add(solid(new RoundedBoxGeometry(foot + 0.09, 0.07, 0.13, 4, 0.03), skin, foot / 2, 0.035));
      group.add(...parts);
      return { parts, z: (near ? 1 : -1) * (body === 'ball' ? 0.2 : 0.14) };
    });
    // Arms are only for show: they swing with the opposite leg and weigh nothing.
    const arms = body !== 'person' ? [] : legs.slice(0, 2).map(({ parts, z }) => {
      const skin = parts[0].children[0].material;
      const [upper, lower] = [limb(0.24, 0.045, skin), limb(0.22, 0.036, skin)];
      upper.position.set(0, 0.52, z * 1.8);
      lower.position.y = -0.24;
      upper.add(lower);
      trunk.add(upper);
      return { upper, lower };
    });
    world.add(group);
    walker = { group, trunk, legs, arms, rise: cy - game.y[3] };
  }

  let eye = null;
  // before holds the points one step earlier, as { x, y }; progress goes from 0 to 1 between the two.
  function draw({ before, game, progress, elapsed }) {
    const x = (i) => before.x[i] + (game.x[i] - before.x[i]) * progress;
    const y = (i) => before.y[i] + (game.y[i] - before.y[i]) * progress;
    const angle = (a, b) => Math.atan2(y(b) - y(a), x(b) - x(a));
    const lean = angle(0, 1);
    walker.trunk.position.set(
      (x(0) + x(1)) / 2 + Math.sin(lean) * walker.rise, (y(0) + y(1)) / 2 - Math.cos(lean) * walker.rise, 0,
    );
    walker.trunk.rotation.z = lean;
    walker.legs.forEach(({ parts, z }, n) => {
      const knee = game.first + 3 * n;
      const [hip, heel, toe] = [game.hip(n), knee + 1, knee + 2];
      parts[0].position.set(x(hip), y(hip), z);
      parts[0].rotation.z = angle(hip, knee) + Math.PI / 2;
      parts[1].position.set(x(knee), y(knee), z);
      parts[1].rotation.z = angle(knee, heel) + Math.PI / 2;
      parts[2].position.set(x(heel), y(heel), z);
      parts[2].rotation.z = angle(heel, toe);
    });
    walker.arms.forEach(({ upper, lower }, n) => {
      const swing = walker.legs[1 - n].parts[0].rotation.z - lean;
      upper.rotation.z = swing * 0.8;
      lower.rotation.z = 0.35 + Math.max(0, swing) * 0.6;
    });
    const middle = (x(0) + x(1)) / 2;
    // A new attempt starts back at 0: the camera follows at once instead of travelling.
    eye = eye === null || Math.abs(middle - eye) > 3 ? middle : eye + (middle - eye) * (1 - Math.exp(-elapsed / 180));
    world.position.x = FIELD / 2 - eye;
    floor.position.x = edge.position.x = eye;
    const around = Math.round(eye / MARK) * MARK;
    track.position.x = around;
    for (const near of [around - MARK, around, around + MARK, around + 2 * MARK]) if (near >= 0 && !posts.has(near)) post(near);
    look(FIELD / 2, FIELD / 2 - 3, Math.max(3.4, FIELD * Math.min(1.4, canvas.clientWidth / canvas.clientHeight) * 0.56), 1.36);
    render(canvas);
  }

  return { setWalker, draw };
}
