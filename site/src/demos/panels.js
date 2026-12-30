// Boxes given by two opposite corners, and materials whose shader draws panels, seams, screws and lamps on their sides.
import { BoxGeometry, BufferAttribute } from 'three';

export const span = (x0, y0, z0, x1, y1, z1) => new BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);

// A box or a sheet whose shader knows how far each point is from the edges, in meters, and which block it belongs to.
export function plate(shape, wide, high, deep, order = 0) {
  const [normal, uv] = [shape.getAttribute('normal'), shape.getAttribute('uv')];
  const facts = new Float32Array(normal.count * 3);
  for (let n = 0; n < normal.count; n++) {
    const [x, y] = [Math.abs(normal.getX(n)) > 0.5 ? deep : wide, Math.abs(normal.getY(n)) > 0.5 ? deep : high];
    uv.setXY(n, uv.getX(n) * x, uv.getY(n) * y);
    facts.set([x, y, order], n * 3);
  }
  return shape.setAttribute('facts', new BufferAttribute(facts, 3));
}
export const plateBox = (block, order) => plate(span(...block), block[3] - block[0], block[4] - block[1], block[5] - block[2], order);

// Metal made of panels: seams, screws, a frame around each side. `lines` is GLSL that changes tint (a factor), gleam (added
// to the roughness) and lit (light of its own). It knows spot and span (place on the side and size of it, in meters), rim
// (distance to its closest edge), top (1 on what faces up), order, and three helpers.
export function panels(material, lines, uniforms = {}) {
  const { onBeforeCompile } = material;
  material.onBeforeCompile = (shader) => {
    onBeforeCompile(shader);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = `attribute vec3 facts;\nvarying vec3 fact;\nvarying vec2 spot;\nvarying float top;\n${shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nfact = facts;\nspot = uv;\ntop = step(0.5, normal.y);')}`;
    shader.fragmentShader = `varying vec3 fact;\nvarying vec2 spot;\nvarying float top;
      ${Object.keys(uniforms).map((name) => `uniform float ${name};`).join('\n')}
      float dice(vec2 cell) { return fract(sin(dot(cell, vec2(127.1, 311.7))) * 43758.5453); }
      // 1 on a line that many meters wide, where away is 0. Too thin to be seen, it fades rather than flickers.
      float line(float away, float wide) {
        float dot1 = max(fwidth(away), 1e-5);
        return (1.0 - smoothstep(wide * 0.5, wide * 0.5 + dot1, abs(away))) * min(1.0, wide / dot1);
      }
      // Cuts a side in equal panels of about that size. x: distance to the closest seam, yz: which panel.
      vec3 cut(vec2 at, vec2 all, vec2 size) {
        vec2 count = max(vec2(1.0), floor(all / size + 0.5));
        vec2 cell = all / count;
        vec2 inside = mod(at, cell);
        vec2 gap = min(inside, cell - inside);
        return vec3(min(gap.x, gap.y), floor(at / cell));
      }
      ${shader.fragmentShader
        .replace('#include <color_fragment>', `#include <color_fragment>
          vec2 span = fact.xy;
          float order = floor(fact.z + 0.5);
          vec2 ends = min(spot, span - spot);
          float rim = min(ends.x, ends.y);
          float tint = 1.0;
          float gleam = 0.0;
          float lit = 0.0;
          ${lines}
          diffuseColor.rgb *= tint;`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + gleam, 0.12, 1.0);')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance = totalEmissiveRadiance * max(0.0, 1.0 + lit) + (emissive == vec3(0.0) ? diffuseColor.rgb * lit : vec3(0.0));')}`;
  };
  material.customProgramCacheKey = () => `panels ${lines} ${onBeforeCompile}`;
  return material;
}

// The floor of a platform: tiles inside a striped border, and a thin lamp in each panel of its sides.
export const SLAB = `
  if (top > 0.5) {
    vec2 at = spot - 0.2;
    vec3 part = cut(at, span - 0.4, vec2(1.3));
    float inner = step(0.2, rim) * step(0.9, min(span.x, span.y));
    tint = 1.0 + inner * (0.14 * dice(part.yz + order) - 0.4 + 0.12 * (spot.x + spot.y) / (span.x + span.y) + 0.03 * dice(vec2(floor(spot.y * 90.0), order)));
    gleam = -inner * 0.16 * dice(part.zy + order + 3.0);
    tint *= 1.0 - 0.6 * line(rim - 0.2, 0.022) * step(0.9, min(span.x, span.y)) - 0.45 * inner * line(part.x, 0.014);
    tint *= 1.0 + 0.25 * line(rim - 0.222, 0.012) * inner;
    float large = step(0.9, min(span.x, span.y));
    tint *= 1.0 - 0.55 * (1.0 - smoothstep(0.022, 0.03, distance(ends, vec2(0.11)))) * large; // screws
    vec2 middle = abs(spot - span * 0.5);
    float along = ends.x < ends.y ? middle.y : middle.x; // stripes in the middle of each border
    float slant = fract((spot.x + spot.y) / 0.16);
    tint *= 1.0 - 0.55 * large * (1.0 - inner) * step(along, 0.4) * step(0.075, rim) * step(rim, 0.165) * step(0.5, slant);
    vec2 size = (span - 0.4) / max(vec2(1.0), floor((span - 0.4) / 1.3 + 0.5));
    vec2 inside = mod(at, size);
    float bolt = 1.0 - smoothstep(0.012, 0.02, distance(min(inside, size - inside), vec2(0.06)));
    tint *= 1.0 - 0.4 * inner * bolt;
  } else {
    vec3 part = cut(spot, vec2(span.x, span.y), vec2(1.3, 9.0));
    float edge = min(part.x, ends.y);
    float inner = smoothstep(0.1, 0.112, edge) * step(0.35, span.y);
    tint = 0.62 - inner * (0.2 - 0.05 * dice(part.yz + order));
    tint *= 1.0 - 0.5 * line(edge - 0.1, 0.02) * step(0.35, span.y) - 0.6 * line(part.x, 0.012);
    tint *= mix(0.72, 1.12, smoothstep(0.0, 1.0, spot.y / span.y));
    gleam = 0.08 - 0.2 * inner;
    vec2 cell = vec2(span.x / max(1.0, floor(span.x / 1.3 + 0.5)), 0.0);
    float aside = abs(mod(spot.x, cell.x) - cell.x * 0.5);
    float slit = step(aside, cell.x * 0.22) * step(abs(spot.y - span.y + 0.2), 0.016) * step(0.35, span.y);
    lit = 7.0 * slit + 1.1 * step(0.35, span.y) * (1.0 - smoothstep(0.1, 1.0, aside / (cell.x * 0.34))) * exp(-abs(spot.y - span.y + 0.2) / 0.09); // a thin lamp in each panel
  }`;
