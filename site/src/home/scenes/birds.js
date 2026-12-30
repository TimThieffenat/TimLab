// The Engine Room page: a flock that flies all over the screen, behind the text. The page only receives its shadow.
// It follows the pointer from a distance, and flees when it comes close. Scrolling leaves it behind, and it flies back.
import { BufferAttribute, BufferGeometry, DoubleSide, InstancedMesh, MeshLambertMaterial, Object3D } from 'three';
import { color } from '../../demos/scene.js';
import { playFlight } from '../../sounds.js';
import { stand } from './field.js';
import { Flock } from './flock.js';

const TILE = 46; // pixels: the birds keep their size on every screen
const STEP = 1 / 60;
const INTEREST = 5; // seconds they keep following a pointer that no longer moves

// The bar of the page hides the text that slides under it. This strip, between the two, shows the birds again.
function openStrip(birds) {
  const bar = document.querySelector('.parts');
  const strip = document.createElement('canvas');
  strip.className = 'strip';
  strip.setAttribute('aria-hidden', 'true');
  bar.after(strip);
  const ctx = strip.getContext('2d');
  // Asked for after the loop of scenes.js, so it copies the image just drawn.
  requestAnimationFrame(function copy() {
    requestAnimationFrame(copy);
    birds.style.transform = `translateY(${scrollY}px)`; // drawn for this part of the page, and tied to it until the next image
    const { top, height } = bar.getBoundingClientRect();
    strip.hidden = top > 0 || !birds.clientWidth; // the bar has not reached the top yet: nothing slides under it
    if (strip.hidden) return;
    const scale = birds.width / birds.clientWidth;
    strip.style.top = `${top}px`;
    strip.style.height = `${height}px`;
    strip.width = birds.width; // also clears the last image
    strip.height = Math.round(height * scale);
    ctx.drawImage(birds, 0, -top * scale);
  });
}

export const still = 4;
export const size = 44;
export const light = {};

// One triangle, from the body to the tip of the wing. The nose is toward +x.
const triangle = (...points) => {
  const shape = new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(points), 3));
  shape.computeVertexNormals();
  return shape;
};

export function create({ scene, camera, look }) {
  stand(scene);
  const canvas = document.querySelector('[data-scene="birds"]');
  openStrip(canvas);
  const count = canvas.clientWidth > 768 ? 120 : 40;
  const material = new MeshLambertMaterial({ side: DoubleSide }); // no reflections: they would lay a gray veil over black birds
  const parts = [
    triangle(0.2, 0, 0, -0.18, 0, 0.045, -0.18, 0, -0.045), // body and tail
    triangle(0.09, 0, 0, -0.03, 0, 0, -0.1, 0, -0.3), // one wing
    triangle(0.09, 0, 0, -0.1, 0, 0.3, -0.03, 0, 0), // the other
  ].map((shape) => {
    const mesh = new InstancedMesh(shape, material, count);
    mesh.castShadow = true;
    mesh.frustumCulled = false;
    scene.add(mesh);
    for (let n = 0; n < count; n++) mesh.setColorAt(n, color(n % 9 ? '--ink' : '--green'));
    return mesh;
  });

  const middle = size / 2;
  const sky = {};
  let shape = '';
  function arrange() {
    const [wide, high] = [canvas.clientWidth / TILE || 30, canvas.clientHeight / TILE || 9];
    shape = `${canvas.clientWidth} ${canvas.clientHeight}`;
    camera.aspect = wide / high;
    camera.updateProjectionMatrix();
    look(middle, middle, wide, 0);
    Object.assign(sky, { x: middle, z: middle, width: wide * 0.95, depth: high * 0.9 });
  }
  arrange();
  const flock = new Flock(count, sky);

  let danger = null;
  let quiet = 0; // seconds since the pointer or the page moved
  let from = scrollY;
  addEventListener('pointermove', ({ clientX, clientY }) => {
    danger = { x: middle + (clientX - canvas.clientWidth / 2) / TILE, z: middle + (clientY - canvas.clientHeight / 2) / TILE };
    quiet = 0;
  });
  document.documentElement.addEventListener('pointerleave', () => (danger = null));

  const body = new Object3D();
  const wing = new Object3D();
  body.rotation.order = 'YXZ';
  body.add(wing);
  return (seconds, elapsed) => {
    if (shape !== `${canvas.clientWidth} ${canvas.clientHeight}`) arrange();
    if (scrollY !== from) {
      flock.slide((scrollY - from) / TILE, canvas.clientHeight / TILE);
      from = scrollY;
      quiet = 0;
    }
    for (let left = elapsed; left > 0; left -= STEP) flock.step(Math.min(STEP, left), danger, quiet < INTEREST);
    quiet += elapsed;
    let [scare, side] = [0, 0];
    flock.birds.forEach(({ x, y, z, vx, vz, turn, fear }, n) => {
      scare += fear;
      side += fear * (x - middle);
      body.position.set(x, y, z);
      body.rotation.set(turn, -Math.atan2(vz, vx), 0);
      // A few beats, then a glide. Always beating when scared.
      const beat = Math.max(fear, Math.min(1, 0.6 + Math.sin(seconds * 1.3 + n * 2.4)));
      const flap = 0.15 + Math.max(0, beat) * 0.95 * Math.sin(seconds * 17 + n * 1.7);
      [0, flap, -flap].forEach((angle, part) => {
        wing.rotation.x = angle;
        body.updateMatrixWorld();
        parts[part].setMatrixAt(n, wing.matrixWorld);
      });
    });
    // Heard from where they flee.
    playFlight(scare / count, Math.max(-0.7, Math.min(0.7, side / scare / (sky.width / 2))));
    for (const mesh of parts) mesh.instanceMatrix.needsUpdate = true;
  };
}
