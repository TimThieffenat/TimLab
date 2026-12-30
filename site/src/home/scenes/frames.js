// The smart glasses of the TDK scene: frame, hinges, arms, nose pads, lenses with a picture inside, lights. The front is at the
// origin and faces +z, the arms go back at x = +-0.72.
import {
  AdditiveBlending, BufferAttribute, BufferGeometry, CatmullRomCurve3, CylinderGeometry, DoubleSide, ExtrudeGeometry, Group, MeshPhysicalMaterial, Path,
  ShaderMaterial, Shape, SphereGeometry, TubeGeometry, Vector3,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { color, drawnTexture } from '../../demos/scene.js';
import { add, paint } from './parts.js';

const LENS = [0.53, 0.37, 0.115]; // width, height, corners

function rounded(shape, width, height, radius) {
  const [x, y] = [width / 2, height / 2];
  shape.moveTo(-x + radius, -y);
  shape.lineTo(x - radius, -y).quadraticCurveTo(x, -y, x, -y + radius);
  shape.lineTo(x, y - radius).quadraticCurveTo(x, y, x - radius, y);
  shape.lineTo(-x + radius, y).quadraticCurveTo(-x, y, -x, y - radius);
  shape.lineTo(-x, -y + radius).quadraticCurveTo(-x, -y, -x + radius, -y);
  return shape;
}

// A lens is a little domed: that is what makes a reflection slide on it.
function dome(depth) {
  const edge = rounded(new Shape(), ...LENS).getSpacedPoints(95);
  const [RINGS, around] = [12, edge.length];
  const [places, spots, faces] = [[], [], []];
  for (let ring = 0; ring <= RINGS; ring++) {
    edge.forEach(({ x, y }, n) => {
      const [u, v] = [(x * ring) / RINGS, (y * ring) / RINGS];
      places.push(u, v, depth * (1 - (u / 0.27) ** 2 - (v / 0.27) ** 2));
      spots.push(u / LENS[0] + 0.5, v / LENS[0] + 0.5);
      const [a, b] = [ring * around + n, ring * around + ((n + 1) % around)];
      if (ring) faces.push(a - around, a, b, a - around, b, b - around);
    });
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(places), 3));
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(spots), 2));
  geometry.setIndex(faces);
  geometry.computeVertexNormals();
  return geometry;
}

// What the glasses show, in thin lines of light: a level, the signal of a gesture, and its place among the last ones.
const screen = () => drawnTexture(1024, (ctx) => {
  ctx.fillRect(0, 0, 1024, 1024);
  ctx.translate(512, 512);
  ctx.strokeStyle = ctx.fillStyle = '#fff';
  ctx.lineCap = 'round';
  const haze = ctx.createRadialGradient(0, 0, 0, 0, 0, 430); // the picture glows a little around itself
  haze.addColorStop(0, 'rgb(255 255 255 / 0.05)');
  haze.addColorStop(1, 'rgb(255 255 255 / 0)');
  ctx.fillStyle = haze;
  ctx.fillRect(-512, -512, 1024, 1024);
  ctx.fillStyle = '#fff';
  const line = (width, strength, draw) => {
    ctx.lineWidth = width;
    ctx.globalAlpha = strength;
    ctx.beginPath();
    draw();
    ctx.stroke();
  };
  // The level: a ring with marks, and a horizon that leans.
  const [x, y, far] = [-185, -10, 112];
  line(9, 1, () => ctx.arc(x, y, far, -0.35, 3.5));
  line(5, 0.35, () => ctx.arc(x, y, far, 3.7, 5.75));
  for (let n = 0; n < 24; n++) {
    const [across, up] = [Math.cos((n * Math.PI) / 12), Math.sin((n * Math.PI) / 12)];
    line(4, 0.5, () => { ctx.moveTo(x + across * 84, y + up * 84); ctx.lineTo(x + across * 94, y + up * 94); });
  }
  line(8, 1, () => { ctx.moveTo(x - 58, y + 14); ctx.lineTo(x + 58, y - 14); });
  // The signal.
  line(8, 1, () => {
    for (let at = 0; at <= 330; at += 3) ctx.lineTo(at - 20, -10 - 84 * Math.sin(at / 15) * Math.exp(-(((at - 150) / 62) ** 2)));
  });
  line(3, 0.3, () => { ctx.moveTo(-20, 118); ctx.lineTo(310, 118); });
  for (let n = 0; n < 7; n++) {
    ctx.globalAlpha = n === 4 ? 1 : 0.35;
    ctx.fillRect(-20 + n * 48, 146, 30, n === 4 ? 12 : 8);
  }
});

// The lights of the studio, seen in the lenses: a large window on the left, cut in two, another one on the right,
// and a low one for the glasses held in the hands.
const reflection = () => new ShaderMaterial({
  transparent: true,
  depthWrite: false,
  blending: AdditiveBlending,
  uniforms: { value: { value: color('--mist') } },
  vertexShader: `
    varying vec3 out_, from;
    void main() {
      vec4 at = modelMatrix * vec4(position, 1.0);
      out_ = mat3(modelMatrix) * normal;
      from = at.xyz - cameraPosition;
      gl_Position = projectionMatrix * viewMatrix * at;
    }`,
  fragmentShader: `
    uniform vec3 value;
    varying vec3 out_, from;
    float within(float at, float start, float end, float soft) { return smoothstep(start - soft, start + soft, at) * (1.0 - smoothstep(end - soft, end + soft, at)); }
    void main() {
      vec3 normal = normalize(out_), eye = normalize(from);
      vec3 to = reflect(eye, normal);
      float turn = atan(to.x, to.z), up = asin(to.y);
      float light = within(turn, -0.62, -0.04, 0.012) * within(up, -0.12, 0.75, 0.02) * (1.0 - 0.8 * within(turn, -0.4, -0.37, 0.008)) * mix(0.45, 1.0, smoothstep(0.0, 0.6, up));
      light += 0.6 * within(turn, 0.86, 1.3, 0.012) * (1.0 - 0.8 * within(turn, 1.2, 1.225, 0.008)) * within(up, 0.0, 0.9, 0.02);
      light += 0.45 * within(turn, -0.35, 0.75, 0.02) * (1.0 - 0.8 * within(turn, 0.18, 0.21, 0.01)) * within(up, -1.1, -0.72, 0.02);
      float edge = pow(1.0 - abs(dot(eye, normal)), 3.0);
      gl_FragColor = vec4(value * light * (0.24 + 0.8 * edge), 1.0);
    }`,
});

export function buildGlasses() {
  const glasses = new Group();
  const shell = color('--ink').lerp(color('--steel'), 0.02);
  const frame = new MeshPhysicalMaterial({ color: shell, roughness: 0.48, clearcoat: 0.3, clearcoatRoughness: 0.45 });
  const edge = paint(color('--steel').multiplyScalar(0.3), { roughness: 0.5, metalness: 0.6 }); // the chamfers catch the light: they draw the frame
  const steel = paint(color('--steel'), { roughness: 0.28, metalness: 0.9 });
  const dark = new MeshPhysicalMaterial({ color: color('--ink'), roughness: 0.08, clearcoat: 1 });
  const soft = new MeshPhysicalMaterial({ color: color('--mist'), roughness: 0.3, transparent: true, opacity: 0.55, clearcoat: 0.5 }); // silicone
  const glass = new MeshPhysicalMaterial({ color: color('--night'), transparent: true, opacity: 0.36, roughness: 1, specularIntensity: 0, side: DoubleSide, depthWrite: false });
  // The picture only adds light: the eyes stay in sight behind it.
  const lens = new MeshPhysicalMaterial({
    color: 0x000000, roughness: 1, specularIntensity: 0, transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide,
    emissive: color('--sun').multiplyScalar(2.6), emissiveIntensity: 0, emissiveMap: screen(),
  });
  const studio = reflection();
  const led = paint(color('--ink'), { emissive: color('--sun'), emissiveIntensity: 0 });

  const bevel = { bevelSize: 0.011, bevelThickness: 0.011, bevelSegments: 1, curveSegments: 28 };
  const outline = rounded(new Shape(), 0.588, 0.428, 0.15);
  outline.holes.push(rounded(new Path(), 0.538, 0.378, 0.122));
  const rim = new ExtrudeGeometry(outline, { depth: 0.036, ...bevel });
  const pane = dome(0.022);

  // An arm seen from the side: the part with the electronics, a thinner one, then the tip that bends behind the ear.
  const side = new Shape();
  side.moveTo(0.045, 0.034).lineTo(0.4, 0.034).bezierCurveTo(0.5, 0.034, 0.52, 0.028, 0.62, 0.028).lineTo(0.96, 0.028);
  side.bezierCurveTo(1.1, 0.028, 1.19, -0.02, 1.225, -0.17).quadraticCurveTo(1.225, -0.215, 1.185, -0.215).quadraticCurveTo(1.15, -0.215, 1.14, -0.17);
  side.bezierCurveTo(1.11, -0.05, 1.06, -0.012, 0.95, -0.012).lineTo(0.64, -0.012).bezierCurveTo(0.53, -0.012, 0.5, -0.036, 0.4, -0.036).lineTo(0.045, -0.036);
  const branch = new ExtrudeGeometry(side, { depth: 0.024, ...bevel }).rotateY(Math.PI / 2).translate(-0.012, 0, 0);

  const arch = new Shape();
  arch.moveTo(-0.075, 0.098).quadraticCurveTo(0, 0.078, 0.075, 0.098).lineTo(0.075, 0.03).quadraticCurveTo(0, 0.082, -0.075, 0.03);
  add(glasses, new ExtrudeGeometry(arch, { depth: 0.03, ...bevel }).translate(0, 0, 0.002), [frame, edge]);

  const disc = (radius, long) => new CylinderGeometry(radius, radius, long, 28).rotateX(Math.PI / 2);
  const knuckle = new CylinderGeometry(0.012, 0.012, 0.021, 20);
  const wire = [[0.062, -0.045, 0.004], [0.066, -0.05, -0.03], [0.082, -0.062, -0.052], [0.092, -0.07, -0.05]];
  for (const way of [-1, 1]) {
    add(glasses, rim, [frame, edge], way * 0.34, 0, 0);
    add(glasses, pane, glass, way * 0.34, 0, 0.012).castShadow = false;
    add(glasses, pane, lens, way * 0.34, 0, 0.008).castShadow = false;
    add(glasses, pane, studio, way * 0.34, 0, 0.014).castShadow = false;
    // The corner turns back toward the arm, which starts after a thin gap.
    add(glasses, new RoundedBoxGeometry(0.125, 0.076, 0.046, 3, 0.012), frame, way * 0.6795, 0.08, 0.01);
    add(glasses, new RoundedBoxGeometry(0.044, 0.084, 0.07, 3, 0.012), frame, way * 0.7205, 0.08, -0.005);
    add(glasses, branch, [frame, edge], way * 0.72, 0.08, 0);
    // The hinge, on the inside: three knuckles on a pin, and a plate on each half.
    for (const up of [-1, 0, 1]) add(glasses, knuckle, steel, way * 0.69, 0.078 + up * 0.024, -0.045);
    add(glasses, new RoundedBoxGeometry(0.006, 0.05, 0.075, 2, 0.002), steel, way * 0.697, 0.078, -0.09);
    add(glasses, new RoundedBoxGeometry(0.036, 0.05, 0.006, 2, 0.002), steel, way * 0.674, 0.078, -0.016);
    // The light: a thin line set in the arm.
    add(glasses, new RoundedBoxGeometry(0.006, 0.026, 0.19, 3, 0.0029), dark, way * 0.7415, 0.082, -0.24);
    add(glasses, new RoundedBoxGeometry(0.006, 0.011, 0.165, 3, 0.0029), led, way * 0.7435, 0.082, -0.24);
    const pad = add(glasses, new SphereGeometry(1, 28, 18), soft, way * 0.097, -0.074, -0.052);
    pad.scale.set(0.013, 0.046, 0.027);
    pad.rotation.set(0, way * 0.5, way * 0.18);
    add(glasses, new TubeGeometry(new CatmullRomCurve3(wire.map(([x, y, z]) => new Vector3(way * x, y, z))), 16, 0.0055, 8), steel);
    // A tiny camera in each corner.
    add(glasses, disc(0.016, 0.006), steel, way * 0.692, 0.082, 0.032);
    add(glasses, disc(0.0125, 0.008), dark, way * 0.692, 0.082, 0.033);
  }
  return { glasses, lens, led };
}
