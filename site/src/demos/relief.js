// Ravines and ridges for a land whose shape is too coarse to hold them: the graphics card draws them once, into a picture of which
// way each spot faces (a normal map), and the light does the rest.
//   const relief = carve(land, { wide: 700 });      wide: from one ravine to the next, in units of the scene
//   carve(range, { wide: 3, deep: 0.4, around: 60 })    not as deep, and the same ravines come back every 60 units along x
//   material: relief.texture                        red, green, blue: the way it faces; alpha: 0 in the ravines, 1 on the ridges
// The shape needs `uv`, from 0 to 1 over the land, each spot of the picture used once. It may still be empty: the picture is drawn
// just before the first image that shows the land.
import { Camera, DoubleSide, LinearMipmapLinearFilter, Mesh, Scene, ShaderMaterial, WebGLRenderTarget } from 'three';


const RAIN = `
  uniform float wide, around, deep;
  varying vec3 place, way;
  vec2 dice(vec2 at) {
    at = fract(at * vec2(0.1031, 0.1030));
    at += dot(at, at.yx + 33.33);
    return fract((at.xx + at.yy) * at.yx);
  }
  // Furrows that all run down the slope. Around each point they start from a few places at random, blended, so that they fork and
  // die out. Returns how high it is, from -1 to 1, then how that changes along x and z.
  vec3 furrows(vec2 at, vec2 across, float turn) {
    vec2 cell = floor(at);
    vec3 sum = vec3(0.0);
    float weight = 0.0;
    for (int j = -1; j <= 2; j++) for (int i = -1; i <= 2; i++) {
      vec2 from = at - cell - vec2(i, j) - 0.5 * dice(vec2(mod(cell.x + float(i), turn), cell.y + float(j)) + 700.0);
      float near = exp(-2.0 * dot(from, from));
      float phase = 6.2832 * dot(from, across);
      weight += near;
      sum += near * vec3(cos(phase), -6.2832 * sin(phase) * across);
    }
    return sum / weight;
  }
  void main() {
    vec3 up = normalize(way);
    vec2 climb = -up.xz / max(0.2, up.y); // how much it rises for each unit along x and z
    vec2 dots = fwidth(place.xz);
    float dot1 = max(dots.x, dots.y);
    float size = wide, high = 0.0;
    for (int n = 0; n < 6; n++) {
      float turn = around > 0.0 ? max(1.0, floor(around / size + 0.5)) : 1e4;
      if (around > 0.0) size = around / turn;
      float steep = length(climb);
      float seen = smoothstep(0.35, 0.12, dot1 / size) * smoothstep(0.04, 0.45, steep); // no rain runs on what is flat
      vec3 dug = furrows(place.xz / size, 1.15 * vec2(-climb.y, climb.x) / max(0.001, steep), turn);
      climb += 0.12 * deep * seen * dug.yz;
      high += deep * seen * dug.x * (n < 4 ? 0.34 : 0.15);
      size *= 0.47;
    }
    gl_FragColor = vec4(0.5 + 0.5 * normalize(vec3(-climb.x, 1.0, -climb.y)), clamp(0.5 + 0.5 * high, 0.0, 1.0));
  }`;

export function carve(land, { wide, around = 0, deep = 1, dots = [2048, 2048] }) {
  const target = new WebGLRenderTarget(...dots, { depthBuffer: false, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, anisotropy: 4 });
  const rain = new ShaderMaterial({
    side: DoubleSide, depthTest: false, uniforms: { wide: { value: wide }, around: { value: around }, deep: { value: deep } }, fragmentShader: RAIN,
    vertexShader: 'varying vec3 place, way; void main() { place = position; way = normal; gl_Position = vec4(uv * 2.0 - 1.0, 0.0, 1.0); }',
  });
  const sheet = new Mesh(land.geometry, rain);
  sheet.frustumCulled = false;
  const scene = new Scene().add(sheet);
  land.onBeforeRender = (renderer) => {
    land.onBeforeRender = () => {};
    const picture = renderer.getRenderTarget();
    renderer.setRenderTarget(target);
    renderer.render(scene, new Camera());
    renderer.setRenderTarget(picture);
    rain.dispose();
  };
  return target;
}
