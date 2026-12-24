// The pilot of Rocket: Hoot, the robot owl, in the helmet of an astronaut.
//   const pilot = createPilot();
//   scene.add(pilot.group);                                       stands on y = 0, looks toward +z; HEAD is the middle of the helmet
//   pilot.update({ elapsed, mood: 'talk', look: [0.4, 0], listens: true });      see hoot/owl.js; listens: the microphone lights up
import { MathUtils, Mesh, MeshStandardMaterial, SphereGeometry, TorusGeometry } from 'three';
import { createOwl } from '../hoot/owl.js';
import { color, metal, neon, paint } from '../scene.js';

export const HEAD = 0.81;
const SIZE = 0.4;
const OPEN = 1.12; // how far the opening goes around the face, in radians

export function createPilot() {
  const owl = createOwl();
  const body = owl.neck.parent; // the helmet hops with the body, and the head turns inside
  const add = (geometry, material, x, y, z) => {
    const mesh = new Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    body.add(mesh);
    return mesh;
  };
  const shell = paint(color('--apple'), { roughness: 0.35, side: 2 });
  const rim = metal(color('--steel'), { roughness: 0.3 });
  add(new SphereGeometry(SIZE, 56, 40, 0, 2 * Math.PI, OPEN, Math.PI - OPEN).rotateX(Math.PI / 2), shell, 0, HEAD, 0);
  add(new TorusGeometry(SIZE * Math.sin(OPEN), 0.024, 14, 64), rim, 0, HEAD, SIZE * Math.cos(OPEN));
  add(new TorusGeometry(0.262, 0.03, 14, 56).rotateX(Math.PI / 2), neon(color('--sun'), 0.9), 0, 0.51, 0);
  for (const side of [-1, 1]) add(new SphereGeometry(0.085, 28, 18).scale(0.5, 1, 1), rim, side * SIZE, HEAD, -0.03);
  const glass = new MeshStandardMaterial({ color: color('--mist'), roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.1, depthWrite: false });
  add(new SphereGeometry(SIZE * 0.985, 48, 24, 0, 2 * Math.PI, 0, OPEN).rotateX(Math.PI / 2), glass, 0, HEAD, 0).castShadow = false;
  const microphone = add(new SphereGeometry(0.032, 20, 14).scale(1.5, 1, 1), neon(color('--sun'), 0), 0.1, HEAD - 0.225, 0.27);
  microphone.material.color.copy(color('--night'));

  let lit = 0;
  return {
    group: owl.group,
    update({ elapsed, listens = false, ...how }) {
      owl.update({ elapsed, ...how });
      lit = MathUtils.damp(lit, Number(listens), 10, elapsed / 1000);
      microphone.material.emissiveIntensity = 1.8 * lit;
    },
  };
}
