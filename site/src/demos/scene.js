// The 3D engine of the whole website: games and home page. It knows nothing about any of them.
//   const stage = createStage(10, 512);                  a scene 10 tiles wide with its lights, or null
//   stage.scene.add(new Mesh(geometry, metal(color('--sun'))));
//   stage.look(5, 5, 11, 0.4);                           look at (5, 5), 11 tiles wide, tilted by 0.4 radians
//   stage.render(canvas);                                once per frame, any canvas sized with CSS
// Set stage.scene.background to null to let the page show through.
// createStage(10, 512, { bloom: 0.6, daylight: 0.4 }) dims the lamps and makes neon() spill light around it. It needs a
// background, and costs more to draw. vignette: 0.3 also darkens its corners.
//
// Scenes are drawn in 3D by a single renderer, then copied to the canvas of each one:
// browsers limit how many 3D canvases a page can have.
import {
  AdditiveBlending, BufferAttribute, BufferGeometry, CanvasTexture, Color, DirectionalLight, HalfFloatType, HemisphereLight, MathUtils, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, PCFShadowMap, PerspectiveCamera, PlaneGeometry, PMREMGenerator, Points, PointsMaterial, RepeatWrapping, Scene, SphereGeometry, Sprite, SpriteMaterial, Vector2, Vector3, WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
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

// Small lights thrown by a hit. burst() throws them all from a point, in the [x, z] direction or everywhere without one.
export function createSparks(scene, count) {
  const geometry = new SphereGeometry(0.06, 6, 4);
  const sparks = Array.from({ length: count }, () => {
    const spark = new Mesh(geometry, new MeshBasicMaterial({ transparent: true }));
    spark.visible = false;
    scene.add(spark);
    return Object.assign(spark, { speed: [0, 0, 0] });
  });
  let left = 0; // 1 just after a burst, 0 once they are out
  let life = 500; // ms
  const up = new Vector3(0, 1, 0);
  const way = new Vector3();
  return {
    burst({ x, z }, value, [dx, dz] = [0, 0], power = 1, lasting = 500) {
      for (const spark of sparks) {
        const spread = () => (Math.random() - 0.5) * 9 * power;
        const push = (2 + Math.random() * 6) * power;
        const all = dx || dz ? 0 : 1;
        spark.position.set(x, 0.5, z);
        spark.speed = [dx * push + (dz || all) * spread(), 2 + Math.random() * 4, dz * push + (dx || all) * spread()];
        spark.material.color.copy(value).multiplyScalar(0.4 + Math.random() * 0.8);
      }
      left = 1;
      life = lasting;
    },
    update(elapsed) {
      left = Math.max(0, left - elapsed / life);
      for (const spark of sparks) {
        spark.visible = left > 0;
        spark.position.addScaledVector({ x: spark.speed[0], y: spark.speed[1], z: spark.speed[2] }, elapsed / 1000);
        spark.speed[1] -= (14 * elapsed) / 1000;
        if (spark.position.y < 0.06) spark.speed[1] = Math.abs(spark.speed[1]) * 0.5;
        spark.material.opacity = left;
        // Stretched along its way, like a real spark.
        way.fromArray(spark.speed);
        spark.scale.set(1, 1 + way.length() * 0.35 * left, 1);
        spark.quaternion.setFromUnitVectors(up, way.normalize());
      }
    },
  };
}

// Specks of light that float over a square of `size` tiles. Call the function it returns at every frame.
export function floatingLights(scene, size, count, value, width, opacity = 0.5) {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const seeds = Array.from({ length: count }, () => [Math.random() * size, 0.2 + Math.random() * 1.2, Math.random() * size, Math.random() * 7]);
  const places = new BufferAttribute(new Float32Array(count * 3), 3);
  const points = new Points(new BufferGeometry().setAttribute('position', places), new PointsMaterial({
    map: haloTexture(), color: value, size: width, opacity, transparent: true, blending: AdditiveBlending, depthWrite: false,
  }));
  points.frustumCulled = false;
  scene.add(points);
  return () => {
    const now = still ? 0 : performance.now() / 1000;
    seeds.forEach(([x, y, z, turn], n) => {
      places.setXYZ(n, x + Math.sin(now * 0.31 + turn) * 0.6, y + Math.sin(now * 0.7 + turn * 3) * 0.15, z + Math.cos(now * 0.23 + turn * 2) * 0.6);
    });
    places.needsUpdate = true;
  };
}

// Last touch on the picture: darker corners, and a noise too fine to see that hides the steps of dark gradients.
const FINISH = {
  uniforms: { tDiffuse: { value: null }, vignette: { value: 0 } },
  vertexShader: 'varying vec2 spot; void main() { spot = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float vignette;
    varying vec2 spot;
    void main() {
      gl_FragColor = texture2D(tDiffuse, spot);
      gl_FragColor.rgb *= 1.0 - vignette * smoothstep(0.35, 0.75, distance(spot, vec2(0.5)));
      gl_FragColor.rgb += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 128.0;
    }`,
};

let renderer;
let reflections;
let warming = Promise.resolve(); // scenes get ready one after another

// The graphics card needs up to several seconds to learn how to draw something for the first time. This lets it learn
// in the background, so that the page never freezes. target is where the scene will be drawn, null for the screen.
function learn(scene, camera, target) {
  renderer.setRenderTarget(target); // colors are not written the same way in all of them
  const learned = renderer.compileAsync(scene, camera);
  renderer.setRenderTarget(null);
  return learned;
}

// Three.js forgets how to draw a material as soon as nothing uses it. A new track or a new walker throws away the old one
// first, and would freeze the page while everything is learned again: one more use, never given back, prevents it.
const kept = new WeakSet();
function keepPrograms() {
  for (const program of renderer.info.programs) {
    if (kept.has(program) || program.type === 'ShaderMaterial') continue; // those are never found again: keeping them only takes memory
    kept.add(program);
    program.usedTimes++;
  }
}

// The room that shines on metal, shared by all scenes.
async function drawReflections() {
  const room = new RoomEnvironment();
  const target = new WebGLRenderTarget(1, 1, { type: HalfFloatType });
  await learn(room, new PerspectiveCamera(), target);
  // The generator has its own shaders, which would freeze the page for a quarter of a second: a dry run lists what it
  // draws, to learn it too.
  const generator = new PMREMGenerator(renderer);
  const sheets = new Scene();
  const { render } = renderer;
  renderer.render = (part) => part.material && sheets.add(part.clone());
  generator.fromScene(room, 0.04).dispose();
  renderer.render = render;
  await learn(sheets, new PerspectiveCamera(), target);
  target.dispose();
  return generator.fromScene(room, 0.04).texture;
}

// A square field of `size` tiles, x to the right and z down, lit from the top left. All colors come from the
// variables of global.css. null without 3D support.
export function createStage(size, shadowDetail, { bloom = 0, daylight = 1, vignette = 0 } = {}) {
  try {
    renderer ??= new WebGLRenderer({ antialias: true, alpha: true });
  } catch {
    return null;
  }
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;

  const scene = new Scene();
  scene.background = color('--ink');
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
  const touches = new Scene(); // one sheet per material of the light that spills, to get them ready too
  if (bloom) {
    composer = new EffectComposer(renderer, new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 4 }));
    composer.addPass(new RenderPass(scene, camera));
    const spill = new UnrealBloomPass(new Vector2(1, 1), bloom, 0.6, 1);
    composer.addPass(spill);
    for (const material of [spill.materialHighPassFilter, ...spill.separableBlurMaterials, spill.compositeMaterial, spill.blendMaterial]) {
      touches.add(new Mesh(new PlaneGeometry().deleteAttribute('normal'), material));
    }
    composer.addPass(new OutputPass());
    const finish = new ShaderPass(FINISH);
    finish.uniforms.vignette.value = vignette;
    composer.addPass(finish);
  }
  let drawn = '';

  // When drawing cannot keep up, the picture gets less sharp rather than jerky.
  let effort = 1;
  let gap = 16; // usual time between two frames, in ms
  let last = 0;
  function pace() {
    const now = performance.now();
    if (now - last < 200) gap += (now - last - gap) * 0.03; // longer: it was hidden
    last = now;
    if (gap < 40 || effort < 0.7) return; // some screens stay at 30 images per second to save power
    effort -= 0.15;
    gap = 16;
  }

  // Nothing is drawn until the graphics card is ready for it.
  let ready = false;
  let gone = false;
  let warmed;
  function warm() {
    return (warmed ??= (async () => {
      scene.environment = await (reflections ??= drawReflections());
      const target = composer?.renderTarget1 ?? null;
      await Promise.all([learn(scene, camera, target), learn(touches, camera, target)]);
      if (gone) return;
      // A first picture of one pixel sends the shapes and textures now, not when the visitor scrolls to the scene.
      renderer.setViewport(0, 0, 1, 1);
      draw();
      keepPrograms(); // after this picture: shadows have programs too
      ready = true;
    })());
  }
  setTimeout(() => (warming = warming.then(warm)));

  const draw = () => (composer ? composer.render() : renderer.render(scene, camera));

  function render(canvas) {
    if (!ready) return void warm();
    pace();
    const sharpness = Math.min(devicePixelRatio, 2) * effort;
    const width = Math.round(canvas.clientWidth * sharpness);
    const height = Math.round(canvas.clientHeight * sharpness);
    if (!width || !height) return;
    if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height });
    if (Math.abs(camera.aspect - width / height) > 0.001) {
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      aim();
    }
    // All scenes share the corner of one drawing area: giving it another size for each of them is slow.
    const area = renderer.domElement;
    if (area.width < width || area.height < height) {
      renderer.setSize(Math.max(area.width, width), Math.max(area.height, height), false);
    }
    renderer.setViewport(0, 0, width, height);
    renderer.setScissor(0, 0, width, height);
    renderer.setScissorTest(true);
    if (composer && drawn !== (drawn = `${width} ${height}`)) composer.setSize(width, height);
    draw();
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(area, 0, area.height - height, width, height, 0, 0, width, height);
  }

  // Frees the memory of a scene that will not be drawn again.
  function dispose() {
    gone = true;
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
  return { scene, camera, sun, look, render, dispose };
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
