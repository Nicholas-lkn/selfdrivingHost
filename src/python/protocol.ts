import type { Job, Result } from '../core/own';
export type ToPython = { type: 'files'; files: Record<string, ArrayBuffer> } | { type: 'job'; call: number; job: Job };
export type FromPython = { type: 'ready' } | { type: 'done'; call: number; result: Result } | { type: 'failed'; call?: number; error: string };
