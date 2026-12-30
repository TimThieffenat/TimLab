"""What the scripts that train an AI in several tries share: running the tries at once, and writing files for the website.

To import before numpy: each training then uses one core.
"""

import json
import multiprocessing
import os
import sys
from pathlib import Path

for library in ("OPENBLAS", "MKL", "OMP"):
    os.environ.setdefault(f"{library}_NUM_THREADS", "1")

SITE = Path(__file__).resolve().parent.parent / "site"


def asked():
    """How many trainings the command line asks for, one by default."""
    if len(sys.argv) > 2 or not all(value.isdigit() and int(value) for value in sys.argv[1:]):
        sys.exit(f"Usage: python {Path(sys.argv[0]).name} [number of trainings]")
    return int(sys.argv[1]) if len(sys.argv) > 1 else 1


def run(train, count, *start):
    """The results of train(0), train(1)... several at once. start: a function that prepares each process, and its arguments."""
    with multiprocessing.Pool(min(count, os.cpu_count() or 1), *start) as pool:
        return pool.map(train, range(count), chunksize=1)


def write(path, content):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(content, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
