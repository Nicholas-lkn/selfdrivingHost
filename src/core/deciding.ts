/* The built-in ways of deciding. Each works on a road-aligned view of what was seen
   and hands back a plan in the car's own frame. */
import { CAR, clearance, hermite, onRoad, POINTS, ROAD, roadView, side, slideTo, slopeOf, SPACING, throughKnots, yAt } from './road';
import { PILOT_DECIDES } from './end-to-end';
import { imagine } from './imagine';
import type { RoadObject, RoadView, Side } from './road';
import { clamp, lerp } from './math';
import { option } from './option';
import type { Candidate, DecidingModel, Memory, Options, Plan, Point, Rng, Stage } from './types';

interface Input { ego: RoadView['ego']; obs: RoadObject[]; random: Rng; dt: number }
type Planner = (input: Input, options: Options, memory: Memory) => Plan;

/** Wrap a road-frame planner so it speaks the Scene and Plan handoffs. */
const onTheRoad = (plan: Planner): DecidingModel['decide'] => (seen, car, options, memory, random) => {
  const view = roadView(seen, car), p = plan({ ego: view.ego, obs: onRoad(view.objects), random, dt: car.dt }, options, memory);
  const move = <T extends { path: Point[] }>(c: T) => ({ ...c, path: view.toCar(c.path) });
  return {
    ...p, path: view.toCar(p.path), candidates: p.candidates?.map(move), explored: p.explored?.map(view.toCar),
    stages: p.stages?.map(s => ({ ...s, candidates: s.candidates.map(move), path: s.path && view.toCar(s.path), explored: s.explored?.map(view.toCar) })),
  };
};

const WORD: Record<Side, string> = { left: 'left', right: 'right', straight: 'straight on', stop: 'to a stop' };
const SAY: Record<Side, string> = { left: 'Going left', right: 'Going right', straight: 'Staying in lane', stop: 'Stopping' };
const say = (path: Point[], speed: number) => SAY[side(path, speed)];
/** Turn costs into weights that add up to 1. A low temperature trusts only the best. */
function softmin(costs: number[], temperature: number) {
  const m = Math.min(...costs), w = costs.map(c => Math.exp(-(c - m) / temperature)), t = w.reduce((a, b) => a + b, 0);
  return w.map(v => v / t);
}
const reweigh = (list: Candidate[], w: (c: Candidate, i: number) => number) => list.map((c, i) => ({ path: c.path, speed: c.speed, weight: w(c, i) }));

/** The same things with only a sliver of margin, for when the full one leaves no way through. */
const squeeze = (obs: RoadObject[]) => obs.map(o => { const m = o.margin ?? 0, cut = Math.max(0, m - 0.1); return { ...o, len: o.len - 2 * cut, wid: o.wid - 2 * cut, margin: m - cut }; });

/* ---------- 1. If-then rules ---------- */
const LANE: Record<string, string> = { '3.5': 'Left lane', '0': 'Middle lane', '-3.5': 'Right lane' };
const rules: Planner = ({ ego, obs }, opt, mem) => {
  const nearest = ROAD.lanes.reduce((a, b) => (Math.abs(b - ego.y) < Math.abs(a - ego.y) ? b : a));
  mem.target ??= 0;
  const inLane = (o: RoadObject, y: number) => Math.abs(o.y - y) < o.wid / 2 + 1.05;
  const lead = (y: number) => {
    let gap = 99, speed = 0;
    for (const o of obs) { const d = o.x - o.len / 2 - ego.x - CAR.length / 2; if (d > -2 && inLane(o, y) && d < gap) { gap = d; speed = o.vx; } }
    return { gap, speed };
  };
  const L = Math.max(8, ego.speed * 2);
  const problem = (y: number) => {
    if (y === mem.target) return lead(y).gap < opt.look && lead(y).speed < 4 ? 'blocked ahead' : '';
    if (Math.abs(y - nearest) > 4) return 'two lanes away';
    if (!opt.allow) return 'lane changes are off';
    if (lead(y).gap < (lead(y).speed < 4 ? opt.look + 5 : L + 4)) return 'blocked ahead';
    for (const o of obs) if (inLane(o, y) && o.x < ego.x + 5 && ego.x - o.x - (o.len + CAR.length) / 2 < (o.vx > 1 ? 4 + Math.max(0, o.vx - ego.speed + 1) * 3 : 0.3)) return 'car alongside or behind';
    return imagine(slideTo(ego, y, L), ego, Math.max(ego.speed, 3), obs, 2.6).clearance < 0.15 ? 'too tight to turn' : '';
  };
  const checks = ROAD.lanes.map(y => ({ y, why: problem(y) })), settled = Math.abs(ego.y - mem.target) < 0.7, here = checks.find(c => c.y === mem.target)!;
  if (settled && here.why) { const go = checks.find(c => c.y !== mem.target && !c.why); if (go) mem.target = go.y; }
  else if (settled && mem.target !== 0 && !checks[1].why && lead(0).gap > 40) mem.target = 0;
  // Brake for whatever is ahead in the lane it is in, and in the lane it is heading for.
  const a = lead(mem.target), b = settled ? a : lead(ego.y), path = slideTo(ego, mem.target, L);
  const safe = settled || imagine(path, ego, ego.speed, obs, 2.6).hitTime > 9, block = a.gap < b.gap || safe ? a : b;
  const speed = Math.min(ROAD.cruise, Math.max(0, block.speed) + Math.sqrt(2 * 2.2 * Math.max(0, block.gap - 14)));
  let crawl = !settled && safe ? Math.max(speed, 3) : speed;
  // Someone on foot in our way or walking into it: stop short of them, whatever lane we want.
  const walker = obs.find(o => o.wid - 2 * (o.margin ?? 0) < 1.2 && o.vx < 1.5 && o.x > ego.x && o.x - ego.x < 32 && (Math.abs(o.y - ego.y) < 2.4 || (Math.abs(o.vy) > 0.3 && Math.abs(o.y + o.vy * 0.8 - ego.y) < 3.2 && (o.y - ego.y) * o.vy < 0)));
  if (walker) crawl = Math.min(crawl, Math.sqrt(2 * 3 * Math.max(0, walker.x - ego.x - CAR.length / 2 - 4)));
  const candidates = checks.map(c => ({ path: slideTo(ego, c.y, L), speed: c.y === mem.target ? crawl : ROAD.cruise, weight: c.y === mem.target ? 1 : 0 }));
  const name = LANE[String(mem.target)], changing = Math.abs(ego.y - mem.target) >= 0.7;
  return {
    path, speed: crawl, candidates,
    reason: walker ? 'Someone is crossing, so stop and wait.' : crawl < 0.8 ? 'Waiting. No rule allows a move.' : changing ? `Changing to the ${name.toLowerCase()}.` : here.why && a.gap < 40 ? `${name} ${here.why}, slowing down.` : `${name} is free, keep going.`,
    stages: [
      { text: 'It looks at three options, one per lane.', candidates: reweigh(candidates, () => 0.5) },
      ...checks.map((c, i) => ({ text: `${LANE[String(c.y)]}: ${c.why || 'free'}.`, candidates: reweigh(candidates, (_, j) => (j === i ? 1 : 0.08)) })),
      { text: `The first rule that fits wins: ${name.toLowerCase()}, ${crawl.toFixed(1)} m/s.`, candidates, path },
    ],
  };
};

/* ---------- 2. Sample and score ---------- */
const sample: Planner = ({ ego, obs }, opt, mem) => {
  const list: (Candidate & { y: number; cost: number; crash: boolean })[] = [];
  for (const L of [Math.max(9, ego.speed * 1.5), Math.max(14, ego.speed * 2.9)]) for (let y = -3.9; y < 4; y += 0.65) for (const speed of [ROAD.cruise, 5, 2.5, 0]) {
    const path = slideTo(ego, y, L), r = imagine(path, ego, speed, obs), crash = r.hitTime < 9;
    const cost = opt.safety * 2.2 * r.closeness + (opt.progress * 2.5 * Math.max(0, 35 - r.travelled)) / 35 + opt.comfort * (r.bend * 0.12 + ((y - ego.y) ** 2 / L) * 0.1)
      + (opt.lane * Math.abs(y)) / 9 + (crash ? 60 + 40 / (1 + r.hitTime) : 0) + (r.tight && 4 + 10 * r.tight) + 20 * r.offRoad + (mem.y === undefined ? 0 : 0.12 * Math.abs(y - mem.y));
    list.push({ path, speed, y, cost, crash, weight: 0 });
  }
  softmin(list.map(c => c.cost), 0.6).forEach((w, i) => (list[i].weight = w));
  const best = list.reduce((a, b) => (b.cost < a.cost ? b : a)), mine = side(best.path, best.speed);
  mem.y = best.y;
  const rivals = new Map<Side, (typeof list)[0]>();
  for (const c of list) { const k = side(c.path, c.speed), r = rivals.get(k); if (!r || c.cost < r.cost) rivals.set(k, c); }
  const rival = [...rivals].filter(e => e[0] !== mine).sort((a, b) => a[1].cost - b[1].cost)[0], what = say(best.path, best.speed);
  return {
    path: best.path, speed: best.speed, candidates: list,
    reason: `${what} costs ${best.cost.toFixed(1)}.` + (rival ? ` Next best is ${WORD[rival[0]]} at ${rival[1].crash ? 'a crash' : rival[1].cost.toFixed(1)}.` : ''),
    stages: [
      { text: `Draw ${list.length} possible moves: sideways offsets, turn lengths and speeds.`, candidates: reweigh(list, () => 0.3) },
      { text: `Throw out the ${list.filter(c => c.crash).length} that would hit something.`, candidates: reweigh(list, (_, i) => (list[i].crash ? 0 : 0.4)) },
      { text: 'Score the rest on space, time, smoothness and lane.', candidates: list },
      { text: `Drive the cheapest. ${what}, cost ${best.cost.toFixed(1)}.`, candidates: list, path: best.path },
    ],
  };
};

/* ---------- 3. Grid search ---------- */
const astar: Planner = (input, opt, mem) => {
  const { ego, obs } = input;
  const NX = POINTS, NY = 17, dy = 0.5, X = (i: number) => ego.x + i * SPACING, Y = (j: number) => (j - 8) * dy, key = (i: number, j: number) => i * NY + j;
  const gap = (x: number, y: number, real = false) => clearance(x, y, 0, obs, 0, real);
  const j0 = clamp(Math.round(ego.y / dy) + 8, 0, NY - 1), size = (NX + 1) * NY;
  const g = new Float64Array(size).fill(1e9), from = new Int16Array(size).fill(-1), done = new Uint8Array(size), open: [number, number, number][] = [[0, 0, j0]], explored: Point[][] = [];
  let end: [number, number] | null = null, far: [number, number] = [0, j0], farG = 0;
  g[key(0, j0)] = 0;
  while (open.length) {
    let b = 0; for (let k = 1; k < open.length; k++) if (open[k][0] < open[b][0]) b = k;
    const [, i, j] = open.splice(b, 1)[0], me = key(i, j);
    if (done[me]) continue;
    done[me] = 1;
    if (from[me] >= 0) { const q = from[me]; explored.push([[X(Math.floor(q / NY)), i === 1 ? ego.y : Y(q % NY)], [X(i), Y(j)]]); }
    if (i > far[0] || (i === far[0] && g[me] < farG)) { far = [i, j]; farG = g[me]; }
    if (i === NX) { end = [i, j]; break; }
    for (let d = -2; d <= 2; d++) {
      const nj = j + d; if (nj < 0 || nj >= NY) continue;
      const y = Y(nj), c = Math.min(gap(X(i + 1), y), gap((X(i) + X(i + 1)) / 2, (y + Y(j)) / 2));
      // The car may already stand inside a margin, so the first steps only have to miss the thing itself.
      if (i < 2 ? Math.min(gap(X(i + 1), y, true), gap((X(i) + X(i + 1)) / 2, (y + Y(j)) / 2, true)) < 0.02 : c < 0.02) continue;
      const cost = g[me] + Math.hypot(SPACING, d * dy) + d * d * 0.12 + 0.05 * Math.abs(y) + 1.2 * Math.exp(-c / 0.4), k = key(i + 1, nj);
      if (cost < g[k]) { g[k] = cost; from[k] = me; open.push([cost + opt.greed * (NX - i - 1) * SPACING, i + 1, nj]); }
    }
  }
  if (!end && obs.some(o => (o.margin ?? 0) > 0.1)) {
    const closer = astar({ ...input, obs: squeeze(obs) }, opt, mem) as Plan;
    return { ...closer, reason: `${closer.reason} The full margin does not fit, so it goes closer.` };
  }
  const last = end ?? far;
  let ys: number[] = [];
  for (let k = key(...last); k >= 0; k = from[k]) ys.unshift(Y(k % NY));
  ys[0] = ego.y; while (ys.length <= NX) ys.push(ys[ys.length - 1]);
  for (let n = 0; n < 3; n++) ys = ys.map((y, i) => (i === 0 || i === NX ? y : (ys[i - 1] + 2 * y + ys[i + 1]) / 4));
  const path = ys.map((y, i) => [X(i), y] as Point);
  let bend = 0; for (let i = 1; i < 9; i++) bend = Math.max(bend, Math.abs(ys[i] - ys[i - 1]) / SPACING);
  const speed = end ? (bend > 0.3 ? 5 : ROAD.cruise) : Math.min(ROAD.cruise, Math.sqrt(5 * Math.max(0, last[0] * SPACING - 12)));
  const chosen = [{ path, speed, weight: 1 }];
  return {
    path, speed, explored, candidates: chosen,
    reason: end ? `${say(path, speed)}. Searched ${explored.length} cells to find it.` : `No way through yet. Searched ${explored.length} cells.`,
    stages: [
      ...[0.2, 0.5, 1].map(f => ({ text: `Spread out from the car over a grid. ${Math.round(explored.length * f)} cells checked.`, candidates: [], explored: explored.slice(0, Math.ceil(explored.length * f)) })),
      { text: end ? 'Trace back from the far end for the shortest safe route.' : 'Every route is blocked, so it aims for the furthest cell and slows.', candidates: [], explored, path },
      { text: 'Smooth out the grid corners and drive it. Things that move are treated as if they stand still.', candidates: chosen, path },
    ],
  };
};

/* ---------- 4. Weighted rollouts ---------- */
const mppi: Planner = ({ ego, obs, random }, opt, mem) => {
  const K = 6, D = (POINTS * SPACING) / K, base = Array.from({ length: K }, (_, i) => (mem.path ? clamp(yAt(mem.path, ego.x + (i + 1) * D), -4, 4) : 0));
  const list: (Candidate & { knots: number[]; cost: number })[] = [];
  for (let n = 0; n < opt.count; n++) {
    let knots: number[];
    if (n === 0) knots = base;
    else if (n % 3 === 0) { const y = random.range(-3.9, 3.9), at = random.range(0.5, 2.5); knots = base.map((_, i) => lerp(ego.y, y, clamp((i + 1) / at, 0, 1))); }
    else { const a = random.normal() * opt.spread, b = random.normal() * opt.spread; knots = base.map((v, i) => { const u = i / (K - 1); return clamp(v + a * Math.sin(Math.PI * Math.min(1, u + 0.3)) + b * u * 0.8 + random.normal() * opt.spread * 0.12, -4.1, 4.1); }); }
    const speed = n % 12 === 5 ? 0 : clamp((mem.speed ?? ROAD.cruise) + random.normal() * 2.5 + 0.8, 0, ROAD.cruise), path = throughKnots(ego, knots), r = imagine(path, ego, speed, obs);
    const change = knots.reduce((s, y, i) => s + Math.abs(y - base[i]), 0) / K;
    list.push({ path, speed, knots, weight: 0, cost: (r.hitTime < 9 ? 40 + 30 / (1 + r.hitTime) : 0) + (r.tight && 3 + 6 * r.tight) + 9 * r.closeness + (7 * (35 - r.travelled)) / 35 + r.bend * 0.5 + 20 * r.offRoad + (0.25 * knots.reduce((s, y) => s + Math.abs(y), 0)) / K + (mem.path ? 0.15 * change : 0) });
  }
  softmin(list.map(c => c.cost), opt.temperature).forEach((w, i) => (list[i].weight = w));
  const mean = base.map((_, j) => list.reduce((s, c) => s + c.weight * c.knots[j], 0)), speed = list.reduce((s, c) => s + c.weight * c.speed, 0), path = throughKnots(ego, mean);
  mem.path = path; mem.speed = speed;
  const count = Math.max(1, Math.round(1 / list.reduce((s, c) => s + c.weight ** 2, 0)));
  return {
    path, speed, candidates: list, reason: `${say(path, speed)}. About ${count} of ${list.length} rollouts carry the weight.`,
    stages: [
      { text: `Shake the last plan ${list.length} different ways.`, candidates: reweigh(list, () => 0.25) },
      { text: 'Imagine driving each one and add up its cost. Low cost gets a high weight.', candidates: list },
      { text: `Average them by weight. About ${count} really count.`, candidates: list, path },
    ],
  };
};

/* ---------- Stand-in for a driving log ----------
   Human-like drives that fit the scene the car believes it is in. The two "learned"
   methods below average over these, which is what a perfectly trained network would do. */
function demonstrations({ ego, obs, random }: Input, tries: number, steady = false): Candidate[] {
  const out: Candidate[] = [], m = steady ? 0 : slopeOf(ego);
  // These drivers leave 0.3 m by themselves. A safety margin already holds that space.
  const space = Math.max(0.05, 0.3 - Math.max(0, ...obs.map(o => o.margin ?? 0)));
  for (let n = 0; n < tries; n++) {
    const y1 = n % 5 === 0 ? random.normal() * 0.25 : random.range(-3.9, 3.9), s1 = random.range(8, 27), s2 = s1 + random.range(3, 24), s3 = s2 + random.range(12, 18), path: Point[] = [];
    for (let i = 0; i <= POINTS; i++) { const s = i * SPACING; path.push([ego.x + s, s <= s2 ? hermite(ego.y, m, y1, s1, s) : hermite(y1, 0, 0, s3 - s2, s - s2)]); }
    for (const speed of [ROAD.cruise, 4.5]) {
      const r = imagine(path, ego, speed, obs, speed > 5 ? 5.2 : 6);
      if (r.clearance > space && r.hitTime > 9 && r.offRoad < 0.02) { out.push({ path, speed, weight: Math.exp(-(y1 * y1) / 14 - r.bend * 0.9 - (speed < 5 ? 1.2 : 0)) }); break; }
    }
  }
  if (out.length < 3 && obs.some(o => (o.margin ?? 0) > 0.1)) return demonstrations({ ego, obs: squeeze(obs), random, dt: 0 }, tries, steady);
  if (out.length < 3) return [{ path: slideTo(ego, clamp(ego.y, -3.5, 3.5), 12), speed: 0, weight: 1 }];
  const t = out.reduce((s, d) => s + d.weight, 0);
  out.forEach(d => (d.weight /= t));
  return out;
}
function blend(list: Candidate[]): Candidate {
  const t = list.reduce((s, d) => s + d.weight, 0) || 1;
  return { path: list[0].path.map((p, i) => [p[0], list.reduce((s, d) => s + d.weight * d.path[i][1], 0) / t] as Point), speed: list.reduce((s, d) => s + d.weight * d.speed, 0) / t, weight: t };
}

/* ---------- 5. Copy the average driver ---------- */
const imitate: Planner = (input, opt, mem) => {
  const demos = demonstrations(input, 200, opt.heads === 1), shape = (d: Candidate) => [12, 20, 28, 36].map(s => d.path[s / SPACING][1]);
  let groups = [demos];
  if (opt.heads > 1 && demos.length > opt.heads) {
    // Sort the drives into groups (k-means), so left and right can stay separate answers.
    const f = demos.map(shape), order = demos.map((_, i) => i).sort((a, b) => f[a][1] + f[a][2] - f[b][1] - f[b][2]);
    let mid = Array.from({ length: opt.heads }, (_, k) => f[order[Math.round((k * (demos.length - 1)) / (opt.heads - 1))]]), own: number[] = [];
    for (let n = 0; n < 8; n++) {
      own = f.map(p => { let b = 0, bd = 1e9; mid.forEach((c, k) => { const d = c.reduce((s, v, i) => s + (v - p[i]) ** 2, 0); if (d < bd) { bd = d; b = k; } }); return b; });
      mid = mid.map((c, k) => { let t = 0; const s = [0, 0, 0, 0]; f.forEach((p, i) => { if (own[i] === k) { t += demos[i].weight; p.forEach((v, j) => (s[j] += v * demos[i].weight)); } }); return t ? s.map(v => v / t) : c; });
    }
    groups = mid.map((_, k) => demos.filter((_, i) => own[i] === k)).filter(h => h.length);
  }
  const answers = groups.map(blend), score = (a: Candidate) => a.weight - (mem.y === undefined || answers.length < 2 ? 0 : 0.09 * Math.abs(a.path[10][1] - mem.y));
  const best = answers.reduce((a, b) => (score(b) > score(a) ? b : a)), many = opt.heads > 1, n = { left: 0, right: 0, straight: 0, stop: 0 };
  mem.y = best.path[10][1];
  demos.forEach(d => n[side(d.path, d.speed)]++);
  return {
    path: best.path, speed: best.speed, candidates: demos,
    reason: many ? `${say(best.path, best.speed)}, the likeliest of ${answers.length} answer${answers.length > 1 ? 's' : ''}.` : n.left && n.right ? `${n.left} drivers went left, ${n.right} went right. It copies the middle.` : `${say(best.path, best.speed)}, like the average driver.`,
    stages: [
      { text: `Recall how ${demos.length} drivers handled a scene like this.`, candidates: reweigh(demos, () => 0.3) },
      many ? { text: `Sort them into ${answers.length} groups and average each group.`, candidates: answers } : { text: 'Average them into one answer.', candidates: demos, path: best.path },
      { text: many ? 'Drive the likeliest group.' : 'Drive it, even if no real driver ever went that way.', candidates: demos, path: best.path },
    ],
  };
};

/* ---------- 6. Diffusion ---------- */
const diffusion: Planner = (input, opt, mem) => {
  const { ego, random } = input, K = 8, D = (POINTS * SPACING) / K, demos = demonstrations(input, 220), known = demos.map(d => Array.from({ length: K }, (_, i) => d.path[((i + 1) * D) / SPACING][1]));
  const top = 14, low = 0.25, start = mem.path ? Math.exp(lerp(Math.log(top), Math.log(0.9), opt.commit)) : top;
  let x = Array.from({ length: K }, (_, i) => (mem.path ? yAt(mem.path, ego.x + (i + 1) * D) * opt.commit : 0) + start * random.normal()), clean = x, w: number[] = [];
  const stages: Stage[] = [{ text: mem.path && opt.commit > 0 ? 'Start from the last plan with noise added.' : 'Start from pure noise.', candidates: reweigh(demos, () => 0.12), path: throughKnots(ego, x), band: Math.min(start, 3) }];
  for (let n = 0; n < opt.steps; n++) {
    const sigma = start * Math.pow(low / start, opt.steps === 1 ? 0 : n / (opt.steps - 1)), next = n === opt.steps - 1 ? 0 : start * Math.pow(low / start, (n + 1) / (opt.steps - 1));
    // The ideal denoiser: average the known drives, counting those near the noisy path most.
    const lg = known.map((y, i) => Math.log(demos[i].weight + 1e-12) - y.reduce((s, v, j) => s + (v - x[j]) ** 2, 0) / (2 * sigma * sigma)), mx = Math.max(...lg);
    w = lg.map(v => Math.exp(v - mx)); const t = w.reduce((a, b) => a + b, 0); w = w.map(v => v / t);
    clean = x.map((_, j) => known.reduce((s, y, i) => s + w[i] * y[j], 0));
    x = clean.map((c, j) => c + (next / sigma) * (x[j] - c));
    const p = throughKnots(ego, clean);
    stages.push({ text: `Step ${n + 1} of ${opt.steps}, noise ${sigma.toFixed(1)} m. Best guess so far: ${WORD[side(p, 8)]}.`, candidates: reweigh(demos, (_, i) => w[i]), path: p, band: Math.min(next, 3) });
  }
  const path = throughKnots(ego, clean), speed = demos.reduce((s, d, i) => s + w[i] * d.speed, 0), mine = side(path, speed);
  mem.path = path;
  const agree = demos.reduce((s, d, i) => s + (side(d.path, d.speed) === mine ? w[i] : 0), 0);
  return { path, speed, candidates: reweigh(demos, (_, i) => w[i]), uncertainty: Math.min(low * 3, 1), stages, reason: `${say(path, speed)}. ${Math.round(100 * agree)}% of the weight agrees after ${opt.steps} step${opt.steps > 1 ? 's' : ''}.` };
};

export const DECIDING: DecidingModel[] = [
  { id: 'rules', name: 'If-then rules', tag: 'Classic', needs: ['objects', 'lanes'], decide: onTheRoad(rules), formula: 'if blocked and left is free: change left',
    about: 'Fixed rules, checked in order. Easy to follow, but stuck when no rule fits.',
    options: [option('allow', 'Lane changes allowed', 0, 1, 1, 1, '', 'Off means the car can only slow down and wait.'), option('look', 'Clear road needed', 15, 45, 1, 30, 'm', 'A lane counts as free only if it is empty this far ahead.')] },
  { id: 'sample', name: 'Sample and score', tag: 'Classic', needs: ['objects'], decide: onTheRoad(sample), formula: 'best = argmin cost(path)',
    about: 'Draws many paths, scores each one, and drives the cheapest.',
    options: [option('safety', 'Care about space', 0, 10, 0.5, 5, '', 'How much passing close to things costs.'), option('progress', 'Care about speed', 0, 10, 0.5, 4, '', 'How much losing time costs.'), option('comfort', 'Care about smoothness', 0, 10, 0.5, 3, '', 'How much turning sharply costs.'), option('lane', 'Care about the middle lane', 0, 10, 0.5, 2, '', 'How much leaving the middle lane costs.')] },
  { id: 'astar', name: 'Grid search (A*)', tag: 'Classic', needs: ['objects'], decide: onTheRoad(astar), formula: 'f(n) = g(n) + h(n)',
    about: 'Searches a grid of road for the shortest safe route. It treats moving things as if they stood still.',
    options: [option('greed', 'Pull toward the goal', 0, 3, 0.25, 1, '', '0 searches in every direction. 1 is A*. Above 1 is faster but can miss the best path.')] },
  { id: 'mppi', name: 'Weighted rollouts (MPPI)', tag: 'Modern', needs: ['objects'], decide: onTheRoad(mppi), formula: 'path = Σ wᵢ pathᵢ,  wᵢ ∝ exp(−costᵢ / T)',
    about: 'Shakes its last plan many ways, imagines each one, and averages them by how well they went.',
    options: [option('temperature', 'Temperature', 0.05, 6, 0.05, 0.3, '', 'Low trusts the best few rollouts. High blends them all, even ones that disagree.'), option('spread', 'Sampling spread', 0.4, 3.5, 0.1, 1.6, 'm', 'How far rollouts wander from the last plan.'), option('count', 'Rollouts', 20, 300, 20, 160, '', 'More rollouts find better moves but take longer.')] },
  { id: 'imitate', name: 'Copy the average', tag: 'Learned', needs: ['objects'], decide: onTheRoad(imitate), formula: 'path = mean(drivers)',
    about: 'Copies the average of many drivers, even when they disagree.',
    options: [option('heads', 'Answers it may give', 1, 4, 1, 1, '', 'One answer has to average every driver. More answers let left and right stay separate.')] },
  { id: 'diffusion', name: 'Diffusion', tag: 'Learned', needs: ['objects'], decide: onTheRoad(diffusion), formula: 'D(x; σ) = Σ wᵢ yᵢ,  wᵢ ∝ exp(−|x − yᵢ|² / 2σ²)',
    about: 'Starts from noise and cleans it up until one path is left.',
    options: [option('steps', 'Denoising steps', 1, 16, 1, 8, '', 'One step jumps to a blurry average. More steps let it settle on one side.'), option('commit', 'Stick with last plan', 0, 1, 0.05, 0.8, '', '0 starts from pure noise every time, so it can change its mind.')] },
  PILOT_DECIDES,
];
