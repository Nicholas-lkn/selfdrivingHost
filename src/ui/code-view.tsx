/* The code behind a built-in model, next to the street it is driving on. */
import { useEffect, useState } from 'preact/hooks';
import { decidingModel, optionsFor, seeingModel } from '../core/sim';
import type { OwnModel, Setup } from '../core/types';
import type { Piece, Reading } from './source';
import { Card } from './parts';
import { show } from './words';

export interface Reader { kind: OwnModel['kind']; id: string }
export const SeeCode = ({ onOpen }: { onOpen(): void }) => <button type="button" class="btn" onClick={onOpen}>See the code</button>;

/** Code with its comments set apart. */
const Code = ({ text }: { text: string }) => <pre class="printed source" tabIndex={0}>{text.split(/(\/\*[\s\S]*?\*\/|(?<=^|\s)\/\/.*)/g).map((t, i) => (i % 2 ? <i key={i}>{t}</i> : t))}</pre>;
const Block = ({ piece, open }: { piece: Piece; open: boolean }) => <details open={open}><summary>{piece.title}<small> {piece.file}</small></summary><Code text={piece.code} /></details>;

export function CodeView({ kind, id, setup, onPython, onClose }: Reader & { setup: Setup; onPython(starter: string): void; onClose(): void }) {
  const [read, setRead] = useState<Reading | null>(null), [error, setError] = useState('');
  useEffect(() => { let on = true; import('./source').then(m => on && setRead(m.reading(id, kind)), () => on && setError('The code did not load. Close this and try again.')); return () => { on = false; }; }, [id, kind]);
  const model = (kind === 'deciding' ? decidingModel : seeingModel)(id, setup)!, now = optionsFor(model, setup);
  return <>
    <Card title={`How ${model.name} works`}>
      {'formula' in model && <p class="bright"><code>{model.formula}</code></p>}
      {error && <p class="warning" role="alert">{error}</p>}
      {read && <ol class="how">{read.steps.map(s => <li key={s}>{s}</li>)}</ol>}
      <div class="row">
        {read?.python && <button type="button" class="btn solid" onClick={() => onPython(read.python!)}>Edit a simple Python version</button>}
        <button type="button" class="btn" onClick={onClose}>Back to the models</button>
      </div>
    </Card>
    <Card title="The code that is running">
      <p>This is the site's own code, in TypeScript. {kind === 'deciding' ? <>In it, <code>obs</code> is what the car sees, <code>ego</code> is the car, and <code>mem</code> is what it remembers from last time.</> : <>Positions are in metres from the car, x forward and y to the left.</>}</p>
      {model.options.length > 0 && <><p>Your sliders reach the code as <code>opt</code>. Right now:</p><dl class="values">{model.options.map(o => <div key={o.key}><dt>opt.{o.key} = {show(now[o.key], o.step)}</dt><dd>{o.label}</dd></div>)}</dl></>}
      {read?.pieces.map((p, i) => <Block key={p.title} piece={p} open={i === 0} />)}
    </Card>
    {!!read?.shared.length && <Card title={kind === 'deciding' ? 'Around every way of deciding' : 'After every way of seeing'}>
      <p>{kind === 'deciding' ? 'These parts are the same whichever one you pick. Your own Python gets everything marked before and after.' : 'These parts are the same for lidar, the networks and your own Python.'}</p>
      {read.shared.map(p => <Block key={p.title} piece={p} open={false} />)}
    </Card>}
  </>;
}
