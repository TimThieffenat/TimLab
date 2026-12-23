import unittest

import numpy as np

import train_digits
from brain import Tensor


class DigitsTest(unittest.TestCase):
    def test_the_network_is_the_one_the_page_draws(self):
        network = train_digits.new_network()
        value = Tensor(np.zeros((2, 1, 28, 28), dtype=np.float32))
        shapes = []
        for layer in network.layers:
            value = layer(value)
            shapes.append(value.shape[1:])
        self.assertEqual(shapes, [(4, 25, 25), (4, 25, 25), (4, 8, 8), (5, 6, 6), (5, 6, 6), (5, 3, 3), (45,), (10,)])
        self.assertEqual(sum(weights.size for weights in network.parameters()), 713)

    def test_the_added_ones_look_like_mnist(self):
        ones = train_digits.flagged_ones(50, np.random.default_rng(0))
        self.assertTrue(np.all((ones >= 0) & (ones <= 1)))
        self.assertFalse(np.any(ones[:, :, [0, -1]]) or np.any(ones[:, :, :, [0, -1]]))  # nothing cut at the edges
        for axis in (2, 3):
            middle = (ones.sum(axis=(1, 5 - axis)) * np.arange(28)).sum(axis=1) / ones.sum(axis=(1, 2, 3))
            self.assertTrue(np.all(np.abs(middle - 13.5) < 0.1))

    def test_it_learns(self):
        rng = np.random.default_rng(0)
        images = (0.2 * rng.random((50, 1, 28, 28))).astype(np.float32)
        labels = np.arange(50) % 10
        for image, label in zip(images, labels):
            image[0, :, 3 + 2 * label : 6 + 2 * label] = 1  # a stroke, farther to the right for each digit
        np.random.seed(0)
        network = train_digits.new_network()
        optimizer = train_digits.Adam(network.parameters(), lr=0.02)
        first = train_digits.exam(network, images, labels)[1]
        for _ in range(80):
            optimizer.zero_grad()
            guess = train_digits.softmax(network(Tensor(images)))
            train_digits.categorical_cross_entropy(Tensor(train_digits.one_hot(labels, 10)), guess).backward()
            optimizer.step()
        self.assertLess(train_digits.exam(network, images, labels)[1], first / 2)


if __name__ == "__main__":
    unittest.main()
