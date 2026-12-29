// Line icons, drawn like the banner's (24 x 24, currentColor, 1.75 lines).
// They are decoration: the text or label beside them says what they mean.

const PATHS = {
  warning: '<path d="M12 4.2 2.9 19.5h18.2zM12 10v4.3M12 17v.01"/>',
  star: '<path d="m12 3.8 2.5 5.2 5.7.8-4.1 4 1 5.7-5.1-2.7-5.1 2.7 1-5.7-4.1-4 5.7-.8z"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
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
