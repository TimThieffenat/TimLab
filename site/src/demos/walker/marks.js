// Where each input and output of the network is on the body. Places are those of the drawing: trunk and the parts of each
// leg (thigh, shin and foot) turn around the point where they start.
const FELT = 7; // inputs before those of the legs

export function marks({ output, index, seen, value }, { trunk, legs, print }) {
  const at = ({ position: { x, y, z } }) => [x, y, z];
  const [x, y, z] = at(trunk);
  if (output || index >= FELT) {
    const [leg, joint] = output ? [index >> 1, index % 2] : [Math.floor((index - FELT) / 3), (index - FELT) % 3];
    const { parts } = legs[leg];
    const [hip, knee, heel] = parts.map(at);
    if (joint === 2) {
      const turn = parts[2].rotation.z;
      const long = print * 0.8;
      return [{ line: [heel, [heel[0] + long * Math.cos(turn), heel[1] + long * Math.sin(turn), heel[2]]], wide: 0.1, lost: !value }];
    }
    return [{ ring: joint ? knee : hip, size: 0.13 }, { line: joint ? [knee, heel] : [hip, knee], wide: 0.09 }];
  }
  const { z: lean } = trunk.rotation;
  const along = (share) => [x + share * Math.cos(lean), y + share * Math.sin(lean), z];
  return [
    () => [{ line: [along(-0.45), along(0.45)], arrow: true }],
    () => [{ line: [along(0.45), [along(0.45)[0], along(0.45)[1] + 0.8 * seen[1], z]], arrow: true }],
    () => [{ line: [[x, y, z], [x + 1.2 * seen[2], y, z]], arrow: true }],
    () => [{ line: [[x, y, z], [x, y + 1.2 * seen[3], z]], arrow: true }],
    () => [{ line: [[x, 0, z], [x, y, z]], dot: true }],
    // The clock in its head, a hand that turns: the network sees how far it is to the right, then how high.
    ...[0, 1].map((axis) => () => {
      const [cx, cy] = [x, y + 0.75];
      const [right, up] = [0.2 * seen[5], 0.2 * seen[6]];
      return [{ ring: [cx, cy, z], size: 0.2 }, { line: [[cx, cy, z], [cx + right, cy + up, z]] }, { line: [[cx, cy, z], axis ? [cx, cy + up, z] : [cx + right, cy, z]], wide: 0.03 }];
    }),
  ][index]();
}
