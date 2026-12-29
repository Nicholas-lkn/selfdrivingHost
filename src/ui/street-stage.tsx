/* The big picture: canvas, the car's own view in the corner, and the text plates. */
import { useEffect, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { StreetView, thoughtAt } from '../view/street';
import type { Focus } from '../view/street';
import { player } from './player';

export function StreetStage({ focus, children, hidden }: { focus: Focus | null; hidden: boolean; children?: ComponentChildren }) {
  const canvas = useRef<HTMLCanvasElement>(null), labels = useRef<HTMLDivElement>(null), inset = useRef<HTMLDivElement>(null), photo = useRef<HTMLImageElement>(null);
  const now = useRef({ focus, hidden }); now.current = { focus, hidden };
  const [broken, setBroken] = useState(false), [large, setLarge] = useState(false);
  useEffect(() => {
    let view: StreetView, id = 0, shown: Blob | undefined, url = '';
    // A camera model's own picture replaces the drawn view, since that is what it really saw.
    const show = (picture?: Blob) => {
      if (picture === shown) return;
      const old = url; shown = picture; url = picture ? URL.createObjectURL(picture) : '';
      photo.current!.hidden = !picture; if (picture) photo.current!.src = url;
      if (old) setTimeout(() => URL.revokeObjectURL(old), 500);
    };
    try { view = new StreetView(canvas.current!, labels.current!, () => (shown ? null : inset.current)); } catch { setBroken(true); return; }
    const loop = (t: number) => {
      id = requestAnimationFrame(loop);
      if (now.current.hidden) return;
      player.frame(t);
      if (player.run) { show((now.current.focus?.thought ?? player.run.thoughts[thoughtAt(player.run, player.time)])?.picture); view.setRun(player.run); view.render(player.time, now.current.focus); }
    };
    id = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(id);
  }, []);
  return <div class="scene">
    <canvas ref={canvas} role="img" aria-label="A city street seen from behind the simulated car, with the paths it is considering" />
    <div ref={labels} class="labels" aria-hidden="true" />
    {broken ? <p class="broken">This browser could not start 3D graphics. Turn on hardware acceleration or try another browser.</p>
      : <figure class={'inset' + (large ? ' large' : '')}><button type="button" aria-label={large ? 'Make the car view smaller' : 'Make the car view larger'} onClick={() => setLarge(!large)}><div ref={inset}><img ref={photo} hidden alt="" /></div></button><figcaption>What the car recognizes</figcaption></figure>}
    {children}
  </div>;
}
