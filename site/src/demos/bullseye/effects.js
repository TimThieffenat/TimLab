// What a shot does, in Bullseye: the flash of the weapon and its light on the walls, the line of the bullet, and where it ends
// dust, splinters, sparks and a mark that cools down. targets.js breaks the targets.
//   const effects = createEffects(scene, camera);
//   effects.place(course, 'forest');  where it is: wood does not break like metal or stone
//   effects.finish();                the end of the course: two fountains of sparks, one on each side
//   effects.fire(from, hit);          from: where the weapon ends, a Vector3. hit: what game.shoot() gave
//   effects.update(elapsed);          at every frame, in ms
//   effects.clear();                  a new run
// Everything is made at the start, and used again and again.
import { AdditiveBlending, Color, CylinderGeometry, DodecahedronGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, Object3D, PlaneGeometry, PointLight, SphereGeometry, ShaderMaterial, Vector3 } from 'three';
import { calm } from '../../calm.js';
import { createVapor } from '../highway/vapor.js';
import { crowd } from '../parts.js';
import { color, drawnTexture, glow, haloTexture, metal, paint, ray } from '../scene.js';
import { BULL } from './game.js';

const [TRACES, MARKS, SPARKS, CHIPS, PUFFS, CASES, WISPS] = [6, 60, 160, 90, 5, 10, 24];
const FLASH = 70; // ms
const BULLET = 240; // meters per second, slow enough to be seen
const COOLS = 700; // ms, for a mark
const BLAZE = 260; // ms, for the light of a hit on what is around
const FAR = new Vector3(0, -999, 0);

// What comes off each material. chip: its color inside; long: splinters rather than crumbs; hot: how long the hole glows.
const MATTER = {
  stone: { chip: 0xa39c94, chips: 10, long: 1, sparks: 5, dust: 0.28, hot: 0.35 },
  wood: { chip: 0xc79f6e, chips: 12, long: 3.4, sparks: 0, dust: 0.1, hot: 0.12 },
  metal: { chip: 0xb9c2c4, chips: 2, long: 1.3, sparks: 24, dust: 0.05, hot: 1 },
  tar: { chip: 0x3a3d3f, chips: 12, long: 0.8, sparks: 3, dust: 0.22, hot: 0.3 },
};
// The floors, the walls, and the crates in turn, as scenery.js builds them.
const PLACES = {
  forest: ['stone', 'wood', ['wood', 'wood']],
  rooftops: ['tar', 'stone', ['metal', 'metal']],
  warehouse: ['stone', 'metal', ['metal', 'wood']],
  canyon: ['stone', 'stone', ['wood', 'wood']],
  tower: ['stone', 'stone', ['stone', 'stone']],
};

// Rock comes out of its box: what lies flat on a wall is drawn as if it were `lift.value` meters closer, to stay in sight.
const lift = { value: 0 };
function lifted(material) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.lift = lift;
    shader.vertexShader = shader.vertexShader.replace('void main() {', 'uniform float lift;\nvoid main() {').replace('#include <project_vertex>', `#include <project_vertex>
      vec4 near = projectionMatrix * vec4(mvPosition.xyz * max(0.2, 1.0 - lift / length(mvPosition.xyz)), 1.0);
      gl_Position.z = near.z / near.w * gl_Position.w;`);
  };
  material.customProgramCacheKey = () => 'lifted';
  return material;
}

// The hole of a bullet: black, with a chipped rim and cracks around it.
const hole = () => drawnTexture(128, (ctx) => {
  ctx.translate(64, 64);
  const blob = (radius, rough, style) => {
    ctx.beginPath();
    for (let n = 0; n < 18; n++) {
      const [angle, far] = [(n / 18) * 2 * Math.PI, radius * (1 - rough * Math.random())];
      ctx.lineTo(Math.cos(angle) * far, Math.sin(angle) * far);
    }
    ctx.fillStyle = style;
    ctx.fill();
  };
  const soot = ctx.createRadialGradient(0, 0, 8, 0, 0, 62);
  soot.addColorStop(0, 'rgb(0 0 0 / 0.55)');
  soot.addColorStop(1, 'rgb(0 0 0 / 0)');
  ctx.fillStyle = soot;
  ctx.fillRect(-64, -64, 128, 128);
  ctx.strokeStyle = 'rgb(0 0 0 / 0.7)';
  for (let n = 0; n < 7; n++) {
    let [x, y, angle] = [0, 0, Math.random() * 2 * Math.PI];
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let step = 0; step < 4; step++) {
      angle += (Math.random() - 0.5) * 0.8;
      ctx.lineTo((x += Math.cos(angle) * 11), (y += Math.sin(angle) * 11));
    }
    ctx.stroke();
  }
  blob(27, 0.35, 'rgb(150 150 150 / 0.85)');
  blob(18, 0.25, 'rgb(20 20 20)');
  blob(12, 0.2, 'rgb(0 0 0)');
});

// The flame at the end of the weapon: uneven tongues around a white heart, too short-lived to have a clear edge.
const flame = () => drawnTexture(128, (ctx) => {
  ctx.translate(64, 64);
  ctx.globalCompositeOperation = 'lighter';
  const puff = (x, y, wide, strength) => {
    const light = ctx.createRadialGradient(x, y, 0, x, y, wide);
    light.addColorStop(0, `rgb(255 255 255 / ${strength})`);
    light.addColorStop(1, 'rgb(255 255 255 / 0)');
    ctx.fillStyle = light;
    ctx.fillRect(-64, -64, 128, 128);
  };
  for (const [angle, long] of [[0.2, 50], [2.2, 44], [4.1, 52], [1.2, 28], [3.2, 26], [5.3, 30]]) {
    for (let step = 1; step <= 9; step++) {
      const [far, bend] = [(long * step) / 9, angle + 0.05 * step * (Math.random() - 0.5)];
      puff(Math.cos(bend) * far, Math.sin(bend) * far, 2 + 9 * (1 - step / 9.5), 0.55 * (1 - step / 10));
    }
  }
  puff(0, 0, 26, 1);
});

// A soft wisp of smoke, made of blots that hold together.
const smoke = () => drawnTexture(64, (ctx) => {
  ctx.translate(32, 32);
  for (let n = 0; n < 26; n++) {
    const [angle, far, wide] = [n * 2.4, 3.2 * Math.sqrt(n), 5 + 8 * Math.random()];
    const [x, y] = [Math.cos(angle) * far, Math.sin(angle) * far];
    const blot = ctx.createRadialGradient(x, y, 0, x, y, wide);
    blot.addColorStop(0, `rgb(255 255 255 / ${0.1 + 0.25 * Math.random()})`);
    blot.addColorStop(1, 'rgb(255 255 255 / 0)');
    ctx.fillStyle = blot;
    ctx.fillRect(-32, -32, 64, 64);
  }
});

// The line of a bullet: a bright head that flies, and a thin thread of smoke that stays a little.
const thread = (value) => new ShaderMaterial({
  side: DoubleSide,
  transparent: true,
  depthWrite: false,
  blending: AdditiveBlending,
  uniforms: { from: { value: new Vector3() }, to: { value: new Vector3() }, age: { value: 9 }, value: { value } },
  vertexShader: `
    uniform vec3 from, to;
    varying vec2 at;
    varying float far;
    void main() {
      at = vec2(position.x * 2.0, position.y + 0.5);
      vec3 middle = mix(from, to, at.y);
      vec4 seen = viewMatrix * vec4(middle, 1.0);
      vec3 side = normalize(cross((viewMatrix * vec4(to - from, 0.0)).xyz, seen.xyz));
      seen.xyz += side * at.x * (0.006 + 0.0012 * -seen.z); // never thinner than a dot of the screen
      far = at.y * distance(from, to);
      gl_Position = projectionMatrix * seen;
    }`,
  fragmentShader: `
    uniform float age;
    uniform vec3 value;
    varying vec2 at;
    varying float far;
    void main() {
      float behind = age * ${BULLET}.0 - far; // meters since the bullet went by
      float head = step(0.0, behind) * exp(-behind / 2.6);
      float smoke = step(0.0, behind) * 0.1 * exp(-age / 0.09);
      float light = (head * 1.6 + smoke) * (1.0 - at.x * at.x) * smoothstep(0.0, 1.2, far);
      if (light < 0.004) discard;
      gl_FragColor = vec4(value * light, light);
    }`,
});

export function createEffects(scene, camera) {
  const [pale, steel] = ['--mist', '--steel'].map(color);
  const warm = pale.clone().lerp(new Color(0xffa040), 0.6);
  const hues = { red: new Color(0xff3b3b), green: color('--sun') };
  const sun = scene.children.find((part) => part.isDirectionalLight && part.castShadow);
  const spot = new Object3D();
  const some = (reach) => (Math.random() - 0.5) * 2 * reach;

  const lamp = new PointLight(warm, 0, 12, 1.5); // one for both: at the weapon during its flash, then where the bullet ended
  const blaze = { at: new Vector3(), value: warm, power: 0, age: BLAZE };
  const muzzle = new Group();
  const blade = new Mesh(new PlaneGeometry(0.25, 0.25), ray({ map: flame(), color: warm.clone().multiplyScalar(1.5) }));
  const shine = glow(warm, 0.3, 0.8);
  muzzle.add(blade, shine);
  muzzle.visible = false;
  scene.add(muzzle, lamp);
  let flash = FLASH;
  // A green target was hit: the edges of the picture turn red for a moment.
  const wrong = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false, uniforms: { power: { value: 0 }, value: { value: hues.red } },
    vertexShader: 'varying vec2 at; void main() { at = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: 'uniform float power; uniform vec3 value; varying vec2 at; void main() { gl_FragColor = vec4(value * 0.5, power * smoothstep(0.75, 1.5, length(at))); }',
  }));
  wrong.frustumCulled = false;
  wrong.visible = false;
  wrong.renderOrder = 9;
  scene.add(wrong);
  let sorry = 0; // 1 when it happens, then less and less
  const mouth = new Vector3(); // seen from the camera: the flash runs along with the weapon

  const strip = new PlaneGeometry(1, 1, 1, 24);
  const traces = Array.from({ length: TRACES }, () => {
    const trace = new Mesh(strip, thread(warm.clone().lerp(pale, 0.5).multiplyScalar(1.6)));
    trace.frustumCulled = false;
    trace.visible = false;
    scene.add(trace);
    return trace;
  });

  const flat = { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 };
  const marks = crowd(scene, new PlaneGeometry(1, 1), lifted(paint(0xffffff, { map: hole(), ...flat })), MARKS, { tint: pale });
  const embers = Array.from({ length: PUFFS }, () => {
    const ember = new Mesh(new PlaneGeometry(1, 1), lifted(ray({ ...flat, map: haloTexture(), color: warm.clone().multiplyScalar(2), blending: AdditiveBlending, opacity: 0 })));
    scene.add(ember);
    return { ember, age: COOLS, hot: 1 };
  });
  const sparks = crowd(scene, new SphereGeometry(0.0068, 6, 4), new MeshBasicMaterial(), SPARKS, { tint: pale });
  const chips = crowd(scene, new DodecahedronGeometry(0.028).scale(1, 0.6, 1.3), paint(0xffffff, { flatShading: true }), CHIPS, { shadow: true, tint: steel });
  const cases = crowd(scene, new CylinderGeometry(0.0045, 0.0045, 0.024, 10), metal(0xc8a15a, { roughness: 0.3 }), CASES, { tint: pale }); // the brass that the weapon throws out
  const wisps = crowd(scene, new PlaneGeometry(1, 1), ray({ map: smoke(), blending: AdditiveBlending }), WISPS, { tint: pale }); // from a weapon that gets hot
  marks.castShadow = false;
  let heat = 0; // 1 after four quick shots
  let due = 0; // the share of a wisp still to come
  let party = 0; // ms of sparks left at the finish
  let shower = 0; // the share of a spark still to come

  const vapor = createVapor(scene, sun);
  const jets = Array.from({ length: PUFFS }, () => ({ at: new Vector3(), way: new Vector3(), left: 0, power: 0 }));

  // Things that fly: { at, v, age, life, size, heavy, floor }.
  const flying = { sparks: Array(SPARKS).fill(null), chips: Array(CHIPS).fill(null), cases: Array(CASES).fill(null), wisps: Array(WISPS).fill(null) };
  const next = { trace: 0, mark: 0, puff: 0, sparks: 0, chips: 0, cases: 0, wisps: 0 };
  const turn = (name, count) => (next[name] = (next[name] + 1) % count);
  const inside = new Color();
  const [way, normal, along, UP] = [new Vector3(), new Vector3(), new Vector3(), new Vector3(0, 1, 0)];

  function hide(mesh, n) {
    spot.position.copy(FAR);
    spot.scale.setScalar(0);
    spot.updateMatrix();
    mesh.setMatrixAt(n, spot.matrix);
    mesh.instanceMatrix.needsUpdate = true;
  }
  function clear() {
    for (let n = 0; n < MARKS; n++) hide(marks, n);
    for (const [name, mesh] of Object.entries({ sparks, chips, cases, wisps })) flying[name].forEach((_, n) => { flying[name][n] = null; hide(mesh, n); });
    for (const trace of traces) trace.visible = false;
    for (const jet of jets) jet.left = 0;
    for (const one of embers) one.age = COOLS;
    flash = FLASH;
    blaze.age = BLAZE;
    heat = party = sorry = 0;
    vapor.clear();
  }

  function throwOne(name, mesh, value, thing) {
    const n = turn(name, flying[name].length);
    flying[name][n] = { age: 0, floor: -999, spin: Math.random() * 6, ...thing };
    mesh.setColorAt(n, value);
    mesh.instanceColor.needsUpdate = true;
  }
  // Up and to the right, from the side of the weapon, with the speed of whoever runs.
  const [still, run] = [new Vector3(), new Vector3()];
  function eject() {
    along.set(some(0.2) + 1.6, 1.4 + some(0.3), 0.5).applyQuaternion(camera.quaternion).add(run);
    const from = new Vector3(0.2, -0.16, -0.42).applyMatrix4(camera.matrixWorld);
    throwOne('cases', cases, pale, { at: from, v: along.toArray(), life: 900, size: 1, heavy: 12, floor: camera.position.y - 1.62 });
  }
  const speed = (push, spread, lift = 0) => [normal.x * push + some(spread), normal.y * push + some(spread) + lift, normal.z * push + some(spread)];

  function onTarget(at, { target, off }) {
    const bull = target.red && off <= BULL;
    const value = new Color();
    if (!target.red && !calm) sorry = 1;
    const count = target.red ? (bull ? 60 : 30) : 10;
    for (let n = 0; n < count; n++) {
      value.copy(bull && n % 2 ? pale : hues.red).multiplyScalar(1.5 + 2 * Math.random());
      const push = bull ? 5 : 3;
      throwOne('sparks', sparks, value, { at: at.clone(), v: speed(1.5 + 3 * Math.random(), push, 1), life: 350 + 450 * Math.random(), size: 1 + Math.random(), heavy: 7, floor: target.floor });
    }
  }

  let ground = null; // { course, matter }
  const place = (course, name) => {
    ground = { course, matter: PLACES[name] };
    lift.value = name === 'canyon' ? 0.3 : 0.01;
  };
  function matterAt(at) {
    if (!ground) return MATTER.stone;
    const { course: { floors, walls, crates }, matter } = ground;
    const touched = (box) => [0, 1, 2].every((axis) => at.getComponent(axis) > box[axis] - 0.002 && at.getComponent(axis) < box[axis + 3] + 0.002);
    const crate = crates.findIndex(touched);
    return MATTER[crate >= 0 ? matter[2][crate % 2] : walls.some(touched) || !floors.some(touched) ? matter[1] : matter[0]];
  }

  function onWall(at, face) {
    const matter = matterAt(at);
    const n = turn('mark', MARKS);
    spot.position.copy(at).addScaledVector(normal, 0.004);
    spot.quaternion.setFromUnitVectors(along.set(0, 0, 1), normal);
    spot.rotateZ(Math.random() * 6.3);
    spot.scale.setScalar(0.24 + 0.09 * Math.random());
    spot.updateMatrix();
    marks.setMatrixAt(n, spot.matrix);
    marks.instanceMatrix.needsUpdate = true;
    marks.setColorAt(n, inside.set(matter.chip).multiplyScalar(1.5));
    marks.instanceColor.needsUpdate = true;

    const floor = face === 1 && normal.y > 0 ? at.y : at.y - 1.6;
    const value = new Color();
    for (let k = 0; k < matter.chips; k++) {
      value.set(matter.chip).multiplyScalar(0.45 + 0.5 * Math.random());
      throwOne('chips', chips, value, { at: at.clone(), v: speed(1.2 + 2.6 * Math.random(), 1.5, 1), life: 700 + 500 * Math.random(), size: 0.4 + 0.9 * Math.random(), heavy: 12, floor, long: matter.long });
    }
    // Sparks bounce off, away from where the bullet came.
    along.copy(way).reflect(normal);
    for (let k = 0; k < matter.sparks; k++) {
      value.copy(warm).multiplyScalar(1.5 + 2.5 * Math.random());
      const push = 2 + 5 * Math.random();
      throwOne('sparks', sparks, value, { at: at.clone(), v: [along.x * push + some(2), along.y * push + some(2) + 0.5, along.z * push + some(2)], life: 160 + 260 * Math.random(), size: 0.7 + 0.5 * Math.random(), heavy: 9, floor });
    }
    const puff = turn('puff', PUFFS);
    Object.assign(embers[puff], { age: 0, hot: matter.hot });
    embers[puff].ember.position.copy(at).addScaledVector(normal, 0.006);
    embers[puff].ember.quaternion.setFromUnitVectors(along.set(0, 0, 1), normal);
    Object.assign(jets[puff], { left: 90, power: matter.dust });
    jets[puff].at.copy(at).addScaledVector(normal, 0.05);
    jets[puff].way.copy(normal).multiplyScalar(0.55);
  }

  function fire(from, hit) {
    if (!hit) return;
    const at = new Vector3(...hit.at);
    mouth.copy(camera.worldToLocal(from.clone()));
    flash = calm ? FLASH : 0;
    blade.rotation.z = Math.random() * 6.3;
    blade.scale.setScalar(0.8 + 0.5 * Math.random());
    const trace = traces[turn('trace', TRACES)];
    trace.visible = true;
    trace.material.uniforms.from.value.copy(from);
    trace.material.uniforms.to.value.copy(at);
    trace.material.uniforms.age.value = 0;
    eject();
    heat = Math.min(1, heat + 0.3);
    if (hit.face < 0) return;
    way.copy(at).sub(from).normalize();
    normal.set(0, 0, 0).setComponent(hit.face, -Math.sign(way.getComponent(hit.face)) || 1);
    if (hit.target) onTarget(at, hit);
    else onWall(at, hit.face);
    const red = hit.target?.red;
    blaze.at.copy(at).addScaledVector(normal, 0.35);
    Object.assign(blaze, { age: calm ? BLAZE : 0, value: hit.target ? hues[red ? 'red' : 'green'] : warm, power: hit.target ? (red && hit.off <= BULL ? 9 : 5) : 3 * matterAt(at).hot });
  }

  const finish = () => { party = calm ? 0 : 450; };
  function celebrate(elapsed) {
    party -= elapsed;
    const { x, z, way: to, half, y } = ground.course.legs.at(-1);
    const [ax, az] = [[0, -1], [1, 0], [0, 1], [-1, 0]][to];
    const ahead = (camera.position.x - x) * ax + (camera.position.z - z) * az + 2.4; // before the last wall
    const wide = Math.min(half * 0.8, 1.4 * camera.aspect); // in sight, on a phone too
    shower += Math.min(elapsed, 50) * 0.2;
    for (; shower >= 1; shower--) {
      const n = Math.floor(Math.random() * 6);
      const side = n % 2 ? 1 : -1;
      const at = new Vector3(x + ax * ahead - az * side * wide, y + 0.05, z + az * ahead + ax * side * wide);
      inside.copy(n % 3 ? hues.green : pale).multiplyScalar(1.5 + 1.5 * Math.random());
      throwOne('sparks', sparks, inside, { at, v: [some(0.8), 3.5 + 4 * Math.random(), some(0.8)], life: 500 + 500 * Math.random(), size: 0.5 + 0.6 * Math.random(), heavy: 9, floor: y });
    }
  }

  function fly(name, mesh, elapsed, pose) {
    const time = elapsed / 1000;
    flying[name].forEach((one, n) => {
      if (!one) return;
      one.age += elapsed;
      if (one.age > one.life) {
        flying[name][n] = null;
        return hide(mesh, n);
      }
      const { at, v } = one;
      v[1] -= one.heavy * time;
      at.x += v[0] * time;
      at.y += v[1] * time;
      at.z += v[2] * time;
      if (at.y < one.floor + 0.02 && v[1] < 0) {
        at.y = one.floor + 0.02;
        v[0] *= 0.5;
        v[1] *= -0.35;
        v[2] *= 0.5;
      }
      spot.position.copy(at);
      pose(one, one.age / one.life, n);
      spot.updateMatrix();
      mesh.setMatrixAt(n, spot.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  }

  function update(elapsed) {
    if (elapsed) run.subVectors(camera.position, still).multiplyScalar(1000 / elapsed).clampLength(0, 9);
    still.copy(camera.position);
    flash += elapsed;
    const left = Math.max(0, 1 - flash / FLASH);
    muzzle.visible = left > 0;
    camera.updateMatrixWorld();
    muzzle.position.copy(mouth).applyMatrix4(camera.matrixWorld);
    muzzle.quaternion.copy(camera.quaternion);
    blade.material.opacity = left;
    shine.material.opacity = 0.7 * left;
    muzzle.scale.setScalar(0.5 + 0.5 * left);
    heat = Math.max(0, heat - elapsed / 2600);
    due += Math.max(0, heat - 0.2) * elapsed * 0.035;
    for (; due >= 1; due--) {
      throwOne('wisps', wisps, inside.setScalar(0), { at: muzzle.position.clone(), v: [run.x * 0.93 + some(0.08), run.y * 0.5 + 0.3, run.z * 0.93 + some(0.08)], life: 650 + 300 * Math.random(), size: 0.7 + 0.6 * Math.random(), heavy: 0, thick: heat });
    }
    if (party > 0) celebrate(elapsed);
    sorry = Math.max(0, sorry - elapsed / 450);
    wrong.visible = sorry > 0;
    wrong.material.uniforms.power.value = 0.55 * sorry;
    blaze.age += elapsed;
    lamp.position.copy(left ? muzzle.position : blaze.at);
    lamp.color.copy(left ? warm : blaze.value);
    lamp.intensity = left ? 16 * left ** 2 : blaze.power * Math.max(0, 1 - blaze.age / BLAZE) ** 1.5;
    for (const trace of traces) {
      const { age } = trace.material.uniforms;
      age.value += elapsed / 1000;
      trace.visible = trace.visible && age.value < 0.6;
    }
    embers.forEach((one) => {
      one.age += elapsed;
      const share = Math.max(0, 1 - one.age / COOLS);
      one.ember.visible = share > 0;
      one.ember.material.opacity = 0.9 * share ** 2 * one.hot;
      one.ember.scale.setScalar(0.16 + 0.75 * share ** 6);
    });
    fly('sparks', sparks, elapsed, ({ at, v, size }, share) => { // stretched along its way, like a real spark
      along.fromArray(v);
      const fast = along.length();
      spot.quaternion.setFromUnitVectors(UP, along.divideScalar(fast || 1));
      const thin = size * (1 - share) ** 0.6 * Math.min(1, at.distanceTo(camera.position) / 3); // or one that flies past the eyes would hide everything
      spot.scale.set(thin, thin * (1 + fast * 1.6), thin);
    });
    fly('chips', chips, elapsed, ({ spin, size, age, long }, share) => {
      spot.rotation.set(spin + age * 0.012, spin * 2 + age * 0.009, 0);
      const left = size * Math.min(1, (1 - share) * 4);
      const thin = left / Math.sqrt(long);
      spot.scale.set(thin, thin, left * long);
    });
    fly('cases', cases, elapsed, ({ spin, age }) => {
      spot.rotation.set(spin + age * 0.021, spin, 1.2 + age * 0.013);
      spot.scale.setScalar(1);
    });
    fly('wisps', wisps, elapsed, ({ spin, size, thick }, share, n) => {
      spot.quaternion.copy(camera.quaternion);
      spot.rotateZ(spin + share);
      spot.scale.setScalar(size * (0.05 + 0.24 * share ** 0.7));
      wisps.setColorAt(n, inside.copy(pale).multiplyScalar(0.3 * thick * Math.min(1, share * 8) * (1 - share) ** 1.5));
      wisps.instanceColor.needsUpdate = true;
    });
    for (const jet of jets) {
      if (jet.left <= 0) continue;
      jet.left -= elapsed;
      vapor.blow(jet.at, jet.way, jet.power, elapsed);
    }
    vapor.update(elapsed, camera, 0, FAR);
  }

  clear();
  return { place, fire, finish, update, clear };
}
