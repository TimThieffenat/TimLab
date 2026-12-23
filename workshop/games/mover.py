"""Mover: in a closed square room, a sliding block carries another block from A to B, sometimes with the help of a third one.

The physics is in blocks.py, the rooms in mover_rooms.json. Each room has a route, made of legs, as checkpoints on a course:
reach a point, take a loose block, put it down somewhere, or climb on it. The AI is shown the end of its leg, and finds by
itself how to push, when to jump, and when to take and let go. Loose block 0 is the cargo, the next ones are steps to climb.
"""

import json
from pathlib import Path

import numpy as np
from numba import njit

from games.blocks import LOOSE, advance, aim, look

DATA = json.loads((Path(__file__).parent / "mover_rooms.json").read_text(encoding="utf-8"))
NAMES = [room["name"] for room in DATA["rooms"]]
FIXED, LEGS = 9, 5  # rooms are padded to this many boxes and legs, for the compiled code
REACH, TAKE, PUT, CLIMB = range(4)
TOUCH = 0.6  # distance from a point that counts
PAD = 0.5  # distance from B, or from the place of a step, that counts
LOST = 0.5  # this far below both ends of a leg: back to where the climb begins


def build(room, half=DATA["half"], stretch=(1.0, 1.0, 1.0)):
    """A room as arrays: slider, boxes, legs. stretch multiplies x, y, z, negative for a
    mirror. The size of loose blocks never changes."""
    stretch = np.array(stretch)
    wide, deep, wall = half * abs(stretch[0]), half * stretch[2], DATA["wall"]
    boxes = np.full((FIXED + 1 + len(room["helpers"]), 6), -99.0)  # what is not used is far below
    boxes[:5] = [
        [-wide, -1, -deep, wide, 0, deep], [-wide - 1, 0, -deep, -wide, wall, deep], [wide, 0, -deep, wide + 1, wall, deep],
        [-wide, 0, -deep - 1, wide, wall, -deep], [-wide, 0, deep, wide, wall, deep + 1],
    ]  # fmt: skip
    for n, block in enumerate(room["blocks"]):
        ends = np.array(block).reshape(2, 3) * stretch
        boxes[5 + n] = np.r_[ends.min(0), ends.max(0)]  # a mirror swaps both sides
    for n, spot in enumerate([room["cargo"], *room["helpers"]]):
        x, y, z = np.array(spot) * stretch
        boxes[FIXED + n] = [x - LOOSE / 2, y, z - LOOSE / 2, x + LOOSE / 2, y + LOOSE, z + LOOSE / 2]
    legs = np.zeros((len(room["route"]), 5))  # x, y, z, what to do, and with which loose block
    for n, leg in enumerate(room["route"]):
        kind = next(k for k, name in ((TAKE, "take"), (PUT, "put"), (CLIMB, "on"), (REACH, "to")) if name in leg)
        legs[n, :3] = np.array(leg.get("to", room["goal"])) * stretch
        legs[n, 3], legs[n, 4] = kind, leg.get("take", leg.get("put", leg.get("on", 0)))
    slider = np.array([*np.array(room["start"]) * stretch, 0, 0, 0, 1, -1])
    return slider, boxes, legs


@njit
def end_of(leg, boxes, goal):
    """Where a leg ends: loose blocks are followed where they really are."""
    kind = int(leg[3])
    goal[0], goal[1], goal[2] = leg[0], leg[1], leg[2]
    if kind == TAKE or kind == CLIMB:
        where(boxes, int(leg[4]), goal)
        if kind == CLIMB:
            goal[1] += LOOSE


@njit
def where(boxes, block, goal):
    o = boxes[FIXED + block]
    goal[0], goal[1], goal[2] = (o[0] + o[3]) / 2, o[1], (o[2] + o[5]) / 2


@njit
def dropped(s, legs, at):
    """The block that should be in its hands during this leg and is not, or -1."""
    for n in range(at - 1, -1, -1):
        if legs[n, 3] == PUT:
            return -1
        if legs[n, 3] == TAKE:
            return -1 if int(s[7]) - FIXED == legs[n, 4] else int(legs[n, 4])
    return -1


@njit
def follow(s, boxes, falling, legs, at, goal):
    """The leg to do now, after a decision. len(legs): the cargo is on B."""
    kind, block = int(legs[at, 3]), int(legs[at, 4])
    if kind == PUT and placed(boxes, falling, legs[at], block):
        return at + 1
    end_of(legs[at], boxes, goal)
    # After a fall, the climb starts again from its first point.
    first = at
    while first > 0 and (legs[first - 1, 3] == REACH or legs[first - 1, 3] == CLIMB):
        first -= 1
    if first < at and s[6] > 0:
        before = np.zeros(3)
        end_of(legs[at - 1], boxes, before)
        if s[1] < min(before[1], goal[1]) - LOST:
            return first
    if kind == PUT or dropped(s, legs, at) >= 0:
        return at
    if kind == TAKE:
        return at + 1 if int(s[7]) - FIXED == block else at
    dx, dz = goal[0] - s[0], goal[2] - s[2]
    return at + 1 if dx * dx + dz * dz < TOUCH * TOUCH and abs(goal[1] - s[1]) < 1.0 else at


@njit
def placed(boxes, falling, leg, block):
    if falling[block] != 0:
        return False
    o = boxes[FIXED + block]
    dx, dz = (o[0] + o[3]) / 2 - leg[0], (o[2] + o[5]) / 2 - leg[2]
    return dx * dx + dz * dz < PAD * PAD and abs(o[1] - leg[1]) < 0.01


@njit
def observe(s, boxes, falling, legs, at, goal, after, seen):
    """What the AI sees. The point after the target is the target itself when it has something to take or to put down there."""
    end_of(legs[at], boxes, goal)
    lost = dropped(s, legs, at)
    if lost >= 0:  # it has to be taken again first, wherever it is
        where(boxes, lost, goal)
    after[0], after[1] = goal[0], goal[2]
    if lost < 0 and (legs[at, 3] == REACH or legs[at, 3] == CLIMB):
        following = np.zeros(5)
        end_of(legs[at + 1], boxes, following)
        after[0], after[1] = following[0], following[2]
    return look(s, boxes, FIXED, falling, goal, after, seen)


@njit
def play(out, way, sliders, boxes, falling, legs, at, goal, action):
    """One decision, from the outputs of the network. Returns the leg to do next."""
    aim(out, way[0], way[1], action[0])
    advance(sliders, boxes, FIXED, falling, action)
    return follow(sliders[0], boxes, falling, legs, at, goal)
