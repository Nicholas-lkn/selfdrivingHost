# Roadmap

One pull request per feature, in this order.

| Feature | Pull request |
| --- | --- |
| Core loop: simulation, handoffs, recording, scoring, six deciders | #1 |
| Street view: 3D street, the car's own view, simulation in the background | #2 |
| Workspace: swapping, stats, "Explain this decision", templates, saved runs | #3 |
| Real seeing: a realistic car camera, detection and free-road networks, pixels to metres | #4 |
| More situations that test detection and identification, and a recognition score | #5 |
| Remove the build plugin with vulnerable packages | #6 |
| Your own seeing and deciding models in Python | #7 |
| Compare setups over many streets, and say when a gap could be luck | #8 |
| Space around recognized things, an emergency brake, and planners that know how slowly the car turns | #10 |
| See the code behind every built-in model, and what it computes step by step | #11 |
| End-to-end: one trained network that sees and decides | #13 |
| New look based on road signs, and a workspace that fits one window | #9 |
| A cloud pipeline to train a detector that knows cyclists, cargo and barriers | #12 |
| The trained detector as another way of seeing | after its first cloud run |

Not planned: weather, night, hills, accounts, and training a model inside the site.
Training happens outside it, see [training/README.md](../training/README.md).

## Known limits

- Someone who steps out from behind a parked van can still be hit when only lidar is on: they
  come into view too late for some ways of deciding to stop.
- "Copy the average" and "Diffusion" work from example drives made up on the spot. They
  show how those methods behave, but no network has been trained. "End-to-end" is the one that is.
- "Lidar clusters" finds that something is there, not what it is.
- YOLOv10 is AGPL-3.0. Check what that asks for before making the site public.
- Seen from behind, a cyclist is usually named a person: the bicycle is too thin to spot.
- The camera looks forward only, so cars coming from behind need lidar.
