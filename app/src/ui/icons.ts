// Line icons, drawn like the banner's (24 x 24, currentColor, 1.75 lines).
// They are decoration: the text or label beside them says what they mean.

const PATHS = {
  warning: '<path d="M12 4.2 2.9 19.5h18.2zM12 10v4.3M12 17v.01"/>',
  star: '<path d="m12 3.8 2.5 5.2 5.7.8-4.1 4 1 5.7-5.1-2.7-5.1 2.7 1-5.7-4.1-4 5.7-.8z"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  flame: '<path d="M12 3.5c.6 3.2 5.5 5.6 5.5 10.6a5.5 5.5 0 0 1-11 0c0-2.4 1.3-3.9 2.4-5.2.3 1.5 1 2.3 1.8 2.6-.3-3 .1-5.6 1.3-8z"/>',
  energyOut: '<circle cx="12" cy="12" r="3"/><path d="M12 6V2M10 4l2-2 2 2M12 18v4M10 20l2 2 2-2M6 12H2M4 10l-2 2 2 2M18 12h4M20 10l2 2-2 2"/>',
  energyIn: '<circle cx="12" cy="12" r="3"/><path d="M12 2v5M10 5l2 2 2-2M12 22v-5M10 19l2-2 2 2M2 12h5M5 10l2 2-2 2M22 12h-5M19 10l-2 2 2 2"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  minus: '<path d="M5.5 12h13"/>',
  plus: '<path d="M5.5 12h13M12 5.5v13"/>',
  // A plus whose upright hides while its section is open.
  toggle: '<path d="M5.5 12h13"/><path class="icon-up" d="M12 5.5v13"/>',
} as const;

export function icon(name: keyof typeof PATHS, size = 16): SVGSVGElement {
  const wrap = document.createElement('span');
  wrap.innerHTML = `<svg class="icon" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${PATHS[name]}</svg>`;
  return wrap.firstElementChild as SVGSVGElement;
}
