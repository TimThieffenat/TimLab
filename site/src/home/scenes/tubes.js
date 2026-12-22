// OMEXOM NDT: a wall of tubes seen from their openings, from one edge of the picture to the other. A small flying robot with one eye
// goes over it and locks onto the tubes one by one, like the autofocus of a camera: four corners close on each tube, then stay.
// Its eye is also a lamp: the tubes it looks at cast real shadows.
import { BoxGeometry, CircleGeometry, CylinderGeometry, DoubleSide, Group, InstancedMesh, Mesh, MeshBasicMaterial, Object3D, PlaneGeometry, SphereGeometry, SpotLight, TorusGeometry, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { color } from '../../demos/scene.js';
import { add, ease, mix, paint } from './parts.js';

const [COLUMNS, ROWS] = [29, 25]; // more than the picture can show, so that it has no edge
const RADIUS = 0.32; // tubes are 1 apart, which leaves room for the frames and the shadows
const FRAME = 0.78; // side of the frame around a tube
const EACH = 0.12; // seconds for one tube
const [REST, LEAVE] = [1.6, 1]; // seconds once they are all found, then before starting again

export const still = 14;
export const size = 20;

// The four corners of a square of side 1, lying flat.
const corners = (long, wide) => mergeGeometries([-1, 1].flatMap((x) => [-1, 1].flatMap((z) => [
  new BoxGeometry(long, wide, wide).translate(x * (0.5 - long / 2), 0, z * (0.5 - wide / 2)),
  new BoxGeometry(wide, wide, long).translate(x * (0.5 - wide / 2), 0, z * (0.5 - long / 2)),
])));

export function create({ scene, camera, look }) {
  scene.background = color('--ink');
  const middle = size / 2;
  const [sun, steel, sky, night, ink, apple] = ['--sun', '--steel', '--sky', '--night', '--ink', '--apple'].map(color);
  camera.aspect = 1.6; // the shape of the picture, needed now to know which tubes are in it
  camera.updateProjectionMatrix();
  look(middle, middle, 18, 0.5);
  camera.updateMatrixWorld();

  // A low sun and little light from elsewhere, so that everything throws a long, dark shadow.
  const day = scene.children.find(({ isDirectionalLight }) => isDirectionalLight);
  day.position.set(middle - 10, 8.5, middle + 2.5);
  day.intensity = 4.2;
  scene.children.find(({ isHemisphereLight }) => isHemisphereLight).intensity = 0.05;
  scene.environmentIntensity = 0.08;

  const spots = Array.from({ length: COLUMNS * ROWS }, (_, n) => {
    const row = Math.floor(n / COLUMNS);
    return [middle + (n % COLUMNS) - (COLUMNS - 1) / 2, middle + row - (ROWS - 1) / 2, row];
  });
  const pose = new Object3D();
  const place = (geometry, material, y, flat) => {
    const mesh = new InstancedMesh(geometry, material, spots.length);
    pose.rotation.x = flat ? -Math.PI / 2 : 0;
    spots.forEach(([x, z], n) => {
      pose.position.set(x, y, z);
      pose.updateMatrix();
      mesh.setMatrixAt(n, pose.matrix);
    });
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  };
  const metal = paint(sky, { roughness: 0.35, metalness: 0.45, side: DoubleSide });
  add(scene, new PlaneGeometry(60, 60), paint(steel.clone().lerp(night, 0.55), { roughness: 0.9 }), middle, 0, middle).rotation.x = -Math.PI / 2;
  place(new CylinderGeometry(RADIUS, RADIUS, 0.5, 20, 1, true), metal, 0.25);
  place(new TorusGeometry(RADIUS - 0.03, 0.045, 6, 20), metal, 0.5, true);
  place(new CircleGeometry(RADIUS, 20), paint(ink.clone().multiplyScalar(0.35)), 0.03, true);

  // What stays on the tubes already found: their edge and its frame, in green.
  const mark = mergeGeometries([corners(0.26, 0.065), new TorusGeometry(RADIUS / FRAME, 0.055, 6, 24).rotateX(Math.PI / 2).translate(0, -0.05, 0)]);
  const marks = new InstancedMesh(mark, paint(sun, { emissive: sun, emissiveIntensity: 0.5, roughness: 0.25 }), spots.length);
  marks.frustumCulled = false;
  marks.receiveShadow = true;
  scene.add(marks);

  // Those in the picture, row by row, back and forth.
  const seen = spots.map(([x, z, row], n) => {
    const { x: across, y: up } = new Vector3(x, 0.5, z).project(camera);
    return { n, x, z, row, shown: Math.abs(across) < 1.03 && Math.abs(up) < 1.05 };
  }).filter(({ shown }) => shown).sort((a, b) => a.row - b.row || (a.row % 2 ? b.x - a.x : a.x - b.x));
  const found = seen.length * EACH;
  const loop = found + REST + LEAVE;

  // The robot: a round body, one large eye.
  const robot = new Group();
  const shell = paint(sky.clone().lerp(apple, 0.35), { roughness: 0.4 });
  const dark = paint(ink, { roughness: 0.3 });
  add(robot, new SphereGeometry(0.62, 32, 24), shell).scale.y = 0.86;
  add(robot, new TorusGeometry(0.6, 0.05, 8, 40), paint(steel)).rotation.x = Math.PI / 2;
  add(robot, new CylinderGeometry(0.03, 0.03, 0.4, 8), dark, 0.2, 0.68, -0.15);
  add(robot, new SphereGeometry(0.08, 12, 8), paint(sun, { emissive: sun, emissiveIntensity: 0.5 }), 0.2, 0.9, -0.15);
  const eye = new Group(); // looks along z
  eye.scale.setScalar(1.25);
  add(eye, new CylinderGeometry(0.42, 0.46, 0.2, 32).rotateX(Math.PI / 2), dark, 0, 0, 0.45);
  add(eye, new SphereGeometry(0.36, 24, 16), paint(apple, { roughness: 0.15 }), 0, 0, 0.42).scale.z = 0.6;
  const iris = add(eye, new CylinderGeometry(0.2, 0.2, 0.05, 28).rotateX(Math.PI / 2), paint(sun, { emissive: sun, emissiveIntensity: 0.4 }), 0, 0, 0.62);
  add(eye, new CylinderGeometry(0.1, 0.1, 0.06, 20).rotateX(Math.PI / 2), dark, 0, 0, 0.63);
  robot.add(eye);
  robot.traverse((part) => (part.castShadow = true));
  robot.scale.setScalar(0.95);
  scene.add(robot);

  // The viewfinder.
  const finder = new Mesh(corners(0.26, 0.07), new MeshBasicMaterial({ color: sun.clone().lerp(apple, 0.6) }));
  scene.add(finder);
  const lamp = new SpotLight(sun.clone().lerp(apple, 0.55), 45, 0, 0.8, 0.9);
  lamp.castShadow = true;
  lamp.shadow.mapSize.set(1024, 1024);
  lamp.shadow.camera.near = 1.2; // past the robot itself
  lamp.shadow.radius = 2;
  lamp.shadow.normalBias = 0.02;
  scene.add(lamp, lamp.target);
  const [target, start, view] = [new Vector3(), new Vector3(), new Vector3()];
  const smooth = (value) => value * value * (3 - 2 * value);

  return (seconds) => {
    const t = seconds % loop;
    const at = Math.min(seen.length - 1, Math.floor(t / EACH));
    const share = Math.min(1, t / EACH - at);
    const working = t < found;
    const [here, next] = [seen[at], seen[Math.min(seen.length - 1, at + 1)]];

    // It glides between the tubes, closer to the middle than they are, so that it stays in the picture.
    const back = ease(t, found + REST, loop); // home for the next round
    const glide = (key) => mix(mix(here[key], next[key], share), seen[0][key], back);
    robot.position.set(
      middle + (glide('x') - middle) * 0.76,
      2.4 + 0.12 * Math.sin(seconds * 2.6),
      Math.max(middle - 3.2, glide('z') - 3.2),
    );
    robot.rotation.z = 0.07 * Math.sin(seconds * 1.7);

    // The viewfinder closes on a tube, holds it, then opens on its way to the next. When all are found, the eye turns to us and blinks.
    const jump = ease(share, 0.7, 1);
    target.set(mix(here.x, next.x, jump), 0.4, mix(here.z, next.z, jump));
    finder.position.copy(target).setY(0.64);
    finder.scale.setScalar(mix(2.1, 1.1, ease(share, 0, 0.45) - jump)).setY(1);
    finder.visible = working;
    if (!working) target.lerp(view.copy(camera.position), smooth(Math.min(1, (t - found) / 0.35)) * (1 - back));
    // Turned up a little more than it should be, so that we see it from where we are.
    eye.lookAt(view.copy(target).setY(target.y + (working ? Math.max(0, Math.min(3.4, (target.z - robot.position.z) * 1.2)) : 0)));
    iris.scale.setScalar(1 + (working ? 0.12 * Math.sin(seconds * 9) : 0.25));
    eye.scale.y = working ? 1.25 : 1.25 - 0.9 * Math.max(0, 1 - Math.abs(t - found - 0.9) / 0.12);
    robot.updateMatrixWorld();
    lamp.intensity = working ? 45 : 0;
    if (working) {
      start.set(0, 0, 0.66).applyMatrix4(eye.matrixWorld);
      lamp.position.copy(start);
      lamp.target.position.copy(target);
    }

    pose.rotation.x = 0;
    const gone = ease(t, found + REST, loop - 0.2);
    marks.count = seen.length;
    seen.forEach(({ x, z }, n) => {
      const age = t - (n + 0.45) * EACH;
      pose.position.set(x, 0.56, z);
      pose.scale.setScalar(age > 0 ? FRAME * (1 + 0.3 * Math.exp(-age * 9)) * (1 - gone) : 0);
      pose.updateMatrix();
      marks.setMatrixAt(n, pose.matrix);
    });
    pose.scale.setScalar(1);
    marks.instanceMatrix.needsUpdate = true;
  };
}
