const svg = (paths: string, viewBox = '0 0 24 24'): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${paths}</svg>`;

export const icons = {
  mark: svg('<circle cx="18" cy="18" r="14"/><path d="M2 18h32M10 23h16M14 27h8"/><circle cx="18" cy="12" r="2" fill="currentColor" stroke="none"/><path d="M17 21h2"/>', '0 0 36 36'),
  camera: svg('<path d="m8 6 1.5-2h5L16 6h3a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2Z"/><circle cx="12" cy="12.5" r="3.5"/>'),
  link: svg('<path d="m9.5 14.5 5-5m-6 7-1 1a3.54 3.54 0 0 1-5-5l4-4a3.54 3.54 0 0 1 5 0m1 7a3.54 3.54 0 0 0 5 0l4-4a3.54 3.54 0 0 0-5-5l-1 1"/>'),
  sliders: svg('<path d="M4 7h5m4 0h7M4 17h9m4 0h3"/><circle cx="11" cy="7" r="2"/><circle cx="15" cy="17" r="2"/>'),
  play: svg('<path d="m9 6 9 6-9 6Z" fill="currentColor" stroke="none"/>'),
  pause: svg('<path d="M9 6v12M15 6v12" stroke-width="2"/>'),
  shuffle: svg('<path d="M3 6h3c4 0 8 12 12 12h3m-4-4 4 4-4 4M3 18h3c1.7 0 3.3-2.1 5-4.5M14 9.5C15.4 7.5 16.7 6 18 6h3m-4-4 4 4-4 4"/>'),
  download: svg('<path d="M12 3v12m-4-4 4 4 4-4M4 16v4h16v-4"/>'),
  close: svg('<path d="m6 6 12 12M18 6 6 18"/>'),
};
