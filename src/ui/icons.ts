// Small drawn icons for everything that can be built on a world. Plain shapes, no pictures to load.

import type { Build, Sys } from '../dynasty/core.ts';

/** Main colour of each building; its slot is tinted with it. */
export const TINT: Record<Build, string> = {
  works: '#d9a05a', city: '#8fb3c9', fort: '#d0705c', base: '#6fa3c7', port: '#d9bb5c', foundry: '#e08a4c', farm: '#8fbf6a',
  exchange: '#d9bb5c', store: '#b3a184', yard: '#8f8ad0', barracks: '#d0705c', academy: '#b48fd0', court: '#c9b48a',
  hull: '#9aa7b5', commons: '#e0a070', clinic: '#7fbf8f', watch: '#8fb3c9', deep: '#a89878',
};
// a = body, b = light parts, d = dark parts.
const a = 'fill="var(--c)"', b = 'fill="#f0e8da"', d = 'fill="#1b1a18"', line = 'fill="none" stroke="var(--c)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"', lite = 'fill="none" stroke="#f0e8da" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"';
const ART: Record<Build, string> = {
  works: '',
  city: `<path ${a} d="M3 21V11h5V6l4-3 4 3v15z"/><path ${a} opacity=".65" d="M16 21V9h5v12z"/><path ${b} d="M10 8h1.5v2H10zm2.8 0h1.5v2h-1.5zM10 12h1.5v2H10zm2.8 0h1.5v2h-1.5zM5 13.5h1.5v2H5zm12.8-2h1.5v2h-1.5zm0 4h1.5v2h-1.5zM10 16h1.5v2H10z"/>`,
  fort: `<path ${a} d="M3 21V8h3v2h3V8h2V4h2v4h2v2h3V8h3v13z"/><path ${b} d="M13 4l4 1.5L13 7z"/><path ${d} d="M9.5 21v-4a2.5 2.5 0 0 1 5 0v4z"/>`,
  base: `<path ${line} d="M12 7v13M5 13c0 4.500 3 7 7 7s7-2.500 7-7M8 10h8"/><circle ${lite} cx="12" cy="4.800" r="2.200"/>`,
  port: `<ellipse ${line} cx="12" cy="13" rx="9.500" ry="4"/><path ${b} d="M9 5h6v14l-3 3-3-3z"/><path ${a} d="M10.500 8h3v2h-3zm0 4h3v2h-3z"/>`,
  foundry: `<path ${a} d="M3 21V11l5 3v-3l5 3V4h3l1 10h4v7z"/><path ${b} d="M6 17h2.500v2H6zm4.500 0H13v2h-2.500zm4.500 0h2.500v2H15z"/><path ${lite} d="M14 2.500c2-1.500 3 .8 5-.5"/>`,
  farm: `<path ${lite} d="M2.500 19a9.500 9.500 0 0 1 19 0z"/><path ${line} d="M12 19v-7"/><path ${a} d="M12 13c-4 0-5-2-5-4 3 0 5 1 5 4zm0-1c0-3 2-4.500 5-4.500 0 3-1.500 4.500-5 4.500z"/>`,
  exchange: `<path ${line} d="M4 8h15l-3.500-3.500M20 16H5l3.500 3.500"/><circle ${b} cx="12" cy="12" r="2.200"/>`,
  store: `<path ${a} d="M4 12h7v8H4zm9 0h7v8h-7zM8.500 3h7v8h-7z"/><path ${b} d="M6.800 12h1.500v3H6.800zm9 0h1.500v3h-1.500zM11.300 3h1.500v3h-1.500z"/>`,
  yard: `<path ${line} d="M4 21V4h16v17M4 8h16"/><path ${b} d="M12 9.500l3 4v5l-3-1.500-3 1.500v-5z"/>`,
  barracks: `<path ${a} d="M12 2.500l8 3v6c0 5-3.500 8.500-8 10-4.500-1.500-8-5-8-10v-6z"/><path ${b} d="M7.500 11L12 8l4.500 3v2.300L12 10.300l-4.500 3zm0 4L12 12l4.500 3v2.300L12 14.300l-4.500 3z"/>`,
  academy: `<path ${a} d="M12 4L1.500 9 12 14l10.500-5z"/><path ${b} d="M6 12.200V17c3.500 2.700 8.500 2.700 12 0v-4.800L12 15z"/><path ${line} stroke-width="1.500" d="M21 10v6"/>`,
  court: `<path ${line} d="M12 4v16M7 20.500h10M4 7h16"/><path ${b} d="M1.500 14L4.500 8l3 6c-1.500 1.800-4.500 1.800-6 0zm15 0l3-6 3 6c-1.500 1.800-4.500 1.800-6 0z"/>`,
  hull: `<path ${a} d="M2 9h6v6H2zm14 0h6v6h-6z"/><path ${b} d="M9 7h6v10H9z"/><path ${line} d="M12 7V3M12 17v4M8 12h1M15 12h1"/>`,
  commons: `<path ${a} d="M5 8h11v9a3.500 3.500 0 0 1-3.500 3.500h-4A3.500 3.500 0 0 1 5 17z"/><path ${line} d="M16 10h2.500a2.500 2.500 0 0 1 0 6H16"/><path ${b} d="M4 6.500a2.500 2.500 0 0 1 4-2 3 3 0 0 1 5 0 2.500 2.500 0 0 1 4 2V9H4z"/>`,
  clinic: `<path ${a} d="M4 4h16v16H4z"/><path ${b} d="M10.300 7h3.400v3.300H17v3.400h-3.300V17h-3.400v-3.300H7v-3.400h3.300z"/>`,
  deep: `<path ${a} d="M2 12a10 9 0 0 1 20 0z"/><path ${b} d="M9.500 12V9a2.500 2.500 0 0 1 5 0v3z"/><path ${line} d="M12 12v9M5 16h14M7 20.500h10"/>`,
  watch: `<path ${a} d="M8 21l1.500-10h5L16 21z"/><path ${b} d="M8 5h8v5H8z"/><path ${line} d="M7 11h10M12 2v3M18 7l4-1.500M6 7L2 5.500"/>`,
};
/** Works look like what the world yields. */
const WORKS: Record<Sys['kind'], string> = {
  food: `<path ${line} d="M12 21V8"/><path ${a} d="M12 9c-2-2-2-4.500 0-7 2 2.500 2 5 0 7zm0 5c-3.500 0-5-1.800-5-4.500 3 0 5 1.500 5 4.500zm0 0c3.500 0 5-1.800 5-4.500-3 0-5 1.500-5 4.500zm0 5c-3.500 0-5-1.800-5-4.500 3 0 5 1.500 5 4.500zm0 0c3.500 0 5-1.800 5-4.500-3 0-5 1.500-5 4.500z"/>`,
  ore: `<path ${lite} stroke-width="2.200" d="M5 21L15.500 8"/><path ${a} d="M6 6.500C11 2 17.500 4 21 12c-3.500-4-7.500-6-15-5.500z"/><path ${a} opacity=".7" d="M13 21l2.500-4 4 .5 1.500 3.500z"/>`,
  fuel: `<path ${a} d="M12 2.500c4 5 6.500 8 6.500 11.500a6.500 6.500 0 0 1-13 0C5.500 10.500 8 7.500 12 2.500z"/><path ${lite} d="M8.800 14.500c.3 1.800 1.500 2.800 3.200 3"/>`,
  trade: `<path ${a} d="M4 10h16v11H4z"/><path ${b} d="M3 4h18l1 5a2.500 2.500 0 0 1-5 0 2.500 2.500 0 0 1-5 0 2.500 2.500 0 0 1-5 0 2.500 2.500 0 0 1-5 0z"/><path ${d} d="M10 14h4v7h-4z"/>`,
};
export const icon = (k: Build, kind: Sys['kind'], size = 32) => `<svg class="ico" style="--c:${TINT[k]}" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true">${k === 'works' ? WORKS[kind] : ART[k]}</svg>`;
export const lock = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M8 11V8a4 4 0 0 1 8 0v3"/><rect x="5" y="11" width="14" height="9" rx="2" fill="currentColor" stroke="none"/></svg>';

