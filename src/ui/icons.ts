import { h } from '../app/dom';

const ICON_PATHS = {
  settings:
    '<path d="M4 7h9M18 7h2M4 17h2M10 17h10"/><circle cx="15.5" cy="7" r="2.5"/><circle cx="8" cy="17" r="2.5"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.3a2.7 2.7 0 1 1 4.4 2.1c-.9.7-1.9 1.2-1.9 2.4"/><path d="M12 17.2h.01"/>',
  fullscreen: '<path d="M8 3H3v5M16 3h5v5M8 21H3v-5M16 21h5v-5"/>',
  exitFullscreen: '<path d="M3 8h5V3M21 8h-5V3M3 16h5v5M21 16h-5v5"/>',
  arrowLeft: '<path d="M19 12H5M11 18l-6-6 6-6"/>',
  arrowRight: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  shuffle:
    '<path d="M3 7h3c4 0 8 10 12 10h3M18 14l3 3-3 3M3 17h3c1.6 0 3-1.5 4.2-3.4M14.8 9.4C15.6 8.2 16.7 7 18 7h3M18 4l3 3-3 3"/>',
  timer: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9 2h6"/>',
  chevronDown: '<path d="m6 9 6 6 6-6"/>',
  close: '<path d="M18 6 6 18M6 6l12 12"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="1"/><path d="M16 8V4H4v12h4"/>',
  history: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l3 2"/>',
  qr: '<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><path d="M14 14h3v3h-3zM20 14v.01M14 20v.01M20 20v.01M20 17v.01M17 20v.01"/>',
  play: '<path d="m7 4 13 8-13 8z"/>',
  present: '<rect x="3" y="4" width="18" height="12"/><path d="M12 16v5M8 21h8"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  reset: '<path d="M3 12a9 9 0 0 1 15-6.7L21 8M21 3v5h-5"/>',
  users:
    '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
} as const;

export type IconName = keyof typeof ICON_PATHS;

export function icon(name: IconName, size = 20): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${ICON_PATHS[name]}</svg>`;
}

export function iconEl(name: IconName, size = 20, className = ''): HTMLSpanElement {
  return h('span', {
    class: `icon${className ? ` ${className}` : ''}`,
    'aria-hidden': 'true',
    html: icon(name, size),
  });
}
