// Runs a network exported by NeuroTrain (Export/model_io.py) in the browser.

const ACTIVATIONS = {
  relu: (v) => Math.max(0, v),
  tanh: Math.tanh,
  sigmoid: (v) => 1 / (1 + Math.exp(-v)),
};

export function predict(model, input) {
  return model.layers.reduce((values, layer) => {
    if (layer.type === 'Linear') {
      return Array.from({ length: layer.out_features }, (_, out) =>
        values.reduce((sum, v, i) => sum + v * layer.weight[i][out], layer.bias?.[out] ?? 0),
      );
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
