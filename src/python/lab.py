"""Helpers for your own models. Everything is in metres from the car: x forward, y to the left."""
import contextlib, io, json, math, pickle, random, traceback
import numpy as np

KINDS = ("car", "truck", "van", "person", "cyclist", "barrier", "cargo", "unknown")

#: Put things here that you want back next time. It starts empty on every run.
memory = {}

_shown, _said = [], [""]


class Thing:
    """Something on or beside the road. x and y are its middle.
    When deciding, length and width already include `margin` metres of extra space on every side."""
    def __init__(self, kind="unknown", x=0.0, y=0.0, length=1.0, width=1.0, heading=0.0, vx=0.0, vy=0.0, confidence=1.0, margin=0.0, **more):
        self.margin = margin
        self.kind, self.x, self.y, self.length, self.width = kind, x, y, length, width
        self.heading, self.vx, self.vy, self.confidence = heading, vx, vy, confidence
    def __repr__(self):
        return f"{self.kind} at ({self.x:.1f}, {self.y:.1f})"


class Box:
    """A box in the camera picture, in pixels. The site works out where it stands on the road."""
    def __init__(self, kind, left, top, right, bottom, score=1.0):
        self.kind, self.left, self.top, self.right, self.bottom, self.score = kind, left, top, right, bottom, score


class Lane:
    def __init__(self, points, confidence=1.0, **more):
        self.points, self.confidence = np.asarray(points, float), confidence


class Grid:
    """The road from above. data[i, j] is 1 where it is free to drive."""
    def __init__(self, x0, y0, cell, data):
        self.x0, self.y0, self.cell, self.data = x0, y0, cell, data
    def is_free(self, x, y):
        i, j = int((x - self.x0) // self.cell), int((y - self.y0) // self.cell)
        return 0 <= i < self.data.shape[0] and 0 <= j < self.data.shape[1] and bool(self.data[i, j])


class Seen:
    """What a seeing model found. Give only the parts you have.
    objects: Things in metres. boxes: Boxes in pixels. lanes: Lanes in metres.
    road and lines: pictures of True and False, the same size as frame.image."""
    def __init__(self, objects=(), boxes=(), lanes=(), road=None, lines=None, free_road=None):
        self.objects, self.boxes, self.lanes, self.road, self.lines, self.free_road = objects, boxes, lanes, road, lines, free_road


class Camera:
    def __init__(self, width, height, focal, mountHeight, mountForward, pitch):
        self.width, self.height, self.focal, self.mount_height, self.mount_forward, self.pitch = width, height, focal, mountHeight, mountForward, pitch
    def to_road(self, u, v):
        """The spot on the road under a pixel, or None at and above the horizon."""
        r, d, c, s = (u - self.width / 2) / self.focal, (v - self.height / 2) / self.focal, math.cos(self.pitch), math.sin(self.pitch)
        down = s + d * c
        if down < 0.004:
            return None
        t = self.mount_height / down
        return self.mount_forward + t * (c - d * s), -r * t


class Options(dict):
    def __getattr__(self, name):
        try:
            return self[name]
        except KeyError:
            raise AttributeError(f'There is no option called "{name}". Add it to OPTIONS at the top.') from None


class _Info:
    def __init__(self, **values):
        self.__dict__.update(values)


def slide_to(car, offset, length=None):
    """A path that slides sideways and then holds. offset is across the road: 0 is the middle lane, 3.5 the left one, -3.5 the right one."""
    length = length or max(9.0, car.speed * 2)
    s = np.arange(25) * 2.0
    u = np.clip(s / length, 0, 1)
    slope = math.tan(max(-0.9, min(0.9, car.road_heading)))
    y = (2 * u**3 - 3 * u**2 + 1) * car.road_y + (u**3 - 2 * u**2 + u) * length * slope + (3 * u**2 - 2 * u**3) * offset - car.road_y
    c, h = math.cos(car.road_heading), math.sin(car.road_heading)
    return np.stack([c * s + h * y, -h * s + c * y], axis=1)


def closest_gap(path, objects, speed=8.0, seconds=4.4):
    """Smallest space in metres between the car and anything, if it drives the path at this speed. Below 0 is a crash. Things keep moving as they do now."""
    objects = list(objects)
    if not objects:
        return 9.0
    path = np.asarray(path, float)
    along = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(path, axis=0).T))])
    t = np.arange(0, seconds + 0.01, 0.2)
    s = np.minimum(t * max(0.0, speed), along[-1] - 0.01)
    x, y = np.interp(s, along, path[:, 0]), np.interp(s, along, path[:, 1])
    heading = np.arctan2(np.interp(s + 0.5, along, path[:, 1]) - np.interp(s - 0.5, along, path[:, 1]), np.interp(s + 0.5, along, path[:, 0]) - np.interp(s - 0.5, along, path[:, 0]) + 1e-9)
    # The car's body is three circles in a row.
    k = np.array([-1.4, 0.0, 1.4])[:, None]
    px, py = (x + np.cos(heading) * k)[..., None], (y + np.sin(heading) * k)[..., None]
    ox, oy, ln, wd, vx, vy, hd = np.array([[o.x, o.y, o.length, o.width, o.vx, o.vy, o.heading] for o in objects], float).T
    dx, dy = px - ox - vx * t[None, :, None], py - oy - vy * t[None, :, None]
    c, h = np.cos(hd), np.sin(hd)
    ax, ay = np.abs(c * dx + h * dy) - ln / 2, np.abs(-h * dx + c * dy) - wd / 2
    gap = np.where((ax <= 0) & (ay <= 0), np.maximum(ax, ay), np.hypot(np.maximum(ax, 0), np.maximum(ay, 0))) - 1.0
    return float(min(9.0, gap.min()))


def show(path, cost=0.0, speed=8.0):
    """Draw a path you considered. Cheaper paths are drawn brighter."""
    _shown.append((np.asarray(path, float).tolist(), float(cost), float(speed)))


def say(text):
    """Put a short reason on the street."""
    _said[0] = str(text)[:160]


# ---------- between your code and the simulator ----------
class _Problem(Exception):
    pass


_loaded = {}


def _load(code, kind, fresh):
    if fresh or code not in _loaded:
        space = {"__name__": "my_model"}
        exec(compile(code, "your code", "exec"), space)
        _loaded.clear() if len(_loaded) > 8 else None
        _loaded[code] = space
    space, name = _loaded[code], "decide" if kind == "deciding" else "see"
    if not callable(space.get(name)):
        raise _Problem(f"A {kind} model needs a function called {name}.")
    return space


def _specs(space):
    out, given = [], space.get("OPTIONS", {})
    if not isinstance(given, dict):
        raise _Problem('OPTIONS must be a dictionary, such as {"care": (0, 10, 4)}.')
    for key, value in given.items():
        if not (isinstance(key, str) and isinstance(value, (tuple, list)) and len(value) == 3 and all(isinstance(v, (int, float)) for v in value) and value[0] <= value[2] <= value[1] and value[0] < value[1]):
            raise _Problem(f'The option "{key}" must be (lowest, highest, start), such as (0, 10, 4).')
        lo, hi, start = value
        whole = all(isinstance(v, int) for v in value) and hi - lo >= 3
        out.append(dict(key=key, label=key.replace("_", " ").capitalize(), min=lo, max=hi, step=1 if whole else max(0.01, round((hi - lo) / 50, 2)), value=start, unit="", help="Your own setting."))
    return out


def _number(v, what):
    try:
        v = float(v)
    except (TypeError, ValueError):
        raise _Problem(f"{what} must be a number, not {v!r}.") from None
    if not math.isfinite(v):
        raise _Problem(f"{what} is {v}. Check for a division by zero.")
    return v


def _path(path, what):
    try:
        path = np.asarray(path, float)
    except (TypeError, ValueError):
        path = np.zeros(0)
    if path.ndim != 2 or path.shape[1] != 2 or len(path) < 2:
        raise _Problem(f"{what} must be a list of at least two (x, y) points in metres.")
    if not np.isfinite(path).all():
        raise _Problem(f"{what} has a point that is not a number. Check for a division by zero.")
    return path.tolist()


def _kind(kind):
    if kind not in KINDS:
        raise _Problem(f'"{kind}" is not a kind the lab knows. Use one of: {", ".join(KINDS)}.')
    return kind


def _mask(mask, shape, what):
    if mask is None:
        return None
    mask = np.asarray(mask)
    if mask.shape != shape:
        raise _Problem(f"{what} must have the shape {shape}, like one colour of frame.image. Yours is {mask.shape}.")
    return (mask > 0).astype(np.uint8).tobytes()


def _decide(space, job, grid):
    seen = job["seen"]
    free = seen["free_road"]
    view = Seen([Thing(**o) for o in seen["objects"]], lanes=[Lane(**l) for l in seen["lanes"]],
                free_road=free and Grid(free["x0"], free["y0"], free["cell"], np.frombuffer(grid, np.uint8).reshape(free["nx"], free["ny"])))
    answer = space["decide"](view, _Info(**job["car"]), Options(job["options"]))
    if not (isinstance(answer, tuple) and len(answer) == 2):
        raise _Problem("decide must return two things: a path and a speed.")
    path, speed = _path(answer[0], "The path"), max(0.0, _number(answer[1], "The speed"))
    shown = [s for s in _shown if math.isfinite(s[1])]
    low = min((s[1] for s in shown), default=0)
    heat = 0.4 * (float(np.median([s[1] for s in shown])) - low) + 1e-6 if shown else 1
    weights = np.exp([-(s[1] - low) / heat for s in shown])
    total = float(weights.sum()) or 1
    return dict(path=path, speed=speed, reason=_said[0], candidates=[dict(path=_path(p, "A shown path"), speed=v, weight=float(w) / total) for (p, _, v), w in zip(shown, weights)]), None, None


def _see(space, job, image, lidar):
    lens = job["camera"]
    frame = _Info(**job["frame"], image=None, camera=None, lidar=np.asarray(lidar).reshape(-1, 2) if lidar is not None else np.zeros((0, 2)))
    shape = None
    if lens:
        shape = (lens["height"], lens["width"])
        frame.camera, frame.image = Camera(**lens), np.asarray(image, np.uint8).reshape(*shape, 4)[..., :3].copy()
    seen = space["see"](frame, Options(job["options"]))
    if isinstance(seen, (list, tuple)):
        seen = Seen(boxes=[s for s in seen if isinstance(s, Box)], objects=[s for s in seen if not isinstance(s, Box)])
    if not isinstance(seen, Seen):
        raise _Problem("see must return Seen(...), for example Seen(objects=[...]).")
    if (seen.road is not None or seen.lines is not None or len(seen.boxes)) and not shape:
        raise _Problem("Boxes, road and lines are marked in the picture, so your code has to use frame.image.")
    fields = ("x", "y", "length", "width", "heading", "vx", "vy", "confidence")
    objects = [dict(kind=_kind(o.kind), **{f: _number(getattr(o, f), f"An object's {f}") for f in fields}) for o in seen.objects]
    boxes = [dict(kind=_kind(b.kind), label=b.kind, **{f: _number(getattr(b, f), f"A box's {f}") for f in ("left", "top", "right", "bottom", "score")}) for b in seen.boxes]
    lanes = [dict(points=_path(l.points if isinstance(l, Lane) else l, "A lane"), confidence=float(getattr(l, "confidence", 1.0))) for l in seen.lanes]
    return dict(objects=objects, boxes=boxes, lanes=lanes), _mask(seen.road, shape, "road"), _mask(seen.lines, shape, "lines")


def _clean(e):
    """The error the way a person needs it: which line of their code, and what went wrong."""
    line = e.lineno if isinstance(e, SyntaxError) and e.filename == "your code" else None
    for f in traceback.extract_tb(e.__traceback__):
        if f.filename == "your code":
            line = f.lineno
    text = str(e) if isinstance(e, _Problem) else f"{type(e).__name__}: {e.msg if isinstance(e, SyntaxError) else e}"
    return dict(error=text, line=line)


def _run(text, first=None, second=None, state=None):
    """Called by the simulator. Returns an answer as JSON, two masks and the memory to hand back next time."""
    job, out = json.loads(text), io.StringIO()
    job.update(job.pop("input"))
    road = lines = kept = None
    _shown.clear(); _said[0] = ""; memory.clear()
    try:
        with contextlib.redirect_stdout(out):
            if state is not None:
                memory.update(pickle.loads(state))
            random.seed(job["seed"]); np.random.seed(job["seed"])
            space = _load(job["code"], job["kind"], state is None)
            if job["type"] == "check":
                answer = dict(options=_specs(space))
            else:
                answer, road, lines = (_decide(space, job, first) if job["kind"] == "deciding" else _see(space, job, first, second))
                try:
                    kept = pickle.dumps(memory)
                except Exception:
                    raise _Problem("Something in memory cannot be kept. Use numbers, text, lists, dictionaries or NumPy arrays.") from None
    except Exception as e:
        answer = _clean(e)
    answer["printed"] = out.getvalue()[-4000:]
    return json.dumps(answer), road, lines, kept
