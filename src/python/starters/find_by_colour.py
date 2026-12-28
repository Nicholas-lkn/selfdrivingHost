import cv2
import numpy as np
from lab import Seen, Box

OPTIONS = {"colour": (20, 250, 145), "brighter": (5, 80, 30), "smallest": (50, 2000, 250)}


def see(frame, options):
    """Classic computer vision: road is grey, so whatever interrupts the grey is in the way."""
    hsv = cv2.cvtColor(frame.image, cv2.COLOR_RGB2HSV)
    colour, light = hsv[..., 1], hsv[..., 2]

    # Learn what road looks like from the patch right in front of the car.
    # Darker than that is still road, because it may be in the shade.
    normal = int(np.median(light[300:350, 260:380]))
    road = (colour < options.colour) & (light < normal + options.brighter)
    road[:190] = False                                       # the sky and buildings are not road
    road = cv2.morphologyEx(road.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((9, 9)))
    lines = (light > 175) & (colour < 40)
    lines[:200] = False

    # Look for holes in the road, inside the wedge where our lanes are.
    wedge = np.zeros_like(road)
    cv2.fillPoly(wedge, [np.array([[295, 195], [345, 195], [639, 330], [639, 359], [0, 359], [0, 330]])], 1)
    holes = ((road == 0) & (wedge == 1) & ~lines).astype(np.uint8)
    holes = cv2.morphologyEx(holes, cv2.MORPH_OPEN, np.ones((5, 5)))
    boxes = []
    for outline in cv2.findContours(holes, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)[0]:
        x, y, w, h = cv2.boundingRect(outline)
        if cv2.contourArea(outline) > options.smallest:
            boxes.append(Box("unknown", x, y, x + w, y + h))
    return Seen(boxes=boxes, road=road)
