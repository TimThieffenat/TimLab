// OMEXOM NDT: the tube plate of a steam generator. A scanner passes over it and frames each tube it finds.
import { BoxGeometry, CircleGeometry, CylinderGeometry, DoubleSide, Group, InstancedMesh, Object3D, PointLight, TorusGeometry } from 'three';
import { color } from '../../demos/scene.js';
import { add, ease, paint } from './parts.js';

const COLUMNS = 13;
const ROWS = 8;
const LOOP = 11;
const plugged = (n) => (n * 37) % 23 === 5; // a few tubes are closed: nothing to frame there

export const still = 5;
export const size = COLUMNS;
export const light = { bloom: 0.1, daylight: 0.8 };

export function create({ scene, look }) {
  scene.background = color('--ink');
  const top = (COLUMNS - ROWS) / 2; // rows are centered on the stage
  const night = color('--night');
  add(scene, new BoxGeometry(COLUMNS + 1, 0.5, ROWS + 1), paint(night, { roughness: 0.9 }), COLUMNS / 2, -0.25, COLUMNS / 2);

  const spots = Array.from({ length: COLUMNS * ROWS }, (_, n) => [(n % COLUMNS) + 0.5, top + Math.floor(n / COLUMNS) + 0.5]);
  const pose = new Object3D();
  const place = (geometry, material, at, y, flat) => {
    const mesh = new InstancedMesh(geometry, material, at.length);
    pose.rotation.x = flat ? -Math.PI / 2 : 0;
    at.forEach(([x, z], n) => {
      pose.position.set(x, y, z);
      pose.updateMatrix();
      mesh.setMatrixAt(n, pose.matrix);
    });
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  };
  const metal = paint(color('--sky'), { roughness: 0.35, metalness: 0.25, side: DoubleSide });
  const open = spots.filter((_, n) => !plugged(n));
  const closed = spots.filter((_, n) => plugged(n));
  place(new CylinderGeometry(0.29, 0.29, 0.3, 32, 1, true), metal, spots, 0.15);
  place(new TorusGeometry(0.27, 0.035, 10, 32), metal, spots, 0.3, true);
  place(new CircleGeometry(0.27, 32), paint(color('--ink').multiplyScalar(0.4)), open, 0.02, true);
  place(new CylinderGeometry(0.25, 0.25, 0.3, 32), paint(color('--steel')), closed, 0.16);

  // One square frame per open tube, made of four bars.
  const bars = new InstancedMesh(new BoxGeometry(1, 1, 1), paint(color('--green'), { emissive: color('--sun'), emissiveIntensity: 0.12 }), open.length * 4);
  bars.frustumCulled = false;
  scene.add(bars);

  const scanner = new Group();
  add(scanner, new BoxGeometry(0.34, 0.22, ROWS + 1.3), paint(color('--steel'), { roughness: 0.4 }), 0, 1.15, 0);
  for (const side of [-1, 1]) add(scanner, new BoxGeometry(0.34, 1.15, 0.2), paint(color('--steel')), 0, 0.57, side * (ROWS / 2 + 0.6));
  const beam = add(scanner, new BoxGeometry(0.06, 0.02, ROWS), paint(color('--sun'), { emissive: color('--sun'), emissiveIntensity: 0.8 }), 0, 0.34, 0);
  beam.castShadow = false;
  const carriage = add(scanner, new BoxGeometry(0.5, 0.36, 0.6), paint(color('--green')), 0, 1.15, 0);
  const lamp = new PointLight(color('--sun'), 5, 6);
  lamp.position.y = 0.8;
  scanner.add(lamp);
  scene.add(scanner);
  look(COLUMNS / 2, COLUMNS / 2 - 0.15, 15.8, 0.55);

  return (seconds) => {
    const t = seconds % LOOP;
    const back = ease(t, 8.2, 10.2);
    const x = -0.4 + (COLUMNS + 0.8) * (Math.min(1, t / 6.6) - back);
    scanner.position.set(x, 0, COLUMNS / 2);
    carriage.position.z = Math.sin(t * 5) * (ROWS / 2 - 0.4);
    open.forEach(([tx, tz], n) => {
      // Frames drop onto their tube just after the beam, and go as it comes back.
      const seen = back ? (x > tx ? 1 : 0) : ease(x - tx, 0, 0.5);
      const half = 0.42 + 0.25 * (1 - seen);
      const y = 0.36 + 0.5 * (1 - seen);
      pose.rotation.set(0, 0, 0);
      [[0, -half], [0, half], [-half, 0], [half, 0]].forEach(([dx, dz], side) => {
        pose.position.set(tx + dx, y, tz + dz);
        if (seen) pose.scale.set(side < 2 ? 2 * half + 0.05 : 0.05, 0.05, side < 2 ? 0.05 : 2 * half);
        else pose.scale.setScalar(0);
        pose.updateMatrix();
        bars.setMatrixAt(n * 4 + side, pose.matrix);
      });
      pose.scale.setScalar(1);
    });
    bars.instanceMatrix.needsUpdate = true;
  };
}
