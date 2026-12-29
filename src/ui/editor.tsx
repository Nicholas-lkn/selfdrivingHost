/* Write a seeing or deciding model in Python, next to the street it drives on. */
import { useEffect, useRef, useState } from 'preact/hooks';
import { checkCode, CodeError } from '../core/own';
import type { OwnModel } from '../core/types';
import { preparePython, printed } from '../python/client';
import { STARTERS } from '../python/starters';
import type { CodeBox } from './code-box';
import { Card } from './parts';
import { drafts, myModels, setDrafts, setMyModels } from './store';
import { usePlayer } from './workspace';

export type Editing = { kind: OwnModel['kind']; model?: OwnModel; /** Name of the example to begin with. */ start?: string };
const freeName = (kind: OwnModel['kind']) => { const base = kind === 'deciding' ? 'my_decider' : 'my_seer', taken = new Set(myModels().map(m => m.name)); let n = 1, name = base + '.py'; while (taken.has(name)) name = `${base}_${++n}.py`; return name; };

export function Editor({ kind, model, start, onSaved, onDelete, onClose }: Editing & { onSaved(m: OwnModel): void; onDelete(m: OwnModel): void; onClose(): void }) {
  const starters = STARTERS.filter(s => s.kind === kind), key = model?.id ?? 'new-' + kind + (start ? '-' + start : ''), draft = drafts()[key];
  const [name, setName] = useState(draft?.name ?? model?.name ?? freeName(kind)), [state, setState] = useState<'idle' | 'busy' | 'saved'>('idle'), [problem, setProblem] = useState(''), [progress, setProgress] = useState('');
  const code = useRef(draft?.code ?? model?.code ?? (starters.find(s => s.name === start) ?? starters[0]).code), box = useRef<CodeBox>(undefined!), place = useRef<HTMLDivElement>(null), save = useRef<() => unknown>(() => {});
  const p = usePlayer(), id = useRef(model?.id ?? 'mine:' + Date.now().toString(36));
  const keepDraft = (n = name) => setDrafts({ ...drafts(), [key]: { name: n, code: code.current } });
  useEffect(() => {
    let open = true;
    void import('./code-box').then(m => { if (open) box.current = m.openCodeBox(place.current!, code.current, c => { code.current = c; keepDraft(); setState('idle'); setProblem(''); }, () => save.current()); });
    return () => { open = false; box.current?.close(); };
  }, []);
  // A mistake can also show up while driving.
  const failed = p.run?.error && p.live && p.run.error.startsWith(name) ? p.run.error : '', wrong = problem || failed, line = +(wrong.match(/, line (\d+):/)?.[1] ?? 0) || null;
  useEffect(() => { box.current?.mark(line, wrong); }, [wrong]);
  save.current = async () => {
    if (state === 'busy') return;
    setState('busy'); setProblem(''); box.current?.mark(null, '');
    const text = code.current, title = name.trim() || freeName(kind);
    try {
      const slow = setTimeout(() => setProgress('Getting Python ready.'), 300);
      try { await preparePython(text, v => setProgress(`Getting Python ready. ${Math.round(v * 100)}% downloaded.`)); var options = await checkCode(title, kind, text); } finally { clearTimeout(slow); setProgress(''); }
      const saved: OwnModel = { id: id.current, name: title, kind, code: text, options };
      setMyModels([...myModels().filter(m => m.id !== saved.id), saved]);
      const { [key]: _, ...rest } = drafts(); setDrafts(rest);
      setName(title); setState('saved'); onSaved(saved);
    } catch (e) { setState('idle'); setProblem(e instanceof CodeError || e instanceof Error ? e.message : String(e)); }
  };
  const exists = myModels().find(m => m.id === id.current);
  return <>
    <Card title={kind === 'deciding' ? 'Your own way of deciding' : 'Your own way of seeing'}>
      <div class="fields">
        <label for="model-name">Name</label><input id="model-name" type="text" value={name} onInput={e => { setName(e.currentTarget.value); keepDraft(e.currentTarget.value); }} />
        <label for="start-from">Start from</label><select id="start-from" class="dark" onChange={e => { const s = starters[+e.currentTarget.value]; if (s) box.current?.set(s.code); e.currentTarget.value = ''; }}><option value="">Pick an example</option>{starters.map((s, i) => <option key={s.name} value={i}>{s.name}</option>)}</select>
      </div>
      <div ref={place} class="code" />
      {progress && <p class="loading" role="status">{progress}</p>}
      {wrong && <p class="warning" role="alert">{wrong}</p>}
      <div class="row">
        <button type="button" class="btn solid" disabled={state === 'busy'} onClick={() => save.current()}>Save and drive</button>
        <button type="button" class="btn" onClick={onClose}>Back to the models</button>
        {exists && <button type="button" class="btn end" onClick={() => onDelete(exists)}>Delete</button>}
      </div>
      <p class="small" role="status">{state === 'saved' ? `Saved. ${name} is now in the ${kind === 'deciding' ? 'Deciding' : 'Seeing'} list, next to the presets.` : 'Ctrl or Cmd and Enter also saves and drives. Unsaved changes stay in this browser.'}</p>
      {printed && <details open><summary>What it printed last</summary><pre class="printed">{printed}</pre></details>}
    </Card>
    <Card title="What you can use">
      {kind === 'deciding' ? <dl>
        <dt>seen.objects</dt><dd>Each has kind, x, y, length, width, vx and vy. Metres from the car, x forward and y to the left.</dd>
        <dt>seen.lanes, seen.free_road</dt><dd>Lane lines with points, and <code>free_road.is_free(x, y)</code>. Free road can be None.</dd>
        <dt>car</dt><dd>speed, steering, time, and road_y, which is how far left of the middle lane the car is.</dd>
        <dt>slide_to(car, offset)</dt><dd>A path that slides across the road. 0 is the middle lane, 3.5 the left one.</dd>
        <dt>closest_gap(path, objects, speed)</dt><dd>Least space along a path, in metres. Below 0 is a crash.</dd>
        <dt>show(path, cost), say(text)</dt><dd>Draw a path you considered, and put your reason on the street.</dd>
        <dt>Return</dt><dd>A path, as a list of (x, y) points, and a speed in metres per second.</dd>
      </dl> : <dl>
        <dt>frame.image</dt><dd>The camera picture as a NumPy array, 360 by 640 by 3, in red, green, blue. The street here is brighter than the car's camera, which is drawn to look real.</dd>
        <dt>frame.camera.to_road(u, v)</dt><dd>The spot on the road under a pixel, in metres.</dd>
        <dt>frame.lidar</dt><dd>One row per laser hit, x and y in metres.</dd>
        <dt>Seen(boxes=[Box(kind, left, top, right, bottom)])</dt><dd>Boxes in pixels. The site works out where they stand on the road.</dd>
        <dt>Seen(objects=[Thing(kind, x, y, length, width)])</dt><dd>Things in metres, if you worked that out yourself.</dd>
        <dt>Seen(road=mask, lines=mask)</dt><dd>Pictures of True and False that mark free road and lane paint.</dd>
      </dl>}
      <dl><dt>memory</dt><dd>A dictionary that lasts for one run. Import it from lab.</dd>
        <dt>OPTIONS = {'{'}"care": (0, 10, 4){'}'}</dt><dd>Makes a slider: lowest, highest, start. Read it with <code>options.care</code>.</dd>
        <dt>Packages</dt><dd>NumPy and OpenCV come with the site. SciPy and scikit-learn download the first time you import them.</dd></dl>
    </Card>
  </>;
}
