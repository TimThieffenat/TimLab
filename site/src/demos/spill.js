// The light that spills from what is brighter than white: lamps, flames, rounds, neon. The picture is made smaller again and
// again, then larger again on the way back, and what each size adds makes a halo twice as wide. Small bright dots do not make
// it blink, and a red or a violet lamp spills as much as a white one.
import { AdditiveBlending, HalfFloatType, NoBlending, ShaderMaterial, Vector2, WebGLRenderTarget } from 'three';
import { FullScreenQuad, Pass } from 'three/examples/jsm/postprocessing/Pass.js';

const SHARES = [0.7, 0.8, 0.95, 1.1, 1.3, 1.5]; // of the light, from the closest halo to the widest

const vertexShader = 'varying vec2 spot; void main() { spot = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const sheet = (fragmentShader, more = {}) => new ShaderMaterial({
  uniforms: { from: { value: null }, dot1: { value: new Vector2() }, share: { value: 1 } }, vertexShader, blending: NoBlending, depthTest: false, depthWrite: false,
  fragmentShader: `uniform sampler2D from; uniform vec2 dot1; uniform float share; varying vec2 spot;\n${fragmentShader}`, ...more,
});

// 13 readings, in five overlapping squares: nothing falls between two dots, so nothing trembles when it moves.
const SQUARES = `
  vec4 a = at(-2, 2), b = at(0, 2), c = at(2, 2), d = at(-2, 0), e = at(0, 0), f = at(2, 0), g = at(-2, -2), h = at(0, -2), i = at(2, -2);
  vec4 middle = 0.25 * (at(-1, 1) + at(1, 1) + at(-1, -1) + at(1, -1));
  vec4 corners[4] = vec4[4](0.25 * (a + b + d + e), 0.25 * (b + c + e + f), 0.25 * (d + e + g + h), 0.25 * (e + f + h + i));`;

export class SpillPass extends Pass {
  constructor(strength) {
    super();
    this.needsSwap = false;
    this.strength = strength;
    this.targets = SHARES.map(() => new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false }));
    this.ways = SHARES.map(() => new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false }));
    // What shines, and a dot much brighter than its neighbors counts for less: alone, it would blink.
    this.pick = sheet(`
      vec4 at(int x, int y) {
        vec4 seen = texture2D(from, spot + vec2(x, y) * dot1);
        float bright = mix(dot(seen.rgb, vec3(0.2126, 0.7152, 0.0722)), max(seen.r, max(seen.g, seen.b)), 0.75);
        return max(seen, 0.0) * smoothstep(1.0, 1.4, bright);
      }
      float calm(vec4 light) { return 1.0 / (1.0 + 0.1 * max(light.r, max(light.g, light.b))); }
      void main() {${SQUARES}
        float all = 0.5 * calm(middle);
        vec4 sum = middle * all;
        for (int n = 0; n < 4; n++) {
          float counts = 0.125 * calm(corners[n]);
          sum += corners[n] * counts;
          all += counts;
        }
        gl_FragColor = sum / all;
      }`);
    this.shrink = sheet(`
      vec4 at(int x, int y) { return texture2D(from, spot + vec2(x, y) * dot1); }
      void main() {${SQUARES}
        gl_FragColor = 0.5 * middle + 0.125 * (corners[0] + corners[1] + corners[2] + corners[3]);
      }`);
    this.grow = sheet(`
      uniform sampler2D own;
      uniform float ownShare;
      vec4 at(float x, float y) { return texture2D(from, spot + vec2(x, y) * dot1); }
      void main() {
        vec4 wide = 0.25 * at(0.0, 0.0) + 0.125 * (at(1.0, 0.0) + at(-1.0, 0.0) + at(0.0, 1.0) + at(0.0, -1.0)) + 0.0625 * (at(1.0, 1.0) + at(-1.0, 1.0) + at(1.0, -1.0) + at(-1.0, -1.0));
        gl_FragColor = share * wide + ownShare * texture2D(own, spot);
      }`);
    Object.assign(this.grow.uniforms, { own: { value: null }, ownShare: { value: 1 } });
    this.add = sheet('void main() { gl_FragColor = share * texture2D(from, spot); }', { blending: AdditiveBlending, premultipliedAlpha: true, transparent: true });
    this.materials = [this.pick, this.shrink, this.grow, this.add];
    this.quad = new FullScreenQuad();
  }
  setSize(width, height) {
    [...this.targets, ...this.ways].forEach((target, n) => {
      const smaller = 2 ** ((n % SHARES.length) + 1);
      target.setSize(Math.max(1, Math.round(width / smaller)), Math.max(1, Math.round(height / smaller)));
    });
  }
  draw(renderer, material, from, to, share = 1) {
    const { uniforms } = (this.quad.material = material);
    uniforms.from.value = from.texture;
    uniforms.dot1.value.set(1 / from.width, 1 / from.height);
    uniforms.share.value = share;
    renderer.setRenderTarget(to);
    this.quad.render(renderer);
  }
  render(renderer, _, picture) {
    const { autoClear } = renderer;
    renderer.autoClear = false;
    const { targets, ways } = this;
    const last = SHARES.length - 1;
    targets.forEach((target, n) => this.draw(renderer, n ? this.shrink : this.pick, n ? targets[n - 1] : picture, target));
    for (let n = last - 1; n >= 0; n--) {
      this.grow.uniforms.own.value = targets[n].texture;
      this.grow.uniforms.ownShare.value = SHARES[n];
      this.draw(renderer, this.grow, n === last - 1 ? targets[last] : ways[n + 1], ways[n], n === last - 1 ? SHARES[last] : 1);
    }
    this.draw(renderer, this.add, ways[0], picture, this.strength);
    renderer.autoClear = autoClear;
  }
  dispose() {
    for (const part of [...this.targets, ...this.ways, ...this.materials, this.quad]) part.dispose();
  }
}
