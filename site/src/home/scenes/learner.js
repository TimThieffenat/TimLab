// A tiny neural network (2 inputs, two layers of 10, 1 output) that learns to tell two groups of points apart.
// It really trains, in the page, one small batch at a time.

const LAYERS = [2, 10, 10, 1];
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

export class Learner {
  constructor() {
    this.weights = LAYERS.slice(1).map((outputs, l) =>
      Array.from({ length: outputs }, () => Array.from({ length: LAYERS[l] + 1 }, () => (Math.random() * 2 - 1) * (l ? 0.7 : 1.6))),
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
