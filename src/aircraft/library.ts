// JET LIBRARY data: the real-world background of every jet in the game
// (maker, nation, dates, operators) and how each one plays here. The flight
// numbers themselves come from specs.ts.

import type { AircraftType } from './specs';

export type Region = 'usa' | 'europe' | 'russia' | 'china';

export interface LibraryEntry {
  nation: string;
  region: Region;
  /** flag stripes for the nation chip, left to right (top to bottom with flagH) */
  flag: string[];
  flagH?: boolean;
  manufacturer: string;
  generation: '3' | '4' | '4.5' | '5';
  firstFlight: string;
  inService: string;
  built: string;
  operators: string;
  carrier: boolean;
  nickname: string;
  /** one-paragraph history */
  history: string;
  /** how it plays in TRIAD */
  strengths: string[];
  weaknesses: string[];
  /** best way to fight it (and in it) */
  tactics: string;
}

export const LIBRARY: Record<AircraftType, LibraryEntry> = {
  J20: {
    nation: 'China',
    region: 'china',
    flag: ['#de2910'],
    manufacturer: 'Chengdu Aircraft Corporation (AVIC)',
    generation: '5',
    firstFlight: '11 Jan 2011',
    inService: '2017 (J-20A: 2025)',
    built: 'about 300',
    operators: 'People\'s Liberation Army Air Force',
    carrier: false,
    nickname: 'Mighty Dragon (Weilong); Fagin (NATO)',
    history:
      'China\'s first stealth fighter and the first fifth-generation jet outside the United States to enter service. A long canard delta built for range and missile carriage, with all-moving canards and fins and diverterless intakes. Later jets brought Chinese WS-10C engines with saw-toothed nozzles; the J-20A, first seen in 2022 and shown to the public in 2025, adds a raised back behind the canopy and newer electronics. It carries its missiles inside: the long-range PL-15 in the main bay and the PL-10 dogfight missile in side bays that swing the rail out before launch.',
    strengths: ['PL-15: the longest-reaching missile here after the R-37M and Meteor', 'Big fuel load: it stays on station longer than anyone but the MiG-31', '3D thrust vectoring and big canards for slow-speed nose pointing'],
    weaknesses: ['No gun: once the PL-10s are gone it cannot fight close', 'Long and heavy: slower to turn at high speed than the lighter jets'],
    tactics: 'Fight from range: loft PL-15s high and fast, then turn away and let the missiles work. Keep the PL-10s for the merge, use the vectoring nozzles to point the nose, and never get into a guns fight you cannot answer.',
  },
  SU57: {
    nation: 'Russia',
    region: 'russia',
    flag: ['#ffffff', '#0039a6', '#d52b1e'],
    flagH: true,
    manufacturer: 'Sukhoi (United Aircraft Corporation)',
    generation: '5',
    firstFlight: '29 Jan 2010',
    inService: '2020',
    built: 'about 30',
    operators: 'Russian Aerospace Forces',
    carrier: false,
    nickname: 'Felon (NATO)',
    history:
      'Russia\'s first stealth fighter, developed as the PAK FA (T-50). It keeps the agility of the Flanker family (three-dimensional thrust vectoring, all-moving tails, movable root extensions) in a shaped airframe with internal bays. Deliveries began slowly in 2020; the new izdeliye 30 engine is still in testing.',
    strengths: ['Mach 2 and 65,000 ft with supercruise near Mach 1.3', '3D thrust vectoring: post-stall turns like the Su-35', 'Twelve missiles, six of them inside'],
    weaknesses: ['A big target with a hot exhaust', 'Heavy: it bleeds energy in long turning fights at low speed'],
    tactics: 'Use its speed and altitude for long R-77M shots; in close, the vectoring nozzles and R-74Ms with the helmet sight make it deadly at any angle.',
  },
  GRIPEN: {
    nation: 'Sweden',
    region: 'europe',
    flag: ['#006aa7', '#fecc00'],
    flagH: true,
    manufacturer: 'Saab',
    generation: '4.5',
    firstFlight: '15 Jun 2017',
    inService: '2021 (Brazil), 2025 (Sweden)',
    built: 'about 40 E and F so far',
    operators: 'Swedish Air Force, Brazilian Air Force',
    carrier: false,
    nickname: 'Griffin',
    history:
      'Sweden\'s fighter was designed to disperse to roads and forest strips and be rearmed by a handful of conscripts in ten minutes. The E is a near-new aircraft: a longer, wider body with 40% more fuel, the F414 engine, the swashplate-mounted Raven AESA radar and the Arexis electronic warfare suite, and a software architecture built to be updated fast.',
    strengths: ['Lightest and smallest jet in the theater: low infrared and radar signature', 'Raven radar looks 100 degrees off the nose', 'Meteor ramjet missiles and IRIS-T, which can turn on targets behind the wing line'],
    weaknesses: ['One engine and little fuel', 'Only eight missiles; lighter punch than the twin-engine jets'],
    tactics: 'Fight from long range with Meteor and crank hard while the swashplate radar keeps the target. Up close, IRIS-T and the high-off-boresight helmet sight give a shot almost anywhere.',
  },
  F15EX: {
    nation: 'United States',
    region: 'usa',
    flag: ['#b22234', '#ffffff', '#3c3b6e'],
    manufacturer: 'Boeing',
    generation: '4.5',
    firstFlight: '2 Feb 2021',
    inService: '2024',
    built: 'In production',
    operators: 'U.S. Air Force (Israel and Indonesia have ordered versions)',
    carrier: false,
    nickname: 'Eagle II',
    history:
      'The newest Eagle: a clean-sheet update of the F-15 with fly-by-wire controls, a digital cockpit, the APG-82 AESA radar and the EPAWSS electronic-warfare suite. The Air Force bought it to replace worn-out F-15Cs quickly, and to carry the biggest air-to-air load of any fighter in service.',
    strengths: ['Carries 16 air-to-air missiles, more than any other jet here', 'Mach 2.5: the fastest top speed in the library', 'Big AESA radar and EPAWSS auto-countermeasures'],
    weaknesses: ['Large and heavy: bleeds energy in a slow turning fight', 'No IRST: needs its radar (which warns the target) to lock'],
    tactics: 'Fight long. Use the speed and the missile count to shoot first and keep shooting, and never let a lighter jet drag you into a slow knife fight.',
  },
  FA18EF: {
    nation: 'United States',
    region: 'usa',
    flag: ['#b22234', '#ffffff', '#3c3b6e'],
    manufacturer: 'Boeing (McDonnell Douglas)',
    generation: '4.5',
    firstFlight: '29 Nov 1995',
    inService: '1999',
    built: 'Over 600',
    operators: 'U.S. Navy, Royal Australian Air Force, Kuwait',
    carrier: true,
    nickname: 'Rhino',
    history:
      'A larger, longer-legged development of the original Hornet, built to fly off aircraft carriers. It became the backbone of U.S. Navy carrier air wings, with a strengthened airframe and landing gear for arrested landings and the APG-79 AESA radar.',
    strengths: ['Excellent nose authority at high angle of attack and low speed', 'Long combat range and a tough, carrier-rated airframe', '11 weapon stations: up to 10 air-to-air missiles, or bombs and missiles together'],
    weaknesses: ['Slowest top speed in the library (Mach 1.8)', 'Lowest thrust-to-weight: slow to regain energy', '7.5 G limit'],
    tactics: 'Use the high-AoA nose to point first in a close fight, but avoid long energy fights and drag races with faster jets.',
  },
  F16C: {
    nation: 'United States',
    region: 'usa',
    flag: ['#b22234', '#ffffff', '#3c3b6e'],
    manufacturer: 'General Dynamics, now Lockheed Martin',
    generation: '4',
    firstFlight: '20 Jan 1974',
    inService: '1978',
    built: 'More than 4,600',
    operators: 'U.S. Air Force and about 25 other air forces, including Belgium, Denmark, Greece, Israel, the Netherlands, Norway, Poland, Turkey and Ukraine',
    carrier: false,
    nickname: 'Viper',
    history:
      'Born from the Lightweight Fighter competition as a small, cheap dogfighter, the F-16 was the first production fighter flown entirely by computer: an unstable airframe kept in line by fly-by-wire, with a side-stick and a seat tilted back 30 degrees so the pilot can take 9 G. It grew into the world\'s most widely flown modern fighter, and the Block 50 with its F110 engine and AESA radar upgrade still fights on the front line today.',
    strengths: ['Superb instantaneous turn and roll rate: 9 G and 300° a second', 'Small and hard to see, with a small radar signature', 'Frameless bubble canopy: the best view out of any jet here'],
    weaknesses: ['Only six air-to-air missiles and short legs on internal fuel', 'Single engine and a smaller radar than the big twins', 'No IRST and no G-limiter override: 9 G is the hard limit'],
    tactics: 'Get in close. Use the turn rate and the view to win the merge, take the high-off-boresight AIM-9X shot, and drop the tanks before you fight. Against long-range jets, use terrain and your small size to get inside their missile range unseen.',
  },
  TYPHOON: {
    nation: 'UK · Germany · Italy · Spain',
    region: 'europe',
    flag: ['#012169', '#ffce00', '#009246', '#aa151b'],
    manufacturer: 'Eurofighter (Airbus, BAE Systems, Leonardo)',
    generation: '4.5',
    firstFlight: '27 Mar 1994',
    inService: '2003',
    built: 'About 600',
    operators: 'UK, Germany, Italy, Spain, Austria, Saudi Arabia, Oman, Kuwait, Qatar',
    carrier: false,
    nickname: 'Eurofighter',
    history:
      'Four European nations built it together as a pure air-superiority fighter: an unstable canard-delta flown by computer, with huge thrust for its weight. It climbs and accelerates superbly and carries the PIRATE infrared search-and-track for passive, silent targeting.',
    strengths: ['Outstanding acceleration and climb', 'PIRATE IRST locks targets without radar (no RWR warning for them)', 'Radar with a wide 100° field of regard'],
    weaknesses: ['No thrust vectoring: loses the post-stall fight to the Su-35S and F-22A', 'Fewer missiles than the F-15EX or Su-35S'],
    tactics: 'Climb high and fast, find targets silently with the IRST, and use the energy advantage to set up the shot rather than turning in circles.',
  },
  SU35: {
    nation: 'Russia',
    region: 'russia',
    flag: ['#ffffff', '#0039a6', '#d52b1e'],
    flagH: true,
    manufacturer: 'Sukhoi',
    generation: '4.5',
    firstFlight: '19 Feb 2008',
    inService: '2014',
    built: 'Over 100',
    operators: 'Russia, China',
    carrier: false,
    nickname: 'Flanker-E',
    history:
      'The final, most advanced Flanker before the Su-57: a deeply modernised Su-27 with 3D thrust-vectoring AL-41F1S engines, the powerful Irbis-E passive phased-array radar, the OLS-35 infrared search-and-track and a big internal fuel load.',
    strengths: ['3D thrust vectoring: post-stall moves nothing else can match', 'Irbis-E radar: the longest detection range in the library', 'Longest combat range, 12 missiles and an IRST'],
    weaknesses: ['Large radar signature: seen first by everyone', 'PESA radar scans slower than the AESAs'],
    tactics: 'Turn the fight into a slow-speed knife fight where thrust vectoring rules, and use the IRST to get close unannounced.',
  },
  RAFALE: {
    nation: 'France',
    region: 'europe',
    flag: ['#002395', '#ffffff', '#ed2939'],
    manufacturer: 'Dassault Aviation',
    generation: '4.5',
    firstFlight: '19 May 1991',
    inService: '2001',
    built: 'Over 250',
    operators: 'France, Egypt, Qatar, India, Greece, Croatia (more on order)',
    carrier: true,
    nickname: 'Squall',
    history:
      'France built its own "omnirole" fighter when it left the Eurofighter program: a compact canard-delta that does air defence, strike and nuclear deterrence, with a carrier version (Rafale M) for the French Navy. This is the single-seat air force jet at the F4 standard, qualified in 2023: a sharper infrared eye in the nose, a helmet sight, better links to the rest of the force and new missiles. It carries the Meteor, a ramjet missile with the biggest no-escape zone of any in the game.',
    strengths: ['Meteor ramjet missile: the most energy at long range', 'Fastest roll rate and the SPECTRA EW suite with auto-countermeasures', 'OSF IRST for silent tracking'],
    weaknesses: ['Lower top speed (Mach 1.8) than the heavy fighters', 'Small airframe: less thrust than the F-22A or Typhoon'],
    tactics: 'Take the long shot with the Meteor, then stay agile: the Rafale is at its best rolling and pointing in the middle of the fight.',
  },
  F22: {
    nation: 'United States',
    region: 'usa',
    flag: ['#b22234', '#ffffff', '#3c3b6e'],
    manufacturer: 'Lockheed Martin (with Boeing)',
    generation: '5',
    firstFlight: '7 Sep 1997',
    inService: '2005',
    built: '195',
    operators: 'U.S. Air Force only',
    carrier: false,
    nickname: 'Raptor',
    history:
      'The first fifth-generation fighter: built for stealth, supercruise (supersonic flight without afterburner) and super-manoeuvrability with pitch-vectoring nozzles. Production stopped at 195 aircraft and export was never allowed; it is still the benchmark air-dominance fighter.',
    strengths: ['Supercruises at Mach 1.8 without afterburner', 'Best thrust-to-weight and climb in the library', '2D thrust vectoring for post-stall pitch moves'],
    weaknesses: ['Only 8 missiles, all carried internally', 'No IRST'],
    tactics: 'Arrive fast and high on dry thrust, take the first shots, and use the vectoring nozzles if anything gets close.',
  },
  F35A: {
    nation: 'United States',
    region: 'usa',
    flag: ['#b22234', '#ffffff', '#3c3b6e'],
    manufacturer: 'Lockheed Martin (with Northrop Grumman and BAE Systems)',
    generation: '5',
    firstFlight: '15 Dec 2006',
    inService: '2016',
    built: 'Over 1,000 (all versions)',
    operators: 'U.S. Air Force and more than a dozen allied air forces',
    carrier: false,
    nickname: 'Lightning II',
    history:
      'The Joint Strike Fighter: one design built in three versions, the A for runways, the B for short take-off and vertical landing, the C for carriers. The A is the Air Force\'s: a stealthy single-engine multirole jet that fuses its radar, the EOTS under its chin and six DAS cameras round the airframe into one picture on the pilot\'s helmet, so it has no head-up display at all. It is the most numerous fifth-generation fighter in the world.',
    strengths: ['Sensor fusion: the EOTS and DAS see all round the jet, with missile-launch warning', 'The most powerful fighter engine flying, and 9 G', 'Four AMRAAMs inside, ten missiles in beast mode, or 2,000 lb bombs'],
    weaknesses: ['Tops out at Mach 1.6: slower than the twin-engine heavies', 'Only 180 rounds for the gun', 'One engine'],
    tactics: 'See first and shoot first: four AMRAAMs from the bays at long range, then use the high-AoA authority to point the nose if anything gets in close.',
  },
  MIG31: {
    nation: 'Russia',
    region: 'russia',
    flag: ['#ffffff', '#0039a6', '#d52b1e'],
    flagH: true,
    manufacturer: 'Mikoyan',
    generation: '4',
    firstFlight: '16 Sep 1975',
    inService: '1981',
    built: 'About 520',
    operators: 'Russia, Kazakhstan',
    carrier: false,
    nickname: 'Foxhound',
    history:
      'Built from the MiG-25 to guard the Soviet Union\'s vast northern frontier: a two-seat interceptor that dashes out at nearly three times the speed of sound and hunts bombers, cruise missiles and spy planes with the first phased-array radar ever fitted to a fighter. Four of them, sharing radar pictures by datalink, could watch a front hundreds of kilometres wide. The MiG-31BM upgrade added the Zaslon-M radar, digital cockpit displays and the R-37M, a missile that reaches out further than any other in service.',
    strengths: ['Fastest jet in the library: Mach 2.83 up high, Mach 1.23 on the deck', 'R-37M: the longest-range missile in the game', 'Zaslon-M radar tracks 24 targets'],
    weaknesses: ['Limited to 5 G: it cannot turn with any fighter', 'Huge radar and heat signature', 'No missile warning, weak jamming'],
    tactics: 'Climb high, go fast and shoot first from very far away with the R-37M, then turn away and run: nothing else can catch you, and nothing should get close enough to turn with you.',
  },
  SR71: {
    nation: 'United States',
    region: 'usa',
    flag: ['#b22234', '#ffffff', '#3c3b6e'],
    manufacturer: 'Lockheed Skunk Works',
    generation: '3',
    firstFlight: '22 Dec 1964',
    inService: '1966',
    built: '32',
    operators: 'US Air Force, NASA',
    carrier: false,
    nickname: 'Blackbird',
    history:
      'Kelly Johnson\'s Skunk Works built it in secret from titanium bought through shell companies, because nothing else could survive the heat of sustained Mach 3. For 24 years it photographed and recorded the world\'s most defended places from 80,000 ft and was never shot down: more than 4,000 missiles were fired at it, and every one fell behind. Crews called it the Habu. It still holds the speed record for an air-breathing crewed jet, 2,193 mph, set in 1976.',
    strengths: ['Fastest jet in the game: Mach 3.5, cruising above 80,000 ft', 'Outruns and outclimbs every missile and interceptor', 'Low radar return for its size; huge range'],
    weaknesses: ['Completely unarmed: no gun, no missiles, no flares', 'Turns like an ocean liner: 3 G limit and a vast turn radius', 'Long take-off roll; slow and heavy at low speed'],
    tactics: 'Never fight. Plan the route, climb to 75,000 ft and above, push past Mach 3 and let altitude and speed keep you alive. Turns cost miles: start them early. If a missile comes, accelerate and turn away; it will run out of energy long before you do.',
  },
  X15: {
    nation: 'United States',
    region: 'usa',
    flag: ['#b22234', '#ffffff', '#3c3b6e'],
    manufacturer: 'North American Aviation',
    generation: '3',
    firstFlight: '8 Jun 1959',
    inService: '1959 (research)',
    built: '3',
    operators: 'NASA, US Air Force, US Navy',
    carrier: false,
    nickname: 'X-15',
    history:
      'Three were built to find out what happens to a winged aircraft, and its pilot, at hypersonic speed and at the edge of space. Between 1959 and 1968 they flew 199 times, dropped from a B-52 over the Nevada and Utah desert. Joe Walker took one to 354,200 ft in 1963; Pete Knight flew the rebuilt X-15A-2, with drop tanks and a white heat-shield coating, to Mach 6.72 (4,520 mph) in 1967, a record no winged crewed aircraft has beaten. Eight of its pilots earned astronaut wings. Neil Armstrong flew it before he flew to the Moon.',
    strengths: ['Highest-flying jet in the game: 354,000 ft, above the edge of space', 'Fastest jet in the game: Mach 6.7', '57,000 lb rocket: climbs at more than 2 G straight up'],
    weaknesses: ['When the propellant runs out it is a glider', 'Unarmed, and no radar', 'Lands without power, fast, on skids: there is no second chance'],
    tactics: 'Light the rocket, pull up to 40-45 degrees and climb: that is the way to the edge of space. For speed, level off at about 100,000 ft with the rocket burning. Above the air only the thrusters point the nose: keep it pointed along your path. Coming back down, hold 20-25 degrees angle of attack so the thickening air slows you before it crushes you, then glide home and pick your runway early.',
  },
  // (not a real aircraft: kept out of the jet library's comparisons, see jetLibrary.ts)
  SLEIGH: {
    nation: 'North Pole',
    region: 'europe',
    flag: ['#b3122a', '#ffffff', '#1f6b3a'],
    manufacturer: "Santa's workshop",
    generation: '3',
    firstFlight: '24 Dec, every year',
    inService: 'Every Christmas Eve',
    built: '1',
    operators: 'Santa Claus',
    carrier: false,
    nickname: 'Nine reindeer',
    history:
      'A red and gold sleigh on steel runners, drawn by nine reindeer: Dasher, Dancer, Prancer, Vixen, Comet, Cupid, Donner and Blitzen, with Rudolph in the lead, his red nose lighting the way through the snow. It flies on Christmas magic rather than wings, so it hovers, rises straight up and sets down on its runners anywhere.',
    strengths: ['Hovers, takes off and lands vertically, anywhere', 'Boosts to Mach 11.2 and can warp 144 km anywhere you aim', 'Unlimited range: the reindeer never tire'],
    weaknesses: ['Unarmed: it carries only gifts', 'Magic, not aerodynamics: it will not out-turn a fighter', 'Hit the ground fast and the gifts go everywhere'],
    tactics: 'Throttle sets the speed: closed, it hovers and holds its height; the stick (or PAGE UP / PAGE DOWN) climbs and descends. Push to 100 % for a 250 m/s cruise and through the detent (or TAB) to boost. Press 7 to warp 144 km wherever you aim: straight up into space, past the edge of the map, from the ground, even into the ground or the sea (then you crash). Hold SHIFT and tap 7 for a nonstop warp that keeps going, steering where you aim, until you let go of SHIFT. To land, close the throttle, brake, and let it down gently onto the snow.',
  },
};

export const REGION_NAME: Record<Region, string> = { usa: 'USA', europe: 'EUROPE', russia: 'RUSSIA', china: 'CHINA' };
