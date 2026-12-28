import { render } from 'preact';
import { App } from './ui/app';
import type { Place } from './ui/app';
import './style.css';

// Claude's artifact viewer reloads the page when a new version is published. It can hand
// back where you were. Anywhere else this does nothing.
interface Hot { ready?(start: (saved?: Partial<Place>) => void): void; snapshot?(state: () => Place): void }
const hot = (window as { claude?: { hot?: Hot } }).claude?.hot;
let place: Place;
const start = (saved?: Partial<Place>) => {
  render(<App from={saved ?? {}} onPlace={p => { place = p; }} />, document.getElementById('app')!);
  hot?.snapshot?.(() => place);
};
if (hot?.ready) hot.ready(start); else start();
