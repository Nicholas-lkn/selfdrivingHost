# Self-driving lab

A browser lab for learning how self-driving cars see and decide. A simulated car
drives down a street and has to choose a path. You swap how it **sees** and how it
**decides**, at any moment, and watch the choice change.

It is for people who know some Python and computer vision and want to experiment.
Everything runs in the browser. There is no server and no account.

## How it fits together

Everything swappable talks through three handoffs, defined in `src/core/types.ts`:

| Handoff | From | To | Holds |
| --- | --- | --- | --- |
| Frame | the simulated sensors | a seeing model | camera, lidar, speed |
| Scene | seeing models, merged | a deciding model | objects, lanes, free road |
| Plan | a deciding model | steering and braking | path, speed, paths considered |

Positions are in metres from the car, x forward and y to the left.

`src/core` is the simulation. It never touches the page, so it also runs in tests.

- `world.ts`: the scenarios, written as plain data
- `seeing.ts`, `deciding.ts`: the models to choose from
- `imagine.ts`: drives a path in mind, with the same steering and brakes as the real car
- `brake.ts`: the emergency brake, a last check on every plan
- `end-to-end.ts`: one network that fills both the seeing and the deciding slot
- `camera-models.ts`, `pixels.ts`: networks on the camera picture, and turning pixels into metres
- `sim.ts`: the loop, the recorder and the scoring
- `explain.ts`: works out a recorded decision again, step by step
- `compare.ts`: sums up drives, and tells a real gap from a lucky one

- `own.ts`: turns someone's Python file into a seeing or deciding model

`src/python` runs that Python (Pyodide) in its own worker, so a loop that never ends can be
stopped. `lab.py` holds the helpers people import. `src/engine` runs simulations in a Web Worker. `src/view` draws a recording with three.js.
`src/ui` is the page around it, in Preact. "See the code" shows the files in `src/core` as they
are, so only the short steps in `src/ui/source.ts` need care when a model changes.

One seed controls all chance, so the same seed and setup always drive the same way.

## Commands

Needs Node 22 or newer.

```sh
npm install
npm run dev          # open the address it prints
npm run build        # a static site in dist/, for any web server
npm test             # all tests
npm run typecheck
npm run bench        # every decider on every scenario; add "-- lidar 5" for lidar, five seeds
npm run pictures     # labelled pictures for training
```

## The networks

| File in `public/models` | What it finds | Source | Licence |
| --- | --- | --- | --- |
| `yolov10n.onnx` | cars, trucks, people | [THU-MIG/yolov10](https://github.com/THU-MIG/yolov10) | AGPL-3.0 |
| `twinlitenet.onnx` | lanes, free road | [TwinLiteNet](https://github.com/chequanghuy/TwinLiteNet), converted to ONNX | MIT |
| `endtoend.onnx` | paths, straight from the picture | trained for this site, see `docs/end-to-end.md` | same as this repository |

AGPL-3.0 asks you to share the source of a site that uses it with the people who visit it.
Settle that before making this public.

They run with ONNX Runtime Web, on the graphics card through WebGPU when the browser has it.
On the processor alone a drive plays many times slower than real time. The car's camera
picture is drawn in code (`src/view/lifelike.ts`), because the first two were trained on
photos and miss vehicles drawn as plain boxes.

## Your own models

Press "Write your own in Python" under Seeing or Deciding. A deciding model is one function:

```python
from lab import slide_to

def decide(seen, car, options):
    return slide_to(car, 0), 8.0      # a path in metres, and a speed in metres per second
```

A seeing model is `see(frame, options)` and returns `Seen(...)`. The editor lists everything
you can use, and `src/python/starters` holds the examples. NumPy and OpenCV are in
`public/python`. SciPy, scikit-learn and the rest of Pyodide's packages download from
jsDelivr when you import them. PyTorch does not run in a browser.

## Training a network

`training/` makes labelled pictures with the simulator and trains a detector on them, on your own
computer or on Google Cloud. [training/README.md](training/README.md) walks through every step.

What comes next is in [docs/roadmap.md](docs/roadmap.md).
