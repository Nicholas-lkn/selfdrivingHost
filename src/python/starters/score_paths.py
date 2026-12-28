import numpy as np
from lab import slide_to, closest_gap, show, say

# Each option becomes a slider: (lowest, highest, start)
OPTIONS = {"care": (0, 10, 4), "pace": (2, 10, 8)}


def decide(seen, car, options):
    """Try many paths, score each one, drive the cheapest."""
    best, best_cost = None, np.inf
    for offset in np.linspace(-3.5, 3.5, 15):
        for speed in (options.pace, options.pace / 2, 0):
            path = slide_to(car, offset)
            gap = closest_gap(path, seen.objects, speed)
            cost = options.care / max(gap, 0.1) + 0.3 * abs(offset) + 2 * (options.pace - speed)
            if gap < 0.2:
                cost += 100
            show(path, cost, speed)
            if cost < best_cost:
                best, best_cost = (path, speed), cost
    say(f"The cheapest path costs {best_cost:.1f}.")
    return best
