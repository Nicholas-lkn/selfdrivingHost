/* The loop: sense, see, decide, drive, record, score. No drawing, no clock of its own. */
import { CAR, ROAD, clearance, pad } from './road';
import { makeRng, mixSeed, toLocal, toWorld } from './math';
import { drive } from './drive';
import { emergencyBrake } from './brake';
import { lidar, SCENARIOS, World } from './world';
import { merge, SEEING, Tracker } from './seeing';
import { DECIDING } from './deciding';
import { ownDeciding, ownSeeing } from './own';
import type { CameraImage, Car, DecidingModel, Frame, Marks, Memory, Options, Plan, Point, Run, RunConfig, Scene, Seen, SeeingModel, Setup, Thought } from './types';

export const RUN_VERSION = 2;
export const TICK = 0.05, THINK_EVERY = 2;
const TIME_LIMIT = 40, STUCK_AFTER = 9;

/** Built-in models by name, and own ones from the code the setup carries. */
export const seeingModel = (id: string, setup: Setup): SeeingModel | undefined => { const own = setup.own?.[id]; return SEEING.find(m => m.id === id) ?? (own?.kind === 'seeing' ? ownSeeing(own) : undefined); };
export const decidingModel = (id: string, setup: Setup): DecidingModel | undefined => { const own = setup.own?.[id]; return DECIDING.find(m => m.id === id) ?? (own?.kind === 'deciding' ? ownDeciding(own) : undefined); };
export const defaults = (m: { options: { key: string; value: number }[] }): Options => Object.fromEntries(m.options.map(o => [o.key, o.value]));
export const optionsFor = (m: SeeingModel | DecidingModel, setup: Setup): Options => ({ ...defaults(m), ...setup.options[m.id] });
/** What guards every way of deciding: the space to keep, and whether a last check may brake. */
export interface Care { margin: number; brake: boolean }
/** What new setups start with. Runs and templates from before this existed keep driving without either. */
export const CARE: Care = { margin: 0.5, brake: true };
export const careOf = (s: Setup): Care => ({ margin: s.margin ?? 0, brake: !!s.brake });
export const isMixed = (run: Run) => run.setups.length > 1;
/** The networks a setup has to download. */
export const networksFor = (setup: Setup) => setup.seeing.flatMap(id => seeingModel(id, setup)?.network ?? []);
/** What the chosen decider needs that no chosen seeing model provides. */
export function missing(setup: Setup) {
  const has = new Set(setup.seeing.flatMap(id => seeingModel(id, setup)?.provides ?? []));
  return (decidingModel(setup.deciding, setup)?.needs ?? []).filter(n => !has.has(n));
}

export interface SimHooks {
  /** Draws what the car's camera sees. Needed only by camera models. */
  camera?: (world: World) => CameraImage | Promise<CameraImage>;
  /** Turns the picture and what was marked in it into something to show. */
  picture?: (image: CameraImage, marks: Marks[]) => Promise<Blob>;
}

export class Sim {
  readonly world: World;
  readonly run: Run;
  private setup: Setup;
  private tracker = new Tracker();
  private memories: Record<string, Memory> = {};
  private waiting: Thought[] = [];
  private active: { path: Point[]; speed: number; hard?: boolean } = { path: [[0, 0], [60, 0]], speed: ROAD.cruise };
  private still = 0;

  constructor(readonly config: RunConfig, private hooks: SimHooks = {}) {
    const scenario = SCENARIOS.find(s => s.id === config.scenario);
    if (!scenario) throw new Error(`There is no scenario called "${config.scenario}".`);
    this.world = new World(scenario, config.seed);
    this.setup = structuredClone(config.setup);
    this.run = {
      id: '', name: '', created: 0, version: RUN_VERSION, config: structuredClone(config), setups: [{ t: 0, setup: structuredClone(config.setup) }],
      actors: this.world.actors.map(({ id, kind, x, y, vx, vy, length, width, height, color, parked }) => ({ id, kind, x, y, vx, vy, length, width, height, color, parked })),
      ticks: [], thoughts: [], outcome: null, hit: null, error: null,
      stats: { closest: 9, closestTo: '', hitSpeed: null, swerve: 0, brake: 0, time: 0, distance: 0, goal: scenario.goal, recognition: { inView: 0, found: 0, named: 0, invented: 0 }, visibleAt: null, seenAt: null, respondedAt: null },
    };
    this.recordTick();
  }
  get done() { return this.run.outcome !== null || this.run.error !== null; }

  /** Change models while driving. The run is marked as mixed from here on. */
  swap(setup: Setup) {
    if (JSON.stringify(setup) === JSON.stringify(this.setup)) return;
    this.setup = structuredClone(setup);
    const entry = { t: this.world.time, setup: structuredClone(setup) }, last = this.run.setups[this.run.setups.length - 1];
    if (last.t === entry.t) last.setup = entry.setup; else this.run.setups.push(entry);
  }

  private async think() {
    const { world: w, setup, run } = this, index = run.thoughts.length, car = { ...w.car };
    const models = setup.seeing.map(id => { const m = seeingModel(id, setup); if (!m) throw new Error(`There is no seeing model called "${id}".`); return m; });
    const decider = decidingModel(setup.deciding, setup);
    if (!decider) throw new Error(`There is no deciding model called "${setup.deciding}".`);
    const { scene, picture } = await this.look(models, car, index);
    const memory = (this.memories['decide:' + decider.id] ??= {});
    const plan = await decideOnce(decider, scene, car, w.time, optionsFor(decider, setup), memory, this.config.seed, index, careOf(setup));
    const thought: Thought = { t: w.time, actsAt: w.time + (setup.seeDelay + setup.decideDelay) / 1000, pose: car, scene, plan: slim(plan), setup: run.setups.length - 1, ...(picture && { picture }) };
    run.thoughts.push(thought);
    this.waiting.push(thought);
    this.scoreReaction(thought); this.scoreRecognition(thought);
  }

  private async look(models: SeeingModel[], car: Car, index: number): Promise<{ scene: Scene; picture?: Blob }> {
    const { world: w, setup } = this, seed = this.config.seed;
    const uses = (s: string) => models.some(m => m.sensors.includes(s as any));
    const base: Frame = { time: w.time, speed: car.speed, steering: car.steer, odometer: { x: car.x, y: car.y, heading: car.heading } };
    if (uses('camera')) { if (!this.hooks.camera) throw new Error('This run needs the car camera, which is not available here.'); base.camera = await this.hooks.camera(w); }
    const parts: Seen[] = [];
    let exact = false;
    for (const [k, m] of models.entries()) {
      const opt = { beams: 360, ...optionsFor(m, setup) }, random = makeRng(mixSeed(seed, 2, index, k)), frame = { ...base };
      if (m.sensors.includes('lidar')) frame.lidar = { beams: opt.beams, points: lidar(w, opt.beams, random, random.normal) };
      if (m.sensors.includes('truth')) frame.truth = w.truth();
      parts.push(await m.see(frame, opt, (this.memories['see:' + m.id] ??= {}), random));
      exact ||= !!m.exact;
    }
    const picture = base.camera && (await this.hooks.picture?.(base.camera, parts.map(p => p.marks ?? {})));
    // Perfect sight already knows every object and its speed, so nothing needs following.
    if (exact) return { scene: merge(parts.filter((p, k) => models[k].exact || p.plans).map((p, k, all) => (all.length > 1 && p.plans ? { plans: p.plans } : p)), false), picture };
    const scene = merge(parts);
    scene.objects = this.tracker.update(scene.objects, car, TICK * THINK_EVERY);
    return { scene, picture };
  }

  /** Move the world on by one tick. */
  async step() {
    if (this.done) return;
    const w = this.world, { run } = this;
    try {
      if ((run.ticks.length - 1) % THINK_EVERY === 0) await this.think();
    } catch (e) { run.error = e instanceof Error ? e.message : String(e); return; }
    while (this.waiting.length && this.waiting[0].actsAt <= w.time + 1e-9) {
      const t = this.waiting.shift()!;
      this.active = { path: t.plan.path.map(p => toWorld(t.pose, p[0], p[1])), speed: t.plan.speed, hard: t.plan.braked };
    }
    drive(w.car, this.active.path, this.active.speed, TICK, this.active.hard);
    w.move(TICK);
    this.recordTick();
    this.score();
  }
  async finish() { while (!this.done) await this.step(); return this.run; }

  private recordTick() {
    const w = this.world;
    this.run.ticks.push({ t: w.time, car: { ...w.car }, actors: w.actors.filter(a => !a.parked).map(a => [a.x, a.y] as Point), braking: w.car.accel < -1 });
  }

  /* Scoring always uses what is really there. */
  private score() {
    const w = this.world, e = w.car, { run } = this, s = run.stats;
    let gap = 9, who = null as null | (typeof w.actors)[0];
    for (const o of w.actors) {
      if (Math.abs(o.x - e.x) > 20) continue;
      const g = clearance(e.x, e.y, e.heading, [{ kind: o.kind, x: o.x, y: o.y, len: o.length, wid: o.width, vx: 0, vy: 0 }]);
      if (g < gap) { gap = g; who = o; }
    }
    if (gap < s.closest) { s.closest = Math.max(0, gap); s.closestTo = who!.parked ? 'parked car' : who!.kind; }
    s.swerve = Math.max(s.swerve, Math.abs((e.speed * e.speed * Math.tan(e.steer)) / CAR.wheelbase));
    s.brake = Math.max(s.brake, -e.accel);
    s.time = w.time; s.distance = Math.max(s.distance, e.x);
    this.still = e.speed < 0.15 ? this.still + TICK : 0;
    if (gap < 0) { run.outcome = 'hit'; run.hit = who!.parked ? 'parked car' : who!.kind; s.hitSpeed = e.speed; }
    else if (e.x > w.scenario.goal) run.outcome = 'finished';
    else if (this.still > STUCK_AFTER || w.time > TIME_LIMIT) run.outcome = 'stuck';
  }
  /** Compare what was seen with what is really there, up to 35 m ahead. */
  private scoreRecognition(t: Thought) {
    const count = this.run.stats.recognition!, reach = 35, near = this.world.actors.map(a => { const [x, y] = toLocal(t.pose, a.x, a.y); return { a, x, y }; }).filter(q => q.x > 0 && q.x < reach + 8);
    const fits = (o: Scene['objects'][0], q: (typeof near)[0]) => Math.abs(o.x - q.x) < (o.length + q.a.length) / 2 + 1 + q.x * 0.06 && Math.abs(o.y - q.y) < (o.width + q.a.width) / 2 + 0.4;
    const off = (o: Scene['objects'][0], q: (typeof near)[0]) => Math.hypot(o.x - o.length / 2 - q.x + q.a.length / 2, 2 * (o.y - q.y));
    for (const q of near) {
      if (q.x > reach || !this.world.visible(q.a)) continue;
      count.inView++;
      const best = t.scene.objects.filter(o => fits(o, q)).sort((a, b) => off(a, q) - off(b, q))[0];
      if (best) { count.found++; if (best.kind === q.a.kind) count.named++; }
    }
    for (const o of t.scene.objects) if (!o.remembered && o.x > 0 && o.x < reach && !near.some(q => fits(o, q))) count.invented++;
  }
  private scoreReaction(t: Thought) {
    const w = this.world, s = this.run.stats, h = w.hazard;
    if (s.visibleAt === null) { if (h.walks && !h.vy) return; if (!w.visible(h)) return; s.visibleAt = t.t; }
    // End-to-end models never say what they see, so only the response can be timed.
    const silent = !!t.scene.plans && !t.scene.objects.length;
    if (s.seenAt === null && !silent) {
      const [x, y] = toLocal(t.pose, h.x, h.y);
      if (t.scene.objects.some(o => Math.abs(o.x - x) < (o.length + h.length) / 2 + 1 && Math.abs(o.y - y) < (o.width + h.width) / 2 + 0.6)) s.seenAt = t.t + this.setup.seeDelay / 1000;
    }
    if ((s.seenAt !== null || silent) && s.respondedAt === null) {
      // It has responded once the plan slows down or moves aside.
      const now = w.car, aside = t.plan.path.some(p => { const q = toWorld(t.pose, p[0], p[1]); return q[0] < h.x + 6 && Math.abs(q[1] - now.y) > 0.6; });
      if (aside || t.plan.speed < ROAD.cruise - 1) s.respondedAt = Math.max(s.seenAt ?? 0, t.actsAt);
    }
  }
}

/** One decision. Recording and explaining both go through here, so they always agree. */
export async function decideOnce(decider: DecidingModel, scene: Scene, car: Car, time: number, options: Options, memory: Memory, seed: number, index: number, care: Care) {
  const view = { speed: car.speed, steering: car.steer, odometer: { x: car.x, y: car.y, heading: car.heading }, time, dt: TICK * THINK_EVERY };
  const padded = { ...structuredClone(scene), objects: pad(structuredClone(scene.objects), care.margin) };
  const plan = checkPlan(await decider.decide(padded, view, options, memory, makeRng(mixSeed(seed, 3, index))), decider.name);
  return care.brake ? emergencyBrake(plan, scene, view) : plan;
}
function checkPlan(plan: Plan, name: string): Plan {
  const ok = plan && Array.isArray(plan.path) && plan.path.length > 1 && plan.path.every(p => Number.isFinite(p?.[0]) && Number.isFinite(p?.[1]));
  if (!ok) throw new Error(`${name} must return a path: a list of at least two [x, y] points in metres.`);
  if (!Number.isFinite(plan.speed)) throw new Error(`${name} must return a speed in metres per second.`);
  return { ...plan, speed: Math.max(0, plan.speed) };
}
/** Keep recordings small: the heaviest candidates plus an even sample of the rest. */
export function slim(plan: Plan): Plan {
  const { stages: _, ...rest } = plan;
  const round = (p: Point[]) => p.map(q => [Math.round(q[0] * 100) / 100, Math.round(q[1] * 100) / 100] as Point);
  let c = plan.candidates ?? [];
  if (c.length > 44) { const s = [...c].sort((a, b) => b.weight - a.weight), tail = s.slice(24), k = tail.length / 20; c = s.slice(0, 24).concat(Array.from({ length: 20 }, (_, i) => tail[Math.floor(i * k)])); }
  return { ...rest, candidates: c.map(q => ({ speed: q.speed, weight: q.weight, path: round(q.path.filter((_, i) => i % 2 === 0)) })), explored: plan.explored?.map(round) };
}
