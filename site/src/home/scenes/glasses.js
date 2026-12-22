// TDK InvenSense: smart glasses that switch on when someone puts them on, and off when they come off.
import {
  BoxGeometry, CapsuleGeometry, CylinderGeometry, DirectionalLight, Euler, ExtrudeGeometry, Group, Path, PointLight, Quaternion,
  Shape, ShapeGeometry, SphereGeometry, Vector3,
} from 'three';
import { color } from '../../demos/scene.js';
import { add, ease, mix, paint } from './parts.js';

const LOOP = 10; // seconds

function rounded(shape, width, height, radius) {
  const [x, y] = [width / 2, height / 2];
  shape.moveTo(-x + radius, -y);
  shape.lineTo(x - radius, -y).quadraticCurveTo(x, -y, x, -y + radius);
  shape.lineTo(x, y - radius).quadraticCurveTo(x, y, x - radius, y);
  shape.lineTo(-x + radius, y).quadraticCurveTo(-x, y, -x, y - radius);
  shape.lineTo(-x, -y + radius).quadraticCurveTo(-x, -y, -x + radius, -y);
  return shape;
}

// Everything faces +z, towards the viewer.
function buildHead() {
  const person = new Group();
  const head = new Group();
  const skin = paint(color('--steel').lerp(color('--mist'), 0.55));
  const hair = paint(color('--night'), { roughness: 0.9 });
  const ball = new SphereGeometry(1, 48, 32);
  // One ball, narrowed towards the chin.
  const face = new SphereGeometry(1, 64, 48);
  const points = face.attributes.position;
  for (let n = 0; n < points.count; n++) {
    const y = points.getY(n);
    const thin = 1 - 0.3 * ease(-y, 0, 1);
    points.setXYZ(n, points.getX(n) * 0.74 * thin, y < 0 ? 0.08 + y * 1.02 : 0.08 + y * 0.86, points.getZ(n) * 0.8 * thin);
  }
  face.computeVertexNormals();
  add(head, face, skin);
  add(head, ball, hair, 0, 0.3, -0.13).scale.set(0.82, 0.8, 0.84);
  add(head, ball, skin, 0, -0.14, 0.82).scale.set(0.1, 0.19, 0.15); // nose
  const mouth = add(head, new CapsuleGeometry(0.022, 0.2, 6, 12), paint(color('--night')), 0, -0.5, 0.62);
  mouth.rotation.z = Math.PI / 2;
  const eyes = [];
  for (const side of [-1, 1]) {
    add(head, ball, skin, side * 0.75, -0.06, -0.02).scale.set(0.09, 0.2, 0.13); // ear
    const eye = new Group();
    add(eye, ball, paint(0xffffff, { roughness: 0.2 })).scale.setScalar(0.115);
    add(eye, ball, paint(color('--ink'), { roughness: 0.2 }), 0, 0, 0.07).scale.setScalar(0.065);
    eye.position.set(side * 0.29, 0.06, 0.68);
    head.add(eye);
    eyes.push(eye);
  }
  const clothes = paint(color('--green').lerp(color('--night'), 0.35), { roughness: 0.9 });
  add(person, new CylinderGeometry(0.3, 0.36, 0.7, 32), skin, 0, -1.05, -0.08);
  add(person, new CapsuleGeometry(0.6, 1.5, 12, 32), clothes, 0, -1.95, -0.1).rotation.z = Math.PI / 2;
  person.add(head);
  return { person, head, eyes };
}

function buildGlasses() {
  const glasses = new Group();
  const frame = paint(color('--ink'), { roughness: 0.3 });
  const lens = paint(color('--night'), { transparent: true, opacity: 0.45, roughness: 0.1, emissive: color('--sun'), emissiveIntensity: 0 });
  const led = paint(color('--ink'), { emissive: color('--sun'), emissiveIntensity: 0 });
  const outline = rounded(new Shape(), 0.58, 0.42, 0.13);
  outline.holes.push(rounded(new Path(), 0.48, 0.32, 0.09));
  const rim = new ExtrudeGeometry(outline, { depth: 0.05, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 2 });
  const glass = new ShapeGeometry(rounded(new Shape(), 0.49, 0.33, 0.09));
  for (const side of [-1, 1]) {
    add(glasses, rim, frame, side * 0.34, 0, 0);
    add(glasses, glass, lens, side * 0.34, 0, 0.03).castShadow = false;
    const arm = new Group();
    arm.position.set(side * 0.66, 0.08, 0);
    add(arm, new BoxGeometry(0.05, 0.1, 0.95), frame, side * 0.06, 0, -0.46);
    add(arm, new BoxGeometry(0.05, 0.22, 0.09), frame, side * 0.06, -0.08, -0.92);
    add(arm, new BoxGeometry(0.02, 0.035, 0.22), led, side * 0.095, 0, -0.22);
    add(glasses, new BoxGeometry(0.13, 0.08, 0.06), frame, side * 0.66, 0.08, 0.02);
    glasses.add(arm);
  }
  add(glasses, new BoxGeometry(0.16, 0.05, 0.05), frame, 0, 0.05, 0.03);
  return { glasses, lens, led };
}

// A hand that pinches something running along z at its origin: the fingers come over it, the thumb stays inside.
function buildHand(side) {
  const hand = new Group();
  const skin = paint(color('--steel').lerp(color('--mist'), 0.55));
  const ball = new SphereGeometry(1, 32, 24);
  add(hand, ball, skin, side * 0.16, -0.36, -0.02).scale.set(0.12, 0.25, 0.23); // palm
  for (let n = 0; n < 4; n++) {
    const z = 0.15 - n * 0.105;
    const low = n === 3 ? 0.03 : 0;
    add(hand, new CapsuleGeometry(0.053, 0.2, 6, 12), skin, side * 0.15, -0.1 - low, z).rotation.z = side * -0.12;
    add(hand, new CapsuleGeometry(0.05, 0.1, 6, 12), skin, side * 0.07, 0.055 - low, z).rotation.z = side * 1.15;
  }
  const thumb = add(hand, new CapsuleGeometry(0.058, 0.24, 6, 12), skin, side * 0.0, -0.17, 0.1);
  thumb.rotation.set(0.25, 0, side * -0.45);
  return hand;
}

export const still = 4.6;
export const size = 4;
export const light = { bloom: 0.3, daylight: 0.6 };

const UP = new Vector3(0, 1, 0);
const GRIP = new Vector3(0.72, 0.08, -0.24); // where a hand holds the glasses
const HELD = { at: new Vector3(0, -0.98, 1.5), turn: new Quaternion().setFromEuler(new Euler(-0.65, 0, 0.06)) };

export function create({ scene, look }) {
  const { person, head, eyes } = buildHead();
  const { glasses, lens, led } = buildGlasses();
  person.add(glasses);
  const glow = new PointLight(color('--sun'), 0, 4);
  glow.position.set(0, 0, 0.55);
  glasses.add(glow);
  const sleeve = paint(color('--green').lerp(color('--night'), 0.35), { roughness: 0.9 });
  const limbs = [-1, 1].map((side) => {
    const hand = buildHand(side);
    const arm = add(person, new CylinderGeometry(0.15, 0.23, 2, 24), sleeve);
    person.add(hand);
    return { side, hand, arm, rest: new Vector3(side * 1.25, -2.9, 1.1), elbow: new Vector3(side * 1.5, -3.3, 0.7) };
  });
  person.position.set(2, 0.32, 2);
  scene.add(person);
  // The light of the stage comes from behind: this one is for the face.
  const front = new DirectionalLight(0xffffff, 0.9);
  front.position.set(-1, 3, 7);
  front.target = person;
  scene.add(front);
  look(2, 2, 5.5, 1.5);

  const [grip, wrist, way] = [new Vector3(), new Vector3(), new Vector3()];
  return (seconds) => {
    const t = seconds % LOOP;
    // The way of the glasses: 0 in the hands, 1 in front of the eyes, then `on` slides them over the ears.
    const near = ease(t, 0.7, 2) - ease(t, 8.1, 9.3);
    const on = ease(t, 1.9, 2.8) - ease(t, 7.3, 8.2);
    const light = ease(t, 2.9, 3.4) * (1 - ease(t, 7.1, 7.4));
    const free = ease(t, 2.9, 3.7) * (1 - ease(t, 6.2, 7.1)); // the hands let go, and come back

    // Looks down at the glasses in the hands, then around once they are on.
    const around = ease(t, 3.6, 4.2) * (1 - ease(t, 5.9, 6.5));
    head.rotation.set(0.3 * (1 - near) + around * 0.07 * Math.sin((t - 3.6) * 4.2), around * 0.32 * Math.sin((t - 3.6) * 2.1), 0);
    const blink = [2.6, 5.2, 8.6].some((at) => Math.abs(t - at) < 0.07);
    for (const eye of eyes) eye.scale.y = blink ? 0.1 : 1;

    glasses.position.set(0, 0.05, mix(1.85, 0.86, on)).applyQuaternion(head.quaternion);
    glasses.position.lerpVectors(HELD.at, glasses.position, near);
    glasses.quaternion.slerpQuaternions(HELD.turn, head.quaternion, near);
    lens.emissiveIntensity = light * (1.05 + 0.1 * Math.sin(seconds * 3));
    lens.opacity = mix(0.45, 0.62, light);
    led.emissiveIntensity = light * 3;
    glow.intensity = light * 1.1;

    glasses.updateMatrix();
    for (const { side, hand, arm, rest, elbow } of limbs) {
      grip.set(side * GRIP.x, GRIP.y, GRIP.z).applyMatrix4(glasses.matrix);
      hand.position.lerpVectors(grip, rest, free);
      hand.quaternion.copy(glasses.quaternion);
      // The forearm goes from the elbow to the wrist.
      wrist.set(side * 0.17, -0.55, -0.03).applyQuaternion(hand.quaternion).add(hand.position);
      way.subVectors(wrist, elbow);
      arm.position.copy(elbow).addScaledVector(way, 0.5);
      arm.scale.y = way.length() / 2;
      arm.quaternion.setFromUnitVectors(UP, way.normalize());
    }
    person.rotation.y = 0.42 + 0.12 * Math.sin((seconds / LOOP) * 2 * Math.PI);
  };
}
