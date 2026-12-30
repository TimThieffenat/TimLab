// The targets of Bullseye: a round plate on a post, with rings of light. A red one is to be shot: it has rings and a bright
// middle. A green one is to be left alone: it has a cross. It springs up from the ground, slides on a rail if it has to, and
// breaks from the very point that was hit.
//   const targets = createTargets(scene);
//   targets.set(game.targets);                  a new run
//   targets.draw(game, progress, elapsed);      at every frame
// The cracks are cut once, around the middle. The graphics card then slides that middle to where the bullet went in, and
// moves the pieces: a hit costs nothing to work out.
import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, CylinderGeometry, Group, LatheGeometry, Mesh, MeshDepthMaterial, PlaneGeometry, RGBADepthPacking, ShaderMaterial, Vector2, Vector3 } from 'three';
import { calm } from '../../calm.js';
import { box, merged } from '../parts.js';
import { color, metal, neon } from '../scene.js';
import { dice } from './courses.js';
import { BULL, RISE, STEP_MS } from './game.js';

export const RINGS = [BULL, 0.45, 0.72, 1]; // where the rings end, as shares of the radius
const DEPTH = 0.09; // how thick a plate is, as a share of its radius
const MOST = 48; // targets on a course
const HINGE = 1.15; // under the middle of the plate, as a share of its radius
const HOLDS = 0.45; // seconds a green one that was hit stays whole
const LASTS = 1700; // ms before the last pieces are gone

// The pieces of a plate of radius 1, smaller toward the middle. Each corner knows the middle of its piece, and its chances.
function pieces() {
  const random = dice(11);
  const rings = [0, 0.13, 0.32, 0.6, 1];
  const around = [5, 9, 13, 18];
  const [places, middles, chances] = [[], [], []];
  rings.slice(1).forEach((far, ring) => {
    const near = rings[ring];
    const cuts = Array.from({ length: around[ring] }, (_, n) => ((n + 0.75 * (random() - 0.5)) / around[ring]) * 2 * Math.PI);
    cuts.forEach((from, n) => {
      const to = cuts[n + 1] ?? cuts[0] + 2 * Math.PI;
      const steps = Math.max(2, Math.ceil((to - from) * far * 9)); // enough for the edge to look round
      const at = (radius, step) => {
        const angle = from + ((to - from) * step) / steps;
        return [radius * Math.cos(angle), radius * Math.sin(angle)];
      };
      const middle = at((near + far) / 2, steps / 2);
      const chance = [random(), random(), random()];
      const quad = (...corners) => {
        for (const n of [0, 1, 2, 0, 2, 3]) {
          places.push(...corners[n]);
          middles.push(...middle);
          chances.push(...chance);
        }
      };
      const h = DEPTH / 2;
      for (let step = 0; step < steps; step++) {
        const [a, b, c, d] = [at(near, step), at(far, step), at(far, step + 1), at(near, step + 1)];
        quad([...a, h], [...b, h], [...c, h], [...d, h]);
        quad([...d, -h], [...c, -h], [...b, -h], [...a, -h]);
        quad([...b, -h], [...c, -h], [...c, h], [...b, h]);
        if (near) quad([...d, -h], [...a, -h], [...a, h], [...d, h]);
      }
      const side = (step, flip) => {
        const [a, b] = [at(near, step), at(far, step)];
        const corners = [[...a, -h], [...b, -h], [...b, h], [...a, h]];
        quad(...(flip ? corners.reverse() : corners));
      };
      side(0);
      side(steps, true);
    });
  });
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(places), 3));
  geometry.setAttribute('middle', new BufferAttribute(new Float32Array(middles), 2));
  geometry.setAttribute('chance', new BufferAttribute(new Float32Array(chances), 3));
  geometry.computeVertexNormals();
  return geometry;
}

// The plate before it breaks: rounded edges, and no seam where the cracks will be.
function sound() {
  const h = DEPTH / 2;
  const edge = [[0, -h], [0.975, -h], [0.993, -h + 0.018], [1, 0], [0.993, h - 0.018], [0.975, h], [0.9, h], [0.89, h - 0.012], [0, h - 0.012]];
  const geometry = new LatheGeometry(edge.map(([x, y]) => new Vector2(x, y)), 64).rotateX(Math.PI / 2);
  const count = geometry.attributes.position.count;
  geometry.setAttribute('middle', new BufferAttribute(new Float32Array(count * 2), 2));
  geometry.setAttribute('chance', new BufferAttribute(new Float32Array(count * 3), 3));
  return geometry;
}

const MOVES = `
  attribute vec2 middle;
  attribute vec3 chance;
  uniform float age; // seconds since the hit, negative before
  uniform vec2 heart; // where the bullet went in
  uniform float ground; // how far below the middle
  uniform float joy; // 1 for a burst, 0 for a plate that only falls apart
  varying vec3 rest;
  // Slides the middle of a disc to the heart. Its edge stays in place, so nothing shows before the pieces move.
  vec2 slide(vec2 z) {
    vec2 low = vec2(1.0 + dot(heart, z), heart.x * z.y - heart.y * z.x);
    vec2 high = z + heart;
    return vec2(dot(high, low), high.y * low.x - high.x * low.y) / dot(low, low);
  }
  mat3 around(vec3 axis, float angle) {
    float s = sin(angle), c = cos(angle);
    vec3 a = axis * (1.0 - c);
    return mat3(a.x * axis + vec3(c, s * axis.z, -s * axis.y), a.y * axis + vec3(-s * axis.z, c, s * axis.x), a.z * axis + vec3(s * axis.y, -s * axis.x, c));
  }
  mat3 tumble;
  const vec3 down = vec3(0.0, -1.0, 0.0);
  vec3 broken(vec3 p) {
    if (age < 0.0) return p;
    p.xy = slide(p.xy);
    rest = p;
    vec3 core = vec3(slide(middle), 0.0);
    vec2 away = core.xy - heart;
    float far = length(away);
    float late = max(0.0, age - far * mix(0.12, 0.05, joy)); // the crack runs from the heart to the edge
    float force = mix(0.9, 1.0, joy) / (0.35 + far);
    vec3 speed = vec3(heart * 0.3, -1.0) * force * mix(1.2, 5.5, joy) * (0.35 + chance.x);
    speed.xy += away / max(far, 0.05) * force * mix(0.5, 3.2, joy) * (0.4 + chance.y);
    speed -= down * mix(0.2, 2.6, joy) * chance.z;
    float slow = (1.0 - exp(-1.4 * late)) / 1.4; // the air holds light pieces back
    vec3 moved = core + speed * slow;
    float fall = 10.0 * late * late;
    float drop = dot(moved, down) + fall;
    float rebound = ground - 0.05;
    if (drop > rebound) { // on the ground it jumps once more, then lies there
      float after = max(0.0, late - sqrt(max(0.0, rebound - dot(moved, down)) / 10.0));
      float hop = max(0.0, after * (1.6 + 2.0 * chance.x) - 10.0 * after * after);
      fall += rebound - drop - hop;
      late -= after * 0.8;
    }
    moved += down * fall;
    vec3 axis = normalize(chance - 0.5 + vec3(0.0, 0.0, 0.01));
    tumble = around(axis, late * mix(4.0, 15.0, joy) * (0.3 + chance.y));
    float left = 1.0 - smoothstep(0.65, 1.0, age * 1000.0 / ${LASTS}.0 + 0.25 * (chance.z - 0.5));
    return moved + tumble * (p - core) * left * 0.985;
  }`;


// The rings are painted by the graphics card, so they stay sharp at any distance.
function moving(material, uniforms) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', `${MOVES}\nvoid main() {\n  tumble = mat3(1.0);\n  rest = position;\n  vec3 broke = broken(position);`)
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal = tumble * objectNormal;')
      .replace('#include <begin_vertex>', 'vec3 transformed = broke;');
    if (material.isMeshDepthMaterial) return;
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `
        varying vec3 rest;
        uniform float green, wrong, power;
        uniform vec3 value;
        void main() {
          if (length(vViewPosition) < 0.7 + 0.5 * fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(0.0671, 0.00584))))) discard; // it must not blind who runs through it
          float far = length(rest.xy);
          float dot_ = max(fwidth(far), 0.002);
          #define WITHIN(gap) smoothstep(-0.5, 0.5, (gap) / dot_)
          float front = smoothstep(${(DEPTH * 0.2).toFixed(4)}, ${(DEPTH * 0.33).toFixed(4)}, rest.z);
          float rings = WITHIN(${(RINGS[0] - 0.02).toFixed(3)} - far) + 0.42 * WITHIN(0.5 * ${(RINGS[2] - RINGS[1]).toFixed(3)} - abs(far - ${((RINGS[1] + RINGS[2]) / 2).toFixed(3)}));
          float lean = wrong * 0.7854;
          vec2 arm = abs(mat2(cos(lean), sin(lean), -sin(lean), cos(lean)) * rest.xy);
          float cross_ = 0.6 * WITHIN(min(0.55 - max(arm.x, arm.y), 0.15 - min(arm.x, arm.y)));
          float lines = front * (mix(rings, cross_, green) + 0.75 * WITHIN(0.035 - abs(far - 0.935)));
          float turn = abs(fract(atan(rest.y, rest.x) * ${(24 / (2 * Math.PI)).toFixed(5)} + 0.5) - 0.5) * far * ${((2 * Math.PI) / 24).toFixed(5)};
          float ticks = front * smoothstep(-0.5, 0.5, (0.006 - turn) / dot_) * WITHIN(0.03 - abs(far - 0.825));`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        diffuseColor.rgb *= 1.0 - 0.4 * front * WITHIN(0.88 - far);`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = value * power * (lines + 0.3 * ticks);');
  };
  material.customProgramCacheKey = () => 'targets';
  return material;
}

// A ring of light that leaves the plate when a red one is hit. In the middle, two more follow, and they are pale.
const wave = () => new ShaderMaterial({
  transparent: true,
  depthWrite: false,
  blending: AdditiveBlending,
  uniforms: { age: { value: 0 }, value: { value: new Color() }, bull: { value: 0 } },
  vertexShader: 'varying vec2 at; void main() { at = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `
    uniform float age, bull;
    uniform vec3 value;
    varying vec2 at;
    float ring(float late, float reach) {
      float share = clamp((age - late) / 0.42, 0.0, 1.0);
      float far = (length(at) - reach * (1.0 - pow(1.0 - share, 3.0))) / mix(0.09, 0.02, share);
      return exp(-far * far) * (1.0 - share) * (1.0 - share) * step(late, age);
    }
    void main() {
      float light = ring(0.0, mix(1.7, 2.6, bull)) + bull * (0.8 * ring(0.05, 1.8) + 0.6 * ring(0.1, 1.1));
      gl_FragColor = vec4(value * light * 2.2, light);
    }`,
});

const TURNS = [0, -Math.PI / 2, Math.PI, Math.PI / 2]; // from the way the shooter runs to where the plate looks

export function createTargets(scene) {
  const [intact, shards] = [sound(), pieces()];
  const [red, green, pale] = [new Color(0xff3b3b), color('--sun'), color('--mist')];
  const steel = metal(color('--steel').multiplyScalar(0.5), { roughness: 0.8, metalness: 0.4 });
  const bright = metal(color('--steel'), { roughness: 0.25 });
  const plate = color('--night').multiplyScalar(0.7);
  // The stand of a shooting range: a base with its ballast, a mast that slides out of a sleeve, and a jack that lifts the plate.
  const tube = (radius, long, x = 0, y = 0, z = 0) => new CylinderGeometry(radius, radius, long, 14).translate(x, y, z);
  const post = tube(0.03, 1, 0, 0.5);
  const sleeve = tube(0.05, 1, 0, 0.5);
  const foot = merged([
    box(0.56, 0.035, 0.36, 0, 0.055), box(0.13, 0.09, 0.3, -0.2, 0.115), box(0.13, 0.09, 0.3, 0.2, 0.115), box(0.14, 0.11, 0.14, 0, 0.125),
    ...[-0.2, 0.2].flatMap((x) => [-0.12, 0.12].map((z) => tube(0.03, 0.035, x, 0.0175, z))),
  ]);
  const fork = merged([
    tube(0.042, 0.2).rotateZ(Math.PI / 2), box(0.34, 0.03, 0.04, 0, 0.035), // the hinge, and what turns on it
    ...[-0.155, 0.155].flatMap((x) => [box(0.03, 0.2, 0.04, x, 0.12), box(0.05, 0.05, 0.05, x, 0.2)]),
    box(0.03, 0.14, 0.03, 0, 0.1, -0.035),
  ]);
  const jack = merged([tube(0.02, 0.55, 0, 0.275), tube(0.011, 1, 0, 0.5)]);
  const collar = merged([tube(0.064, 0.07), box(0.04, 0.05, 0.11, 0, 0, -0.07)]);
  const rail = merged([-0.12, 0.12].flatMap((z) => [box(1, 0.045, 0.02, 0, 0.0225, z), box(1, 0.01, 0.06, 0, 0.005, z)]));
  const stop = merged([box(0.07, 0.46, 0.32, 0, 0.23), box(0.16, 0.03, 0.36, 0, 0.015)]);
  const band = box(0.076, 0.09, 0.326, 0, 0.39);
  const wide = new PlaneGeometry(6, 6);
  const strip = box(1, 0.02, 0.03, 0, 0.04); // above the rail, or its edge would hide it from afar
  const signal = [red, green].map((value) => neon(value, 1.4));
  const guide = [red, green].map((value) => neon(value, 0.9));
  const ring = tube(0.066, 0.035, 0, 0.21);

  const all = Array.from({ length: MOST }, () => {
    const uniforms = { age: { value: -1 }, heart: { value: new Vector2() }, ground: { value: 3 }, joy: { value: 1 }, green: { value: 0 }, wrong: { value: 0 }, power: { value: 0 }, value: { value: new Color() } };
    const stand = new Group(); // slides
    const arm = new Group(); // rises with the post, and holds the plate by its hinge
    const parts = { track: new Mesh(rail, steel), path: new Mesh(strip, guide[0]), foot: new Mesh(foot, steel), lamp: new Mesh(ring, signal[0]), sleeve: new Mesh(sleeve, steel), collar: new Mesh(collar, steel), jack: new Mesh(jack, bright), pole: new Mesh(post, bright), fork: new Mesh(fork, steel) };
    const stops = [-1, 1].map(() => new Group().add(new Mesh(stop, steel), new Mesh(band, signal[0])));
    const body = new Mesh(intact, moving(metal(plate, { metalness: 0.5, roughness: 0.5 }), uniforms));
    body.customDepthMaterial = moving(new MeshDepthMaterial({ depthPacking: RGBADepthPacking }), uniforms);
    const light = new Mesh(wide, wave());
    for (const mesh of [body, ...Object.values(parts)]) mesh.castShadow = mesh.receiveShadow = true;
    body.frustumCulled = false; // its pieces fly out of its bounds
    body.position.z = 0.04;
    arm.add(parts.fork, body, light);
    stand.add(parts.foot, parts.lamp, parts.sleeve, parts.collar, parts.jack, parts.pole, arm);
    const whole = new Group();
    const call = new Mesh(wide, wave()); // on the ground, as it rises: to be seen from the corner of the eye
    call.rotation.x = -Math.PI / 2;
    call.position.y = 0.03;
    stand.add(call);
    whole.add(parts.track, parts.path, ...stops, stand);
    whole.visible = false;
    scene.add(whole);
    return { whole, stand, arm, ...parts, body, light, call, stops, uniforms };
  });

  function set(targets) {
    all.forEach((one, n) => {
      const target = targets[n];
      one.whole.visible = false;
      if (!target) return;
      const { whole, uniforms, track, path, body, light, call, stops } = one;
      whole.position.set(target.x, target.floor, target.z);
      whole.rotation.y = TURNS[target.way];
      track.visible = path.visible = target.swing > 0; // it shows how far the target goes
      track.scale.x = path.scale.x = 2 * target.swing + 0.7;
      stops.forEach((end, n) => {
        end.visible = target.swing > 0;
        end.position.x = (n ? 1 : -1) * (target.swing + 0.38);
        end.children[1].material = signal[target.red ? 0 : 1];
      });
      body.scale.setScalar(target.size);
      light.scale.setScalar(target.size);
      uniforms.green.value = target.red ? 0 : 1;
      uniforms.joy.value = target.red ? 1 : 0;
      uniforms.value.value.copy(target.red ? red : green);
      one.lamp.material = signal[target.red ? 0 : 1];
      path.material = guide[target.red ? 0 : 1];
      call.material.uniforms.value.value.copy(uniforms.value.value).lerp(pale, 0.35);
      one.slid = 0;
      one.power = 0;
    });
  }

  const [top, UP, ACROSS] = [new Vector3(), new Vector3(0, 1, 0), new Vector3(1, 0, 0)];
  const back = (share) => 1 + 2.7 * (share - 1) ** 3 + 1.7 * (share - 1) ** 2; // goes a little too far, then comes back

  function draw(game, progress, elapsed) {
    game.targets.forEach((target, n) => {
      const one = all[n];
      const { whole, stand, arm, pole, sleeve, collar, jack, fork, lamp, body, light, call, uniforms } = one;
      const { up, off, over, spot, size, swing } = target;
      const broken = off !== null;
      const time = Math.max(0, ((up + progress - 1) * STEP_MS) / 1000); // seconds since it rose, or since it was hit
      if (over && !broken) one.gone = (one.gone ?? 0) + elapsed / 1000;
      else one.gone = 0;
      const down = broken ? Math.max(0, time - LASTS / 1000 + 0.4) / 0.3 : one.gone / 0.25;
      whole.visible = up >= 0 && down < 1;
      if (!whole.visible) return;

      // The post springs out of the ground, then the plate swings up to face the shooter.
      const rise = broken ? 1 : Math.min(1, (time * 1000) / (RISE * STEP_MS));
      const tall = back(Math.min(1, rise * 1.4)) * (1 - down ** 2);
      const high = target.y - target.floor - HINGE * size;
      pole.scale.y = Math.max(0.01, high * tall);
      arm.position.y = high * tall;
      sleeve.scale.y = Math.max(0.01, Math.min(0.55, tall) * high);
      collar.position.y = Math.max(0.12, arm.position.y - 0.3);
      fork.scale.setScalar(size / 0.5);
      fork.position.y = 0;
      body.position.y = light.position.y = HINGE * size;
      const flip = calm ? 0 : (1 - back(Math.max(0, (rise - 0.25) / 0.75))) * -1.5;
      const rings = !broken && rise === 1 && !calm ? 0.09 * Math.exp(-(time - 0.15) * 9) * Math.sin((time - 0.15) * 42) : 0; // it is still shaking
      const kick = broken ? -0.5 * Math.exp(-time * 7) * Math.cos(time * 24) * (calm ? 0 : 1) : 0;
      arm.rotation.x = flip + rings + kick - 1.4 * Math.min(1, down * 1.5);
      // The jack goes from the collar to the back of the fork.
      top.set(0, 0.13, -0.05).multiplyScalar(size / 0.5).applyAxisAngle(ACROSS, arm.rotation.x).add(arm.position);
      jack.position.set(0, collar.position.y, -0.09);
      top.sub(jack.position);
      jack.scale.y = top.length();
      jack.quaternion.setFromUnitVectors(UP, top.normalize());

      if (!broken && swing) { // up starts again after a hit: it stays where it was
        const [x, z] = game.place(target, progress - 1);
        one.slid = Math.cos(whole.rotation.y) * (x - target.x) - Math.sin(whole.rotation.y) * (z - target.z);
      }
      stand.position.x = one.slid;
      const wrong = broken && !target.red;
      const age = wrong ? time - HOLDS : time; // a green one first says no
      body.geometry = broken && age > 0 ? shards : intact;
      uniforms.wrong.value = wrong ? Math.min(1, time / 0.09) : 0;
      arm.rotation.y = wrong && !calm ? 0.55 * Math.sin(time * 26) * Math.exp(-time * 4) : 0;

      uniforms.age.value = broken && age > 0 ? age : -1;
      light.visible = broken && target.red && time < 0.6;
      lamp.visible = !broken && !over;
      call.visible = !broken && !over && !calm && time < 0.6;
      call.material.uniforms.age.value = time;
      let power = 1.5 + (calm ? 1.6 : 2.2) * Math.exp(-time * 6); // it lights up as it rises
      if (over) power = 0.12;
      if (broken) {
        const [x, y] = spot;
        const short = Math.min(1, 0.72 / Math.max(0.001, off));
        const bull = off <= BULL;
        uniforms.heart.value.set(x * short, y * short);
        uniforms.ground.value = (target.y - target.floor) / size;
        // The light of a red one flares up and dies with its pieces. The cross of a green one turns into a red one that says no, then goes out: that was a mistake.
        power = target.red ? 1.5 + (calm ? 0 : bull ? 7 : 3.5) * Math.exp(-time / 0.07) - 1.1 * Math.min(1, time / 1.2) : age < 0 ? 1.9 : 0.1 + 1.8 * Math.exp(-age / 0.12);
        if (!target.red) uniforms.value.value.copy(red);
        light.position.x = x * size;
        light.position.y = HINGE * size + y * size;
        light.material.uniforms.age.value = time;
        light.material.uniforms.bull.value = bull ? 1 : 0;
        light.material.uniforms.value.value.copy(bull ? pale : red);
      }
      uniforms.power.value = power;
    });
  }

  return { set, draw };
}
