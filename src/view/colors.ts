/* One colour per kind of thing the car recognizes, shared by the street and the page. */
import type { Kind } from '../core/types';
export const SEEN: Record<Kind, string> = { car: '#2FB4FF', truck: '#FF9326', van: '#FF9326', person: '#FF4FA3', cyclist: '#B98CFF', barrier: '#FF5A4A', cargo: '#FF5A4A', unknown: '#FFF9EC' };
export const LANE = '#FFE23D', FREE = '#25D6B4', LIME = '#D6FF3F';
