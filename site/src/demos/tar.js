// Tar, for roads and running tracks: small stones in black glue, polished where wheels go, and cracks closed with fresh tar.
//   new Mesh(road, tar(paint(gray), { stones: 0.8, patches: 16 }))   the ground is flat, along x and z
// stones and patches: after how many units each pattern comes back. Both have to divide the length of a scenery that repeats.
// joints: how many closed cracks, 0 to 1. bump: how much the stones stand out. wheels: GLSL, 1 where they pass, from tarPlace.
import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping } from 'three';
import { driftTexture, TILTED } from './scene.js';

let picture;
// Red, green: how steep the stones are along x and z. Blue: how high. Alpha: how light each stone is.
function stoneTexture() {
  if (picture) return picture;
  const SIDE = 512;
  const [high, shade] = [new Float32Array(SIDE ** 2), new Float32Array(SIDE ** 2).fill(0.5)];
  for (let n = 0; n < 9000; n++) {
    const [x, z, wide, tall, tone] = [Math.random() * SIDE, Math.random() * SIDE, 2.5 + 4 * Math.random() ** 2, 0.5 + 0.5 * Math.random(), Math.random()];
    const [long, turn] = [1 + 0.5 * Math.random(), Math.random() * Math.PI];
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    for (let b = Math.floor(z - wide); b <= z + wide; b++) for (let a = Math.floor(x - wide); a <= x + wide; a++) {
      const [u, v] = [((a - x) * c + (b - z) * s) / wide, (((b - z) * c - (a - x) * s) / wide) * long];
      const top = tall * (1 - (u * u + v * v) ** 2); // flat on top: cars roll on it
      const spot = (b & (SIDE - 1)) * SIDE + (a & (SIDE - 1));
      if (top > high[spot]) [high[spot], shade[spot]] = [top, tone];
    }
  }
  const data = new Uint8Array(4 * SIDE ** 2);
  for (let z = 0; z < SIDE; z++) for (let x = 0; x < SIDE; x++) {
    const n = z * SIDE + x;
    const slope = (after, before) => 127.5 + (127.5 * (high[after] - high[before])) / 2;
    data[4 * n] = slope(z * SIDE + ((x + 1) & (SIDE - 1)), z * SIDE + ((x - 1) & (SIDE - 1)));
    data[4 * n + 1] = slope(((z + 1) & (SIDE - 1)) * SIDE + x, ((z - 1) & (SIDE - 1)) * SIDE + x);
    data[4 * n + 2] = 255 * high[n];
    data[4 * n + 3] = 255 * shade[n];
  }
  picture = new DataTexture(data, SIDE, SIDE);
  return Object.assign(picture, { wrapS: RepeatWrapping, wrapT: RepeatWrapping, magFilter: LinearFilter, minFilter: LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 8, needsUpdate: true });
}

export function tar(material, { stones = 0.8, patches = 16, joints = 1, bump = 1, wheels = '0.0' } = {}) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { stones: { value: stoneTexture() }, drift: { value: driftTexture() } });
    shader.vertexShader = `varying vec3 tarPlace;\n${shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ntarPlace = position;')}`;
    shader.fragmentShader = `uniform sampler2D stones, drift;\nvarying vec3 tarPlace;\n${shader.fragmentShader
      .replace('void main() {', `${TILTED}\nvoid main() {`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec2 tarSpot = tarPlace.xz / ${patches.toFixed(3)};
        vec4 stone = texture2D(stones, tarPlace.xz / ${stones.toFixed(3)});
        float broad = texture2D(drift, tarSpot).r, small = texture2D(drift, tarSpot.yx * 5.0).r;
        // A closed crack runs where two patterns are worth the same.
        float crack = abs(texture2D(drift, tarSpot + 0.37).r - 0.5 + 0.1 * (small - 0.5));
        float wide = fwidth(crack);
        float joint = ${joints.toFixed(2)} * (1.0 - smoothstep(0.002, 0.002 + max(0.002, 1.5 * wide), crack)) * min(1.0, 0.005 / max(wide, 1e-5)) * smoothstep(0.45, 0.55, broad);
        float worn_ = clamp(0.5 + 1.4 * (broad - 0.5) + 0.8 * (small - 0.5), 0.0, 1.0); // where the glue is gone, stones are bare
        diffuseColor.rgb *= (0.62 + 0.55 * worn_) * (0.55 + 0.5 * stone.b + (0.2 + 0.5 * worn_) * (stone.a - 0.5));
        float rolled = (${wheels}) * (0.6 + 0.8 * small);
        diffuseColor.rgb *= (1.0 - 0.6 * joint) * (1.0 - 0.3 * rolled);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        normal = tilted(normal, ${(2 * bump * stones).toFixed(3)} * (1.0 - joint) * vec3(stone.r - 0.5, 0.0, stone.g - 0.5), tarPlace / ${stones.toFixed(3)});`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor + 0.16 * (0.5 - stone.b) - 0.14 * worn_ - 0.3 * joint - 0.22 * rolled, 0.2, 1.0);`)}`;
  };
  material.customProgramCacheKey = () => `tar ${stones} ${patches} ${joints} ${bump} ${wheels}`;
  return material;
}
