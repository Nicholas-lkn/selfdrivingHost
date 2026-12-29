# The end-to-end network

`public/models/endtoend.onnx` was trained for this site by copying a planner. It has about two
million learned numbers. Code that uses it: `src/core/end-to-end.ts`.

## What goes in and out

- In: the lower part of the camera picture at half size (320 by 112), the same from 0.3 s
  earlier, the speed and the steering angle.
- Out: 20 paths with a speed and a share of the vote each, and a map of free road.

The 20 paths start from 20 typical ones, found by grouping the teacher's own drives. The
network picks among them and bends them. That way "left" and "right" stay two answers, and are
not averaged into driving straight on. The map of free road is there because learning it too
makes the picture part of the network learn faster. Nothing drives by it.

## How it was trained

1. The teacher, "Sample and score" with 0.7 m of space around things, drove the eight situations
   and random mixes of them. It was pushed off its path now and then, so there are examples of
   getting back.
2. The teacher sees positions exactly, but not people the camera cannot see. Otherwise the
   network would be asked to react to something that is not in its picture. It also keeps an
   extra half metre away from people.
3. The network then drove by itself while the teacher kept saying what it would do. Those
   pictures were added and training went on. This was done twice. Copying alone is not enough:
   small mistakes lead to places the teacher never went.

Pictures were mirrored and changed in brightness at random. Everything ran on a four-core
processor. Street numbers 1 to 100 were never used for training, so results there are fair.

## How well it drives

Whole drives with the real networks and camera, nothing on but the setup named:

| Setup | Streets 4 to 8 of all eight situations | Streets 4 and 5 only |
| --- | --- | --- |
| End-to-end | 39 of 40 finished, 1 crash | 16 of 16 |
| YOLOv10 nano + TwinLiteNet, Sample and score | not driven | 12 of 16, 4 crashes |

Streets 1 to 3 were used to choose between training rounds (16, 21, then 24 of 24 finished),
so they are left out. This is not an even contest: end-to-end practised these eight situations
with things in other places, and the other two networks have only ever seen real photos.

## Known limits

- It has not been tested on situations it never practised.
- It only knows this simulator. It would not work on real photos.
- The camera looks forward, so it cannot know about cars coming from behind.
- It cannot say why it chose a path, or what it saw.
