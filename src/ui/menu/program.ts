// TRIAD is one game: air combat. (It once held a second program, SPACE EXPLORATION, since removed;
// `Program` stays as the name of the game's pictures, facts and release notes.)

import { el } from '../dom';

export type Program = 'air';

/** the logo at the top of the menu rail: the big mark, and under it the subtitle */
export function programLogo(parent: HTMLElement, sub: string): void {
  const logo = el('div', 'mm-logo', parent);
  const btn = el('div', 'mm-logo-btn', logo);
  el('span', 'mm-logo-mark', btn, 'TRIAD');
  el('div', 'mm-logo-sub', logo, sub);
}
