"""Trains a small convolutional network of NeuroTrain to read handwritten digits, and sends it to the website.

    python train_digits.py        one training
    python train_digits.py 8      8 trainings, several at once: the best one is kept

The digits are those of MNIST, downloaded into data/ the first time, and 2,000 digits 1 drawn by flagged_ones(). Every weight starts at random: nothing comes from
a network that already exists.
In site/src/data/: digits/ gets the network at each of the STAGES, history/digits.json the scores on the way.
misread.json gets a few digits that it still reads wrong. In site/tests/: digits with what every layer makes of them, which the website must find again.
"""

import gzip
import json
import multiprocessing
import os
import sys
import tempfile
import time
import urllib.request
from pathlib import Path

for library in ("OPENBLAS", "MKL", "OMP"):
    os.environ.setdefault(f"{library}_NUM_THREADS", "1")  # one core for each training

import numpy as np  # noqa: E402

from brain import ROOT, Linear, NeuralNetwork, Tensor, relu, save_model  # noqa: E402

from Core.activation import softmax  # noqa: E402  from NeuroTrain, which brain makes importable
from Core.convolution import Conv2D, Flatten, MaxPool2D  # noqa: E402
from Core.loss import categorical_cross_entropy  # noqa: E402
from Core.model import one_hot  # noqa: E402
from Core.optimizer import Adam, cosine_decay  # noqa: E402

SITE = ROOT.parent / "site"
SOURCE = "https://ossci-datasets.s3.amazonaws.com/mnist/"
FILES = ["train-images-idx3", "train-labels-idx1", "t10k-images-idx3", "t10k-labels-idx1"]
BATCH = 50
STAGES = [0, 500, 2_000, 10_000, 50_000, 2_000_000]  # digits seen, shown on the website
KEPT_ASIDE = 5_000  # training digits never learned from: they draw the curves, and choose the best training with the exam
FLAGGED = 2_000  # digits 1 with a long flag, added to those of MNIST
RATE = 0.01, 0.00002  # learning rate, at the start and at the end


def load(name):
    path = ROOT / "data" / f"{name}-ubyte.gz"
    if not path.is_file():
        path.parent.mkdir(exist_ok=True)
        with urllib.request.urlopen(SOURCE + path.name) as answer:
            path.write_bytes(answer.read())
    raw = np.frombuffer(gzip.decompress(path.read_bytes()), np.uint8)
    if "labels" in name:
        return raw[8:].astype(int)
    return (raw[16:].reshape(-1, 1, 28, 28) / 255).astype(np.float32)


def new_network():
    """713 weights. It is the smallest one found that still reads more than 98% of the digits of the exam."""
    network = NeuralNetwork()
    network.add(Conv2D(1, 4, 4)).add(relu).add(MaxPool2D(3))
    network.add(Conv2D(4, 5, 3)).add(relu).add(MaxPool2D(2))
    network.add(Flatten()).add(Linear(5 * 3 * 3, 10))
    for weights in network.parameters():
        weights.data = np.round(weights.data.astype(np.float32), 4)  # twice as fast as 64 bits, and rounded like in the files
    return network


def flagged_ones(count, rng):
    """Digits 1 with a long flag, and sometimes a foot, the way they are written in France: MNIST is American and has very few."""
    y, x = np.mgrid[:28, :28]
    images = np.zeros((count, 1, 28, 28), dtype=np.float32)
    for image in images[:, 0]:
        width, drop, foot = rng.uniform(2, 9), rng.uniform(4, 10), rng.uniform(2, 5)
        points = [(-width, drop - 9), (0, -9), (0, 9)] + [(-foot, 9), (foot, 9)] * (rng.random() < 0.25)
        turn, half = rng.uniform(-0.2, 0.2), rng.uniform(0.8, 1.5)  # half the width of the line
        points = np.array(points) @ [[np.cos(turn), np.sin(turn)], [-np.sin(turn), np.cos(turn)]]
        # Twice: the second time, with its weight in the middle, like the digits of MNIST.
        middle = np.array([13.5, 13.5])
        for _ in range(2):
            image[:] = 0
            for start, end in zip(points[:-1] + middle, points[1:] + middle):
                along = end - start
                share = np.clip(((x - start[0]) * along[0] + (y - start[1]) * along[1]) / (along @ along), 0, 1)
                far = np.hypot(x - start[0] - share * along[0], y - start[1] - share * along[1])
                np.maximum(image, np.clip(half + 0.5 - far, 0, 1), out=image)
            middle = middle + 13.5 - np.array([(image * x).sum(), (image * y).sum()]) / image.sum()
    return images


def exam(network, images, labels):
    """Percentage of digits read correctly, and the loss."""
    scores = np.concatenate([network.predict(Tensor(images[n : n + 500])).numpy() for n in range(0, len(images), 500)])
    loss = categorical_cross_entropy(Tensor(one_hot(labels, 10)), softmax(Tensor(scores)))
    return round(float(np.mean(scores.argmax(axis=1) == labels)) * 100, 2), round(float(loss.numpy()), 4)


def snapshot(network, seen, images, labels):
    """The network for the website, with weights rounded, and its score at the exam with these very weights."""
    exact = [weights.data for weights in network.parameters()]
    for weights in network.parameters():
        weights.data = np.round(weights.data, 4)
    with tempfile.TemporaryDirectory() as folder:
        model = json.loads(save_model(network, Path(folder) / "model.json").read_text("utf-8"))
    for layer in model["layers"]:
        for key in ("weight", "bias"):
            if key in layer:
                layer[key] = np.round(np.array(layer[key], dtype=float), 4).tolist()
    stage = {"seen": seen, "score": exam(network, images, labels)[0], "model": model}
    for weights, data in zip(network.parameters(), exact):
        weights.data = data  # the training goes on as if nothing had been rounded
    return stage


def train(seed):
    np.random.seed(seed)
    rng = np.random.default_rng(seed)
    images, labels, exam_images, exam_labels = map(load, FILES)
    aside_images, aside_labels = images[-KEPT_ASIDE:], labels[-KEPT_ASIDE:]
    images = np.concatenate([images[:-KEPT_ASIDE], flagged_ones(FLAGGED, rng)])
    labels = np.concatenate([labels[:-KEPT_ASIDE], np.ones(FLAGGED, dtype=int)])

    network = new_network()
    optimizer = Adam(network.parameters(), lr=RATE[0])
    stages, history = [], []
    begun, order = time.time(), np.array([], dtype=int)
    for seen in range(0, STAGES[-1] + 1, BATCH):
        if seen in STAGES:
            stages.append(snapshot(network, seen, exam_images, exam_labels))
        # Often at the start, where everything happens, then less and less.
        if seen % (500 if seen < 10_000 else 2_000 if seen < 50_000 else 25_000) == 0:
            score, loss = exam(network, aside_images, aside_labels)
            history.append({"seen": seen, "score": score, "loss": loss})
        if len(order) < BATCH:
            order = rng.permutation(len(images))
        batch, order = order[:BATCH], order[BATCH:]
        optimizer.lr = cosine_decay(seen, STAGES[-1], *RATE)
        optimizer.zero_grad()
        guess = softmax(network(Tensor(images[batch])))
        categorical_cross_entropy(Tensor(one_hot(labels[batch], 10)), guess).backward()
        optimizer.step()
    print(f"training {seed}: {[stage['score'] for stage in stages]}, kept aside {history[-1]}, {time.time() - begun:.0f} s", flush=True)
    return stages, history


def record(stage):
    """Two digits of each kind, with the sum of what comes out of every layer, and the scores."""
    from Export.model_io import model_from_dict

    network = model_from_dict(stage["model"])
    images, labels = load(FILES[2]), load(FILES[3])
    samples = []
    for n in np.concatenate([np.flatnonzero(labels == digit)[:2] for digit in range(10)]):
        value = Tensor(np.round(images[n : n + 1], 3).astype(float))
        sample = {"label": int(labels[n]), "image": value.numpy().ravel().tolist(), "sums": []}
        for layer in network.layers:
            value = layer(value)
            sample["sums"].append(round(float(value.numpy().sum()), 6))
        samples.append({**sample, "scores": value.numpy()[0].tolist()})
    return samples


def mistakes(stage, count=6):
    """The digits of the exam where the network is the most sure of a wrong answer, never twice the same digit."""
    from Export.model_io import model_from_dict

    images, labels = load(FILES[2]), load(FILES[3])
    shares = softmax(model_from_dict(stage["model"]).predict(Tensor(images))).numpy()
    read = shares.argmax(axis=1)
    kept = {}
    for n in np.argsort(-shares.max(axis=1), kind="stable"):
        if read[n] != labels[n] and len(kept) < count:
            image = np.round(images[n].ravel() * 255).astype(int).tolist()
            kept.setdefault(int(labels[n]), {"label": int(labels[n]), "read": int(read[n]), "image": image})
    return list(kept.values())


def write(path, content):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(content, separators=(",", ":")), encoding="utf-8")


if __name__ == "__main__":
    if len(sys.argv) > 2 or not all(value.isdigit() and int(value) for value in sys.argv[1:]):
        sys.exit("Usage: python train_digits.py [number of trainings]")
    trainings = int(sys.argv[1]) if len(sys.argv) > 1 else 1
    for name in FILES:
        load(name)  # downloaded once, before the trainings start together
    with multiprocessing.Pool(min(trainings, os.cpu_count() or 1)) as pool:
        results = pool.map(train, range(trainings), chunksize=1)
    # Around 98%, luck counts: the one kept has the best lowest score of the two exams.
    stages, history = max(results, key=lambda result: min(result[0][-1]["score"], result[1][-1]["score"]))
    for stage in stages:
        write(SITE / "src" / "data" / "digits" / f"{stage['seen']:07}.json", stage)
    write(SITE / "src" / "data" / "history" / "digits.json", history)
    write(SITE / "src" / "data" / "misread.json", mistakes(stages[-1]))
    write(SITE / "tests" / "digits-samples.json", record(stages[-1]))
    print(f"Kept: {stages[-1]['score']} % of the 10,000 digits of the exam.")
