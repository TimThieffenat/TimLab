// What the beacons of the LYNKX scene do to the land around them: circles and steps drawn on the ground and over the trees,
// light under the branches, trees that make way. The shadows of slow clouds pass over all of it.
import { MeshDepthMaterial, RGBADepthPacking, Vector4 } from 'three';
import { color, driftTexture } from '../../demos/scene.js';

const zero = () => new Vector4();
const many = (count) => Array.from({ length: count }, zero);
// Everything is in tiles, and off when its last number is 0.
export const signals = {
  circles: { value: many(3) }, // x, z, radius, strength: how far the hidden beacon is
  waves: { value: many(4) }, // same: what a beacon sends, and the two places where the hidden one can be
  steps: { value: many(3) }, // from x, z to x, z
  lamps: { value: many(2) }, // x, z, width, strength
  clearings: { value: many(2) }, // same: trees lean away from there
  hour: { value: 0 }, // seconds
  relief: { value: null }, // height of the ground, without its details
  extent: { value: zero() }, // of that picture: x, z, width, depth
};

// Trees lean away from the clearings, and a little with the wind. Goes where a shape is about to be placed.
const LEAN = `#include <begin_vertex>
  #if defined(USE_INSTANCING) && defined(LEANS)
  {
    mat3 pose = mat3(instanceMatrix);
    vec3 root = instanceMatrix[3].xyz, up = pose * transformed;
    vec3 moved = up;
    float size = 1.0;
    for (int n = 0; n < 2; n++) {
      vec4 spot = clearings[n];
      vec2 away = root.xz - spot.xy;
      float far = length(away);
      float open = spot.w * (1.0 - smoothstep(0.45 * spot.z, spot.z, far));
      if (open <= 0.0) continue;
      away /= max(far, 0.001);
      float angle = 1.25 * open;
      size -= 0.8 * open * (1.0 - smoothstep(0.35 * spot.z, 0.6 * spot.z, far)); // the closest ones are flat on the ground
      moved = vec3(up.x + away.x * (up.y * sin(angle) + 0.3 * open * spot.z), up.y * cos(angle), up.z + away.y * (up.y * sin(angle) + 0.3 * open * spot.z));
    }
    moved.xz += up.y * up.y * 0.09 * vec2(sin(hour * 1.1 + root.x * 1.7 + root.z), 0.5 * sin(hour * 0.9 + root.z * 2.1));
    moved = moved * size - up;
    transformed += vec3(dot(pose[0], moved) / dot(pose[0], pose[0]), dot(pose[1], moved) / dot(pose[1], pose[1]), dot(pose[2], moved) / dot(pose[2], pose[2]));
  }
  #endif`;

function lean(shader) {
  Object.assign(shader.uniforms, { clearings: signals.clearings, hour: signals.hour });
  shader.vertexShader = `uniform vec4 clearings[2];\nuniform float hour;\n${shader.vertexShader.replace('#include <begin_vertex>', LEAN)}`;
}

// The shadow of a tree leans with it.
export function leaningShadow() {
  const material = new MeshDepthMaterial({ depthPacking: RGBADepthPacking });
  material.defines = { LEANS: '' };
  material.onBeforeCompile = lean;
  return material;
}

export function signaled(material, { leans = false, needles = false, bare = false } = {}) {
  const { onBeforeCompile, customProgramCacheKey } = material;
  const key = customProgramCacheKey.call(material);
  if (leans) material.defines = { ...material.defines, LEANS: '', ...(needles && { NEEDLES: '' }) };
  // bare: for a material made by rocky()
  if (bare) material.defines = { ...material.defines, BARE: '' };
  material.onBeforeCompile = (shader, renderer) => {
    onBeforeCompile.call(material, shader, renderer);
    lean(shader);
    const { circles, waves, steps, lamps, relief, extent } = signals;
    Object.assign(shader.uniforms, { circles, waves, steps, lamps, relief, extent, drift: { value: driftTexture() }, alive: { value: color('--sun') }, chalk: { value: color('--mist') } });
    shader.vertexShader = `varying vec3 land;\nvarying vec3 leaf, bough;\n${shader.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      vec4 onLand = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        onLand = instanceMatrix * onLand;
        leaf = vec3(uv, float(gl_InstanceID));
        bough = position;
      #endif
      land = (modelMatrix * onLand).xyz;`)}`;
    shader.fragmentShader = `uniform vec4 circles[3], waves[4], steps[3], lamps[2];
    uniform vec3 alive, chalk;
    uniform float hour;
    uniform sampler2D drift, relief;
    uniform vec4 extent;
    varying vec3 land;
    varying vec3 leaf, bough;
    ${shader.fragmentShader.replace('#include <opaque_fragment>', `
      #ifdef LEANS
        #ifdef NEEDLES
          // Every floor of a pine ends in branches of different lengths.
          float branch = leaf.x * 13.0 + leaf.z * 0.37;
          float tip = abs(fract(branch) - 0.5) * 2.0;
          if (leaf.y < 0.42 * tip * (0.55 + 0.45 * sin(floor(branch) * 2.4 + leaf.z))) discard;
          outgoingLight *= 1.22 - 0.6 * tip * (1.0 - leaf.y);
        #else
          // Small heaps of leaves: how far is the middle of the closest one.
          vec3 at = bough * 19.0 + leaf.z * 0.37;
          vec3 cell = floor(at - 0.5);
          float gap = 1.0;
          for (int n = 0; n < 8; n++) {
            vec3 middle = cell + vec3(n & 1, (n >> 1) & 1, n >> 2);
            middle += fract(sin(vec3(dot(middle, vec3(12.9, 78.2, 37.7)), dot(middle, vec3(39.3, 11.1, 83.2)), dot(middle, vec3(73.2, 52.2, 9.2)))) * 437.5);
            gap = min(gap, distance(at, middle));
          }
          if (gap > 0.42 + 1.2 * abs(dot(normal, normalize(vViewPosition)))) discard; // a ragged edge
          outgoingLight *= 1.35 - 1.15 * gap;
        #endif
        outgoingLight *= 0.55 + 0.9 * texture2D(drift, land.xy * 0.9 + land.zz * vec2(0.7, 0.4)).r;
      #endif
      #ifdef BARE
        // Where nothing grows and no snow lies: beds of rock that follow the height, cracks across them, and gravel that has slid down.
        float rocky_ = (1.0 - smoothstep(0.02, 0.2, (diffuseColor.g - diffuseColor.r) / max(0.001, diffuseColor.g))) * (1.0 - smoothstep(0.3, 0.5, diffuseColor.g));
        float along = land.x * 0.8 + land.z * 0.6;
        float wavy = texture2D(drift, land.xz * 0.09).r;
        float beds = texture2D(drift, vec2(along * 0.05, land.y * 0.9 + 0.22 * wavy)).r;
        float thinBeds = texture2D(drift, vec2(along * 0.16 + 0.4, land.y * 3.1 + 0.8 * wavy)).r;
        float split = abs(texture2D(drift, vec2(along * 0.55, land.y * 0.3 - land.z * 0.12) + 0.2 * wavy).r - 0.5);
        float gravel = texture2D(drift, land.xz * 1.9).r;
        float steep = 1.0 - smoothstep(0.62, 0.88, inverseTransformDirection(normal, viewMatrix).y);
        float carve = mix(0.62 + 0.76 * gravel, (0.3 + 1.4 * beds) * (0.5 + thinBeds) * mix(0.62, 1.0, smoothstep(0.0, 0.05, split)), steep);
        // Broken stone, lit from the left like everything else. The picture of cracks comes from rocky().
        vec2 face = vec2(land.x, land.z - 0.9 * land.y);
        vec3 large = texture2D(cracks, face * 0.62).xyz, small = texture2D(cracks, face.yx * 1.9 + 0.3).xyz;
        carve *= max(0.25, 1.0 + 1.5 * (0.5 - large.x) + 0.7 * (0.5 - large.y) + 1.1 * (0.5 - small.y) + 0.5 * (0.5 - small.x)) * (0.72 + 0.4 * large.z + 0.3 * small.z);
        outgoingLight *= mix(1.0, carve, 0.85 * rocky_);
        float snowy = smoothstep(0.3, 0.5, diffuseColor.g);
        outgoingLight *= mix(vec3(1.0), vec3(0.78, 0.81, 0.86), snowy); // snow must not outshine the beacons
        // Grass: tall and short, with tufts.
        float tufts = texture2D(drift, land.xz * vec2(2.3, 1.5) + 0.3 * wavy).r;
        float tall = smoothstep(0.42, 0.6, texture2D(drift, land.xz * 0.13 + 0.4).r);
        outgoingLight *= mix(mix(0.86, 1.12, tall) * mix(1.0, 0.45 + 1.1 * tufts, 0.45 + 0.4 * tall), 1.0, max(rocky_, snowy));
      #endif
      // Slow clouds between the land and the sun.
      float cloud = smoothstep(0.44, 0.66, texture2D(drift, land.xz * 0.021 + hour * vec2(0.0035, 0.0012)).r);
      outgoingLight *= mix(1.2, 0.62, cloud);
      float thin = clamp(length(vViewPosition) * 0.0006, 0.008, 0.03);
      float seen = 1.0 - 0.9 * smoothstep(0.8, 1.9, land.y); // lost in the high mountains
      vec2 here = land.xz;
      #ifdef LEANS
        // Over the woods, a line lies on the tops of the trees: cut across the branches it would be in pieces.
        for (int n = 0; n < 2; n++) {
          float tops = texture2D(relief, (here - extent.xy) / extent.zw).r + 0.3;
          here = land.xz + (cameraPosition.xz - land.xz) * (tops - land.y) / (cameraPosition.y - land.y);
        }
      #endif
      // The circles are only sharp where they are new, and where they cross.
      float crossed = 0.0;
      for (int n = 1; n < 3; n++) crossed = max(crossed, waves[n].w * (1.0 - smoothstep(0.7, 2.6, length(here - waves[n].xy))));
      float white = 0.0, green = 0.0;
      for (int n = 0; n < 3; n++) {
        vec2 off = here - circles[n].xy;
        float edge = abs(length(off) - circles[n].z);
        white = max(white, circles[n].w * mix(0.5, 1.0, max(crossed, smoothstep(0.6, 1.0, circles[n].w))) * (1.0 - smoothstep(0.6 * thin, 1.5 * thin, edge)));
        // Footprints from one stop to the next.
        vec2 way = steps[n].zw - steps[n].xy;
        float reach = length(way);
        if (reach > 0.01) {
          way /= reach;
          vec2 at = here - steps[n].xy;
          float along = dot(at, way);
          vec2 dot1 = vec2(fract(along / 0.26) * 0.26 - 0.13, at.x * way.y - at.y * way.x);
          if (along > 0.0 && along < reach) white = max(white, 0.4 * (1.0 - smoothstep(0.02, 0.04, length(dot1))));
        }
      }
      for (int n = 0; n < 4; n++) {
        float inside = waves[n].z - length(here - waves[n].xy);
        float front = 1.0 - smoothstep(0.8 * thin, 2.0 * thin, abs(inside));
        float trail = n == 0 ? 0.1 * smoothstep(-0.02, 0.0, inside) * exp(-5.0 * max(0.0, inside)) : 0.0; // the wave fades behind it
        green = max(green, waves[n].w * max(front, trail));
      }
      outgoingLight = mix(outgoingLight, chalk * 0.75, 0.8 * white * seen) + mix(alive, chalk, 0.25) * 0.55 * green * seen;
      for (int n = 0; n < 2; n++) {
        float close = max(0.0, 1.0 - length(land.xz - lamps[n].xy) / max(0.01, lamps[n].z));
        outgoingLight += alive * lamps[n].w * close * close * (0.12 + diffuseColor.rgb);
      }
      #include <opaque_fragment>`)}`;
  };
  material.customProgramCacheKey = () => `signaled ${leans} ${needles} ${bare} ${key}`;
  return material;
}
