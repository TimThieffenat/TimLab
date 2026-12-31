// Calm water under the evening sky: it shows what stands around it upside down, the light of the sun breaks on its ripples.
//   scene.add(createWater(stage, 20000));   that many units wide; the stage needs `air`. It may be moved to another height
//   createWater(stage, 90, { near: -14, far: -30, repeat: 40 })   a lake between two z, whose shores come back every `repeat`
import { DepthTexture, HalfFloatType, Matrix4, Mesh, PerspectiveCamera, Plane, PlaneGeometry, ShaderMaterial, Vector3, Vector4, WebGLRenderTarget } from 'three';
import { calm } from '../calm.js';
import { AIR } from './air.js';
import { color, driftTexture } from './scene.js';

export function createWater({ air, camera, front }, wide, lake) {
  const target = new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthTexture: new DepthTexture(1, 1) });
  const twin = new PerspectiveCamera(); // the same eye, under the water
  const uniforms = {
    ...air.uniforms, grain: { value: Math.min(air.meters, 25) }, lake: { value: lake ? new Vector3(lake.near, lake.far, lake.repeat) : new Vector3() }, mirror: { value: target.texture }, depths: { value: target.depthTexture }, drift: { value: driftTexture() },
    lens: { value: new Matrix4() }, unlens: { value: twin.projectionMatrixInverse }, now: { value: 0 },
    deep: { value: color('--green').multiplyScalar(0.07).add(color('--night').multiplyScalar(0.25)).add(color('--dusk').multiplyScalar(0.12)) },
  };
  const water = new Mesh(new PlaneGeometry(wide, wide).rotateX(-Math.PI / 2), new ShaderMaterial({
    uniforms,
    vertexShader: `varying vec3 place;
      varying vec2 spot;
      void main() { spot = position.xz; vec4 at = modelMatrix * vec4(position, 1.0); place = at.xyz; gl_Position = projectionMatrix * viewMatrix * at; }`,
    fragmentShader: `uniform sampler2D mirror, depths, drift;
      uniform mat4 lens, unlens;
      uniform float now, grain;
      uniform vec3 deep, lake;
      varying vec3 place;
      varying vec2 spot;
      ${AIR}
      vec2 ripple(vec2 at, float step_) { // which way the surface leans
        float here = texture2D(drift, at).r;
        return vec2(texture2D(drift, at + vec2(step_, 0.0)).r - here, texture2D(drift, at + vec2(0.0, step_)).r - here);
      }
      void main() {
        if (lake.z > 0.0) {
          vec2 shore = vec2(spot.x / lake.z, 0.0);
          vec2 bank = vec2(texture2D(drift, shore + 0.3).r, texture2D(drift, shore * 2.0 + 0.7).r) - 0.5;
          if (spot.y > lake.x + 9.0 * bank.x + 2.5 * bank.y || spot.y < lake.y + 7.0 * bank.y) discard;
        }
        vec3 way = place - cameraPosition;
        float far = length(way);
        way /= far;
        vec3 spread = place * grain; // in meters, or close to it
        far *= grain;
        float wind = smoothstep(0.35, 0.65, texture2D(drift, spread.xz / 2600.0 + now * 0.002).r); // calm in places
        vec2 lean = 0.9 * ripple(spread.xz / 90.0 + now * vec2(0.011, 0.004), 0.006) + 1.1 * ripple(spread.zx / 31.0 + now * vec2(-0.007, 0.016), 0.008);
        lean *= 0.25 + 0.55 * wind;
        float near = exp(-far / 700.0); // far away, the ripples are smaller than a dot
        vec3 up = normalize(vec3(-lean.x, 1.0, -lean.y) * vec3(near, 1.0, near));
        float facing = max(0.03, dot(-way, up));
        float shine = 0.1 + 0.9 * pow(1.0 - facing, 3.5); // more than real water (0.02 and 5): from a plane, the mountains must show in the lakes

        vec3 back = reflect(way, up);
        back.y = abs(back.y);
        vec4 at = lens * vec4(place, 1.0);
        at.y += 0.004 * at.w;
        vec2 spot = at.xy / at.w + up.xz * vec2(0.35, 0.8);
        // Taller than it is wide, as on any lake. Only from one side: past the shore, the mirror is empty.
        vec3 seen = vec3(0.0);
        float blur = 0.002 + 0.008 * wind;
        for (int n = 0; n < 5; n++) seen += texture2D(mirror, spot + vec2(0.0, 0.5 * float(n) * blur)).rgb / 5.0;
        float depth = texture2D(depths, spot).r;
        if (depth < 1.0) {
          vec4 point = unlens * vec4(vec3(spot, depth) * 2.0 - 1.0, 1.0);
          seen = hazed(seen, place * meters, back, max(0.0, length(point.xyz / point.w) * meters - far * meters / grain));
        }
        if (lake.z > 0.0) seen = seen * 1.9 + 0.05 * skyLight(normalize(vec3(way.x, 0.25, way.z))); // seen from so low, a lake would only show its dark shore
        // From high above, the gusts are drawn on the lake.
        float gust = texture2D(drift, vec2(spread.x + 0.5 * spread.z, spread.z - 0.5 * spread.x) * vec2(0.0011, 0.0034) + now * vec2(0.004, 0.0)).r;
        float swell = 0.5 + 6.0 * exp(-far / 2500.0) * (texture2D(drift, spread.zx / 260.0 + now * 0.006).r - 0.5) * wind + 3.0 * (gust - 0.5);
        shine += 0.05 * max(0.0, swell);
        vec3 light = mix(deep * (0.4 + skyLight(vec3(0.0, 1.0, 0.0)) * 2.0), seen, shine);
        // The road of light under the sun, unless a mountain hides it.
        float clear = 0.0;
        for (int n = 0; n < 4; n++) clear += step(1.0, texture2D(depths, at.xy / at.w + vec2(0.0, 0.012 * float(n))).r) / 4.0;
        vec3 half_ = normalize(sunWay - way);
        float rough = mix(0.06, 0.13, 1.0 - near) * (0.7 + 0.6 * wind);
        float cosine = dot(half_, up);
        float slope = (1.0 - cosine * cosine) / (cosine * cosine) / (rough * rough);
        vec3 road = clear * gold * exp(-slope) * (0.02 + 0.98 * pow(1.0 - max(0.0, dot(half_, -way)), 5.0)) * 5.0 / (0.25 + facing);
        light += road / (1.0 + max(road.r, max(road.g, road.b)) / 3.0);
        gl_FragColor = vec4(light, 1.0);
      }`,
  }));
  const [area, clip, corner] = [new Vector4(), new Vector4(), new Vector4()];
  const [plane, up, level] = [new Plane(), new Vector3(0, 1, 0), new Vector3()];
  const [flip, mirror] = [new Matrix4().makeScale(1, -1, 1), new Matrix4()];
  const half = new Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
  water.onBeforeRender = (renderer, scene, seer) => {
    if (seer !== camera) return; // the reflection itself, or the shadows
    if (!calm) uniforms.now.value = performance.now() / 1000;
    const picture = renderer.getRenderTarget();
    renderer.getCurrentViewport(area);
    const [across, high] = [Math.max(1, area.z >> 1), Math.max(1, area.w >> 1)];
    if (target.width !== across || target.height !== high) {
      target.depthTexture.dispose(); // does not follow by itself
      Object.assign(target.depthTexture.image, { width: across, height: high });
      target.setSize(across, high);
    }
    // The eye goes under the water. Upside down, the triangles would turn their backs: the picture is flipped instead.
    const height = water.matrixWorld.elements[13];
    level.y = height - 0.5 / air.meters;
    mirror.makeScale(1, -1, 1).setPosition(0, 2 * height, 0);
    twin.matrixAutoUpdate = twin.matrixWorldAutoUpdate = false;
    twin.matrixWorld.copy(camera.matrixWorld).premultiply(mirror).multiply(flip);
    twin.matrixWorldInverse.copy(twin.matrixWorld).invert();
    twin.projectionMatrix.copy(camera.projectionMatrix);
    // Nothing that is under the water: the near side of the picture becomes the water itself.
    plane.setFromNormalAndCoplanarPoint(up, level).applyMatrix4(twin.matrixWorldInverse);
    clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const { elements } = twin.projectionMatrix;
    corner.set((Math.sign(clip.x) + elements[8]) / elements[0], (Math.sign(clip.y) + elements[9]) / elements[5], -1, (1 + elements[10]) / elements[14]);
    clip.multiplyScalar(2 / clip.dot(corner));
    [elements[2], elements[6], elements[10], elements[14]] = [clip.x, clip.y, clip.z + 1, clip.w];
    twin.projectionMatrixInverse.copy(twin.projectionMatrix).invert();
    uniforms.lens.value.copy(half).multiply(twin.projectionMatrix).multiply(twin.matrixWorldInverse);

    const { autoClear, shadowMap: { autoUpdate } } = renderer;
    renderer.shadowMap.autoUpdate = false;
    water.visible = false;
    renderer.setRenderTarget(target);
    renderer.clear();
    air.cover.value = 1; // the real clouds are not in this picture
    renderer.render(scene, twin);
    air.cover.value = air.flat;
    renderer.autoClear = false;
    renderer.render(front, twin);
    renderer.autoClear = autoClear;
    water.visible = true;
    renderer.shadowMap.autoUpdate = autoUpdate;
    renderer.setRenderTarget(picture);
  };
  water.material.addEventListener('dispose', () => target.dispose());
  return water;
}
