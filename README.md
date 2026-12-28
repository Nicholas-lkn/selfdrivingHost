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
- `sim.ts`: the loop, the recorder and the scoring
- `explain.ts`: works out a recorded decision again, step by step

`src/engine` runs simulations in a Web Worker. `src/view` draws a recording with three.js.
`src/ui` is the page around it, in Preact.

One seed controls all chance, so the same seed and setup always drive the same way.

## Commands

Needs Node 22 or newer.

```sh
npm install
npm run dev          # open the address it prints
npm run build        # one self-contained page in dist/index.html
npm test             # all tests
npm run typecheck
npm run bench        # every decider on every scenario; add "-- lidar 5" for lidar, five seeds
```

What comes next is in [docs/roadmap.md](docs/roadmap.md).
