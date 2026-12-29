from lab import slide_to


def decide(seen, car, options):
    # seen.objects: things with kind, x, y, length, width, vx, vy
    # seen.lanes:   lane lines with points
    # car:          speed, steering, time, road_y
    path = slide_to(car, 0)      # stay in the middle lane
    return path, 8.0             # a path in metres, and a speed in metres per second
