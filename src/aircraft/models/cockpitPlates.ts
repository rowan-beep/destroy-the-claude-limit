// What stands on the consoles and side walls of each jet's cockpit: its panels, by name, front to back, and what is on them
// (written as cockpitFit.ts readPlate reads it).
//
// The names and groups are those commonly published for these jets (flight manuals that are public, museum walkarounds, photographs).
// GUESS: the order on the consoles is fitted to the room there is here; the lever positions are only for looks. For the F-22, F-35A,
// Su-57 and J-20A little is published: their panels are what such a jet must have, in the style of the photographs.

import type { AircraftType } from '../specs';

export interface Plates {
  /** the strip inboard of the throttle */
  quad: string[];
  /** the left console behind the throttle, the right one from its front end */
  left: string[];
  right: string[];
  /** on the side walls above the consoles */
  wallL: string[];
  wallR: string[];
  /** on the shelves between the consoles and the panel, if the jet has them */
  front?: [string, string];
  /** the plates' paint, if not the console's; dark writing on pale plates */
  paint?: number;
  ink?: string;
  /** the throttle's grip: one or two, and its shape */
  throttle: 'us' | 'split' | 'euro' | 'ru' | 'slab' | 'classic';
}

/**
 * The narrow outboard column of each console: breakers, plugs, small lamps and dimmers, in the jet's own language.
 * GUESS: every such jet has these along the consoles' outer edge, but which ones stand where is not published for all.
 */
const EDGE: Record<'en' | 'fr' | 'ru' | 'zh', [string[], string[]]> = {
  en: [
    ['CKT BKR|FUEL_L:C3;FUEL_R:C3;IGN:C3;FLAP:C3', 'G-SUIT|TEST:bA;PRESS:k', 'HEADSET|JACK:c', 'LAMP|TEST:b;BRT:k'],
    ['CKT BKR|ESS_DC:C3;ESS_AC:C3;INST:C3;LIGHTS:C3', 'CAMERA|REC:lR;RUN:t', 'MAP LT|BRT:k;RED:t', 'AUX PWR|28V:c', 'CKT BKR|PITOT:C3;STBY:C3;NAV:C3'],
  ],
  fr: [
    ['DISJ.|CARB_G:C3;CARB_D:C3;ALLUM:C3;BECS:C3', 'ANTI-G|TEST:bA;PRESS:k', 'CASQUE|PRISE:c', 'LAMPES|TEST:b;BRT:k'],
    ['DISJ.|BUS_1:C3;BUS_2:C3;PLANCHE:C3;FEUX:C3', 'CAMERA|ENR:lR;MARCHE:t', 'LISEUSE|BRT:k;ROUGE:t', 'AUX|28V:c', 'DISJ.|PITOT:C3;SECOURS:C3;NAV:C3'],
  ],
  ru: [
    ['АЗС|НАСОСЫ:C3;КРАНЫ:C3;ЗАЖИГ:C3;НОСКИ:C3', 'ППК|ПРОВ:bA;ДАВЛ:k', 'ШЛЕМ|РАЗЪЕМ:c', 'ЛАМПЫ|КОНТР:b;ЯРК:k'],
    ['АЗС|ШИНА_1:C3;ШИНА_2:C3;ПРИБОР:C3;СВЕТ:C3', 'ФОТО|ЗАП:lR;ВКЛ:t', 'ЛАМПА|ЯРК:k;КРАСН:t', 'РОЗЕТКА|27В:c', 'АЗС|ПВД:C3;РЕЗЕРВ:C3;НАВИГ:C3'],
  ],
  zh: [
    ['断路器|左油泵:C3;右油泵:C3;点火:C3;襟翼:C3', '抗荷|测试:bA;压力:k', '头盔|插座:c', '灯|测试:b;亮度:k'],
    ['断路器|直流:C3;交流:C3;仪表:C3;灯光:C3', '记录|录像:lR;开:t', '阅读灯|亮度:k;红光:t', '电源|28V:c', '断路器|空速管:C3;备用:C3;导航:C3'],
  ],
};
/** a jet's outboard columns: left, right */
export const edgePlates = (type: AircraftType): [string[], string[]] => EDGE[type === 'RAFALE' ? 'fr' : type === 'J20' ? 'zh' : type === 'SU35' || type === 'SU57' || type === 'MIG31' ? 'ru' : 'en'];

const US_QUAD = ['|FRICTION:w', '|FINGER_LIFT:L', '|RDR_ELEV:w', '|CUTOFF:g'];

export const PLATES: Record<AircraftType, Plates> = {
  F15EX: {
    quad: US_QUAD,
    left: ['EXT LIGHTS|POSITION:r FORMATION:k;ANTI-COLL:t TAXI:t', 'FUEL|WING:t CTR:t CONF_TANK:t;DUMP:g SLIPWAY:g EXT_TRANS:r', 'INTEGRATED COMM|CRYPTO:r MIC:t VW:k;TONE:t ANT:t ICS:k', 'GND POWER|GND_PWR_1:r GND_PWR_2:t', 'SEAT|SEAT_ADJ:t ARM:y'],
    right: ['OXYGEN|FLOW:i PSI:i;SUPPLY:LG DILUTER:L EMER:LR', 'ENGINE CONTROL|GEN_L:t GEN_R:t EMER_GEN:g;ENG_L:g ENG_R:g EXT_PWR:r', 'ECS|TEMP:K MODE:r;AIR_SOURCE:r ANTI-FOG:t WSHLD:t', 'INTERIOR LIGHTS|INST:k CONSOLE:k UFC:k;FLOOD:k CHART:k WARN/CAUT:k', 'COMPASS|SYNC:b LAT:w MODE:r'],
    wallL: ['CAS|YAW:t ROLL:t PITCH:t T/O_TRIM:bG', 'RADAR|POWER:r FREQ:w', 'EMERG|JETT:hR', 'BREAKERS|FUEL:C8'],
    wallR: ['CANOPY|CONTROL:LA', 'CIRCUIT BREAKERS|AFCS:C6 SPD_BK:C6', 'STORM|FLOOD:t', '|AIR:v'],
    throttle: 'split',
  },
  F16C: {
    quad: ['|CUTOFF:g', '|MAN_RNG:w', '|ANT_ELEV:w', '|FRICTION:w'],
    left: ['TEST|FIRE&OHEAT:b OXY_QTY:t MAL&IND:b;PROBE_HEAT:t EPU/GEN:t FLCS_PWR:r', 'FLT CONTROL|DIGITAL:t ALT_FLAPS:t LE_FLAPS:t;FLCS:t BIT:t MAN_TF:b', 'MANUAL TRIM|ROLL:w PITCH:w YAW:k', 'FUEL|MASTER:g INERTING:t ENG_FEED:r REFUEL:t', 'AUX COMM|CNI:r CHAN:d126X M-4:t', 'EPU|EPU:g RUN:lG HYDRAZN:lA AIR:lG', 'ELEC|MAIN_PWR:r CAUTION:b BATT:lR PMG:lA'],
    right: ['SNSR PWR|L_HDPT:t R_HDPT:t;FCR:t RDR_ALT:r', 'HUD|SCALES:t FPM:t DED:t;ALT:t BRT:t TEST:t', 'INTERIOR LIGHTING|CONSOLES:k INST_PNL:k DED:k;FLOOD:k MAL&IND:t AR_STATUS:k', 'AIR COND|TEMP:K AIR_SOURCE:r', 'AVIONICS POWER|MMC:t ST_STA:t MFD:t UFC:t;GPS:t DL:t INS:r'],
    wallL: ['ENG & JET START|JFS:t ENG_CONT:g MAX_PWR:t', 'AUDIO 1|COMM_1:k COMM_2:k MSL:k TF:k THREAT:k', 'AUDIO 2|ICS:k TACAN:k ILS:k', 'CANOPY|JETT:hR'],
    wallR: ['OXYGEN REGULATOR|FLOW:i SUPPLY:LG DILUTER:L EMER:LR', 'ANTI ICE|ENGINE:t ANT_SEL:r', 'ZEROIZE|OFP:g VOICE:t', '|AIR:v'],
    front: ['ALT GEAR|PULL:h RESET:bR', 'PRESSURE|HYD_A:i HYD_B:i CABIN:i'],
    throttle: 'slab',
  },
  FA18EF: {
    quad: US_QUAD,
    left: ['FCS|RUD_TRIM:K GAIN:g T/O_TRIM:b', 'FUEL|PROBE:t EXT_WING:t;DUMP:t EXT_CTR:t', 'EXT LT|POSITION:k FORMATION:k STROBE:t', 'APU|APU:t ENG_CRANK:r READY:lG', 'VOL|VOX:k ICS:k RWR:k WPN:k;TCN:k COMM_1:k COMM_2:k MIDS:k', 'OXYGEN|OBOGS:t FLOW:K'],
    right: ['ELEC|BATT_E:i BATT:r;L_GEN:t R_GEN:t', 'ECS|MODE:r CABIN_TEMP:K;PRESS:r BLEED_AIR:r', 'INTR LT|CONSOLES:k INST_PNL:k FLOOD:k;CHART:k WARN/CAUT:k LT_TEST:t', 'SNSR|FLIR:t LTD/R:g RADAR:r INS:r', 'KY-58|MODE:r FILL:r VOL:k PWR:r'],
    wallL: ['COMM|RELAY:t G_XMT:t IFF:r MODE_4:r', 'GEN TIE|GEN_TIE:g', 'FIRE TEST|TEST:t', 'GND PWR|1:t 2:t 3:t 4:t EXT:r', 'MC|MC_1:t HYD_ISOL:t'],
    wallR: ['CANOPY|OPEN:L', 'WINDSHIELD|ANTI_ICE:t DEFOG:k', 'CIRCUIT BREAKERS|FCS_CHAN:C4 HOOK:C4 LG:C2', '|AIR:v'],
    throttle: 'split',
  },
  RAFALE: {
    quad: ['|FRICTION:w', '|STOP_G:y', '|STOP_D:y', '|SECOURS:g'],
    left: ['MOTEURS|ALLUM_G:t ALLUM_D:t;POMPE_G:t POMPE_D:t APU:bG', 'CARBURANT|TRANSFERT:r PERCHE:g;BIDONS:t VIDE-VITE:g', 'CDVE|SECOURS:g TEST:b NORM:lG', 'RADIO|V/UHF_1:k V/UHF_2:k;TACAN:k MISSILE:k', 'FEUX|NAV:t FORM:k PHARE:t'],
    right: ['ELEC|BATT:t ALT_G:t ALT_D:t', 'NAV|INS:r MODE:r', 'ECLAIRAGE|PLANCHE:k BANQ:k;VISU:k SECOURS:k', 'CLIMATISATION|TEMP:K DEBIT:r;DESEMBUAGE:t AIR:t', 'OXYGENE|100%:t SECOURS:LR DEBIT:i', 'IFF|MODE:r CODE:p'],
    wallL: ['VERRIERE|FERME:L ARMEE:lG', 'TRAIN SECOURS|TIRER:h', 'DISJONCTEURS|CDV:C6 TRAIN:C5'],
    wallR: ['DISJONCTEURS|ELEC:C8 VENT:C6', 'LAMPE|BRT:k', '|AIR:v', 'ZERO|CODES:g'],
    throttle: 'euro',
  },
  TYPHOON: {
    quad: ['|FRICTION:w', '|LP_COCK_L:g', '|LP_COCK_R:g', '|TRIM:w'],
    left: ['ENGINES|L_START:b R_START:b;L_MASTER:g R_MASTER:g', 'FUEL|PROBE:t XFER:r;X-FEED:t DUMP:g', 'FCS|RESET:bG TEST:b GND:lG', 'LIGHTING|NAV:t FORM:k;STROBE:t TAXI:t', 'COMMS|RAD_1:k RAD_2:k TONES:k DVI:k'],
    right: ['ELECTRICS|BATT:t L_GEN:t R_GEN:t;GPU:t APU:bG', 'ENVIRONMENT|TEMP:K FLOW:r;DEMIST:t ECS:r', 'INTERNAL LIGHTS|PANEL:k MHDD:k;FLOOD:k CONSOLE:k', 'OXYGEN|OBOGS:t BOTTLE:LR FLOW:i', 'NAV/IDENT|IFF:r MODE:p', 'BULK STORAGE|PDS:c ERASE:g'],
    wallL: ['CANOPY|OPEN:L LOCK:lG', 'GEAR EMERG|PULL:h', 'VOICE|DVI_BIT:b', 'FUSES|FCS:C6 UTIL:C6'],
    wallR: ['SEAT|PAN_HT:t', 'FUSES|AVS:C8 DASS:C6', '|AIR:v', 'MAP LIGHT|BRT:k'],
    throttle: 'euro',
  },
  F22: {
    quad: ['|FRICTION:w', '|CUTOFF_L:g', '|CUTOFF_R:g', '|TRIM:w'],
    left: ['EXTERIOR LIGHTS|FORM:k NAV:t;STROBE:t AAR:k', 'FUEL|IFR_DOOR:t TRANSFER:r;DUMP:g EXT_TANK:t', 'FLCS|RESET:bG TEST:b BACKUP:g', 'VOLUME|COM_1:k COM_2:k ICS:k;ILS:k TACAN:k WARN:k', 'APU|START:t READY:lG FAULT:lA'],
    right: ['ELECTRICAL|BATT:t GEN_L:t GEN_R:t', 'INTERIOR LIGHTS|CONSOLE:k PANEL:k;FLOOD:k DISPLAY:k', 'ECS|TEMP:K AIR_SOURCE:r;DEFOG:t RAM_AIR:g', 'OXYGEN|OBOGS:t BACKUP:LG;TEST:b FLOW:i', 'DATA|CARTRIDGE:c ZEROIZE:g'],
    wallL: ['CANOPY|CONTROL:L LOCK:lG', 'EMERG GEAR|PULL:h', 'ENGINE|L_START:t R_START:t', '|BKRS:C8'],
    wallR: ['CANOPY JETT|PULL:hR', 'BREAKERS|A:C6 B:C6', '|AIR:v', 'STORM|FLOOD:t'],
    throttle: 'split',
  },
  F35A: {
    quad: ['|FRICTION:w', '|ENGINE:g', '|TRIM:w', '|START:b'],
    left: ['ENGINE|START:bG IGN:t;FUEL_OFF:g BACKUP:g', 'AIR REFUEL|DOOR:t DISC:b', 'EXT LIGHTS|FORM:k NAV:t;AAR:k STROBE:t', 'AUDIO|RAD_A:k RAD_B:k;WARN:k ICS:k'],
    right: ['POWER|BATT_1:t BATT_2:t;IPP:t GEN:t', 'LIGHTS|PANEL:k FLOOD:k', 'OXYGEN|OBOGS:t BACKUP:LG FLOW:i', 'ECS|TEMP:K DEFOG:t', 'PMD|PORT:c ZEROIZE:g'],
    wallL: ['CANOPY|SWITCH:t', 'BREAKERS|A:C6'],
    wallR: ['CANOPY JETT|PULL:hR', '|AIR:v'],
    throttle: 'slab',
  },
  GRIPEN: {
    quad: ['|FRICTION:w', '|HP_COCK:g', '|TRIM:w', '|LT:b'],
    left: ['ENGINE|START:t LP_COCK:g;APU:bG IGN:t', 'FUEL|REFUEL:t TRANSFER:r;DROP_TANK:t CTR:t', 'FCS|TEST:b BACKUP:g;RESET:bG OK:lG', 'AUDIO|RAD_1:k RAD_2:k;TILS:k WARN:k', 'EXT LIGHTS|NAV:t FORM:k'],
    right: ['ELECTRIC|MAIN:t GEN:t BATT:t', 'CABIN|TEMP:K DEFOG:t;AIR:r SEAT:t', 'INT LIGHTS|PANEL:k CONSOLE:k;FLOOD:k HUD:k', 'OXYGEN|100%:t EMER:LR FLOW:i', 'MISSION DATA|DTU:c ERASE:g', 'IFF|MODE:r CODE:p'],
    wallL: ['CANOPY|CONTROL:L LOCKED:lG', 'GEAR EMERG|PULL:h', 'FUSES|FCS:C6 ENG:C6'],
    wallR: ['FUSES|AVS:C8 EW:C6', '|AIR:v', 'MAP LIGHT|BRT:k'],
    throttle: 'euro',
  },
  SU35: {
    quad: ['|СТОП_Л:g', '|СТОП_П:g', '|ТРЕНИЕ:w', '|ТРИМ:w'],
    left: ['ЗАПУСК|ЛЕВ:bG ПРАВ:bG ВСУ:t;ЗЕМЛЯ:t ВОЗДУХ:t', 'ТОПЛИВО|НАСОС_Л:t НАСОС_П:t;ПЕРЕКР_Л:g ПЕРЕКР_П:g ШТАНГА:t', 'СДУ|РЕЖИМ:r ТЕСТ:b ОТКАЗ:lR', 'СВЯЗЬ|РАДИО_1:k РАДИО_2:k;КАНАЛ:d18 МАРКЕР:t', 'КИСЛОРОД|ПОДАЧА:LG 100%:L ИК-52:i'],
    right: ['ЭЛЕКТРО|АККУМ_1:t АККУМ_2:t;ГЕН_Л:t ГЕН_П:t ПТО:t', 'СВЕТ|ПРИБОРЫ:k ПУЛЬТЫ:k;АНО:r СТРОЙ:k', 'ОБОГРЕВ|ПВД:t СТЕКЛО:t;ТЕМП:K НАДДУВ:t', 'НАВИГАЦИЯ|ИНС:r СНС:t РСБН:d40', 'ОПОЗНАВАНИЕ|РЕЖИМ:r БЕДСТВ:g;КОД:p СТИРАН:g'],
    wallL: ['ФОНАРЬ|ЗАКР:L АВАР:hR', 'ШАССИ АВАР|ВЫПУСК:h', 'АЗС|СДУ:C7 ТОПЛ:C6'],
    wallR: ['АЗС|РЛС:C8 БКО:C6', 'ЗАЩИТА|БКО:t ЛТЦ:r', 'ОБДУВ|:v'],
    paint: 0x66828d,
    throttle: 'ru',
  },
  SU57: {
    quad: ['|СТОП_Л:g', '|СТОП_П:g', '|ТРЕНИЕ:w', '|ТРИМ:w'],
    left: ['ЗАПУСК|ЛЕВ:bG ПРАВ:bG;ВСУ:t ПРОКР:t', 'ТОПЛИВО|ПЕРЕКР_Л:g ПЕРЕКР_П:g;ШТАНГА:t СЛИВ:g', 'КСУ|РЕЖИМ:r ТЕСТ:b НОРМА:lG', 'СВЯЗЬ|РАДИО_1:k РАДИО_2:k;СПУ:k СИГНАЛ:k', 'КИСЛОРОД|БКДУ:t ЗАПАС:LR;ПОДАЧА:i 100%:t'],
    right: ['ЭЛЕКТРО|АККУМ:t ГЕН_Л:t ГЕН_П:t', 'СВЕТ|ПУЛЬТЫ:k ЭКРАНЫ:k;АНО:r СТРОЙ:k', 'КЛИМАТ|ТЕМП:K ОБДУВ:r;СТЕКЛО:t НАДДУВ:t', 'ОПОЗНАВАНИЕ|РЕЖИМ:r БЕДСТВ:g', 'ДАННЫЕ|ВВОД:c СТИРАН:g'],
    wallL: ['ФОНАРЬ|ЗАКР:L АВАР:hR', 'ШАССИ АВАР|ВЫПУСК:h', 'АЗС|КСУ:C7'],
    wallR: ['АЗС|РЛС:C8 БКО:C6', 'ОТСЕКИ|АВАР:g', 'ОБДУВ|:v'],
    paint: 0x4a7f88,
    throttle: 'ru',
  },
  MIG31: {
    quad: ['|СТОП_Л:g', '|СТОП_П:g', '|ФОРСАЖ:t', '|ТРЕНИЕ:w'],
    left: ['ЗАПУСК|ЛЕВ:bG ПРАВ:bG АГРЕГАТ:t;ЗЕМЛЯ:t ВОЗДУХ:t', 'ТОПЛИВО|НАСОС_1:t НАСОС_2:t ПТБ:t;ПЕРЕКР_Л:g ПЕРЕКР_П:g КОЛЬЦ:g', 'САУ|ТАНГАЖ:t КРЕН:t КУРС:t;СБРОС:bR СТАБ:bG', 'Р-862|КАНАЛ:d12 ГРОМК:k;АРК:k ПШ:t', 'КИСЛОРОД|ПОДАЧА:i ЗАПАС:i;100%:LG АВАР:LR'],
    right: ['ЭЛЕКТРО|АККУМ:t ГЕН_Л:t ГЕН_П:t;~115В:i =27В:i', 'ОСВЕЩЕНИЕ|КРАСН:k БЕЛЫЙ:k;АНО:r ФАРЫ:r', 'ОБОГРЕВ|ПВД:t СТЕКЛО:t;ТЕМП:K КАБИНА:i', 'НАВИГАЦИЯ|РСБН:d27 РСДН:t;КУРС:r СОГЛ:b', 'ОТВЕТЧИК|КОД:r БЕДСТВ:g СТИРАН:g'],
    wallL: ['ФОНАРЬ|ЗАКР:L АВАР:hR', 'ШАССИ АВАР|ВЫПУСК:h', 'АЗС|ДВИГ:C8 ТОПЛ:C6'],
    wallR: ['АЗС|РЛС:C8 СВЯЗЬ:C8', 'ПАРАШЮТ|СБРОС:bR', 'ОБДУВ|:v'],
    paint: 0x24282b,
    throttle: 'ru',
  },
  J20: {
    quad: ['|左停车:g', '|右停车:g', '|摩擦:w', '|配平:w'],
    left: ['发动机|左起动:bG 右起动:bG;辅助动力:t 点火:t', '燃油|左泵:t 右泵:t;受油:t 放油:g', '飞控|模态:r 自检:b 正常:lG', '通信|电台一:k 电台二:k;机通:k 告警:k', '氧气|供氧:LG 应急:LR 流量:i'],
    right: ['电源|电瓶:t 左发电:t 右发电:t', '照明|仪表:k 操纵台:k;泛光:k 编队灯:k', '环控|温度:K 风量:r;除雾:t 增压:t', '识别|模式:r 应急:g;代码:p 清除:g', '数据|加载:c 销毁:g'],
    wallL: ['座舱盖|关闭:L 抛盖:hR', '应急放轮|拉出:h', '断路器|飞控:C7'],
    wallR: ['断路器|雷达:C8 电子战:C6', '弹舱|应急:g', '通风|:v'],
    throttle: 'split',
  },
  SR71: {
    quad: ['|THROT_RST:L', '|FRICTION:w', '|TEB_L:dL12', '|TEB_R:dR12'],
    left: ['INTERPHONE|ICS:k UHF-1:k HF:k;ILS:k TACAN:k HOT_MIC:t', 'UHF|CHAN:d14 FREQ:d284.7;MODE:r VOL:k', 'OXYGEN|SYS_1:LG SYS_2:LG;QTY:i PRESS:i', 'SUIT|HEAT:K VISOR:K FACE:k', 'IFF|MASTER:r CODE:d3100'],
    right: ['SAS|PITCH:t ROLL:t YAW:t;LIGHT_TEST:b RESET:bA', 'AUTOPILOT|PITCH:t ROLL:t MACH:t;KEAS:t TURB:k HDG:t', 'COCKPIT AIR|TEMP:K DEFOG:r;L_REFRIG:t R_REFRIG:t', 'LIGHTS|PANEL:k INST:k;FLOOD:k ANTI-COLL:t', 'TACAN|CHAN:d72 MODE:r VOL:k'],
    wallL: ['CANOPY|LATCH:L JETT:hR', 'TRIM|PITCH:w YAW:w', 'BREAKERS|L:C8 INLET:C8'],
    wallR: ['BREAKERS|R:C8 CHINE:C8', 'PITOT|HEAT:t', '|AIR:v'],
    throttle: 'classic',
  },
  X15: {
    quad: ['|PRIME:g', '|IGNITER:g', '|PUMP_IDLE:t', '|FRICTION:w'],
    left: ['ENGINE|PRIME:bA IGN_READY:lG;JETTISON_LOX:g JETTISON_NH3:g H2O2:g', 'BALLISTIC CONTROL|ARM:g NO.1:t NO.2:t', 'APU|APU_1:t APU_2:t;HYD_1:i HYD_2:i', 'RADIO|CHAN:d9 VOL:k'],
    right: ['ELECTRICAL|GEN_1:t GEN_2:t;VOLTS:i AMPS:i', 'DATA|TAPE:t CAMERA:t CAL:b;SYNC:lA', 'COCKPIT|TEMP:K PRESS:i;VENT:t HELIUM:i', 'SUIT|HEAT:K O2:LG', 'SAS|PITCH:t ROLL:t YAW:t'],
    wallL: ['SPEED BRAKE|IN-OUT:L', 'BREAKERS|ENG:C6 APU:C6'],
    wallR: ['CANOPY|JETT:hR', 'BREAKERS|DATA:C8', '|N2:v'],
    throttle: 'classic',
  },
  // (never built: Santa's sleigh has no cockpit)
  SLEIGH: { quad: [], left: [], right: [], wallL: [], wallR: [], throttle: 'classic' },
};
