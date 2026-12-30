// The city at night around the games that stand high above it: towers, searchlights and lights that travel between them.
//   const city = createCity();
//   city.build(place, { left, right, back, near, low });     around a course or a room, in a group that the game throws away
//   city.raise(place, [[x0, y0, z0, x1, y1, z1]]);           or only the towers, each one where the game wants it: gives their top floors
//   city.live(elapsed);                                      once per picture, after build()
import { AdditiveBlending, BufferGeometry, CylinderGeometry, DoubleSide, Float32BufferAttribute, Mesh, Points, PointsMaterial, ShaderMaterial, SphereGeometry, Sprite } from 'three';
import { panels, plateBox } from './panels.js';
import { add, merged } from './parts.js';
import { color, glow, haloTexture, neon, paint } from './scene.js';

const CLOUDS = 26;
const LANES = 7;
const GAP = 7; // between two lights of a lane
const TOWERS = 44; // far below

export const dice = (n, turn) => { // always the same, so that the city does not change when a game starts again
  const value = Math.sin(n * 127.1 + turn * 311.7) * 43758.5453;
  return value - Math.floor(value);
};
const mix = (a, b, share) => a.clone().lerp(b, share);

export function createCity() {
  const [ink, night, bright, mist] = ['--ink', '--night', '--sun', '--mist'].map(color);
  // The deeper, the more mist. The windows of the towers give their size. Three kinds of fronts: rows of windows, bands of
  // glass around each floor, and tall windows between ribs.
  const tower = panels(paint(mix(night, ink, 0.2), { roughness: 0.75 }), `
    if (top > 0.5) {
      vec3 part = cut(spot, span, vec2(1.1));
      tint = 0.85 + 0.25 * dice(part.yz + order) - 0.45 * line(part.x, 0.04);
    } else {
      float kind = floor(3.0 * dice(vec2(order, 3.0)));
      vec2 size = kind < 0.5 ? vec2(0.36, 0.5) : kind < 1.5 ? vec2(0.62, 0.46) : vec2(0.3, 1.5);
      size.x = span.x / max(1.0, floor(span.x / size.x + 0.5));
      vec2 at = vec2(spot.x, span.y - spot.y - 0.35) / size; // floors are counted from the roof
      vec2 cell = floor(at);
      vec2 inside = abs(fract(at) - 0.5);
      vec2 glass = kind < 0.5 ? vec2(0.27, 0.3) : kind < 1.5 ? vec2(0.47, 0.25) : vec2(0.3, 0.45);
      vec2 soft = fwidth(at);
      vec2 pane = (1.0 - smoothstep(glass - 0.5 * soft, glass + 0.5 * soft, inside)) * step(0.0, at.y) * step(2.0, span.y);
      float window = pane.x * pane.y;
      float busy = step(0.72, dice(vec2(cell.y, order + 5.0))); // floors where most lamps are on
      float on = step(mix(0.88, 0.3, busy), dice(cell + order));
      // Lamps are not all the same, and each room is brighter near its ceiling.
      lit = window * on * (4.0 + 13.0 * pow(dice(cell.yx + order), 2.0)) * (0.75 + 0.5 * fract(1.0 - at.y));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.045, 0.085, 0.06), window * on * step(0.8, dice(cell + 40.0)));
      tint = mix(1.0 - 0.35 * step(0.5, abs(kind - 1.0)) * step(0.45, inside.x), 0.5, window * (1.0 - on)); // dark glass, and joints
      gleam = -0.45 * window;
      tint *= 1.0 + 0.5 * step(spot.x, 0.1) + 0.5 * step(span.x - spot.x, 0.1); // corners of bare concrete
      float crowned = step(0.62, dice(vec2(order, 9.0))) * step(3.0, span.y);
      lit += 16.0 * crowned * line(span.y - spot.y - 0.16, 0.05);
    }`);
  const beacon = neon(mix(bright, mist, 0.4), 1.6);
  const [rays, lanes, clouds] = [[], [], []];
  let middle = 0; // where the lights go to and fro
  const rayLight = new ShaderMaterial({ // strong at the lamp, nothing at the end, and no hard edge
    transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide,
    uniforms: { tone: { value: mix(mist, bright, 0.25).multiplyScalar(0.16) } },
    vertexShader: 'varying vec2 spot; varying vec3 facing; varying vec3 seen; void main() { spot = uv; facing = normalMatrix * normal; vec4 at = modelViewMatrix * vec4(position, 1.0); seen = at.xyz; gl_Position = projectionMatrix * at; }',
    fragmentShader: `uniform vec3 tone; varying vec2 spot; varying vec3 facing; varying vec3 seen;
      void main() { gl_FragColor = vec4(tone * pow(max(0.0, 1.0 - spot.y), 1.6) * pow(abs(dot(normalize(facing), normalize(seen))), 2.5), 1.0); }`, // max: just past the end, pow would give no number, which the glow spreads as a black disc
  });
  const rayShape = new CylinderGeometry(2.4, 0.15, 34, 20, 1, true).translate(0, 17, 0);
  const laneShape = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(Array.from({ length: 22 }, (_, n) => [(n - 11) * GAP + 3 * dice(n, 21), 0.4 * dice(n, 22), 0.8 * dice(n, 23)]).flat(), 3));
  const [headlights, taillights] = [mist, bright].map((value) => new PointsMaterial({ map: haloTexture(), color: value, size: 0.95, transparent: true, blending: AdditiveBlending, depthWrite: false }));
  const cloud = glow(mix(mist, bright, 0.25), 1, 0.022).material; // one for all of them

  // Each tower, a box like those of panels.js, narrows toward its top, and has a parapet, machines and a mast on its roof.
  function raise(place, towers) {
    const masts = [];
    const tops = [];
    Object.assign(add(place, merged(towers.flatMap(([x0, y0, z0, x1, top, z1], n) => {
      const [wide, deep] = [x1 - x0, z1 - z0];
      const blocks = [[x0, y0, z0, x1, top, z1]];
      const steps = Math.floor(3 * dice(n, 14));
      let roof = blocks[0];
      for (let k = 0; k < steps; k++) {
        const [a, , b, c, up, d] = roof;
        const [dx, dz] = [wide * (0.08 + 0.1 * dice(n, 15 + k)), deep * (0.08 + 0.1 * dice(n, 17 + k))];
        roof = [a + dx, up, b + dz, c - dx, up + 1.2 + 2 * dice(n, 19 + k), d - dz];
        blocks.push(roof);
      }
      tops.push(roof);
      const [a, , b, c, up, d] = roof;
      const [w, h] = [c - a, d - b];
      blocks.push(...blocks.flatMap(([e, , f, g, y, i]) => [ // parapets
        [e, y, f, g, y + 0.14, f + 0.09], [e, y, i - 0.09, g, y + 0.14, i], [e, y, f, e + 0.09, y + 0.14, i], [g - 0.09, y, f, g, y + 0.14, i],
      ]));
      const [x, z] = [a + w * (0.2 + 0.2 * dice(n, 6)), b + h * (0.2 + 0.2 * dice(n, 7))];
      blocks.push([x, up, z, x + 0.35 * w, up + 0.4 + 0.5 * dice(n, 8), z + 0.3 * h]); // the lift
      for (let k = 0; k < 3; k++) blocks.push([c - 0.5 - 0.42 * k, up, d - 0.6, c - 0.2 - 0.42 * k, up + 0.22, d - 0.25]); // fans
      blocks.push([a + 0.3, up + 0.05, d - 0.45, a + 0.3 + 0.35 * w, up + 0.15, d - 0.35]); // a pipe
      const tall = 1.2 + 1.8 * dice(n, 9);
      blocks.push([x + 0.1, up, z + 0.32 * h, x + 0.17, up + tall, z + 0.32 * h + 0.07]);
      masts.push([x + 0.135, up + tall + 0.05, z + 0.32 * h + 0.035]);
      return blocks.map((block) => plateBox(block, n));
    })), tower), { castShadow: false, receiveShadow: false });
    Object.assign(add(place, merged(masts.map(([x, y, z]) => new SphereGeometry(0.09, 8, 6).translate(x, y, z))), beacon), { castShadow: false, receiveShadow: false });
    return tops;
  }

  // Towers rise from the mist far below, so that the void looks deep. A room stands on top of the highest one.
  // The place in the middle: what the towers surround, and how low it goes. under: some stand below it too.
  function build(place, { left, right, back, near, low, under = true }) {
    clouds.length = rays.length = lanes.length = 0;
    middle = (left + right) / 2;
    const towers = Array.from({ length: TOWERS }, (_, n) => {
      const [wide, deep, up] = [2 + 3 * dice(n, 1), 2 + 3 * dice(n, 2), low - 7 - 13 * dice(n, 3)];
      const x = left - 20 + ((n + dice(n, 4)) / TOWERS) * (right - left + 40);
      const z = back - 30 + dice(n, 5) * (near - back + 44);
      return [x, low - 40, z, x + wide, up, z + deep];
    }).filter(([x0, , z0, x1, , z1]) => under || x1 < left - 2 || x0 > right + 2 || z1 < back - 2 || z0 > near + 2);
    raise(place, towers);
    // Searchlights turn slowly, and lights travel between the towers.
    for (let n = 0; n < 4; n++) {
      const ray = new Mesh(rayShape, rayLight);
      ray.position.set(left - 6 + ((n + 0.5) / 4) * (right - left + 12) + (under ? 0 : n < 2 ? -8 : 8), low - 22, back - 6 + dice(n, 12) * 8);
      place.add(ray);
      rays.push(ray);
    }
    for (let n = 0; n < LANES; n++) {
      const lane = new Points(laneShape, n % 2 ? headlights : taillights);
      lane.position.set((left + right) / 2, low - 8 - 1.7 * n, back - 14 + (n / LANES) * (near - back + 26));
      lane.frustumCulled = false;
      place.add(lane);
      lanes.push(lane);
    }
    for (let n = 0; n < CLOUDS; n++) {
      const puff = new Sprite(cloud);
      puff.scale.setScalar(22 + 16 * Math.random());
      puff.position.set(left - 8 + Math.random() * (right - left + 16), low - 9 - 6 * Math.random(), back - 10 + Math.random() * (near - back + 16));
      place.add(puff);
      clouds.push(puff);
    }
  }

  function live(elapsed) {
    for (const puff of clouds) puff.position.x += elapsed * 0.00012;
    const now = performance.now() / 1000;
    rays.forEach((ray, n) => ray.rotation.set(0.3 * Math.sin(now * 0.17 + 2 * n), 0, 0.42 * Math.sin(now * 0.23 + 1.7 * n)));
    lanes.forEach((lane, n) => { lane.position.x = middle + (n % 2 ? 1 : -1) * ((now * (2.2 + 0.4 * n)) % GAP); });
  }

  return { tower, beacon, build, raise, live };
}
