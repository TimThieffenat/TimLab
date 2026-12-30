// What the floors, walls and crates of Bullseye are made of. Each one is GLSL for panels() of panels.js, on top of worn():
// The sizes in cut() are never round, or a side would hesitate between two counts of panels.
// spot is in meters from the corner of the side, y going up on walls, drift is the noise that every scene shares, and
// raised is how far the surface comes out there, in meters: carved() turns it into relief.
const NOISE = 'float raised = 0.0;\n  float cloudy = texture2D(drift, spot * 0.11 + 0.37 * order).r;';

// Slabs of concrete: joints, a stain here and there, darker where people run.
export const CONCRETE = `${NOISE}
  vec3 part = cut(spot, span, vec2(2.03));
  tint = 0.86 + 0.16 * dice(part.yz + order) + 0.5 * (cloudy - 0.5);
  tint *= 1.0 - 0.72 * line(part.x, 0.022);
  if (top > 0.5) {
    float damp = smoothstep(0.55, 0.66, texture2D(drift, spot * 0.047 + 0.21 * order + 0.5).r);
    tint *= 1.0 - 0.35 * damp;
    gleam = 0.1 - 0.3 * damp;
    tint *= 0.72 + 0.28 * smoothstep(0.0, 0.5, rim); // dirt gathers along the walls
  } else tint *= 0.72 + 0.28 * smoothstep(0.0, 1.0, spot.y) - 0.25 * smoothstep(0.52, 0.7, texture2D(drift, vec2(spot.x * 0.6, spot.y * 0.03 + order)).r);
  raised = 0.008 * smoothstep(0.0, 0.02, part.x) + 0.006 * cloudy;`;

// Boards side by side, each with its own shade and its own grain, held by beams. Upright on walls, across on floors.
export const BOARDS = `${NOISE}
  vec2 at = top > 0.5 ? (span.x > span.y ? spot : spot.yx) : spot;
  float tall = top > 0.5 ? min(span.x, span.y) : span.y;
  float board = floor(at.x / 0.19);
  float gap = abs(fract(at.x / 0.19 + 0.5) - 0.5) * 0.19;
  float grain = texture2D(drift, vec2(at.x * 2.6 + 0.37 * board, at.y * 0.09 + 0.61 * board)).r;
  float fine = texture2D(drift, vec2(at.x * 9.0 + 0.71 * board, at.y * 0.21)).r;
  tint = (0.62 + 0.55 * dice(vec2(board, order))) * (0.55 + 0.62 * grain + 0.34 * fine);
  diffuseColor.rgb *= mix(vec3(1.1, 1.0, 0.86), vec3(0.8, 0.94, 1.1), dice(vec2(order, board + 7.0))); // some are newer than others
  tint *= 1.0 - 0.85 * line(gap, 0.016);
  gleam = 0.12;
  if (top < 0.5 && tall > 0.8) {
    float beam = min(abs(at.y - 0.62), min(abs(at.y - tall * 0.5 - 0.3), abs(at.y - tall + 0.09)));
    float wood = 1.0 - smoothstep(0.085, 0.09, beam);
    float along = texture2D(drift, vec2(at.x * 0.09 + order, at.y * 3.1)).r;
    tint = mix(tint * (1.0 - 0.55 * exp(-max(0.0, beam - 0.09) / 0.035)), 0.62 + 0.75 * along, wood); // each beam shades what is behind it
    float nail = distance(vec2(gap - 0.095, mod(beam, 0.09)), vec2(0.0, 0.045));
    tint *= 1.0 - 0.6 * wood * (1.0 - smoothstep(0.007, 0.012, nail));
    tint *= 0.55 + 0.45 * smoothstep(0.0, 0.9, spot.y - 0.2 * cloudy); // damp at the foot
    float moss = smoothstep(0.35, 0.95, 1.0 - 0.5 * (spot.y - 0.6) + 0.8 * (texture2D(drift, spot * 0.4 + order).r - 0.6) + 0.5 * (cloudy - 0.5));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.045, 0.055, 0.04), 0.6 * moss * (1.0 - 0.5 * line(gap, 0.02)));
  }
  raised = 0.012 * smoothstep(0.0, 0.022, gap) + 0.006 * grain;
  if (top < 0.5 && tall > 0.8) raised = mix(raised, 0.05 + 0.006 * grain, 1.0 - smoothstep(0.068, 0.092, min(abs(at.y - 0.62), min(abs(at.y - tall * 0.5 - 0.3), abs(at.y - tall + 0.09)))));`;

// The same on walls, where some boards have come off between two beams: the forest shows through.
export const FENCE = `${BOARDS}
  if (top < 0.5 && tall > 1.6 && min(spot.x, span.x - spot.x) > 0.6) {
    float floor_ = at.y < 0.62 ? 0.0 : at.y < tall * 0.5 + 0.3 ? 1.0 : 2.0;
    float beam = min(abs(at.y - 0.62), min(abs(at.y - tall * 0.5 - 0.3), abs(at.y - tall + 0.09)));
    float gone = dice(vec2(board, order + 11.0 * floor_));
    float torn = 0.09 + 0.12 * dice(vec2(floor(at.x / 0.024), board)) + (gone > 0.965 ? 0.5 : 0.0); // broken off below the beam
    if (gone > 0.915 && beam > torn && floor_ > 0.5) discard;
  }`;

// A crate of boards: a frame around each side, and a bar across it.
export const CRATE = `${NOISE}
  float edge = min(ends.x, ends.y);
  float frame = 1.0 - smoothstep(0.115, 0.12, edge);
  float board = floor(spot.y / 0.17);
  float gap = abs(fract(spot.y / 0.17 + 0.5) - 0.5) * 0.17;
  float grain = texture2D(drift, vec2(spot.x * 0.1 + 0.4 * board, spot.y * 2.8 + order)).r;
  float slope = spot.y - spot.x * span.y / span.x;
  float bar = top > 0.5 ? 0.0 : 1.0 - smoothstep(0.075, 0.08, abs(slope) * span.x / length(span));
  float over = max(frame, bar);
  tint = (0.5 + 0.35 * dice(vec2(board, order))) * (0.5 + grain) * (1.0 - 0.8 * line(gap, 0.014));
  tint *= 1.0 - 0.5 * (1.0 - over) * exp(-max(0.0, edge - 0.12) / 0.04);
  float along = ends.x < ends.y ? texture2D(drift, vec2(spot.x * 3.0, spot.y * 0.1 + order)).r : texture2D(drift, vec2(spot.x * 0.1 + order, spot.y * 3.0)).r;
  tint = mix(tint, 0.6 + 0.62 * along, over);
  tint *= 1.0 - 0.75 * (1.0 - smoothstep(0.012, 0.02, distance(ends, vec2(0.06))));
  tint *= 1.0 - 0.5 * line(edge - 0.12, 0.01);
  raised = mix(0.01 * smoothstep(0.0, 0.02, gap), 0.04, max(1.0 - smoothstep(0.1, 0.122, edge), top > 0.5 ? 0.0 : 1.0 - smoothstep(0.06, 0.082, abs(slope) * span.x / length(span)))) + 0.006 * grain;`;

// Ribbed sheets of metal between posts, on a foot of concrete.
export const SHEETS = `${NOISE}
  vec3 part = cut(spot, vec2(span.x, 99.0), vec2(2.43, 99.0));
  float post = 1.0 - smoothstep(0.075, 0.08, part.x);
  float wave = cos(spot.x * 6.2832 / 0.2);
  float lean = -sin(spot.x * 6.2832 / 0.2);
  float sheet = floor(spot.y / 1.9);
  float rust = smoothstep(0.5, 0.8, texture2D(drift, vec2(spot.x * 0.21 + sheet, spot.y * 0.03 + order)).r);
  tint = (0.8 + 0.16 * wave + 0.1 * lean) * (0.85 + 0.2 * dice(vec2(part.y, sheet + order))) * (1.0 - 0.25 * rust);
  diffuseColor.rgb *= mix(vec3(1.0), vec3(1.25, 1.0, 0.8), rust);
  tint *= 1.0 - 0.6 * line(mod(spot.y, 1.9), 0.02);
  tint = mix(tint * (1.0 - 0.5 * exp(-max(0.0, part.x - 0.08) / 0.05)), 0.62 + 0.25 * smoothstep(0.0, 0.08, part.x), post);
  gleam = 0.1 * post + 0.25 * rust;
  float foot = 1.0 - smoothstep(0.93, 0.94, spot.y); // 0.6 of it is under the floor
  tint = mix(tint, 0.95 + 0.5 * (cloudy - 0.5) - 0.3 * line(part.x, 0.02), foot);
  gleam = mix(gleam, 0.45, foot);
  tint *= 1.0 - 0.5 * line(spot.y - 0.94, 0.03);
  tint *= 1.0 - 0.6 * line(span.y - spot.y - 0.12, 0.02);
  if (top > 0.5) tint = 0.8;
  float lamp = step(3.0, span.y) * step(abs(span.y - spot.y - 0.42), 0.035) * step(0.5, part.x) * step(0.5, dice(vec2(part.y, order + 4.0)));
  lit = 9.0 * lamp + 1.6 * step(3.0, span.y) * step(0.5, dice(vec2(part.y, order + 4.0))) * smoothstep(0.1, 0.6, part.x) * exp(-abs(span.y - spot.y - 0.42) / 0.35);
  raised = mix(0.024 * wave, 0.05, max(foot, 1.0 - smoothstep(0.05, 0.085, part.x)));`;

// A container: narrow ribs inside a heavy frame.
export const CONTAINER = `${NOISE}
  float edge = min(ends.x, ends.y);
  float frame = 1.0 - smoothstep(0.075, 0.08, edge);
  float wave = smoothstep(-0.35, 0.35, cos(spot.x * 6.2832 / 0.22));
  float lean = -sin(spot.x * 6.2832 / 0.22);
  tint = (top > 0.5 ? 0.85 : 0.7 + 0.2 * wave + 0.08 * lean) * (0.8 + 0.4 * cloudy);
  tint *= 1.0 - 0.55 * exp(-max(0.0, edge - 0.08) / 0.04);
  tint = mix(tint, 0.92 + 0.3 * (cloudy - 0.5), frame);
  float scratch = smoothstep(0.62, 0.72, texture2D(drift, spot * vec2(0.9, 0.25) + order).r);
  tint *= 1.0 - 0.35 * scratch;
  gleam = 0.3 * scratch;
  tint *= 1.0 - 0.8 * (1.0 - smoothstep(0.014, 0.02, distance(ends, vec2(0.04))));
  raised = top > 0.5 ? 0.0 : mix(0.03 * wave, 0.05, 1.0 - smoothstep(0.05, 0.085, edge));`;

// The top of a building: sheets of tar with their seams, a metal edge.
export const ROOF = `${NOISE}
  if (top > 0.5) {
    vec3 part = cut(spot, span, vec2(1.03, 5.07));
    float grit = dice(floor(spot * 70.0));
    float wet = (texture2D(drift, spot * 0.06 + 0.31 * order).r + 0.12 * (texture2D(drift, spot * 0.5).r - 0.5)) * smoothstep(0.2, 0.8, rim);
    float puddle = smoothstep(0.59, 0.66, wet);
    tint = 0.7 + 0.12 * dice(part.yz + order) + 0.14 * grit * (1.0 - smoothstep(0.004, 0.03, fwidth(spot.x))) + 0.5 * (cloudy - 0.5);
    tint *= 1.0 - 0.45 * line(part.x, 0.03);
    tint *= 1.0 - 0.4 * smoothstep(0.38, 0.6, wet); // damp all around
    tint = mix(tint, 0.12, puddle);
    gleam = 0.3 - 0.44 * puddle; // the lamps make it brighter still
    float border = 1.0 - smoothstep(0.17, 0.175, rim);
    tint = mix(tint * (0.75 + 0.25 * smoothstep(0.17, 0.5, rim)), 1.5 - 0.8 * line(rim - 0.17, 0.015), border);
    gleam = mix(gleam, -0.2, border);
  } else {
    float seam = abs(fract(spot.x / 2.0 + 0.5) - 0.5) * 2.0;
    tint = 1.25 - 0.6 * line(seam, 0.02) - 0.5 * line(span.y - spot.y - 0.14, 0.02);
    lit = 5.0 * step(abs(span.y - spot.y - 0.3), 0.018) * step(span.y, 1.0); // a thin lamp all around, to see the edge
  }`;

// A machine on a roof: slats, and a grid on top.
export const MACHINE = `${NOISE}
  vec2 half_ = abs(spot - 0.5 * span);
  float edge = min(ends.x, ends.y);
  float inner = smoothstep(0.1, 0.11, edge);
  float slat = fract(spot.y / 0.075);
  tint = 0.95 + 0.3 * (cloudy - 0.5);
  if (top > 0.5) {
    // Fans side by side, never wider than a real one: a rim, blades deep inside, and a guard over them.
    vec2 cell = span / max(vec2(1.0), floor(span / 1.45 + 0.4));
    vec2 from = mod(spot, cell) - 0.5 * cell;
    float away = length(from);
    float wide = 0.4 * min(cell.x, cell.y);
    float turn = atan(from.y, from.x);
    float fan = 1.0 - smoothstep(wide - 0.01, wide, away);
    float blade = smoothstep(0.0, 0.7, fract(turn * 0.7958 + 1.6 * away + dice(floor(spot / cell) + order)));
    float deep = mix(0.1, 0.42 * blade, smoothstep(wide, 0.55 * wide, away + 0.25 * wide * sin(turn + 0.8))); // the rim hides the light from the bottom
    deep = max(deep, 0.75 * (1.0 - smoothstep(0.075, 0.08, away)));
    float guard = max(line(fract(away / 0.075) * 0.075 - 0.0375, 0.007), line(abs(sin(turn * 2.0)) * away, 0.012));
    tint = mix(tint * (1.0 - 0.35 * line(min(min(mod(spot.x, cell.x), cell.x - mod(spot.x, cell.x)), min(mod(spot.y, cell.y), cell.y - mod(spot.y, cell.y))), 0.02)), mix(deep, 1.0, 0.8 * guard), fan);
    tint += 0.45 * (1.0 - smoothstep(0.02, 0.028, abs(away - wide - 0.03)));
  } else tint = mix(tint, 0.28 + 0.8 * slat, inner);
  tint *= 1.0 - 0.6 * line(edge - 0.1, 0.014);
  tint *= 1.0 - 0.7 * (1.0 - smoothstep(0.01, 0.016, distance(ends, vec2(0.05))));
  raised = top > 0.5 ? 0.0 : inner * 0.03 * slat;`;

// Old blocks of stone, one row shifted from the next, with worn edges.
export const MASONRY = `${NOISE}
  float row = floor(spot.y / 0.46);
  float shift = 0.5 * mod(row, 2.0) + 0.3 * dice(vec2(row, order));
  vec2 size = top > 0.5 ? vec2(1.1, 0.92) : vec2(0.95, 0.46);
  if (top > 0.5) { row = floor(spot.y / 0.92); shift = 0.5 * mod(row, 2.0); }
  vec2 cell = vec2(floor(spot.x / size.x + shift), row);
  vec2 inside = abs(fract(vec2(spot.x / size.x + shift, spot.y / size.y)) - 0.5) * size;
  float chipped = 0.05 * texture2D(drift, spot * 0.9 + order).r;
  float edge = min(0.5 * size.x - inside.x, 0.5 * size.y - inside.y) - 0.4 * chipped;
  tint = (0.68 + 0.42 * dice(cell + order)) * (0.72 + 0.56 * cloudy);
  float fine = texture2D(drift, spot * 1.1 + cell * 0.37).r;
  tint *= 0.7 + 0.6 * fine;
  tint *= mix(0.38, 1.0, smoothstep(0.0, 0.016, edge)) * mix(0.82, 1.0, smoothstep(0.0, 0.07, edge));
  if (top > 0.5) { tint *= 0.8 + 0.2 * smoothstep(0.0, 0.4, rim); gleam = -0.12 * dice(cell + 3.0); }
  raised = 0.022 * smoothstep(0.0, 0.05, edge) + 0.02 * fine;`;

// Gives them their relief, to be called last. Too far to be seen, it goes away rather than flickers.
export function carved(material) {
  const { onBeforeCompile, customProgramCacheKey } = material;
  material.onBeforeCompile = (shader) => {
    onBeforeCompile(shader);
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      normal = bumped(normal, raised * (1.0 - smoothstep(0.006, 0.03, max(fwidth(spot.x), fwidth(spot.y)))));`)
      // The moon shines on what is wet, without hiding what stands in front of it.
      .replace('#include <aomap_fragment>', '#include <aomap_fragment>\nreflectedLight.directSpecular /= 1.0 + 7.0 * reflectedLight.directSpecular;\nreflectedLight.indirectSpecular /= 1.0 + 4.0 * reflectedLight.indirectSpecular;');
  };
  material.customProgramCacheKey = () => `carved ${customProgramCacheKey.call(material)}`;
  return material;
}
