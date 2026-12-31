// The ground of a landscape seen from the air, in meters: broken rock, meadows, and snow that lies where it can.
//   new Mesh(land, ground(color('--mist')))   the color of the snow
// The shape gives, for each point: `color`, that of the ground without snow; `cover`, how much snow it can hold (it starts above
// 0), then how open to the sky it is, then how bare the rock is; and `lit`, how much of the sun gets there.
import { driftTexture, paint } from './scene.js';
import { crackedTexture } from './rocks.js';

export function ground(snow) {
  const material = paint(0xffffff, { vertexColors: true, roughness: 0.95, envMapIntensity: 0.5 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { cracks: { value: crackedTexture() }, drift: { value: driftTexture() }, snow: { value: snow } });
    shader.vertexShader = `attribute vec3 cover;\nattribute float lit;\nvarying vec4 vCover;\nvarying vec3 landPlace, landWay;\n${shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCover = vec4(cover, lit);\nlandPlace = position;\nlandWay = normal;')}`;
    shader.fragmentShader = `uniform sampler2D cracks, drift;\nuniform vec3 snow;\nvarying vec4 vCover;\nvarying vec3 landPlace, landWay;\n${shader.fragmentShader
      .replace('#include <normal_fragment_maps>', `
      vec3 way = normalize(landWay);
      vec2 at = landPlace.xz;
      // The same cracks at four sizes, turned each time, or they would be seen to repeat.
      vec3 wide = texture2D(cracks, at / 1370.0).xyz;
      vec3 broad = texture2D(cracks, vec2(at.x + 0.6 * at.y, at.y - 0.6 * at.x) / 430.0).xyz;
      vec3 rough = texture2D(cracks, at.yx / 137.0 + 0.3).xyz;
      vec3 fine = texture2D(cracks, at / 31.0 + 0.1 * wide.z).xyz;
      // On cliffs, the ground seen from above would be stretched: they are painted from the side.
      float steep = smoothstep(0.78, 0.55, way.y);
      if (steep > 0.0) {
        vec2 side = abs(way.x) > abs(way.z) ? landPlace.zy : landPlace.xy;
        rough = mix(rough, texture2D(cracks, side / 137.0).xyz, steep);
        fine = mix(fine, texture2D(cracks, side / 31.0).xyz, steep);
      }
      float close = 1.0 - smoothstep(500.0, 2200.0, vViewPosition.z);
      float bare = vCover.z;
      float next = 1.0 - smoothstep(60.0, 350.0, vViewPosition.z); // stones and tufts, for those who fly too low
      vec2 low = steep > 0.5 ? (abs(way.x) > abs(way.z) ? landPlace.zy : landPlace.xy) : at;
      vec3 grit = mix(vec3(0.5, 0.5, 0.35), texture2D(cracks, low / 7.3 + 0.2 * fine.z).xyz, next);
      vec2 lean = (wide.xy - 0.5) * 0.5 + (broad.xy - 0.5) * 0.9 + (rough.yx - 0.5) * 1.0 + close * (fine.xy - 0.5) * 0.8 + (grit.xy - 0.5) * 1.1;
      float bump = 0.3 * wide.z + 0.3 * broad.z + 0.25 * rough.z + 0.15 * mix(0.35, fine.z, close);
      float beds = texture2D(cracks, vec2((at.x + at.y) / 900.0, landPlace.y / 170.0 + 0.3 * broad.z)).z; // layers of rock, one on another
      float meadow = smoothstep(0.3, 0.7, 0.3 * texture2D(drift, at / 510.0).r + 0.4 * texture2D(drift, at.yx / 83.0).r + 0.3 * mix(0.5, texture2D(drift, at / 13.0).r, close));
      float hold = min(vCover.x + 1.1 * (0.33 - bump), 4.0 * (way.y - 0.5) + 0.9 * (0.4 - bump));
      hold += 0.5 * (texture2D(drift, at / 71.0).r - 0.5) + 0.35 * close * (texture2D(drift, at.yx / 17.0).r - 0.5); // patches at its edge
      float edge = max(0.04, fwidth(hold));
      float laid = smoothstep(-edge, edge, hold);
      vec3 bumped_ = normalize(way - vec3(lean.x, 0.0, lean.y) * mix(mix(0.35, 1.5, bare), 0.35, laid));
      normal = normalize((viewMatrix * vec4(bumped_, 0.0)).xyz);
      diffuseColor.rgb *= (0.45 + 1.1 * meadow) * mix(0.75 + 0.75 * bump, (0.35 + 1.1 * bump) * (0.55 + 1.1 * beds), bare) * (0.55 + 1.3 * grit.z);
      diffuseColor.rgb = mix(diffuseColor.rgb, snow * (0.85 + 0.35 * bump), laid) * vCover.y;`)
      .replace('#include <lights_fragment_begin>', `#include <lights_fragment_begin>
      reflectedLight.directDiffuse *= vCover.w; // mountains stand before the low sun
      reflectedLight.directSpecular *= vCover.w;`)}`;
  };
  return material;
}
