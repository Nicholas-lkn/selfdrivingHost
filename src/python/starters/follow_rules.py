from lab import slide_to, closest_gap, say, memory

OPTIONS = {"look_ahead": (10, 45, 28)}
LANES = {"left": 3.5, "middle": 0.0, "right": -3.5}


def decide(seen, car, options):
    """Stay in a lane until something blocks it, then take a free lane next to it."""
    lane = memory.get("lane", "middle")          # memory lasts for one run

    def is_free(name):
        path = slide_to(car, LANES[name])
        return closest_gap(path, seen.objects, seconds=options.look_ahead / 8) > 0.3

    if not is_free(lane):
        for other in LANES:
            if abs(LANES[other] - LANES[lane]) < 4 and other != lane and is_free(other):
                lane = other
                break
        else:
            say("No lane is free, so slow down.")
            return slide_to(car, LANES[lane]), 1.0
    memory["lane"] = lane
    say(f"The {lane} lane is free.")
    return slide_to(car, LANES[lane]), 8.0
