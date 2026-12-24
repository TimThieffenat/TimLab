// The camera in front of the pilot: Hoot in his helmet, close, and the wall of the cockpit behind him.
//   const cockpit = createCockpit(canvas);         null without 3D support
//   cockpit.pilot                                  see pilot.js
//   cockpit.draw(elapsed, { shake: 0.5, dark: 0.2, ...what pilot.update() takes });      dark: 0 on the ground, 1 in space
import { CircleGeometry, Color, Group, Mesh, MeshBasicMaterial, SphereGeometry, TorusGeometry } from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { color, createStage, metal, neon, paint } from '../scene.js';
import { createPilot, HEAD } from './pilot.js';

const MIDDLE = 2; // of a stage 4 wide
const SCALE = 1.3;

export function createCockpit(canvas) {
  const stage = createStage(2 * MIDDLE, 1024, { daylight: 1.05 });
  if (!stage) return null;
  const { scene, sun, look, render } = stage;
  sun.position.set(MIDDLE - 2.2, 3, MIDDLE + 5); // in front of him, a little to the side
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const [night, ink, gray, violet, rose] = ['--night', '--ink', '--steel', '--dusk', '--ember'].map(color);

  const cabin = new Group();
  cabin.position.set(MIDDLE, 0.03, MIDDLE);
  scene.add(cabin);
  const add = (geometry, material, x, y, z) => {
    const mesh = new Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.receiveShadow = true;
    cabin.add(mesh);
    return mesh;
  };
  add(new SphereGeometry(2.4, 48, 24).scale(3, 0.8, 0.5), paint(night, { roughness: 0.8, side: 1 }), 0, 0, 0);
  // A round window, with the sky behind it, and on the other side a panel of small lights.
  const sky = new MeshBasicMaterial({ color: violet });
  add(new CircleGeometry(0.36, 48), sky, -1.12, 0.06, -0.8);
  add(new TorusGeometry(0.37, 0.05, 12, 56), metal(gray), -1.12, 0.06, -0.78);
  add(new RoundedBoxGeometry(0.62, 0.8, 0.06, 4, 0.03), paint(ink, { roughness: 0.6 }), 1.16, 0.06, -0.82);
  const lamps = Array.from({ length: 12 }, (_, n) => add(new RoundedBoxGeometry(0.1, 0.07, 0.03, 2, 0.01), neon(color('--sun'), 1), 0.98 + 0.18 * (n % 3), 0.33 - 0.18 * Math.floor(n / 3), -0.78));
  add(new RoundedBoxGeometry(0.86, 1.1, 0.2, 5, 0.09), paint(ink.clone().lerp(night, 0.6), { roughness: 0.55 }), 0, -0.3, -0.5); // his seat

  const pilot = createPilot();
  pilot.group.scale.setScalar(SCALE);
  cabin.add(pilot.group);
  const evening = violet.clone().lerp(rose, 0.35);
  const space = new Color(0);
  let clock = 0;

  return {
    pilot,
    draw(elapsed, { shake = 0, dark = 0, ...how } = {}) {
      pilot.update({ elapsed: calm ? 0 : elapsed, ...how });
      const move = calm ? 0 : 0.02 * shake;
      pilot.group.position.set(move * (Math.random() - 0.5), -HEAD * SCALE + move * (Math.random() - 0.5), 0);
      clock += calm ? 0 : elapsed / 1000;
      lamps.forEach((lamp, n) => (lamp.material.emissiveIntensity = Math.sin(clock * (0.5 + 0.13 * n) + 2.4 * n) > 0 ? 1.1 : 0.12));
      sky.color.copy(evening).lerp(space, 0.95 * dark);
      look(MIDDLE, MIDDLE, Math.max(1.5, 1.24 * (canvas.clientWidth / canvas.clientHeight || 1)), 1.5);
      render(canvas);
    },
  };
}
