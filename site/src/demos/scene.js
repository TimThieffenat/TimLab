// The 3D engine of the whole website: games and home page. It knows nothing about any of them.
//   const stage = createStage(10, 512);                  a scene 10 tiles wide with its lights, or null
//   stage.scene.add(new Mesh(geometry, metal(color('--sun'))));
//   stage.look(5, 5, 11, 0.4);                           look at (5, 5), 11 tiles wide, tilted by 0.4 radians
//   stage.render(canvas);                                once per frame, any canvas sized with CSS
// Set stage.scene.background to null to let the page show through.
// createStage(10, 512, { bloom: 0.6, daylight: 0.4 }) dims the lamps and makes neon() spill light around it. It needs a
// background, and costs more to draw.
//
// Scenes are drawn in 3D by a single renderer, then copied to the canvas of each one:
// browsers limit how many 3D canvases a page can have.
import {
  AdditiveBlending, CanvasTexture, Color, DirectionalLight, HalfFloatType, HemisphereLight, MathUtils, MeshStandardMaterial,
  PCFShadowMap, PerspectiveCamera, PMREMGenerator, RepeatWrapping, Scene, Sprite, SpriteMaterial, Vector2, WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

const css = getComputedStyle(document.documentElement);
export const color = (name) => new Color(css.getPropertyValue(name).trim());

export const paint = (value, options) => new MeshStandardMaterial({ color: value, roughness: 0.75, ...options });
export const metal = (value, options) => paint(value, { metalness: 0.7, roughness: 0.35, ...options });
// Lit from the inside.
export const neon = (value, power = 1.2) => paint(0x000000, { emissive: value, emissiveIntensity: power });

// A square picture made with 2D drawing.
export function drawnTexture(size, drawing) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  drawing(canvas.getContext('2d'));
  return new CanvasTexture(canvas);
}

let halo;
export function haloTexture() {
  return (halo ??= drawnTexture(128, (ctx) => {
    const light = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    // Fades slowly at the end, so that the edge of the disc never shows.
    for (let share = 0; share <= 1; share += 0.1) light.addColorStop(share, `rgb(255 255 255 / ${(1 - share) ** 3})`);
    ctx.fillStyle = light;
    ctx.fillRect(0, 0, 128, 128);
  }));
}

// A soft light around a point, always facing the camera.
export function glow(value, size, opacity = 0.6) {
  const sprite = new Sprite(new SpriteMaterial({
    map: haloTexture(), color: value, opacity, blending: AdditiveBlending, depthWrite: false,
  }));
  sprite.scale.setScalar(size);
  return sprite;
}

// Light and dark grains, so that large surfaces do not look like plastic.
export function grain(repeat, strength) {
  const texture = drawnTexture(256, (ctx) => {
    const image = ctx.createImageData(256, 256);
    for (let i = 0; i < image.data.length; i += 4) {
      image.data.fill(255 - Math.random() * 255 * strength, i, i + 3);
      image.data[i + 3] = 255;
    }
    ctx.putImageData(image, 0, 0);
  });
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.repeat.set(repeat, repeat);
  return texture;
}

let renderer;
let reflections;

// A square field of `size` tiles, x to the right and z down, lit from the top left. All colors come from the
// variables of global.css. null without 3D support.
export function createStage(size, shadowDetail, { bloom = 0, daylight = 1 } = {}) {
  try {
    renderer ??= new WebGLRenderer({ antialias: true, alpha: true });
  } catch {
    return null;
  }
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  reflections ??= new PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;

  const scene = new Scene();
  scene.background = color('--ink');
  scene.environment = reflections;
  scene.environmentIntensity = 0.45 * daylight;
  scene.add(new HemisphereLight(0xffffff, color('--night'), 0.8 * daylight));
  const sun = new DirectionalLight(0xffffff, 2.4 * daylight);
  sun.position.set(size * 0.5 - 6, 12, size * 0.5 - 5);
  sun.target.position.set(size / 2, 0, size / 2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(shadowDetail, shadowDetail);
  sun.shadow.radius = 3;
  sun.shadow.normalBias = 0.03;
  const reach = size * 0.75;
  Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 0.1, far: 40 });
  scene.add(sun, sun.target);

  const camera = new PerspectiveCamera(28, 1, 0.1, 100);
  let view = [size / 2, size / 2, size, 0];
  // Looks at a point from the south, `width` tiles wide. tilt is in radians, 0 being from straight above.
  function look(...wanted) {
    view = wanted;
    aim();
  }

  function aim() {
    const [x, z, width, tilt] = view;
    camera.up.set(0, tilt ? 1 : 0, tilt ? 0 : -1); // straight down, the vertical is no guide
    const distance = width / 2 / camera.aspect / Math.tan(MathUtils.degToRad(camera.fov / 2));
    camera.position.set(x, distance * Math.cos(tilt), z + distance * Math.sin(tilt));
    camera.lookAt(x, 0, z);
  }

  // Only what is brighter than white spills light.
  let composer;
  if (bloom) {
    composer = new EffectComposer(renderer, new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 4 }));
    composer.addPass(new RenderPass(scene, camera));
    composer.addPass(new UnrealBloomPass(new Vector2(1, 1), bloom, 0.6, 1));
    composer.addPass(new OutputPass());
  }
  let drawn = '';

  function render(canvas) {
    const sharpness = Math.min(devicePixelRatio, 2);
    const width = Math.round(canvas.clientWidth * sharpness);
    const height = Math.round(canvas.clientHeight * sharpness);
    if (!width || !height) return;
    if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height });
    if (Math.abs(camera.aspect - width / height) > 0.001) {
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      aim();
    }
    renderer.setSize(width, height, false);
    if (composer) {
      if (drawn !== (drawn = `${width} ${height}`)) composer.setSize(width, height);
      composer.render();
    } else {
      renderer.render(scene, camera);
    }
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(renderer.domElement, 0, 0);
  }

  // Frees the memory of a scene that will not be drawn again.
  function dispose() {
    scene.traverse((part) => {
      part.geometry?.dispose();
      part.shadow?.dispose();
      if (part.material?.map !== halo) part.material?.map?.dispose();
      part.material?.dispose();
      if (part.isInstancedMesh) part.dispose();
    });
    for (const pass of composer?.passes ?? []) pass.dispose();
    composer?.dispose();
  }

  look(...view);
  return { scene, camera, look, render, dispose };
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
