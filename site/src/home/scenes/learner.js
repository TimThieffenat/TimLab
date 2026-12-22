// A tiny neural network (2 inputs, the hidden layers it is given, 1 output) that learns to tell two groups of points
// apart. It really trains, in the page, one small batch at a time.

const BATCH = 16;
const RATE = 0.12;

// Two interleaved crescents, in a square from -1 to 1.
export function crescents(count) {
  return Array.from({ length: count }, (_, n) => {
    const group = n % 2;
    const angle = Math.PI * Math.random();
    const blur = () => (Math.random() - 0.5) * 0.16;
    const [x, y] = group ? [0.28 - 0.55 * Math.cos(angle), 0.18 - 0.55 * Math.sin(angle)] : [-0.28 + 0.55 * Math.cos(angle), -0.18 + 0.55 * Math.sin(angle)];
    return { at: [x + blur(), y + blur()], group };
  });
}

const { PI, random, sin, cos, sqrt } = Math;
const blur = (size) => (random() - 0.5) * size;

// How the two groups can be laid out: a random point of group 0 or 1, in the same square.
export const SHAPES = {
  Crescents: null, // crescents() above
  Ring(group) {
    const [angle, far] = [2 * PI * random(), group ? 0.32 * sqrt(random()) : 0.62 + 0.2 * random()];
    return [far * cos(angle), far * sin(angle)];
  },
  Corners(group) {
    const [x, y, side] = [0.2 + 0.6 * random(), 0.2 + 0.6 * random(), random() < 0.5 ? -1 : 1];
    return [side * x, (group ? side : -side) * y];
  },
  Waves(group) {
    const x = random() * 2 - 1;
    return [x, 0.42 * sin(x * 5) + (group ? 0.24 : -0.24) + blur(0.14)];
  },
  Spirals(group) {
    const along = sqrt(random());
    const [angle, far] = [along * 2.25 * PI + group * PI, 0.1 + 0.78 * along];
    return [far * cos(angle) + blur(0.06), far * sin(angle) + blur(0.06)];
  },
};

// The groups alternate, whatever the shape.
export const examples = (shape, count) =>
  SHAPES[shape] ? Array.from({ length: count }, (_, n) => ({ at: SHAPES[shape](n % 2), group: n % 2 })) : crescents(count);

export class Learner {
  // hidden: the number of neurons of each layer between the inputs and the output.
  constructor(hidden) {
    const layers = [2, ...hidden, 1];
    this.weights = layers.slice(1).map((outputs, l) =>
      Array.from({ length: outputs }, () => Array.from({ length: layers[l] + 1 }, () => (random() * 2 - 1) * (l ? 0.7 : 1.6))),
    ); // the last weight of each neuron is its bias
  }

  // The values of every layer, the last one being the chance to be in group 1.
  forward(input) {
    const values = [input];
    this.weights.forEach((layer, l) => {
      const from = values[l];
      values.push(layer.map((w) => {
        let sum = w[from.length];
        for (let i = 0; i < from.length; i++) sum += w[i] * from[i];
        return l === this.weights.length - 1 ? 1 / (1 + Math.exp(-sum)) : Math.tanh(sum);
      }));
    });
    return values;
  }

  guess(input) {
    return this.forward(input).at(-1)[0];
  }

  // How many of the points it puts in their own group.
  score(points) {
    return points.filter(({ at, group }) => this.guess(at) > 0.5 === Boolean(group)).length;
  }

  train(points) {
    for (let k = 0; k < BATCH; k++) {
      const { at, group } = points[Math.floor(Math.random() * points.length)];
      const values = this.forward(at);
      let errors = [values.at(-1)[0] - group];
      for (let l = this.weights.length - 1; l >= 0; l--) {
        const from = values[l];
        const back = from.map((value, i) => errors.reduce((sum, e, n) => sum + e * this.weights[l][n][i], 0) * (1 - value * value));
        this.weights[l].forEach((w, n) => {
          for (let i = 0; i < from.length; i++) w[i] -= (RATE / 4) * errors[n] * from[i];
          w[from.length] -= (RATE / 4) * errors[n];
        });
        errors = back;
      }
    }
  }
}
