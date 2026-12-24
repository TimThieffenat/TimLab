"""Trains a small convolutional network of NeuroTrain to hear three words, go, left and right, and sends it to the website.

    python train_rocket.py        one training
    python train_rocket.py 4      4 trainings, several at once: the best one is kept

The words come from Speech Commands (Google, CC BY 4.0): 105,000 recordings of one second by 2,618 people, downloaded into data/
the first time (2.3 GB). Every weight starts at random: nothing comes from a network that already exists.
The network never hears sound: listen() turns one second into a picture of 32 pitches by 32 moments, and
site/src/demos/rocket/ear.js does the same in the browser. Change one and you must change the other.
In site/src/data/: rocket/ gets the network at each of the STAGES, history/rocket.json the scores on the way, and rocket-voice.json a few words for the drawings.
In site/tests/: a few recordings with what listen() and the network make of them, which the website must find again.
"""

import base64
import json
import multiprocessing
import os
import sys
import tarfile
import tempfile
import time
import urllib.request
import wave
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
SOURCE = "https://storage.googleapis.com/download.tensorflow.org/data/speech_commands_v0.02.tar.gz"
DATA = ROOT / "data" / "speech_commands"
WORDS = ["go", "left", "right"]
ANSWERS = [*WORDS, "other"]  # anything else: other words, noise, silence, pieces of words
OTHERS = 600  # recordings kept for each of the other words

RATE = 16_000  # samples per second
SIDE = 32  # pitches and moments of a picture
FRAME, HOP, FFT = 640, 480, 1024  # samples: 40 ms for each moment, one moment every 30 ms
LENGTH = FRAME + (SIDE - 1) * HOP  # what the network hears at once: almost a second
LOW, HIGH = 120, 7000  # hertz
FLOOR = 1e-6  # the energy of silence

BATCH = 50
STAGES = [0, 5_000, 20_000, 100_000, 600_000]  # sounds heard, shown on the website
LEARNING = 0.004, 0.00002  # learning rate, at the start and at the end
SURE = 0.8  # share an answer needs, twice in a row, to count as heard. The same in ear.js


def filters():
    """How much each pitch of the picture takes from each frequency: triangles, evenly spaced for the ear (mel scale)."""
    mel = np.linspace(*(2595 * np.log10(1 + np.array([LOW, HIGH]) / 700)), SIDE + 2)
    edges = 700 * (10 ** (mel / 2595) - 1)
    hertz = np.arange(FFT // 2 + 1) * RATE / FFT
    bands = [np.minimum((hertz - a) / (b - a), (c - hertz) / (c - b)) for a, b, c in zip(edges, edges[1:], edges[2:])]
    return np.maximum(bands, 0)


FILTERS = filters()
HANN = 0.5 - 0.5 * np.cos(2 * np.pi * np.arange(FRAME) / FRAME)


def moments(sound):
    """The energy of each pitch at each moment, on a log scale: one column every HOP samples."""
    frames = np.lib.stride_tricks.sliding_window_view(sound, FRAME)[::HOP] * HANN
    power = np.abs(np.fft.rfft(frames, FFT)) ** 2 / FRAME
    return np.log10(FILTERS @ power.T + FLOOR)


def listen(sound):
    """The picture that the network sees, low pitches first. Less its mean, so that speaking louder changes little."""
    picture = moments(sound)
    return picture - picture.mean()


def new_network():
    network = NeuralNetwork()
    network.add(Conv2D(1, 8, 5)).add(relu).add(MaxPool2D(2))
    network.add(Conv2D(8, 16, 3)).add(relu).add(MaxPool2D(2))
    network.add(Conv2D(16, 24, 3)).add(relu).add(MaxPool2D(2))
    network.add(Flatten()).add(Linear(24 * 2 * 2, len(ANSWERS)))
    for weights in network.parameters():
        weights.data = np.round(weights.data.astype(np.float32), 4)
    return network


# The recordings


def download():
    if (DATA / "testing_list.txt").is_file():
        return
    DATA.mkdir(parents=True, exist_ok=True)
    archive = DATA / "speech.tar.gz"
    urllib.request.urlretrieve(SOURCE, archive)
    with tarfile.open(archive) as files:
        files.extractall(DATA, filter="data")
    archive.unlink()


def read(path):
    with wave.open(str(path)) as file:
        return np.frombuffer(file.readframes(file.getnframes()), np.int16)


def spoken(sound):
    """Where the word starts and ends in a recording, from its loudness. None when nothing stands out."""
    step = 160
    loud = np.sqrt((sound[: len(sound) // step * step].reshape(-1, step) / 32768.0) ** 2 @ np.ones(step) / step)
    loud = np.convolve(loud, np.ones(3) / 3, "same")
    quiet, top = np.percentile(loud, 10), loud.max()
    if top < 0.004 or top < 3 * quiet:
        return None
    above = np.flatnonzero(loud > quiet + 0.08 * (top - quiet))
    return max(0, above[0] - 2) * step, min(len(loud), above[-1] + 3) * step


def load():
    """For learning, choosing and the exam: { answer: [(sound, start, end)] }, never with the same people in two of them. And the noises."""
    exam, choice = (set((DATA / f"{name}_list.txt").read_text().split()) for name in ("testing", "validation"))
    rng = np.random.default_rng(0)
    parts = [{answer: [] for answer in ANSWERS} for _ in range(3)]
    for folder in sorted(path for path in DATA.iterdir() if path.is_dir() and path.name[0] != "_"):
        files = sorted(folder.glob("*.wav"))
        if folder.name not in WORDS:
            files = [files[n] for n in rng.permutation(len(files))[:OTHERS]]
        for path in files:
            sound = read(path)
            if place := spoken(sound):
                name = f"{folder.name}/{path.name}"
                part = 2 if name in exam else 1 if name in choice else 0
                parts[part][folder.name if folder.name in WORDS else "other"].append((sound, *place))
    noises = [read(path) / 32768.0 for path in sorted((DATA / "_background_noise_").glob("*.wav"))]
    return parts, noises


def hiss(noises, length, rng):
    """A piece of a real noise, or of a computed one, as loud as 1 on average."""
    if rng.random() < 0.7:
        noise = noises[rng.integers(len(noises))]
        at = rng.integers(len(noise) - length)
        piece = noise[at : at + length].copy()
    else:  # from white noise to a low rumble
        tones = np.fft.rfft(rng.normal(size=length))
        piece = np.fft.irfft(tones / np.maximum(1, np.arange(len(tones))) ** rng.uniform(0, 1), length)
    return piece / max(1e-4, piece.std())


def sample(part, noises, rng):
    """A second of sound as the microphone of a visitor could give it, and the number of the right answer."""
    answer = rng.choice(4, p=[0.2, 0.2, 0.2, 0.4])
    sound = np.zeros(LENGTH)
    kind = "word"
    if answer == 3:
        kind = rng.choice(["word", "piece", "nothing"], p=[0.6, 0.25, 0.15])
    level = 10 ** rng.uniform(-2, -0.7)  # how loud the voice is
    if kind != "nothing":
        words = part[ANSWERS[rng.integers(3) if kind == "piece" else answer]]
        voice, start, end = words[rng.integers(len(words))]
        word = voice[start:end] / 32768.0
        word = word / max(1e-4, np.sqrt(np.mean(word**2))) * level
        # The word has just ended, or did up to a third of a second ago.
        stop = LENGTH - int(rng.uniform(0, 0.35) * RATE)
        if kind == "piece":
            share = int(len(word) * rng.uniform(0.15, 0.4))
            if rng.random() < 0.5:  # only its beginning: it is still being said
                word, stop = word[:share], LENGTH
            else:  # only its end: the rest was already heard
                word, stop = word[-share:], rng.integers(share, LENGTH)
        word = word[-stop:]
        sound[stop - len(word) : stop] = word
    sound += hiss(noises, LENGTH, rng) * level * 10 ** rng.uniform(-2.5, -0.5)
    # After each word that it hears, the page forgets all that came before.
    if kind != "nothing" and rng.random() < 0.4:
        sound[: max(0, stop - len(word) - rng.integers(0, 3000))] = 0
    return np.clip(sound, -1, 1), answer


def lesson(part, noises, count, rng):
    pictures, answers = np.zeros((count, 1, SIDE, SIDE), dtype=np.float32), np.zeros(count, dtype=int)
    for n in range(count):
        sound, answers[n] = sample(part, noises, rng)
        pictures[n, 0] = listen(sound)
    return pictures, answers


# The training


def exam(network, pictures, answers):
    """Percentage of right answers, and the loss."""
    scores = np.concatenate([network.predict(Tensor(pictures[n : n + 500])).numpy() for n in range(0, len(pictures), 500)])
    loss = categorical_cross_entropy(Tensor(one_hot(answers, 4)), softmax(Tensor(scores)))
    return round(float(np.mean(scores.argmax(axis=1) == answers)) * 100, 2), round(float(loss.numpy()), 4)


def snapshot(network):
    """The network for the website, with weights rounded."""
    with tempfile.TemporaryDirectory() as folder:
        model = json.loads(save_model(network, Path(folder) / "model.json").read_text("utf-8"))
    for layer in model["layers"]:
        for key in ("weight", "bias"):
            if key in layer:
                layer[key] = np.round(np.array(layer[key], dtype=float), 4).tolist()
    return model


def train(seed):
    np.random.seed(seed)
    rng = np.random.default_rng(seed)
    (learned, choice, _), noises = RECORDINGS
    kept = lesson(choice, noises, 4_000, np.random.default_rng(1))  # the same for every training
    network = new_network()
    optimizer = Adam(network.parameters(), lr=LEARNING[0])
    stages, history, begun = [], [], time.time()
    for seen in range(0, STAGES[-1] + 1, BATCH):
        if seen in STAGES:
            stages.append({"seen": seen, "model": snapshot(network)})
        if seen % (1_000 if seen < 20_000 else 5_000 if seen < 100_000 else 25_000) == 0:
            score, loss = exam(network, *kept)
            history.append({"seen": seen, "score": score, "loss": loss})
            if seen % 100_000 == 0:
                print(f"training {seed}: {history[-1]}, {time.time() - begun:.0f} s", flush=True)
        pictures, answers = lesson(learned, noises, BATCH, rng)
        optimizer.lr = cosine_decay(seen, STAGES[-1], *LEARNING)
        optimizer.zero_grad()
        categorical_cross_entropy(Tensor(one_hot(answers, 4)), softmax(network(Tensor(pictures)))).backward()
        optimizer.step()
    return stages, history


# The real test: someone who speaks, without a cut between the words


def stream(part, noises, count, rng):
    """A long sound made of `count` words, half of them orders, and when each one starts and ends."""
    pieces, words, at = [], [], 0
    level = 0.06
    for _ in range(count):
        answer = rng.integers(3) if rng.random() < 0.5 else 3
        voice, start, end = part[ANSWERS[answer]][rng.integers(len(part[ANSWERS[answer]]))]
        word = voice[start:end] / 32768.0
        gap = int(rng.uniform(0.35, 1.5) * RATE)
        pieces += [np.zeros(gap), word / max(1e-4, np.sqrt(np.mean(word**2))) * level]
        words.append((answer, at + gap, at + gap + len(word)))
        at += gap + len(word)
    sound = np.concatenate([*pieces, np.zeros(RATE)])
    for begin in range(0, len(sound) - RATE, 10 * RATE):  # another noise every ten seconds
        piece = sound[begin : begin + 10 * RATE]
        piece += hiss(noises, len(piece), rng) * level * 10 ** rng.uniform(-2.5, -1)
    return np.clip(sound, -1, 1), words


def hear(network, sound):
    """What the page would do: (answer, sample) for each order it hears."""
    columns = moments(sound)
    memory = np.full((SIDE, SIDE), np.log10(FLOOR))
    heard, before = [], 3
    for n in range(columns.shape[1]):
        memory = np.concatenate([memory[:, 1:], columns[:, n : n + 1]], axis=1)
        shares = softmax(network.predict(Tensor((memory - memory.mean())[None, None]))).numpy()[0]
        now = int(shares.argmax()) if shares.max() > SURE else 3
        if now != 3 and now == before:
            heard.append((now, n * HOP + FRAME))
            memory[:] = np.log10(FLOOR)
            now = 3
        before = now
    return heard


def live(model, part, noises, count=1000, seed=7):
    """How the network does on people it never heard, who speak without waiting."""
    from Export.model_io import model_from_dict

    network = model_from_dict(model)
    sound, words = stream(part, noises, count, np.random.default_rng(seed))
    heard = hear(network, sound)
    right = wrong = missed = alarms = 0
    late, used = [], set()
    for answer, start, end in words:
        found = [n for n, (_, at) in enumerate(heard) if n not in used and start < at < end + 0.4 * RATE]
        used.update(found)
        if answer == 3:
            alarms += len(found)
        elif not found:
            missed += 1
        elif heard[found[0]][0] == answer:
            right += 1
            alarms += len(found) - 1
            late.append((heard[found[0]][1] - end) / RATE)
        else:
            wrong += 1
    orders = right + wrong + missed
    others = len(words) - orders
    return {
        "right": round(100 * right / orders, 1), "wrong": round(100 * wrong / orders, 1), "missed": round(100 * missed / orders, 1),
        "alarms": round(100 * (alarms + len(heard) - len(used)) / others, 1), "late": round(float(np.median(late)) if late else 0, 3),
    }


def record(stage, part, noises):
    """Three recordings per answer, with the sum of the picture and of what comes out of every layer, and the scores."""
    from Export.model_io import model_from_dict

    network, rng = model_from_dict(stage["model"]), np.random.default_rng(3)
    samples = []
    while len(samples) < 8:
        sound, answer = sample(part, noises, rng)
        if answer != len(samples) % 4:
            continue
        whole = np.round(sound * 32767).astype("<i2")
        value = Tensor(listen(whole / 32768.0)[None, None])
        kept = {"answer": int(answer), "sound": base64.b64encode(whole.tobytes()).decode(), "corners": value.numpy()[0, 0, ::31, ::31].ravel().tolist(), "sums": []}
        for layer in network.layers:
            value = layer(value)
            kept["sums"].append(round(float(value.numpy().sum()), 6))
        samples.append({**kept, "scores": value.numpy()[0].tolist()})
    return samples


def voice(stage, part, noises):
    """A few seconds of someone saying go, left, right, as the network sees them, for the drawings of the page."""
    from Export.model_io import model_from_dict

    network = model_from_dict(stage["model"])
    for seed in range(200):  # until a voice is heard well
        rng = np.random.default_rng(seed)
        pieces = [np.zeros(RATE // 2)]
        for word in WORDS:
            sound, start, end = part[word][rng.integers(len(part[word]))]
            spoken_word = sound[start:end] / 32768.0
            pieces += [spoken_word / np.sqrt(np.mean(spoken_word**2)) * 0.06, np.zeros(int(0.8 * RATE))]
        sound = np.concatenate(pieces)
        sound += hiss(noises, len(sound), rng) * 0.0008
        if [answer for answer, _ in hear(network, sound)] == [0, 1, 2]:
            return np.round(moments(sound).T, 2).tolist()  # one list per moment
    sys.exit("No voice was heard well")


def write(path, content):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(content, separators=(",", ":")), encoding="utf-8")


def begin(recordings):
    global RECORDINGS
    RECORDINGS = recordings


if __name__ == "__main__":
    if len(sys.argv) > 2 or not all(value.isdigit() and int(value) for value in sys.argv[1:]):
        sys.exit("Usage: python train_rocket.py [number of trainings]")
    trainings = int(sys.argv[1]) if len(sys.argv) > 1 else 1
    download()
    recordings = load()
    (_, choice, last), noises = recordings
    with multiprocessing.Pool(min(trainings, os.cpu_count() or 1), begin, (recordings,)) as pool:
        results = pool.map(train, range(trainings), chunksize=1)
    # The best one is chosen on some voices, and its exam is on others.
    marks = [live(stages[-1]["model"], choice, noises) for stages, _ in results]
    print(*marks, sep="\n")
    stages, history = results[max(range(trainings), key=lambda n: marks[n]["right"] - marks[n]["wrong"] - marks[n]["alarms"])]
    for stage in stages:
        stage["live"] = live(stage["model"], last, noises)
        print(stage["seen"], stage["live"])
        write(SITE / "src" / "data" / "rocket" / f"{stage['seen']:07}.json", stage)
    write(SITE / "src" / "data" / "history" / "rocket.json", history)
    write(SITE / "src" / "data" / "rocket-voice.json", voice(stages[-1], last, noises))
    write(SITE / "tests" / "rocket-samples.json", record(stages[-1], last, noises))
