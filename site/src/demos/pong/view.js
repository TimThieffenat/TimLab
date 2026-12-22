// Draws Pong in 3D. The rules are in game.js: nothing here changes them.
import {
  AdditiveBlending, Mesh, MeshBasicMaterial, PlaneGeometry, PointLight, RepeatWrapping, RingGeometry, SphereGeometry,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { color, createSparks, createStage, drawnTexture, floatingLights, glow, grain, metal, neon, paint } from '../scene.js';
import { PADDLE, SIZE } from './game.js';

const TRAIL = 26; // lights behind the ball
const SPARKS = 24; // per hit
const FADE = 220; // ms
const BLAST = 1500; // ms, light of a goal

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const ease = (share) => share * share * (3 - 2 * share);

// Heights of a floor of metal plates: thin seams, and a screw in each corner. Lights that pass reveal them.
function plates() {
  const texture = drawnTexture(256, (ctx) => {
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 5;
    ctx.strokeRect(0, 0, 256, 256);
    for (const x of [22, 234]) {
      for (const y of [22, 234]) {
        ctx.fillStyle = '#383838';
        ctx.beginPath();
        ctx.arc(x, y, 5, 0, 2 * Math.PI);
        ctx.fill();
      }
    }
  });
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.repeat.set((SIZE + 1) / 2.5, (SIZE + 1) / 2.5);
  texture.offset.set(-0.2, -0.2); // seams on both sides of the middle
  texture.anisotropy = 4;
  return texture;
}

// null without 3D support.
export function createPongView(canvas) {
  // A dark room, lit by the ball, the paddles and the walls.
  const stage = createStage(SIZE, 1024, { bloom: 0.55, daylight: 0.3, vignette: 0.45 });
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
    paint(color('--night').lerp(color('--steel'), 0.06), {
      roughness: 0.62, metalness: 0.35, map: grain(3, 0.12), bumpMap: plates(), bumpScale: 3, transparent: true, opacity: 0.9,
    }),
    middle, 0, middle,
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  floor.renderOrder = -1; // it is see-through: what lies on it must come after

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

  const circle = add(new RingGeometry(1.96, 2.04, 96), dash, middle, 0.005, middle);
  circle.rotation.x = -Math.PI / 2;
  // The line each player defends.
  const goals = ['--sun', '--sky'].map((name, player) => {
    const line = add(new PlaneGeometry(0.1, SIZE), new MeshBasicMaterial({ color: color(name) }), player ? SIZE + 0.2 : -0.2, 0.006, middle);
    line.rotation.x = -Math.PI / 2;
    return { line, value: color(name), flash: 0 };
  });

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
  const sparks = createSparks(scene, SPARKS);
  const float = floatingLights(scene, SIZE, 50, color('--sky'), 0.13, 0.35);
  const ring = add(
    new RingGeometry(0.86, 1, 64),
    new MeshBasicMaterial({ transparent: true, blending: AdditiveBlending, depthWrite: false }),
    0, 0.02, 0,
  );
  ring.rotation.x = -Math.PI / 2;
  let age = Infinity; // ms since the last hit
  let scored = false;

  // A goal: the ball blows up on the line, in the colour of who scored.
  const embers = createSparks(scene, 130);
  const fire = [glow(color('--sun'), 1, 0), glow(white, 1, 0)];
  const waves = [0, 130, 300].map((delay) => {
    const mesh = add(new RingGeometry(0.94, 1, 96), ring.material.clone(), 0, 0.03, 0);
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
      ctx.fillText('GOAL', 256, 256, 500);
    }),
    transparent: true, blending: AdditiveBlending, depthWrite: false,
  }), 0, 0.04, 0);
  word.rotation.x = -Math.PI / 2;
  scene.add(...fire);
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let blast = { age: Infinity, side: 0, z: middle };

  function explode(side, z) {
    const value = goals[1 - side].value;
    const x = side * SIZE;
    const inwards = side ? -1 : 1;
    blast = { age: 0, side, z };
    goals[side].flash = 1;
    embers.burst({ x, z }, value.clone().multiplyScalar(2.2), [inwards, 0], 2, BLAST);
    sparks.burst({ x, z }, white.clone().multiplyScalar(2.5), [0, 0], 1.6, 700);
    for (const { mesh } of waves) {
      mesh.position.set(x, 0.03, z);
      mesh.material.color.copy(value).multiplyScalar(1.6);
    }
    for (const light of fire) light.position.set(x, 0.8, z);
    fire[0].material.color.copy(value);
    blastLight.color.copy(value).lerp(white, 0.3);
    blastLight.position.set(x + inwards * 0.8, 2.2, z);
    word.material.color.copy(value).multiplyScalar(1.5);
    word.position.set(x + inwards * 4.6, 0.04, clamp(z, 2, SIZE - 2));
  }

  function burn(elapsed) {
    blast.age += elapsed;
    const left = Math.max(0, 1 - blast.age / BLAST);
    fire[0].scale.setScalar(4 + 9 * (1 - left ** 3));
    fire[0].material.opacity = 0.9 * left ** 2;
    fire[1].scale.setScalar(2 + 5 * (1 - left ** 4));
    fire[1].material.opacity = left ** 5;
    blastLight.intensity = 500 * left ** 3;
    for (const { mesh, delay } of waves) {
      const share = clamp((blast.age - delay) / 900, 0, 1);
      mesh.visible = share > 0 && share < 1;
      mesh.scale.setScalar(0.5 + 11 * (1 - (1 - share) ** 2));
      mesh.material.opacity = 0.7 * (1 - share) ** 2;
    }
  }

  function hit({ x, z }, value, direction) {
    sparks.burst({ x, z }, value, direction);
    ring.position.set(x, 0.02, z);
    ring.material.color.copy(value);
    age = 0;
  }

  look(middle, middle, SIZE + 1.9, 0);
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
    look(middle + (x - middle) * near + tremble(), middle + (z - middle) * near + tremble(), (SIZE + 1.9) * (1 - 0.36 * near), 0.6 * near);
  }

  return {
    // Lights up what the ball has just hit: 0 and 1 are the paddles, 2 the top wall and 3 the bottom one.
    flash(what) {
      (paddles[what] ?? walls[what - 2]).flash = 1;
      const value = (what === 1 ? color('--sky') : color('--sun')).multiplyScalar(2);
      hit(balls[0].position, value, [[1, 0], [-1, 0], [0, 1], [0, -1]][what]);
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
      if (jumped && !scored && past.length && Math.abs(past[0].x - middle) > middle - 1.5) {
        explode(past[0].x > middle ? 1 : 0, past[0].z);
      }
      scored = jumped;
      if (jumped) past = [];
      // The next ball grows in the middle at the end of the film.
      const grown = Math.max(0.001, ease(clamp(1 - waiting / 0.25, 0, 1)));
      for (const ball of balls) {
        const up = Math.sign(ball.scale.y);
        ball.position.set(x + 0.5, up * 0.5, y + 0.5);
        ball.scale.set(grown, up * grown, grown);
      }
      shine.scale.setScalar(2.6 * grown);
      ballLight.intensity = 30 * grown;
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
        // The one that let the ball through is shaken by the blast.
        const jolt = player === blast.side && !calm ? 0.5 * Math.exp(-blast.age / 350) * Math.sin(blast.age / 28) : 0;
        for (const part of paddle.parts) part.position.z = tops[player] + PADDLE / 2 + jolt;
        paddle.flash *= Math.exp(-elapsed / FADE);
        paddle.strip.emissiveIntensity = 1.6 + 4 * paddle.flash;
        paddle.light.intensity = 7 + 40 * paddle.flash;
      });
      for (const wall of walls) {
        wall.flash *= Math.exp(-elapsed / FADE);
        wall.tube.emissiveIntensity = 1.2 + 4 * wall.flash;
        for (const light of wall.lights) light.intensity = 5 + 40 * wall.flash;
      }

      for (const goal of goals) {
        goal.flash *= Math.exp(-elapsed / (2 * FADE));
        goal.line.material.color.copy(goal.value).multiplyScalar(0.35 + 5 * goal.flash);
      }

      float();
      sparks.update(elapsed);
      embers.update(elapsed);
      burn(elapsed);
      film(waiting);
      age += elapsed;
      const left = Math.max(0, 1 - age / 500);
      ring.visible = left > 0;
      ring.scale.setScalar(0.5 + 3.5 * (1 - left));
      ring.material.opacity = 0.6 * left ** 2;
      render(canvas);
    },
  };
}
