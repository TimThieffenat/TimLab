// Draws Pong in 3D, flat and seen from above. The rules are in game.js: nothing here changes them.
// The floor is made of small tiles that heat up where the ball passes and cool down behind it. Hits send waves across them.
import { t } from '../../translate.js';
import {
  AdditiveBlending, Color, InstancedBufferAttribute, InstancedMesh, Mesh, MeshBasicMaterial, Object3D, PlaneGeometry, PointLight,
  RingGeometry, SphereGeometry,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { color, createSparks, createStage, drawnTexture, glow, metal, neon, paint } from '../scene.js';
import { PADDLE, SIZE } from './game.js';

const TILE = 1; // side of a tile
const BORDER = 2; // tiles go on that far around the field, and fade out
const WIDTH = SIZE + 2 * BORDER;
const COOLING = 420; // ms
const TRAIL = 22; // lights behind the ball
const FADE = 220; // ms, light of a hit
const BLAST = 1500; // ms, light of a goal

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const ease = (share) => share * share * (3 - 2 * share);

// null without 3D support.
export function createPongView(canvas) {
  const stage = createStage(SIZE, 1024, { bloom: 0.5, daylight: 0.42, vignette: 0.4 });
  if (!stage) return null;
  const { scene, look, render } = stage;
  const middle = SIZE / 2;
  const players = [color('--sun'), color('--mist')];
  const white = color('--apple');

  const add = (geometry, material, x, y, z) => {
    const mesh = new Mesh(geometry, material);
    mesh.position.set(x, y, z);
    scene.add(mesh);
    return mesh;
  };
  const flat = (geometry, value, x, y, z) => {
    const mesh = add(geometry, new MeshBasicMaterial({ color: value }), x, y, z);
    mesh.rotation.x = -Math.PI / 2;
    return mesh;
  };
  const lamp = (value, power, reach) => {
    const light = new PointLight(value, power, reach, 1.6);
    scene.add(light);
    return light;
  };

  // The floor. heat is the light that each tile gives, on top of the light it receives.
  const across = Math.round(WIDTH / TILE);
  const heat = new Float32Array(across * across * 3); // with the waves
  const own = new Float32Array(across * across * 3); // left by the ball
  const heatOfTiles = new InstancedBufferAttribute(heat, 3);
  const stone = paint(0xffffff, { roughness: 0.55, metalness: 0.5 });
  stone.onBeforeCompile = (shader) => {
    shader.vertexShader = `attribute vec3 heat;\nvarying vec3 warm;\nvarying vec2 onTile;\n${shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      warm = heat;
      onTile = position.xz;`)}`;
    shader.fragmentShader = `varying vec3 warm;\nvarying vec2 onTile;\n${shader.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      // The light comes from below: stronger along the edges of the tile.
      totalEmissiveRadiance += warm * mix(0.45, 1.7, smoothstep(0.25, 0.48, max(abs(onTile.x), abs(onTile.y))));`)}`;
  };
  const floor = new InstancedMesh(new RoundedBoxGeometry(TILE * 0.965, 0.3, TILE * 0.965, 2, 0.05).setAttribute('heat', heatOfTiles), stone, across * across);
  floor.receiveShadow = true;
  floor.frustumCulled = false;
  scene.add(floor);
  const places = [];
  const dark = color('--night').lerp(color('--ink'), 0.3);
  // Each half leans to the color of its player.
  const shadeAt = (x) => dark.clone().lerp(x < middle ? color('--green') : color('--steel'), 0.05 + 0.2 * Math.abs(x / middle - 1) ** 1.5);
  const outside = color('--ink');
  const spot = new Object3D();
  for (let n = 0; n < across * across; n++) {
    const x = ((n % across) + 0.5) * TILE - BORDER;
    const z = (Math.floor(n / across) + 0.5) * TILE - BORDER;
    const out = Math.max(-x, x - SIZE, -z, z - SIZE, 0); // from the edge of the field
    places.push({ x, z, inside: !out });
    spot.position.set(x, out ? -0.3 : -0.15, z);
    spot.updateMatrix();
    floor.setMatrixAt(n, spot.matrix);
    floor.setColorAt(n, out ? outside.clone().multiplyScalar(1 - out / BORDER) : shadeAt(x).multiplyScalar(0.88 + Math.random() * 0.24));
  }
  const waves = []; // { x, z, age, value, power, speed }: rings of heat that spread
  const wave = (x, z, value, power, speed = 0.016) => {
    waves.push({ x, z, age: 0, value, power, speed });
    if (waves.length > 6) waves.shift();
  };

  // Markings, thin and smooth above the tiles.
  const chalk = color('--steel').multiplyScalar(0.75);
  flat(new PlaneGeometry(0.06, SIZE), chalk, middle, 0.006, middle);
  flat(new RingGeometry(2.47, 2.53, 96), chalk, middle, 0.006, middle);
  flat(new RingGeometry(0, 0.16, 32), chalk, middle, 0.007, middle);
  // The line each player defends.
  const goals = players.map((value, player) => ({ line: flat(new PlaneGeometry(0.12, SIZE), value, player * SIZE, 0.012, middle), value, flash: 0 }));

  // Two rails with a line of light, which the ball bounces on.
  const rail = metal(color('--steel').multiplyScalar(0.8), { roughness: 0.3 });
  const walls = [-0.32, SIZE + 0.32].map((z) => {
    const tube = neon(color('--sun'));
    const bar = add(new RoundedBoxGeometry(SIZE + 1.1, 0.75, 0.5, 4, 0.2), rail, middle, 0.2, z);
    bar.castShadow = bar.receiveShadow = true;
    add(new RoundedBoxGeometry(SIZE + 0.5, 0.06, 0.1, 2, 0.03), tube, middle, 0.57, z);
    for (const x of [-0.3, SIZE + 0.3]) add(new RoundedBoxGeometry(0.62, 0.95, 0.72, 4, 0.16), metal(color('--night')), x, 0.25, z).castShadow = true;
    return { tube, flash: 0 };
  });

  const paddles = players.map((value, player) => {
    const x = player ? SIZE - 0.5 : 0.5;
    const inward = player ? -1 : 1;
    const strip = neon(player ? color('--sky') : value);
    const shell = metal(value.clone().multiplyScalar(player ? 0.6 : 0.75), { metalness: 0.3, roughness: 0.3 });
    const core = metal(color('--ink'), { roughness: 0.3 });
    const parts = [
      add(new RoundedBoxGeometry(0.62, 0.7, PADDLE, 6, 0.28), shell, x - inward * 0.06, 0.4, 0),
      add(new RoundedBoxGeometry(0.2, 0.1, PADDLE - 0.9, 3, 0.05), core, x - inward * 0.06, 0.74, 0),
      add(new RoundedBoxGeometry(0.16, 0.5, PADDLE - 0.35, 4, 0.08), strip, x + inward * 0.27, 0.4, 0),
    ];
    parts[0].castShadow = true;
    const light = lamp(value, 0, 9);
    light.position.set(x + inward * 1.4, 2.6, 0);
    return { parts: [...parts, light], strip, light, flash: 0 };
  });

  const ball = add(new SphereGeometry(0.42, 40, 28), new MeshBasicMaterial({ color: white.clone().multiplyScalar(1.6) }), 0, 0.5, 0);
  const shine = glow(white, 2.4, 0.4);
  const ballLight = lamp(white, 26, 11);
  // The trail takes the color of the last player who hit the ball.
  const trail = Array.from({ length: TRAIL }, (_, n) => glow(white, 1.15 * (1 - n / TRAIL) + 0.12, 0.42 * (1 - n / TRAIL) ** 1.4));
  scene.add(shine, ...trail);
  const tint = new Color(white);
  let past = [];

  const sparks = createSparks(scene, 24);
  let scored = false;

  // A goal: the ball blows up on the line, in the color of who scored.
  const embers = createSparks(scene, 130);
  const fire = [glow(white, 1, 0), glow(white, 1, 0)];
  const rings = [0, 130, 300].map((delay) => {
    const mesh = add(new RingGeometry(0.94, 1, 96), new MeshBasicMaterial({ transparent: true, blending: AdditiveBlending, depthWrite: false }), 0, 0.03, 0);
    mesh.rotation.x = -Math.PI / 2;
    return { mesh, delay };
  });
  const blastLight = lamp(white, 0, 30);
  const word = add(new PlaneGeometry(6.4, 6.4), new MeshBasicMaterial({
    map: drawnTexture(512, (ctx) => {
      ctx.fillStyle = '#fff';
      ctx.font = `800 170px ${getComputedStyle(document.documentElement).getPropertyValue('--display')}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(t('GOAL'), 256, 256, 500);
    }),
    transparent: true, blending: AdditiveBlending, depthWrite: false,
  }), 0, 0.04, 0);
  word.rotation.x = -Math.PI / 2;
  scene.add(...fire);
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let blast = { age: Infinity, side: 0, z: middle };

  function explode(side, z) {
    const value = players[1 - side];
    const x = side * SIZE;
    const inward = side ? -1 : 1;
    blast = { age: 0, side, z };
    goals[side].flash = 1;
    wave(x, z, value, 1.6, 0.013);
    embers.burst({ x, z }, value.clone().multiplyScalar(2.2), [inward, 0], 2, BLAST);
    sparks.burst({ x, z }, white.clone().multiplyScalar(2.5), [0, 0], 1.6, 700);
    for (const { mesh } of rings) {
      mesh.position.set(x, 0.03, z);
      mesh.material.color.copy(value).multiplyScalar(1.4);
    }
    for (const light of fire) light.position.set(x, 0.8, z);
    fire[0].material.color.copy(value);
    blastLight.color.copy(value).lerp(white, 0.3);
    blastLight.position.set(x + inward * 0.8, 2.2, z);
    word.material.color.copy(value).multiplyScalar(1.5);
    word.position.set(x + inward * 4.6, 0.04, clamp(z, 2, SIZE - 2));
  }

  function burn(elapsed) {
    blast.age += elapsed;
    const left = Math.max(0, 1 - blast.age / BLAST);
    fire[0].scale.setScalar(4 + 9 * (1 - left ** 3));
    fire[0].material.opacity = 0.65 * left ** 2;
    fire[1].scale.setScalar(2 + 3 * (1 - left ** 4));
    fire[1].material.opacity = left ** 5;
    blastLight.intensity = 200 * left ** 3;
    for (const { mesh, delay } of rings) {
      const share = clamp((blast.age - delay) / 900, 0, 1);
      mesh.visible = share > 0 && share < 1;
      mesh.scale.setScalar(0.5 + 11 * (1 - (1 - share) ** 2));
      mesh.material.opacity = 0.6 * (1 - share) ** 2;
    }
  }

  function warmUp(elapsed, x, z, strength) {
    const kept = Math.exp(-elapsed / COOLING);
    for (const one of waves) one.age += elapsed;
    while (waves.length && waves[0].age > 1600) waves.shift();
    places.forEach((place, n) => {
      if (!place.inside) return;
      const near = strength * clamp(1.6 - Math.hypot(place.x - x, place.z - z) / 0.8, 0, 1);
      const [i, j, k] = [3 * n, 3 * n + 1, 3 * n + 2];
      let r = (own[i] = Math.max(own[i] * kept, near * tint.r));
      let g = (own[j] = Math.max(own[j] * kept, near * tint.g));
      let b = (own[k] = Math.max(own[k] * kept, near * tint.b));
      for (const { x: wx, z: wz, age, value, power, speed } of waves) {
        const gap = Math.abs(Math.hypot(place.x - wx, place.z - wz) - age * speed);
        if (gap > 1.1) continue;
        const lift = power * (1 - gap / 1.1) * Math.exp(-age / 330) * 0.6;
        r += lift * value.r;
        g += lift * value.g;
        b += lift * value.b;
      }
      heat[i] = r;
      heat[j] = g;
      heat[k] = b;
    });
    heatOfTiles.needsUpdate = true;
  }

  const wide = SIZE + 2.1;
  look(middle, middle, wide, 0);
  let filming = false;

  // The camera swoops down to the goal, shakes, then goes back up. left goes from 1 to 0.
  function film(left) {
    word.visible = left > 0;
    if (left > 0) {
      const spent = 1 - left;
      word.material.opacity = ease(clamp(spent / 0.12, 0, 1)) * ease(clamp(left / 0.3, 0, 1));
      word.scale.setScalar(calm ? 1 : 0.7 + 0.3 * ease(clamp(spent / 0.15, 0, 1)) + 0.1 * spent);
    }
    if (calm || (!left && !filming)) return;
    filming = left > 0;
    const near = ease(clamp((1 - left) / 0.16, 0, 1)) * ease(clamp(left / 0.32, 0, 1));
    const shake = 0.35 * Math.max(0, 1 - blast.age / 600) ** 2;
    const tremble = () => (Math.random() - 0.5) * 2 * shake;
    const [x, z] = [blast.side ? SIZE - 4.2 : 4.2, clamp(blast.z, 4, SIZE - 4)];
    look(middle + (x - middle) * near + tremble(), middle + (z - middle) * near + tremble(), wide * (1 - 0.36 * near), 0.6 * near);
  }

  return {
    // Lights up what the ball has just hit: 0 and 1 are the paddles, 2 the top wall and 3 the bottom one.
    flash(what) {
      (paddles[what] ?? walls[what - 2]).flash = 1;
      if (what < 2) tint.copy(players[what]);
      const { x, z } = ball.position;
      wave(x, z, tint.clone(), what < 2 ? 0.65 : 0.45);
      sparks.burst({ x, z }, tint.clone().multiplyScalar(2), [[1, 0], [-1, 0], [0, 1], [0, -1]][what]);
    },
    // The ball has crossed the line of player side, z tiles down. Without this call, draw() finds out by itself.
    goal(side, z) {
      explode(side, z);
      scored = true;
    },
    // x, y and paddles are positions in the units of the rules. jumped: the ball was put back in the middle.
    // film: from 1 to 0 while the game waits for the end of the explosion.
    draw({ x, y, tops, jumped, elapsed, film: waiting = 0 }) {
      // A point: the ball bursts on the line it has crossed.
      if (jumped && !scored && past.length && Math.abs(past[0].x - middle) > middle - 1.5) explode(past[0].x > middle ? 1 : 0, past[0].z);
      if (jumped && !scored) tint.copy(white);
      scored = jumped;
      if (jumped) past = [];
      // The next ball grows in the middle at the end of the film.
      const grown = Math.max(0.001, ease(clamp(1 - waiting / 0.25, 0, 1)));
      ball.position.set(x + 0.5, 0.5, y + 0.5);
      ball.scale.setScalar(grown);
      const now = ball.position;
      shine.position.copy(now);
      shine.scale.setScalar(2.4 * grown);
      shine.material.color.copy(tint);
      ballLight.position.set(now.x, 1.5, now.z);
      ballLight.color.copy(tint).lerp(white, 0.5);
      ballLight.intensity = 26 * grown;
      past.unshift(now.clone());
      // The trail covers the same distance whatever the speed of the screen.
      past.length = Math.min(past.length, 60);
      let from = 0; // spot of the past just before the light being placed
      let walked = 0; // from the ball to that spot
      trail.forEach((light, n) => {
        const wanted = (n + 1) * 0.16;
        let stretch = 0;
        while (from + 1 < past.length && walked + (stretch = past[from].distanceTo(past[from + 1])) < wanted) {
          walked += stretch;
          from++;
        }
        light.visible = from + 1 < past.length;
        light.material.color.copy(tint);
        if (light.visible) light.position.lerpVectors(past[from], past[from + 1], (wanted - walked) / stretch);
      });

      paddles.forEach((paddle, player) => {
        // The one that let the ball through is shaken by the blast.
        const jolt = player === blast.side && blast.age < BLAST && !calm ? 0.5 * Math.exp(-blast.age / 350) * Math.sin(blast.age / 28) : 0;
        for (const part of paddle.parts) part.position.z = tops[player] + PADDLE / 2 + jolt;
        paddle.flash *= Math.exp(-elapsed / FADE);
        paddle.strip.emissiveIntensity = 1.6 + 2.5 * paddle.flash;
        paddle.light.intensity = 16 + 40 * paddle.flash;
      });
      for (const wall of walls) {
        wall.flash *= Math.exp(-elapsed / FADE);
        wall.tube.emissiveIntensity = 1.8 + 4 * wall.flash;
      }
      for (const goal of goals) {
        goal.flash *= Math.exp(-elapsed / (2 * FADE));
        goal.line.material.color.copy(goal.value).multiplyScalar(0.6 + 5 * goal.flash);
      }

      warmUp(elapsed, now.x, now.z, 0.55 * grown);
      sparks.update(elapsed);
      embers.update(elapsed);
      burn(elapsed);
      film(waiting);
      render(canvas);
    },
  };
}
