const shapes = {
  sunset:
    '<path d="M2 15h20M5 18.5h14M9 22h6M6.5 15a5.5 5.5 0 0 1 11 0M12 3v3M4 6.5l2.1 2.1M20 6.5l-2.1 2.1M2 11l1.5.4M22 11l-1.5.4"/>',
  sakura:
    '<path d="M1.5 3Q12 5.5 22.5 3M3 6Q12 7.8 21 6M3.5 11h17M7 7l-1 14m11-14 1 14M12 7v4M5 21h2m10 0h2"/>',
  display: '<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M12 17v4m-5 0h10"/>',
  jersey: '<path d="M8 3 2 6l1.8 6L7 10v11h10V10l3.2 2L22 6l-6-3a4 4 0 0 1-8 0Z"/><path d="M10 10h4l-3 6"/>',
  volume: '<path d="M11 4 5 9H2v6h3l6 5zM15 8q4 4 0 8m3-11q7 7 0 14"/>',
  muted: '<path d="M11 4 5 9H2v6h3l6 5zM16 9l6 6m0-6-6 6"/>',
  expand:
    '<path d="M3 9V4a1 1 0 0 1 1-1h5m6 0h5a1 1 0 0 1 1 1v5M3 15v5a1 1 0 0 0 1 1h5m6 0h5a1 1 0 0 0 1-1v-5"/>',
  shrink: '<path d="M9 3v6H3m18 0h-6V3M3 15h6v6m6 0v-6h6"/>',
  settings:
    '<circle cx="12" cy="12" r="3.4"/><path d="m9.5 4 .7-2h3.6l.7 2 1.6.7 2-.9 2.5 2.5-.9 2 .7 1.6 2 .7v3l-2 .7-.7 1.6.9 2-2.5 2.5-2-.9-1.6.7-.7 2h-3.6l-.7-2-1.6-.7-2 .9-2.5-2.5.9-2-.7-1.6-2-.7v-3l2-.7.7-1.6-.9-2 2.5-2.5 2 .9z"/>',
  pin: '<path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="2.75"/>',
  next: '<path d="m5 5 6 7-6 7m9-14 6 7-6 7" stroke-width="3"/>',
  close: '<path d="M5 5l14 14M19 5 5 19"/>',
  back: '<path d="M20 12H4m7-7-7 7 7 7"/>',
  gamepad:
    '<path d="M7 6h10c3 0 4 3 5 10 .5 4-2.5 5-5.2 1.7L15 16H9l-1.8 1.7C4.5 21 1.5 20 2 16 3 9 4 6 7 6Z"/><path d="M6 11h4m-2-2v4m7-1h.2m2.3-2.2h.2" stroke-width="2.2"/>',
  keys: '<rect x="1" y="5" width="22" height="14" rx="2"/><path d="M5 9h.1m3.4 0h.1m3.4 0h.1m3.4 0h.1m3.4 0h.1M5 12h.1m3.4 0h.1m3.4 0h.1m3.4 0h.1m3.4 0h.1M8 15.3h8"/>',
  people:
    '<circle cx="9" cy="8" r="3.4"/><path d="M2.3 20v-1.1a6.7 5 0 0 1 13.4 0V20M15.4 5a3.4 3.4 0 0 1 0 6.3m2.6 3.1q4 1.1 4 5.6"/>',
  play: '<path d="M6 3.5v17l14-8.5z" fill="currentColor"/>',
  pause: '<path d="M8 5v14M16 5v14" stroke-width="4"/>',
  retry: '<path d="M4 10a8 8 0 1 1 1 7M4 4v6h6"/>',
  trophy:
    '<path d="M6 3h12v5c0 5-3 8-6 8s-6-3-6-8zM6 5H2v2a5 5 0 0 0 5 5m11-7h4v2a5 5 0 0 1-5 5m-5 4v5m-4 0h8"/>',
  share:
    '<rect x="8" y="8" width="12" height="14" rx="2"/><path d="M15 5V4a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2"/>',
  check: '<path d="m4 12 5 5L20 6"/>',
  music:
    '<path d="M9 17V6l12-3v12M9 9l12-3"/><ellipse cx="6" cy="18" rx="3" ry="2.4"/><ellipse cx="18" cy="16" rx="3" ry="2.4"/>',
  left: '<path d="m14 5-7 7 7 7"/>',
  right: '<path d="m10 5 7 7-7 7"/>',
  brake: '<path d="m5 9 7 7 7-7"/>',
  jump: '<path d="m5 11 7-7 7 7M12 4v15M6 21h12"/>',
  signal: '<path d="M3 12h4m3-5v10m4-13v16m4-12v8m4-5v2"/>',
}
export const icon = (key) =>
  `<svg viewBox="0 0 24 24" class="icon" xmlns="http://www.w3.org/2000/svg" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${shapes[key]}</svg>`
export const boardIcon = `<svg class="gear-icon" viewBox="0 0 44 28" fill="currentColor" aria-hidden="true"><g transform="rotate(-15 22 14)"><path d="M1 11q3-2 7 1h28q4-3 7-1-2 5-8 5H9q-6 0-8-5Z"/><circle cx="10" cy="19" r="2.7"/><circle cx="34" cy="19" r="2.7"/></g></svg>`
export const inlineIcon = `<svg class="gear-icon" viewBox="0 0 40 30" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" d="M9 2h10v5l3 3 7 4q4 1 4 5H8L7 8h2zm9 8-2 2 1 1 3-2zm4 2-2 2 1 1 3-2zm-9-6a1.7 1.7 0 1 0 0 .1Z"/><path d="M7 20h26v2H7z"/>${[9, 16, 23, 30].map((x) => '<circle cx="' + x + '" cy="25.4" r="2.7"/>').join('')}</svg>`

// Original cut vinyl wordmark. The diagonal cuts carry over to the race gates.
export const wordmark = `<svg role="img" aria-label="Highway Roll" viewBox="0 0 486 199" xmlns="http://www.w3.org/2000/svg">
  <g transform="translate(42 1) skewX(-12)" fill-rule="evenodd" fill="currentColor">
    <path d="M0 0h22v32h18V0h22v88H40V53H22v35H0zm69 0h22v88H69zm42 0h47v19h-37v50h16V53h-9V36h30v40l-12 12h-47V13zm54 0h22v32h18V0h22v88h-22V53h-18v35h-22z"/>
    <path d="M234 0h21l4 53 9-53h20l8 53 5-53h20l-12 88h-24l-7-40-8 40h-24zm82 88 22-88h31l10 88h-22l-1-15h-15l-3 15zm28-33h11l-2-35h-2zM374 0h24l10 32 11-32h24l-25 54v34h-22V54z"/>
    <g fill="#ffbe2c" transform="translate(0 96)">
      <path d="M0 0h72l12 13v40L70 65l16 36H54L39 67h-9v34H0zm30 22v23h24V22zM105 0h61l13 13v75l-13 13h-61L92 88V13zm17 23v55h27V23zM189 0h30v77h43v24h-73zm81 0h30v77h43v24h-73z"/>
      <path d="M367 0h24l-20 101h-23zm34 0h16l-20 101h-16zm27 0h9l-20 101h-9z"/>
    </g>
  </g>
</svg>`
