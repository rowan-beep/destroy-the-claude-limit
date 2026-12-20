// The loading screen's pictures: cinematic shots of the game, taken in
// the game itself at 2560 × 1440 and kept as separate files next to the page
// (cinematics/<program>/NN.webp), so the page itself stays small and each one is
// only downloaded when it is about to be shown. The first is the picker's.

import type { Program } from '../menu/program';

export interface Shot {
  file: string;
  caption: string;
}

export const SHOTS: Record<Program, Shot[]> = {
  air: [
    { file: '01.webp', caption: "F-22A RAPTOR · THE COBRA" },
    { file: '02.webp', caption: "F-15EX EAGLE II · STRAIGHT UP" },
    { file: '03.webp', caption: "SU-57 FELON · WAVE-TOP TURN" },
    { file: '04.webp', caption: "RAFALE · THROUGH THE VAPOUR" },
    { file: '05.webp', caption: "SUPER HORNET · SEVEN G" },
    { file: '06.webp', caption: "TYPHOON · KNIFE EDGE IN THE HILLS" },
    { file: '07.webp', caption: "MIG-31 FOXHOUND · MACH 2.6 AT 67,000 FT" },
    { file: '08.webp', caption: "SR-71 BLACKBIRD · 80,000 FT AT DAWN" },
    { file: '09.webp', caption: "X-15 · CLIMBING OUT OF THE ATMOSPHERE" },
    { file: '10.webp', caption: "F-16C · DIAMOND AT GOLDEN HOUR" },
    { file: '11.webp', caption: "F-15EX · ON THE RUNWAY AT FIRST LIGHT" },
    { file: '12.webp', caption: "F-15EX · UNDER THE STORM" },
    { file: '13.webp', caption: "F-22 VS SU-35S · THE MERGE" },
    { file: '14.webp', caption: "SU-35S · VECTORED THRUST" },
    { file: '15.webp', caption: "EAGLE, TYPHOON, RAFALE · ECHELON AT SUNSET" },
    { file: '16.webp', caption: "AIRSHOW · THE CROWD LINE" },
    { file: '18.webp', caption: "GRIPEN E · NORTHERN FJORD" },
    { file: '19.webp', caption: "SUPER HORNET · ON THE CATAPULT AT SUNSET" },
  ],
};

export function shotUrl(p: Program, s: Shot): string {
  return `${import.meta.env.BASE_URL}cinematics/${p}/${s.file}`;
}
