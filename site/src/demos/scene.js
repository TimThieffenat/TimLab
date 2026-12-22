// Shared by the 3D demos. Boards are drawn in 3D by a single renderer, then copied to the canvas of each one:
// browsers limit how many 3D canvases a page can have.
import {
  Color, DirectionalLight, HemisphereLight, MathUtils, PCFShadowMap, PerspectiveCamera, Scene, WebGLRenderer,
} from 'three';

const css = getComputedStyle(document.documentElement);
export const color = (name) => new Color(css.getPropertyValue(name).trim());

let renderer;

// A square field of `size` tiles, x to the right and z down, lit from the top left. All colors come from the
// variables of global.css. null without 3D support.
export function createStage(size, shadowDetail) {
  try {
    renderer ??= new WebGLRenderer({ antialias: true });
  } catch {
    return null;
  }
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;

  const scene = new Scene();
  scene.background = color('--night');
  scene.add(new HemisphereLight(0xffffff, color('--night'), 1.5));
  const sun = new DirectionalLight(0xffffff, 2.4);
  sun.position.set(size * 0.5 - 5, 12, size * 0.5 - 4);
  sun.target.position.set(size / 2, 0, size / 2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(shadowDetail, shadowDetail);
  sun.shadow.radius = 3;
  sun.shadow.normalBias = 0.03;
  const reach = size * 0.75;
  Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 0.1, far: 40 });
  scene.add(sun, sun.target);

  const camera = new PerspectiveCamera(28, 1, 0.1, 100);
  // Looks at a point from the south, `width` tiles wide.
  function look(x, z, width, tilt) {
    const distance = width / 2 / Math.tan(MathUtils.degToRad(camera.fov / 2));
    camera.position.set(x, distance * Math.cos(tilt), z + distance * Math.sin(tilt));
    camera.lookAt(x, 0, z);
  }

  function render(canvas) {
    const width = Math.round(canvas.clientWidth * Math.min(devicePixelRatio, 2));
    if (!width) return;
    if (canvas.width !== width) canvas.width = canvas.height = width;
    renderer.setSize(width, width, false);
    renderer.render(scene, camera);
    canvas.getContext('2d').drawImage(renderer.domElement, 0, 0);
  }

  return { scene, look, render };
}

// Skips the drawing of canvases that are off screen.
export function watchVisible(canvases) {
  const visible = new Set();
  const observer = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) visible[isIntersecting ? 'add' : 'delete'](target);
  });
  for (const canvas of canvases) observer.observe(canvas);
  return visible;
}
