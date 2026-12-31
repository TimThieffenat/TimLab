// Draws Bullseye in first person. The rules are in game.js: nothing here changes them.
//   const view = createBullseyeView(canvas);          null without 3D support
//   view.setCourse(course, 'canyon');                 the place it is in, see scenery.js
//   view.reset(game);                                 a new run on this course
//   view.fire(hit);                                   what game.shoot() found
//   view.draw({ game, progress, elapsed, ghost });    ghost: { x, y, z, yaw } of the best run, or null
import { AdditiveBlending, CanvasTexture, Group, Mesh, MeshBasicMaterial, PlaneGeometry, ShaderMaterial, Shape, ShapeGeometry, Vector3 } from 'three';
import { calm } from '../../calm.js';
import { t } from '../../translate.js';
import { add, box, discard, merged, plant } from '../parts.js';
import { color, createStage, lettering, metal, neon } from '../scene.js';
import { buildSoldier } from '../soldier/body.js';
import { line } from './bot.js';
import { createEffects } from './effects.js';
import { SPEED } from './game.js';
import { buildScenery } from './scenery.js';
import { createTargets } from './targets.js';
import { buildWeapon } from './weapon.js';

export function createBullseyeView(canvas) {
  const stage = createStage(40, 2048, { bloom: 0.35, daylight: 0.65, vignette: 0.3, air: { sun: [-0.6, 0.14, -1], haze: 0.8, flat: true, meters: 25, power: 0.6 } });
  if (!stage) return null;
  const { scene, camera, render } = stage;
  const [night, steel, bright, mist] = ['--night', '--steel', '--sun', '--mist'].map(color);
  Object.assign(camera, { near: 0.06, far: 400 });
  camera.rotation.order = 'YXZ';

  const weapon = buildWeapon();
  camera.add(weapon.body);
  scene.add(camera);
  const targets = createTargets(scene);
  const effects = createEffects(scene, camera);

  // The best run, as a runner made of light, brighter on its edges.
  const ghostly = new ShaderMaterial({
    blending: AdditiveBlending,
    uniforms: { tint: { value: bright } },
    vertexShader: `varying vec3 out_, eye;
      void main() {
        vec4 place = modelViewMatrix * vec4(position, 1.0);
        out_ = normalMatrix * normal;
        eye = -place.xyz;
        gl_Position = projectionMatrix * place;
      }`,
    fragmentShader: `uniform vec3 tint;
      varying vec3 out_, eye;
      void main() {
        float edge = 1.0 - abs(dot(normalize(out_), normalize(eye)));
        gl_FragColor = vec4(tint * (0.07 + 0.6 * edge * edge), 1.0);
      }`,
  });
  const ghostRun = buildSoldier({ armed: true, materials: Object.fromEntries(['dark', 'plate', 'rubber', 'leather', 'light', 'glass'].map((name) => [name, ghostly])) });
  const ghostBody = ghostRun.body;
  // Its depth is drawn before it, or the light of all its parts would add up.
  const depth = new MeshBasicMaterial({ colorWrite: false });
  const parts = [];
  ghostBody.traverse((part) => { if (part.isMesh) parts.push(part); });
  for (const part of parts) {
    part.material = ghostly;
    part.add(Object.assign(new Mesh(part.geometry, depth), { renderOrder: -1 }));
  }
  stage.front.add(ghostBody);
  function runGhost({ x, y, z, yaw }, elapsed) {
    const [dx, dy, dz] = [x - ghostBody.position.x, y - ghostBody.position.y, z - ghostBody.position.z];
    const step = (SPEED * elapsed) / 1000; // the longest it can do in that time
    if (elapsed) ghostRun.pose(elapsed, Math.hypot(dx, dz) > 3 * step ? {} : { // it was somewhere else
      ahead: (-dx * Math.sin(yaw) - dz * Math.cos(yaw)) / step, side: (dx * Math.cos(yaw) - dz * Math.sin(yaw)) / step, air: Math.abs(dy) > 0.3 * step,
    });
    ghostBody.position.set(x, y, z);
    ghostBody.rotation.y = yaw;
  }

  let scenery;
  let marks = new Group();
  function setCourse(course, name) {
    scenery?.dispose();
    discard(marks);
    scenery = buildScenery(stage, course, name);
    effects.place(course, name);
    marks = new Group();
    // Arrows on the floor show the way, with none above a hole or inside a crate.
    const arrow = new ShapeGeometry(new Shape([[-0.22, 0.02], [0, -0.2], [0.22, 0.02], [0.22, 0.14], [0, -0.08], [-0.22, 0.14]].map(([x, y]) => new Vector3(x, -y)))).rotateX(-Math.PI / 2);
    const spots = [];
    const points = line(course);
    for (let n = 1; n < points.length; n++) {
      const [[x0, z0], [x1, z1]] = [points[n - 1], points[n]];
      const long = Math.hypot(x1 - x0, z1 - z0);
      for (let at = 0.8; at < long; at += 1.6) {
        const [x, z] = [x0 + ((x1 - x0) * at) / long, z0 + ((z1 - z0) * at) / long];
        const under = course.boxes.filter((b) => x > b[0] + 0.25 && x < b[3] - 0.25 && z > b[2] + 0.25 && z < b[5] - 0.25);
        const leg = course.legs.findLast((one) => points[n - 1][2] + at >= one.s - 0.01);
        const top = Math.max(...under.filter((b) => b[1] <= leg.y + 0.1).map((b) => b[4]));
        if (top > leg.y - 0.1 && top < leg.y + 1.2) spots.push({ x, y: top + 0.012, z, turn: Math.atan2(-(x1 - x0), -(z1 - z0)) });
      }
    }
    plant(marks, arrow, neon(bright, 0.75), spots).castShadow = false;
    const last = course.legs.at(-1);
    const across = last.way % 2;
    const [ax, az] = [[0, -1], [1, 0], [0, 1], [-1, 0]][last.way];
    const first = course.legs[0];
    marks.add(gate(t('Start'), first.half, false).translateZ(-5));
    const end = gate(t('Finish'), last.half, true);
    end.position.set(last.x + ax * (course.long - last.s), last.y, last.z + az * (course.long - last.s));
    end.rotation.y = across ? (last.way === 1 ? -Math.PI / 2 : Math.PI / 2) : last.way ? Math.PI : 0;
    marks.add(end);
    scene.add(marks);
  }

  // Two posts, a beam with a word on it, and squares on the floor.
  function gate(word, half, squares) {
    const group = new Group();
    add(group, merged([-1, 1].flatMap((side) => [
      box(0.16, 3.7, 0.16, side * (half - 0.09), 1.85), box(0.26, 0.24, 0.26, side * (half - 0.13), 0.12), // the posts and their feet
      box(0.1, 0.1, 0.5, side * (half - 0.09), 3.62), // what holds the lamps
    ]).concat(box(2 * half - 0.3, 0.76, 0.1, 0, 3.12), box(2 * half, 0.09, 0.2, 0, 3.56), box(2 * half, 0.09, 0.2, 0, 2.7))), metal(night.clone().lerp(steel, 0.3), { roughness: 0.5 }));
    const glows = add(group, merged([-half + 0.17, half - 0.17].map((x) => box(0.02, 2.3, 0.05, x, 1.42)).concat(box(2 * half - 0.4, 0.02, 0.05, 0, 2.65))), neon(bright, 1.6));
    glows.castShadow = false;
    const board = document.createElement('canvas');
    [board.width, board.height] = [512, 128];
    const ctx = board.getContext('2d');
    ctx.font = lettering(92);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff';
    ctx.fillText(word, 256, 68);
    const sign = new MeshBasicMaterial({ map: new CanvasTexture(board), color: mist, transparent: true });
    for (const side of [0, Math.PI]) group.add(new Mesh(new PlaneGeometry(2.6, 0.65).translate(0, 3.11, 0.055).rotateY(side), sign));
    if (squares) {
      const size = 0.4;
      const count = Math.floor((2 * half - 0.3) / size);
      const tiles = Array.from({ length: 2 * count }, (_, n) => ({ x: ((n % count) - (count - 1) / 2) * size, y: 0.014, z: (Math.floor(n / count) - 0.5) * size, odd: (n + Math.floor(n / count)) % 2 }));
      plant(group, new PlaneGeometry(size, size).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: mist }), tiles.filter(({ odd }) => odd));
    }
    return group;
  }

  const muzzle = new Vector3();
  const fire = (hit) => {
    weapon.kick();
    camera.updateMatrixWorld();
    weapon.muzzle.getWorldPosition(muzzle);
    effects.fire(muzzle, hit);
  };

  let was = null; // where it looked, for the hands to follow a little late
  let ended = false;
  let [stair, walked, landing, before] = [0, 0, 0, 0];
  function reset(game) {
    targets.set(game.targets);
    effects.clear();
    was = null;
    stair = landing = 0;
    before = game.y;
  }

  // soft: nobody holds the mouse, whose moves come between two steps, so the eyes glide from one step to the next.
  function draw({ game, progress, elapsed, ghost = null, soft = false }) {
    const ease = (ms) => 1 - Math.exp(-elapsed / ms);
    const [x, y, z] = game.eye(progress);
    const glide = soft && was ? ease(40) : 1;
    const from = was ?? [game.yaw, game.pitch];
    const gaze = [from[0] + Math.atan2(Math.sin(game.yaw - from[0]), Math.cos(game.yaw - from[0])) * glide, from[1] + (game.pitch - from[1]) * glide];
    const speed = Math.min(1, Math.hypot(game.vx, game.vz) / SPEED);
    const side = (game.vx * Math.cos(game.yaw) - game.vz * Math.sin(game.yaw)) / SPEED;
    // A stair or a landing moves the eyes softly.
    if (!game.air && Math.abs(game.y - before) > 0.12 && Math.abs(game.y - before) < 0.4) stair += before - game.y;
    if (game.vy < -5) landing = 1;
    before = game.y;
    stair += (0 - stair) * ease(60);
    const dip = game.air || calm ? 0 : 0.09 * Math.sin(Math.PI * landing);
    if (!game.air) landing += (0 - landing) * ease(90);
    if (!game.air) walked += elapsed * 0.0098 * speed;
    const bob = calm ? 0 : speed * (game.air ? 0 : 1);
    camera.position.set(x, y + stair - dip + 0.03 * bob * Math.sin(2 * walked), z);
    camera.rotation.set(gaze[1], gaze[0], calm ? 0 : -0.012 * side);
    const upright = canvas.clientHeight > canvas.clientWidth;
    const field = (upright ? 75 : 62) + (calm ? 0 : 3 * speed);
    if (Math.abs(camera.fov - field) > 0.01) {
      camera.fov += (field - camera.fov) * (was ? ease(200) : 1);
      camera.updateProjectionMatrix();
    }
    const turn = elapsed ? [Math.atan2(Math.sin(from[0] - gaze[0]), Math.cos(from[0] - gaze[0])), gaze[1] - from[1]] : [0, 0];
    was = gaze;
    weapon.update(elapsed, { speed: game.air ? 0 : speed, side, fall: -game.vy * (game.air ? 1 : 0), turn, ready: game.ready });
    ghostBody.visible = Boolean(ghost) && Math.hypot(ghost.x - x, ghost.z - z) > 1.2;
    if (ghost) runGhost(ghost, elapsed);
    if (game.done && !ended) effects.finish();
    ended = game.done;
    targets.draw(game, progress, elapsed);
    effects.update(elapsed);
    scenery?.update(elapsed, camera);
    render(canvas);
  }

  return { setCourse, reset, fire, draw, camera };
}
