// Runs a network exported by NeuroTrain (Export/model_io.py) in the browser.

const ACTIVATIONS = {
  relu: (v) => Math.max(0, v),
  tanh: Math.tanh,
  sigmoid: (v) => 1 / (1 + Math.exp(-v)),
};

export function predict(model, input) {
  return model.layers.reduce((values, layer) => {
    if (layer.type === 'Linear') {
      const sums = layer.bias?.slice() ?? Array(layer.out_features).fill(0);
      values.forEach((v, i) => {
        const weights = layer.weight[i]; // one row at a time: twice as fast as one column at a time
        for (let out = 0; out < sums.length; out++) sums[out] += v * weights[out];
      });
      return sums;
    }
    const activation = layer.type === 'Activation' && ACTIVATIONS[layer.name];
    if (!activation) throw new Error(`Unsupported layer: ${layer.name ?? layer.type}`);
    return values.map(activation);
  }, input);
}

export const bestAction = (model, input) => {
  const scores = predict(model, input);
  return scores.indexOf(Math.max(...scores));
};
