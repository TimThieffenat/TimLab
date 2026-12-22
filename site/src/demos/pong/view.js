// Draws Pong in 3D. The rules are in game.js: nothing here changes them.
import {
  AdditiveBlending, Mesh, MeshBasicMaterial, PlaneGeometry, PointLight, RingGeometry, SphereGeometry,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { color, createStage, glow, grain, metal, neon, paint } from '../scene.js';
import { PADDLE, SIZE } from './game.js';

const TRAIL = 26; // lights behind the ball
const SPARKS = 14; // per hit
const FADE = 220; // ms

// null without 3D support.
export function createPongView(canvas) {
  // A dark room, lit by the ball, the paddles and the walls.
  const stage = createStage(SIZE, 1024, { bloom: 0.55, daylight: 0.3 });
  if (!stage) return null;
  const { scene, look, render } = stage;
  const middle = SIZE / 2;

  const add = (geometry, material, x, y, z) => {
    const mesh = new Mesh(geometry, material);
    mesh.position.set(x, y, z);
    scene.add(mesh);
    return mesh;
  };
  // The floor is slightly see-through, with everything built a second time upside down below it: a cheap reflection.
  const mirrored = (geometry, material, x, y, z) => {
    const mesh = add(geometry, material, x, y, z);
    mesh.castShadow = true;
    const twin = add(geometry, material, x, -y, z);
    twin.scale.y = -1;
    return [mesh, twin];
  };
  const lamp = (value, power, reach) => {
    const light = new PointLight(value, power, reach, 1.6);
    scene.add(light);
    return light;
  };

  const floor = add(
    new PlaneGeometry(SIZE + 1, SIZE + 1),
    paint(color('--night').lerp(color('--steel'), 0.06), { roughness: 1, map: grain(3, 0.12), transparent: true, opacity: 0.86 }),
    middle, 0, middle,
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;

  const steel = metal(color('--steel').multiplyScalar(0.55), { roughness: 0.3 });
  const walls = [-0.3, SIZE + 0.3].map((z) => {
    mirrored(new RoundedBoxGeometry(SIZE + 1.4, 0.9, 0.55, 3, 0.15), steel, middle, 0.25, z);
    const tube = neon(color('--sun'));
    // On the side of the field, where the floor can catch the light.
    mirrored(new RoundedBoxGeometry(SIZE + 0.6, 0.1, 0.1, 2, 0.04), tube, middle, 0.4, z < 0 ? 0 : SIZE);
    const lights = [0.2, 0.5, 0.8].map((share) => {
      const light = lamp(color('--sun'), 0, 9);
      light.position.set(SIZE * share, 1.8, z < 0 ? 0.6 : SIZE - 0.6);
      return light;
    });
    return { tube, lights, flash: 0 };
  });
  const dash = new MeshBasicMaterial({ color: color('--green').multiplyScalar(0.9) });
  for (let z = 0.75; z < SIZE; z += 1.45) {
    const line = add(new PlaneGeometry(0.08, 0.75), dash, middle, 0.005, z + 0.35);
    line.rotation.x = -Math.PI / 2;
  }

  const paddles = ['--sun', '--sky'].map((name, player) => {
    const x = player ? SIZE - 0.5 : 0.5;
    const strip = neon(color(name));
    const inside = player ? x - 0.4 : x + 0.4;
    const parts = [
      ...mirrored(new RoundedBoxGeometry(0.8, 0.8, PADDLE, 4, 0.25), metal(color(name).multiplyScalar(0.35), { roughness: 0.25 }), x, 0.45, 0),
      ...mirrored(new RoundedBoxGeometry(0.14, 0.3, PADDLE - 0.5, 2, 0.06), strip, inside, 0.45, 0),
      ...mirrored(new RoundedBoxGeometry(0.16, 0.08, PADDLE - 0.7, 2, 0.03), strip, x, 0.86, 0),
    ];
    const light = lamp(color(name), 0, 9);
    light.position.set(player ? x - 1 : x + 1, 1.5, 0);
    return { parts: [...parts, light], strip, light, flash: 0 };
  });

  const white = color('--apple');
  const heart = new MeshBasicMaterial({ color: white.clone().multiplyScalar(1.7) });
  const balls = mirrored(new SphereGeometry(0.42, 32, 20), heart, 0, 0.5, 0);
  const shine = glow(color('--sun'), 2.6, 0.5);
  const ballLight = lamp(white.clone().lerp(color('--sun'), 0.6), 30, 12);
  ballLight.castShadow = true;
  ballLight.shadow.mapSize.set(256, 256);
  ballLight.shadow.radius = 4;
  ballLight.shadow.camera.near = 0.6; // the ball does not hide its own light
  balls[0].castShadow = false;
  const trail = Array.from({ length: TRAIL }, (_, n) => glow(color('--sun'), 1.1 * (1 - n / TRAIL) + 0.15, 0.5 * (1 - n / TRAIL) ** 1.5));
  scene.add(shine, ...trail);
  let past = [];

  // A hit throws sparks and sends a ring across the floor.
  const sparks = Array.from({ length: SPARKS }, () => {
    const spark = add(new SphereGeometry(0.06, 6, 4), new MeshBasicMaterial({ transparent: true }), 0, 0, 0);
    return Object.assign(spark, { speed: [0, 0, 0], visible: false });
  });
  const ring = add(
    new RingGeometry(0.86, 1, 64),
    new MeshBasicMaterial({ transparent: true, blending: AdditiveBlending, depthWrite: false }),
    0, 0.02, 0,
  );
  ring.rotation.x = -Math.PI / 2;
  let age = Infinity; // ms since the last hit

  look(middle, middle, SIZE + 1.9, 0);

  return {
    // Lights up what the ball has just hit: 0 and 1 are the paddles, 2 the top wall and 3 the bottom one.
    flash(what) {
      (paddles[what] ?? walls[what - 2]).flash = 1;
      const { x, z } = balls[0].position;
      const value = (what === 1 ? color('--sky') : color('--sun')).multiplyScalar(2);
      const [dx, dz] = [[1, 0], [-1, 0], [0, 1], [0, -1]][what];
      for (const spark of sparks) {
        const spread = () => (Math.random() - 0.5) * 9;
        const push = 2 + Math.random() * 6;
        spark.position.set(x, 0.5, z);
        spark.speed = [dx * push + dz * spread(), 2 + Math.random() * 4, dz * push + dx * spread()];
        spark.material.color.copy(value);
        spark.visible = true;
      }
      ring.position.set(x, 0.02, z);
      ring.material.color.copy(value);
      age = 0;
    },
    // x, y and paddles are positions in the units of the rules. jumped: the ball was put back in the middle.
    draw({ x, y, tops, jumped, elapsed }) {
      if (jumped) past = [];
      for (const ball of balls) ball.position.set(x + 0.5, Math.sign(ball.scale.y) * 0.5, y + 0.5);
      const now = balls[0].position;
      shine.position.copy(now);
      ballLight.position.set(now.x, 1.4, now.z);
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
        if (light.visible) light.position.lerpVectors(past[from], past[from + 1], (wanted - walked) / stretch);
      });

      paddles.forEach((paddle, player) => {
        for (const part of paddle.parts) part.position.z = tops[player] + PADDLE / 2;
        paddle.flash *= Math.exp(-elapsed / FADE);
        paddle.strip.emissiveIntensity = 1.6 + 4 * paddle.flash;
        paddle.light.intensity = 7 + 40 * paddle.flash;
      });
      for (const wall of walls) {
        wall.flash *= Math.exp(-elapsed / FADE);
        wall.tube.emissiveIntensity = 1.2 + 4 * wall.flash;
        for (const light of wall.lights) light.intensity = 5 + 40 * wall.flash;
      }

      age += elapsed;
      const left = Math.max(0, 1 - age / 500);
      for (const spark of sparks) {
        spark.visible = left > 0;
        spark.position.addScaledVector({ x: spark.speed[0], y: spark.speed[1], z: spark.speed[2] }, elapsed / 1000);
        spark.speed[1] -= (14 * elapsed) / 1000;
        if (spark.position.y < 0.06) spark.speed[1] = Math.abs(spark.speed[1]) * 0.5;
        spark.material.opacity = left;
      }
      ring.visible = left > 0;
      ring.scale.setScalar(0.5 + 3.5 * (1 - left));
      ring.material.opacity = 0.6 * left ** 2;
      render(canvas);
    },
  };
}
