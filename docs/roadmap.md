# Roadmap

One pull request per feature, in this order.

- [ ] Core loop: simulation, handoffs, recording, scoring, six deciders
- [ ] Street view: 3D street, the car's own view, simulation in the background
- [ ] Workspace: swapping, stats, "Explain this decision", templates, saved runs
- [ ] Real seeing: a realistic car camera, detection and free-road networks, pixels to metres
- [ ] More situations that test detection and identification, chosen from the scenario menu
- [ ] Your own seeing and deciding models in Python
- [ ] Fairer comparison: the same setups over several seeds
- [ ] End-to-end: one model that sees and decides

Not planned: weather, night, hills, accounts, and training a model inside the site.

## Known limits

- "Copy the average" and "Diffusion" work from example drives made up on the spot. They
  show how those methods behave, but no network has been trained.
- "Lidar clusters" finds that something is there, not what it is.
- YOLOv10 is AGPL-3.0. Check what that asks for before making the site public.
- The camera looks forward only, so cars coming from behind need lidar.
