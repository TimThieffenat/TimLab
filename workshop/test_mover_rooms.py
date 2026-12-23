"""Checks the rooms by geometry alone: nothing overlaps, and each room can be solved with and only with its helpers.

A hop is possible when the next top is at most a jump higher, and near enough for a slow run while carrying.
"""
import json
from math import hypot, sqrt
from pathlib import Path

DATA = json.loads((Path(__file__).parent / "games" / "mover_rooms.json").read_text())
HALF, BODY, CUBE, JUMP, GRAVITY, UP, SPEED = DATA["half"], 0.6, 0.8, 0.9, 20, 6, 4  # SPEED: under the limit of 6 m/s


def cube(spot, size=CUBE):
    x, y, z = spot
    return [x - size / 2, y, z - size / 2, x + size / 2, y + size, z + size / 2]


def overlap(a, b):
    return all(a[n] < b[n + 3] - 1e-9 and b[n] < a[n + 3] - 1e-9 for n in range(3))


def gap(a, b):
    return hypot(max(a[0] - b[3], b[0] - a[3], 0), max(a[2] - b[5], b[2] - a[5], 0))


def hop(a, b):
    rise = b[4] - a[4]
    if rise > JUMP:
        return False
    flight = (UP + sqrt(UP * UP - 2 * GRAVITY * rise)) / GRAVITY
    return gap(a, b) <= SPEED * flight  # at least a body width less in truth: a margin


def under(spot, tops):
    """The top on which a spot rests."""
    return next(n for n, t in enumerate(tops) if t[4] == spot[1] and t[0] <= spot[0] <= t[3] and t[2] <= spot[2] <= t[5])


def reach(origin, tops, helpers):
    seen, todo = {origin}, [origin]
    while todo:
        here = todo.pop()
        for n, top in enumerate(tops):
            # A helper put down against a ledge is one more step, from the floor only.
            helped = helpers and tops[here][4] == 0 and top[4] <= CUBE + JUMP
            if n not in seen and (hop(tops[here], top) or helped):
                seen.add(n)
                todo.append(n)
    return seen


def solved(room, helpers):
    tops = [[-HALF, 0, -HALF, HALF, 0, HALF], *room["blocks"]]
    start, cargo, goal = (under(room[key], tops) for key in ("start", "cargo", "button"))
    return cargo in reach(start, tops, helpers) and goal in reach(cargo, tops, helpers)


def test_rooms():
    for room in DATA["rooms"]:
        things = [*room["blocks"], cube(room["start"], BODY), cube(room["cargo"]), cube(room["button"]), *map(cube, room["helpers"])]
        for n, a in enumerate(things):
            assert min(a[0], a[2]) >= -HALF and max(a[3], a[5]) <= HALF, room["name"]
            assert not any(overlap(a, b) for b in things[n + 1 :]), room["name"]
        assert solved(room, room["helpers"]), room["name"]
        assert not room["helpers"] or not solved(room, []), room["name"]


if __name__ == "__main__":
    test_rooms()
    print("ok", [room["name"] for room in DATA["rooms"]])
