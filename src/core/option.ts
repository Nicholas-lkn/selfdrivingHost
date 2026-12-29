import type { OptionSpec } from './types';
export const option = (key: string, label: string, min: number, max: number, step: number, value: number, unit: string, help: string): OptionSpec => ({ key, label, min, max, step, value, unit, help });
