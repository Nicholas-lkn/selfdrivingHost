import { useEffect, useRef, useState } from 'preact/hooks';
import { side } from '../core/road';
import { END_TO_END } from '../core/end-to-end';
import { decidingModel, careOf, optionsFor, RUN_VERSION } from '../core/sim';
import type { Care } from '../core/sim';
import type { Options, Plan, Run } from '../core/types';
import { engine } from '../engine/client';
import type { Focus } from '../view/street';
import { SpaceSlider } from './care';
import { Card, Slider } from './parts';

/** One recorded decision, step by step, with its settings to play with. */
export function Explain({ run, index, onFocus, onClose }: { run: Run; index: number; onFocus(f: Focus | null): void; onClose(): void }) {
  const thought = run.thoughts[index], setup = run.setups[thought.setup].setup, decider = decidingModel(setup.deciding, setup)!;
  const [change, setChange] = useState<Options>({}), [care, setCare] = useState<Care>(careOf(setup)), [plan, setPlan] = useState<Plan | null>(null), [step, setStep] = useState(0), [error, setError] = useState('');
  const asked = useRef(0);
  useEffect(() => {
    const me = ++asked.current;
    engine.explain(run, index, change, care).then(p => { if (me === asked.current) { setPlan(p); setError(''); } }, e => { if (me === asked.current) setError(e.message); });
  }, [change, care]);
  const stages = plan?.stages ?? [], at = Math.min(step, Math.max(0, stages.length - 1)), stage = stages[at];
  useEffect(() => { if (plan) onFocus({ thought, plan, stage }); }, [plan, at]);
  useEffect(() => () => onFocus(null), []);

  const list = plan?.candidates ?? [], total = list.reduce((s, c) => s + c.weight, 0) || 1, split = { left: 0, straight: 0, right: 0, stop: 0 };
  // Candidates are in the car's frame, so measure sideways from where the road was heading.
  const y = thought.pose.y, c = Math.cos(thought.pose.heading), s = Math.sin(thought.pose.heading);
  for (const p of list) split[side(p.path.map(q => [c * q[0] - s * q[1], y + s * q[0] + c * q[1]]), p.speed)] += p.weight / total;
  const now = { ...optionsFor(decider, setup), ...change }, last = at >= stages.length - 1;
  return <>
    <Card title={`${decider.name} at ${thought.t.toFixed(1)} s`}>
      {error && <p class="warning">{error}</p>}
      {run.version < RUN_VERSION && <p class="small">This run was saved before the planners were improved, so the steps may differ from what it drove.</p>}
      <ol class="steps">{stages.map((g, i) => <li key={i}><button type="button" aria-current={i === at ? 'step' : undefined} onClick={() => setStep(i)}>{g.text}</button></li>)}</ol>
      <div class="row"><button type="button" class="btn solid" onClick={() => setStep(last ? 0 : at + 1)}>{last ? 'Start over' : 'Next step'}</button><button type="button" class="btn" onClick={onClose}>Back to driving</button></div>
    </Card>
    <Card title="How the choice splits">
      {([['Left', split.left], ['Straight on', split.straight], ['Right', split.right], ['Stop', split.stop]] as const).map(([name, v]) => <div class="bar" key={name}><div><span>{name}</span><span>{Math.round(v * 100)}%</span></div><i><b style={{ width: v * 100 + '%' }} /></i></div>)}
    </Card>
    <Card title="Try breaking it">
      <p>Same moment, different settings. The recorded run does not change.</p>
      {decider.options.map(o => <Slider key={o.key} spec={o} value={now[o.key]} onChange={v => setChange({ ...change, [o.key]: v })} />)}
      {decider.id !== END_TO_END && <SpaceSlider value={care.margin} onChange={margin => setCare({ ...care, margin })} />}
      <p class="bright">{plan?.reason}</p>
    </Card>
  </>;
}
