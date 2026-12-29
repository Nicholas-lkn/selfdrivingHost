import numpy as np
from lab import Seen, Thing

OPTIONS = {"gap": (0.3, 3.0, 1.2), "smallest": (1, 10, 3)}


def see(frame, options):
    """Lidar points that sit close together belong to one thing."""
    points = frame.lidar                                     # one row per laser hit: x, y
    if len(points) < 2:
        return Seen(objects=[])
    jumps = np.hypot(*np.diff(points, axis=0).T) > options.gap
    objects = []
    for group in np.split(points, np.flatnonzero(jumps) + 1):
        if len(group) < options.smallest:
            continue
        low, high = group.min(axis=0), group.max(axis=0)
        length, width = np.maximum(high - low, 0.5)
        if width > 1.4 and length < 4:                       # we only see the near side of a car
            length = 4.5
            high[0] = low[0] + length
        x, y = (low + high) / 2
        objects.append(Thing("unknown", x, y, length, width, confidence=min(1, len(group) / 8)))
    return Seen(objects=objects)
