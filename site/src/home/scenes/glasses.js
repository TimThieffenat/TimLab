// TDK InvenSense: smart glasses that switch on when someone puts them on, and off when they come off.
import { DirectionalLight, Euler, PointLight, Quaternion, Vector3 } from 'three';
import { color, drawnTexture } from '../../demos/scene.js';
import { buildGlasses } from './frames.js';
import { ease, mix } from './parts.js';
import { createPerson, growPerson } from './person.js';

const LOOP = 10; // seconds

export const still = 4.6;
export const size = 4;
export const light = { bloom: 0.3, daylight: 0.6 };

const GRIP = new Vector3(0.735, 0.075, -0.31); // where a hand holds the glasses
const HELD = { at: new Vector3(0, -0.98, 1.5), turn: new Quaternion().setFromEuler(new Euler(0.42, 0, 0.06)) };

export const prepare = growPerson;

export function create({ scene, sun, look }) {
  const person = createPerson();
  const { group } = person;
  const { glasses, lens, led } = buildGlasses();
  group.add(glasses);
  const glow = new PointLight(color('--sun').lerp(color('--mist'), 0.35), 0, 5);
  glow.position.set(0, -0.3, 1.3); // far enough to reach the cheeks as much as the nose
  glasses.add(glow);
  group.scale.setScalar(0.84);
  group.position.set(2, 0.42, 2);
  scene.add(group);
  // A photo studio: a large light in front, on the left, and two behind that draw the outline.
  sun.position.set(-1.2, 6.5, 7.5);
  sun.target.position.set(2, 0, 2);
  sun.intensity = 2.1;
  sun.shadow.intensity = 0.55; // the shadow of a hand on the cheeks would look like a beard
  sun.shadow.radius *= 2.2;
  for (const [power, ...from] of [[1.8, 6, 3, -5], [1.3, -3, 3, -6]]) {
    const rim = new DirectionalLight(color('--mist'), power);
    rim.position.set(...from);
    rim.target = group;
    scene.add(rim);
  }
  scene.background = drawnTexture(512, (ctx) => {
    // A lamp on the wall behind the shoulders, that fades toward the edges.
    const wall = ctx.createRadialGradient(262, 300, 10, 262, 300, 350);
    const [ink, night, steel] = ['--ink', '--night', '--steel'].map(color);
    for (let far = 0; far <= 1; far += 0.1) wall.addColorStop(far, `#${ink.clone().lerp(night.clone().lerp(steel, 0.17), (1 - far) ** 1.6).getHexString()}`);
    ctx.fillStyle = wall;
    ctx.fillRect(0, 0, 512, 512);
    for (let n = 0; n < 60000; n++) { // grain, or the steps between so dark shades would show
      ctx.fillStyle = n % 2 ? 'rgb(255 255 255 / 0.012)' : 'rgb(0 0 0 / 0.03)';
      ctx.fillRect(Math.random() * 512, Math.random() * 512, 1, 1);
    }
  });
  scene.background.colorSpace = 'srgb';
  look(2, 2, 5.5, 1.5);

  const [grip, held, HEAD] = [new Vector3(), new Quaternion(), person.head.position];
  const limbs = [1, -1].map((side) => ({
    side,
    rest: new Vector3(side * 1.7, -4.2, 1.2),
    turn: person.turn(side, new Vector3(side * -0.3, 0.95, 0.05), new Vector3(side * 0.85, 0.3, 0.42)),
    pole: new Vector3(side * 0.9, -1, 0),
  }));
  return (seconds) => {
    const t = seconds % LOOP;
    // The way of the glasses: 0 in the hands, 1 in front of the eyes, then `on` slides them over the ears.
    const near = ease(t, 0.7, 2) - ease(t, 8.1, 9.3);
    const on = ease(t, 1.9, 2.8) - ease(t, 7.3, 8.2);
    const light = ease(t, 2.9, 3.4) * (1 - ease(t, 7.1, 7.4));
    const free = ease(t, 2.9, 3.7) * (1 - ease(t, 6.2, 7.1)); // the hands let go, and come back

    // Looks down at the glasses in the hands, then around once they are on.
    const around = ease(t, 3.6, 4.2) * (1 - ease(t, 5.9, 6.5));
    const { head, neck } = person;
    head.rotation.set(0.24 * (1 - near) + around * 0.07 * Math.sin((t - 3.6) * 4.2), around * 0.32 * Math.sin((t - 3.6) * 2.1), 0);
    neck.quaternion.identity().slerp(head.quaternion, 0.4);
    const blink = Math.max(...[2.6, 5.2, 8.6].map((at) => 1 - ease(Math.abs(t - at), 0.03, 0.11)));
    person.face(mix(-0.6, 1, Math.max(blink, 0.22 * (1 - near))), 0.35 * light, 0.25 * light); // below zero, the eyes are wide open
    for (const eye of person.eyes) eye.rotation.x = 0.36 * (1 - near);

    // On the nose, in the turn of the head.
    glasses.position.set(0, 0.02, mix(1.95, 0.93, on)).sub(HEAD).applyQuaternion(head.quaternion).add(HEAD);
    glasses.position.lerpVectors(HELD.at, glasses.position, near);
    glasses.quaternion.slerpQuaternions(HELD.turn, head.quaternion, near);
    lens.emissiveIntensity = light * (1.05 + 0.1 * Math.sin(seconds * 3));
    lens.opacity = mix(0.4, 0.6, light);
    led.emissiveIntensity = light * 3;
    glow.intensity = light * 0.55;

    glasses.updateMatrix();
    person.hold(1 - ease(free, 0, 0.35));
    for (const { side, rest, turn, pole } of limbs) {
      grip.set(side * GRIP.x - (side < 0 ? 0.07 : 0), GRIP.y, GRIP.z).applyMatrix4(glasses.matrix);
      person.reach(side, grip.lerp(rest, free), held.multiplyQuaternions(glasses.quaternion, turn), pole);
    }
    group.rotation.y = 0.3 + 0.12 * Math.sin((seconds / LOOP) * 2 * Math.PI);
  };
}
