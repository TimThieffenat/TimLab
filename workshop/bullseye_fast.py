"""The CNN of Bullseye, compiled: the same answers as NeuroTrain's forward, faster, for the runs that only look."""

import numpy as np
from numba import njit, prange


def weights(eye):
    """[(weight, bias, stride, padding)] of its convolutions."""
    return [layer for layer in eye.layers if hasattr(layer, "weight")]


@njit(fastmath=True)
def convolve(picture, weight, bias, stride, pad, last):
    to, channels, size, _ = weight.shape
    rows, columns = picture.shape[1:]
    wide = np.zeros((channels, rows + 2 * pad, columns + 2 * pad), np.float32)
    wide[:, pad : pad + rows, pad : pad + columns] = picture
    down, across = (rows + 2 * pad - size) // stride + 1, (columns + 2 * pad - size) // stride + 1
    out = np.empty((to, down, across), np.float32)
    for f in range(to):
        line = np.empty(across, np.float32)
        for i in range(down):
            line[:] = bias[f]
            for c in range(channels):
                for a in range(size):
                    row = wide[c, i * stride + a]
                    for b in range(size):
                        w = weight[f, c, a, b]
                        if stride == 1:
                            for j in range(across):
                                line[j] += w * row[j + b]
                        else:
                            for j in range(across):
                                line[j] += w * row[j * stride + b]
            for j in range(across):
                out[f, i, j] = line[j] if last or line[j] > 0 else 0.0
    return out


@njit(parallel=True)
def answers(pictures, w1, b1, w2, b2, w3, b3, w4, b4, w5, b5, out):
    for n in prange(len(pictures)):
        x = convolve(pictures[n], w1, b1, 2, 2, False)
        x = convolve(x, w2, b2, 2, 1, False)
        x = convolve(x, w3, b3, 1, 2, False)
        x = convolve(x, w4, b4, 1, 2, False)
        out[n] = convolve(x, w5, b5, 1, 0, True)


class Fast:
    def __init__(self, eye):
        self.parts = [part for layer in weights(eye) for part in (np.ascontiguousarray(layer.weight.data, np.float32), layer.bias.data.astype(np.float32).ravel())]

    def look(self, pictures):
        out = np.empty((len(pictures), 7, 7, 12))
        answers(pictures.astype(np.float32), *self.parts, out)
        return out
