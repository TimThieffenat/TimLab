// Trees for the scenery of the games.
import { Color, ConeGeometry, CylinderGeometry, Float32BufferAttribute, IcosahedronGeometry } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// Gives each corner of a solid a shade that goes from dark at the bottom to light at the top.
export function shaded(geometry, dark, light) {
  const solid = geometry.index ? geometry.toNonIndexed() : geometry;
  solid.computeBoundingBox();
  const { min, max } = solid.boundingBox;
  const spots = solid.getAttribute('position');
  const colors = [];
  for (let n = 0; n < spots.count; n++) {
    const shade = dark.clone().lerp(light, (spots.getY(n) - min.y) / (max.y - min.y));
    colors.push(shade.r, shade.g, shade.b);
  }
  return solid.setAttribute('color', new Float32BufferAttribute(colors, 3));
}

// Trees about 0.6 tall, standing on y = 0. Their shades multiply the green of each one.
const grey = (value) => new Color(value, value, value);
const trunk = (height) => shaded(new CylinderGeometry(0.022, 0.036, height, 6).translate(0, height / 2, 0), new Color(0.5, 0.36, 0.28), new Color(0.7, 0.5, 0.4));
export const pine = () => mergeGeometries([
  trunk(0.16),
  ...[[0.21, 0.2, 0.2], [0.175, 0.19, 0.31], [0.135, 0.18, 0.42], [0.09, 0.17, 0.53]].map(([radius, height, y], n) =>
    shaded(new ConeGeometry(radius, height, 9).rotateY(n * 1.1).translate(0, y, 0), grey(0.45 + n * 0.1), grey(1.15 + n * 0.2))),
]);
export const oak = () => mergeGeometries([
  trunk(0.22),
  ...[[0.17, 0, 0.32, 0], [0.12, 0.11, 0.27, 0.06], [0.125, -0.1, 0.29, -0.07], [0.11, 0.02, 0.44, 0.03]].map(([radius, x, y, z]) =>
    shaded(new IcosahedronGeometry(radius, 1).rotateY(x * 30).translate(x, y, z), grey(0.4), grey(1.2))),
]);
