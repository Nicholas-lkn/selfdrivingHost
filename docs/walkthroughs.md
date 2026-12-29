# Walkthroughs

Five short experiments to try in the lab. Each takes a few minutes. The same street number and
setup always drive the same way, so you should see the same results as in the pictures.

Start the site first with `npm install` and `npm run dev`, then open the address it prints.

1. [Why copying the average driver fails](#1-why-copying-the-average-driver-fails)
2. [Look inside one decision](#2-look-inside-one-decision)
3. [Find out what a camera cannot see](#3-find-out-what-a-camera-cannot-see)
4. [Check whether one planner is really better](#4-check-whether-one-planner-is-really-better)
5. [Write your own planner in Python](#5-write-your-own-planner-in-python)

## 1. Why copying the average driver fails

A truck blocks the middle lane. Both sides are open, and half of the example drivers go left while
the other half go right.

1. Choose the scenario **Parked truck**. Leave **Perfect sight** on, so nothing that goes wrong can
   be blamed on seeing.
2. Under Deciding, pick **Copy the average**, then press **Restart**.

![The car has stopped just behind the truck. The sign says: It got stuck and gave up.](images/average-stuck.jpg)

The average of "go left" and "go right" is "go straight", so the car heads for the truck. The
emergency brake keeps it from crashing, and it gives up after 40 of 88 metres.

3. Now pick **Diffusion** and watch the same street again.

![The car steers left around the truck, with the paths it considered drawn in green.](images/diffusion.jpg)

Diffusion starts from noise and settles on one side instead of blending both. It goes left and
finishes in 12.5 s.

**Try next:** go back to Copy the average and set "Answers it may give" to 3. Left and right can
then stay separate answers, and it finishes in 12.3 s.

## 2. Look inside one decision

1. With Diffusion on Parked truck, pause at about 2.4 s.
2. Press **Explain this decision**, then **Next step** a few times.

![The explanation panel lists eight steps with less noise in each, and shows that every path goes left.](images/explain.jpg)

Each step has less noise than the one before, from 1.6 m down to 0.3 m. The bars show how the
choice splits between left, straight on, right and stop. The sliders under "Try breaking it" work
the decision out again with other settings, without changing the recorded run.

3. Press **Back to driving**, then **See the code** under Diffusion.

![The code view shows how Diffusion works in five steps, above the code that is running.](images/code.jpg)

This is the code the page is running, with your slider values beside it.

## 3. Find out what a camera cannot see

1. On **Parked truck**, turn off Perfect sight and turn on **YOLOv10 nano** and **TwinLiteNet**.
   Under Deciding, pick **Sample and score**.

![The car's camera picture with boxes drawn by YOLOv10 nano and free road marked by TwinLiteNet.](images/camera-truck.jpg)

The corner picture is what the networks really got, with what they marked on it. The car goes right
and finishes in 11.1 s. Seeing is far from perfect: it found 88% of the things in view and named 59%
of those right, with 6 false alarms.

2. Now choose **Traffic from behind** and keep everything else the same.

![The car has pulled left into a car coming from behind. The sign says: It hit the car.](images/camera-traffic.jpg)

It pulls out to the left and hits a car after 25 metres. The camera only looks forward, so nothing
told the planner that a faster car was there.

3. Turn on **Lidar clusters** as well, and press **Restart**.

![With lidar on, the car coming from behind has a box around it, and the car stays in its lane.](images/camera-lidar.jpg)

Lidar looks all the way around. Now the car behind has a box, so the planner stays in its lane, lets
the traffic pass, and then goes. It finishes in 16.1 s.

These networks need a graphics card to keep up. Without one the drive plays slowly, but it should end the
same way.

## 4. Check whether one planner is really better

One drive can be lucky. The Compare page drives several setups over the same streets.

1. Choose the scenario **Person steps out**, and under Seeing leave only **Lidar clusters** on.
2. Open **Compare**. It starts with Diffusion, If-then rules and Sample and score.
3. Set "Streets each" to 20 and press **Drive them all**.

![The Compare page with a row for each setup and a dot for every drive.](images/compare.jpg)

| Deciding | Finished | Hit something | Middle time to finish |
| --- | --- | --- | --- |
| Diffusion | 13 of 20 | 7 | 11.1 s |
| If-then rules | 19 of 20 | 1 | 15.0 s |
| Sample and score | 20 of 20 | 0 | 11.1 s |

The page also says how far to trust a gap. Seven streets between Diffusion and Sample and score is
very unlikely to be luck. One street between If-then rules and Sample and score could be, so that
one needs more streets. The check is a two-sided sign test on the streets where only one of the
two finished.

**Try next:** press a red dot to watch that exact crash.

## 5. Write your own planner in Python

1. Go back to **Parked truck** with **Perfect sight**, and press **Write your own in Python** under
   Deciding.
2. In "Start from", pick **Score many paths**. Press **Save and drive**.

![The Python editor beside the street. The car follows the path that the code scored as cheapest.](images/python.jpg)

About twenty lines of Python try 15 positions across the road at three speeds, and drive the
cheapest. The green lines are the paths the code passed to `show()`, and the sign is what it passed
to `say()`. It finishes in 11.1 s and passes the truck with 1.2 m to spare.

**Try next:** change `options.care / max(gap, 0.1)` and see how close the car is willing to go. Your
model also shows up in the Compare page, next to the built-in ones.
