// Where each input and output of the network is in the sky. bird: the place of the bird that is followed, [x, y, z].

export function marks({ output, index, seen }, [x, y, z], [gate, middle, , size]) {
  const from = [x, y, z];
  if (output) return [{ line: [from, [x, y + (index ? 1.6 : -1), z]], arrow: true }];
  return [
    () => [{ line: [from, [x, y + 3 * seen[0], z]], arrow: true }],
    () => [{ line: [from, [gate, y, z]], dot: true }],
    () => [{ line: [[gate, y, z], [gate, middle, z]], arrow: true }],
    () => [{ line: [[gate, middle - size / 2, z], [gate, middle + size / 2, z]], dot: true }],
    () => [{ line: [[gate, middle, z], [gate, middle + 1.5 * seen[4], z]], arrow: true }],
  ][index]();
}
