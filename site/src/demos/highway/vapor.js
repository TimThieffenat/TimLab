// The vapor of the thrusters: a cold gas under pressure, like the one announced for the Tesla Roadster. It leaves dense
// and white, spreads over the road, curls, takes the light and breaks up into wisps.
//   const vapor = createVapor(scene, sun);
//   vapor.blow(place, way, power, elapsed);    at every frame, for each open thruster: where it is, where it points, 0 to 1
//   vapor.update(elapsed, camera, wind);       wind: how fast the air goes past, toward the camera
//   vapor.clear();
import { DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, PlaneGeometry, ShaderMaterial, Vector3 } from 'three';
import { color, driftTexture } from '../scene.js';

const COUNT = 640;
const RATE = 115; // puffs per second from one thruster, at full power

export function createVapor(scene, sun) {
  const geometry = new InstancedBufferGeometry().copy(new PlaneGeometry(2, 2));
  const attribute = (name) => {
    const values = new InstancedBufferAttribute(new Float32Array(COUNT * 4), 4).setUsage(DynamicDrawUsage);
    geometry.setAttribute(name, values);
    return values;
  };
  const [place, way, look] = ['place', 'way', 'look'].map(attribute);
  geometry.instanceCount = 0;
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      drift: { value: driftTexture() },
      light: { value: new Vector3() },
      lit: { value: color('--mist').multiplyScalar(1.15) },
      dark: { value: color('--dusk').lerp(color('--steel'), 0.55).multiplyScalar(0.3) },
      tail: { value: new Vector3() },
    },
    vertexShader: `
      attribute vec4 place; // and its size
      attribute vec4 way; // its speed, and how much that stretches it
      attribute vec4 look; // age from 0 to 1, chance, how thick, roll
      varying vec2 spot;
      varying vec4 puff;
      varying vec3 at;
      varying vec2 along;
      varying float close;
      void main() {
        spot = position.xy;
        puff = look;
        vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        vec2 flow = vec2(dot(way.xyz, right), dot(way.xyz, up));
        along = flow / max(length(flow), 0.001);
        vec2 corner = position.xy + along * dot(position.xy, along) * min(way.w * length(flow), 2.5);
        at = place.xyz + (right * corner.x + up * corner.y) * place.w;
        vec4 seen = viewMatrix * vec4(at, 1.0);
        close = -seen.z;
        gl_Position = projectionMatrix * seen;
      }`,
    fragmentShader: `
      uniform sampler2D drift;
      uniform vec3 light; // where it comes from, seen from the camera
      uniform vec3 lit;
      uniform vec3 dark;
      uniform vec3 tail; // the red lamps of the car
      varying vec2 spot;
      varying vec4 puff;
      varying vec3 at;
      varying vec2 along;
      varying float close;
      mat2 roll;
      vec2 curl;
      // How thick the puff is here: a ball, eaten by a noise that curls with age.
      float thick(vec2 p) {
        float noise = texture2D(drift, roll * p + curl, 1.6).r - 0.5; // blurred, or it would look like cloth
        return sqrt(max(0.0, 1.0 - dot(p, p))) + noise * (1.7 + 1.3 * puff.x);
      }
      void main() {
        float edge = 1.0 - dot(spot, spot);
        if (edge <= 0.0) discard;
        roll = 0.1 * mat2(cos(puff.w), sin(puff.w), -sin(puff.w), cos(puff.w));
        curl = puff.y * vec2(7.3, 3.1);
        vec2 q = 0.7 * (roll * spot + curl);
        curl += 0.1 * (vec2(texture2D(drift, q + puff.x * 0.05).r, texture2D(drift, q + 0.37 - puff.x * 0.04).r) - 0.5);
        float here = thick(spot);
        float worn = 0.15 + 0.75 * puff.x;
        float dense = smoothstep(worn, worn + 0.6, here) * smoothstep(0.0, 0.35, edge);
        float alpha = dense * puff.z * smoothstep(0.0, 0.14, at.y) * smoothstep(0.9, 2.6, close);
        if (alpha < 0.003) discard;
        vec2 slope = vec2(thick(spot + vec2(0.07, 0.0)), thick(spot + vec2(0.0, 0.07))) - here;
        vec3 normal = normalize(vec3(-slope * 6.5, 1.0));
        float day = clamp(dot(normal, light) * 0.7 + 0.3, 0.0, 1.0);
        day = mix(day, 1.0, 0.25 * (1.0 - dense)); // light goes through where it is thin
        vec3 shade = mix(mix(dark, lit, day), lit, 0.5 * (1.0 - smoothstep(0.0, 0.16, puff.x))); // whitest where it comes out
        vec3 lamp = tail - at;
        shade += vec3(0.45, 0.05, 0.05) * dense / (1.0 + 60.0 * dot(lamp, lamp));
        gl_FragColor = vec4(shade, alpha);
      }`,
  });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  scene.add(mesh);

  let puffs = [];
  const debts = new Map(); // the share of a puff each thruster still owes
  const eye = new Vector3();

  function blow(from, to, power, elapsed) {
    if (!elapsed || power < 0.03) return;
    const time = Math.min(elapsed, 60) / 1000;
    let due = (debts.get(from) ?? Math.random()) + time * RATE * (0.35 + 0.65 * power);
    for (; due >= 1; due--) {
      if (puffs.length >= COUNT) puffs.shift();
      const speed = (3.5 + 5 * power) * (0.8 + 0.4 * Math.random());
      const wide = () => (Math.random() - 0.5) * 0.1 * speed;
      const ahead = Math.random() * time; // as if it had left between two frames
      const v = [to.x * speed + wide(), to.y * speed + wide(), to.z * speed + wide()];
      puffs.push({
        x: from.x + v[0] * ahead, y: from.y + v[1] * ahead, z: from.z + v[2] * ahead, v,
        age: 0, life: (0.55 + 0.75 * Math.random()) * (0.6 + 0.4 * power),
        size: 0.032 + 0.015 * power, grows: (0.4 + 0.35 * Math.random()) * (0.5 + 0.5 * power),
        chance: Math.random(), roll: Math.random() * 6.3, spin: (Math.random() - 0.5) * 2.5, power, far: 0,
      });
    }
    debts.set(from, due);
  }

  function update(elapsed, camera, wind, tail) {
    const time = elapsed / 1000;
    const slow = 1 - Math.exp(-time * 5);
    for (const puff of puffs) {
      const { v } = puff;
      puff.age += time / puff.life;
      const swirl = puff.chance * 40 + puff.age * 7;
      v[0] += (Math.sin(swirl) * 0.35 - v[0]) * slow;
      v[1] += (0.25 + Math.cos(swirl * 1.3) * 0.2 - v[1]) * slow;
      v[2] += (wind - v[2]) * slow;
      puff.x += v[0] * time;
      puff.y += v[1] * time;
      puff.z += v[2] * time;
      const floor = 0.3 * (puff.size + puff.grows * puff.age ** 0.75);
      if (puff.y < floor) { // the road turns the jet aside
        const turn = puff.chance * 6.283;
        const hit = Math.max(0, -v[1]) * 0.75;
        v[0] += Math.cos(turn) * hit;
        v[2] += Math.sin(turn) * hit;
        v[1] = hit * 0.12;
        puff.y = floor;
      }
    }
    // From the farthest to the closest, as they hide one another. Those that reach the camera would fill the picture.
    camera.getWorldDirection(eye);
    const here = camera.position.dot(eye);
    for (const puff of puffs) puff.far = puff.x * eye.x + puff.y * eye.y + puff.z * eye.z - here;
    puffs = puffs.filter(({ age, far }) => age < 1 && far > 0.9);
    [...puffs].sort((a, b) => b.far - a.far).forEach((puff, n) => {
      const { x, y, z, v, age, size, grows, chance, roll, spin, power } = puff;
      place.setXYZW(n, x, y, z, size + grows * age ** 0.75);
      way.setXYZW(n, v[0], v[1], v[2], 0.35 * Math.max(0, 1 - age * 4));
      look.setXYZW(n, age, chance, (0.16 + 0.34 * power) * Math.min(1, 12 * age + 0.4) * (1 - age) ** 1.8, roll + spin * age);
    });
    geometry.instanceCount = puffs.length;
    mesh.visible = puffs.length > 0;
    for (const values of [place, way, look]) values.needsUpdate = true;
    camera.updateMatrixWorld();
    material.uniforms.light.value.copy(sun.position).sub(sun.target.position).transformDirection(camera.matrixWorldInverse);
    material.uniforms.tail.value.copy(tail);
  }

  return { blow, update, clear: () => { puffs = []; } };
}
