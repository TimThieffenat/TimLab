"""What the camera on the roof of Zoom sees: a small gray picture, worked out ray by ray. The CNN of Highway reads it.

site/src/demos/highway/camera.js is an exact copy. No sine, no power: their last digits differ from JavaScript's.
"""

import numpy as np
from numba import njit

from games.highway import FIELD, HIGH, LANES, VEHICLES, WIDE, tilt

ROWS, COLUMNS = 40, 96
SHADES = np.array([0.55, 0.8, 0.35, 0.45, 0.65, 0.3, 0.4])


@njit
def picture(car, traffic, out, who):
    """Fills out [ROWS, COLUMNS] with grays from 0 to 1, and who with the row of the vehicle seen there, or -1."""
    eye = car[1] + HIGH
    for row in range(ROWS):
        slope = tilt(car) - (row + 0.5) / ROWS * FIELD[1]
        for column in range(COLUMNS):
            aside = (column + 0.5 - COLUMNS / 2) / (COLUMNS / 2) * FIELD[0]
            far, gray = 1e9, 0.75  # the sky
            who[row, column] = -1
            if slope < 0:
                far = eye / -slope
                x = car[0] + aside * far
                along = car[2] + far
                gray = 0.2
                if abs(x) < LANES / 2 + 0.3:
                    gray = 0.4
                    line = x + LANES / 2 - np.floor(x + LANES / 2 + 0.5)
                    if abs(line) < 0.04 + 0.004 * far and abs(x) < LANES / 2 + 0.2 and (abs(x) > LANES / 2 - 0.5 or along % 4 < 1.5):
                        gray = 0.9
            for i in range(VEHICLES):
                t = traffic[i]
                if t[7] == 0 or t[1] + t[3] / 2 < car[2]:
                    continue
                # Where the ray enters and leaves the box, along s, x then y.
                near, last, face = t[1] - t[3] / 2 - car[2], t[1] + t[3] / 2 - car[2], 1.0
                left, right = t[0] - WIDE / 2 - car[0], t[0] + WIDE / 2 - car[0]
                if aside < 0:
                    left, right = right, left
                if left / aside > near:
                    near, face = left / aside, 0.7
                last = min(last, right / aside)
                low, top = -eye, t[4] - eye
                if slope < 0:
                    low, top = top, low
                if low / slope > near:
                    near, face = low / slope, 1.25
                last = min(last, top / slope)
                if near < last and 0 < near < far:
                    far, gray = near, SHADES[i % len(SHADES)] * face
                    who[row, column] = i
            out[row, column] = gray + (0.75 - gray) * (far / (far + 60)) if far < 1e9 else gray


@njit
def sheets(car, out):
    """Two more pictures for the CNN, made of the height and place of the camera, which Zoom knows: how close the road is
    at each dot, and where across the road. The sky counts as the end of the road."""
    eye = car[1] + HIGH
    for row in range(ROWS):
        slope = tilt(car) - (row + 0.5) / ROWS * FIELD[1]
        far = min(30.0, eye / -slope) if slope < 0 else 30.0
        for column in range(COLUMNS):
            aside = (column + 0.5 - COLUMNS / 2) / (COLUMNS / 2) * FIELD[0]
            out[0, row, column] = 2 / (1 + far / 6) - 1
            out[1, row, column] = min(3.0, max(-3.0, car[0] + aside * far)) / 2
