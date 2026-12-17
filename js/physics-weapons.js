/**
 * ============================================================================
 * js/physics-weapons.js
 * ระบบฟิสิกส์ 2D Artillery: พื้นดินระเบิดแหว่งได้ (Destructible Terrain),
 * แรงลม, แรงโน้มถ่วง, อาวุธหลัก 4 แบบ + อาวุธพิเศษจากกล่องดรอป,
 * ร่มชูชีพกล่องดรอป (Air-Drop Crates) และ AI Bot คำนวณวิถีกระสุน
 * ============================================================================
 */

export const WORLD_WIDTH = 1400;
export const WORLD_HEIGHT = 760;
export const WATER_LEVEL = 735;

/**
 * ============================================================================
 * 10 ด่านแฟนตาซี & ฤดูกาล (Fantasy Anime Stages)
 * แต่ละด่านมีสภาพอากาศ ท้องฟ้า พื้นดิน และผลกระทบต่อตัวละคร/ฟิสิกส์จริง!
 * ============================================================================
 */
export const FANTASY_STAGES = [
  {
    id: 'sakura_spring',
    name: 'หุบเขาซากุระฤดูใบไม้ผลิ',
    season: 'ฤดูใบไม้ผลิ',
    icon: '🌸',
    weather: 'sakura',
    effectText: 'ละอองซากุระฟื้นฟู +4 HP ทุกต้นเทิร์น • พื้นนุ่มเดินประหยัดน้ำมัน',
    physics: {
      gravityMul: 1.0,
      windMul: 0.85,
      fuelCostMul: 0.85,
      damageMul: 1.0,
      laserDamageMul: 1.0,
      turnHeal: 4,
      turnHazardDmg: 0,
    },
    terrainShape: 'rolling',
    palette: {
      skyTop: '#2e1a47',
      skyMid: '#7c3f7a',
      skyBot: '#f9a8d4',
      celestial: 'sun_soft',
      mountain: 'rgba(88, 28, 135, 0.36)',
      soilTop: '#6b4c4c',
      soilMid: '#4c353d',
      soilBot: '#291d28',
      crustOuter: '#f472b6',
      crustInner: '#fbcfe8',
      water: 'rgba(56, 189, 248, 0.65)',
      particle: '#fbcfe8',
    },
  },
  {
    id: 'thunder_citadel',
    name: 'ป้อมพายุฝนฟ้าคะนอง',
    season: 'ฤดูมรสุม',
    icon: '⛈️',
    weather: 'storm',
    effectText: 'ฝนกระหน่ำดินโคลนกินน้ำมัน +35% • ลมแรง +35% • เลเซอร์แรงขึ้น +20%',
    physics: {
      gravityMul: 1.05,
      windMul: 1.35,
      fuelCostMul: 1.35,
      damageMul: 1.0,
      laserDamageMul: 1.2,
      turnHeal: 0,
      turnHazardDmg: 0,
    },
    terrainShape: 'jagged',
    palette: {
      skyTop: '#090d16',
      skyMid: '#1e293b',
      skyBot: '#334155',
      celestial: 'lightning',
      mountain: 'rgba(15, 23, 42, 0.65)',
      soilTop: '#3f3f46',
      soilMid: '#27272a',
      soilBot: '#18181b',
      crustOuter: '#15803d',
      crustInner: '#4ade80',
      water: 'rgba(30, 64, 175, 0.78)',
      particle: '#bae6fd',
    },
  },
  {
    id: 'glacier_blizzard',
    name: 'ยอดเขาพายุหิมะแสงเหนือ',
    season: 'ฤดูหนาว',
    icon: '❄️',
    weather: 'blizzard',
    effectText: 'พายุหิมะลมแรง +30% • พื้นน้ำแข็งกินน้ำมัน +25% • หนาวกัด -3 HP/เทิร์น',
    physics: {
      gravityMul: 1.0,
      windMul: 1.3,
      fuelCostMul: 1.25,
      damageMul: 1.0,
      laserDamageMul: 1.0,
      turnHeal: 0,
      turnHazardDmg: 3,
      hazardLabel: '❄️ หิมะกัด -3',
    },
    terrainShape: 'peaks',
    palette: {
      skyTop: '#041226',
      skyMid: '#0f3057',
      skyBot: '#38bdf8',
      celestial: 'aurora',
      mountain: 'rgba(12, 74, 110, 0.45)',
      soilTop: '#64748b',
      soilMid: '#334155',
      soilBot: '#0f172a',
      crustOuter: '#e0f2fe',
      crustInner: '#ffffff',
      water: 'rgba(14, 165, 233, 0.72)',
      particle: '#ffffff',
    },
  },
  {
    id: 'magma_caldera',
    name: 'ปล่องภูเขาไฟลาวาออบซิเดียน',
    season: 'แดนอัคคี',
    icon: '🌋',
    weather: 'embers',
    effectText: 'ไอร้อนลอยตัวแรงโน้มถ่วงเบา -10% • ดาเมจระเบิดแรงขึ้น +18%',
    physics: {
      gravityMul: 0.9,
      windMul: 1.0,
      fuelCostMul: 1.1,
      damageMul: 1.18,
      laserDamageMul: 1.0,
      turnHeal: 0,
      turnHazardDmg: 0,
    },
    terrainShape: 'caldera',
    palette: {
      skyTop: '#1c0a0a',
      skyMid: '#5c1414',
      skyBot: '#c2410c',
      celestial: 'volcano_glow',
      mountain: 'rgba(40, 10, 10, 0.65)',
      soilTop: '#451a03',
      soilMid: '#29120b',
      soilBot: '#140807',
      crustOuter: '#ea580c',
      crustInner: '#fde047',
      water: 'rgba(239, 68, 68, 0.88)',
      particle: '#fb923c',
    },
  },
  {
    id: 'mirage_desert',
    name: 'ทะเลทรายพายุทรายตะวันคู่',
    season: 'ฤดูร้อน',
    icon: '🏜️',
    weather: 'sandstorm',
    effectText: 'ทรายดูดกินน้ำมัน +30% • พายุทรายลมแรง +25%',
    physics: {
      gravityMul: 1.0,
      windMul: 1.25,
      fuelCostMul: 1.3,
      damageMul: 1.05,
      laserDamageMul: 1.0,
      turnHeal: 0,
      turnHazardDmg: 0,
    },
    terrainShape: 'dunes',
    palette: {
      skyTop: '#451a03',
      skyMid: '#b45309',
      skyBot: '#fde68a',
      celestial: 'twin_suns',
      mountain: 'rgba(120, 53, 15, 0.42)',
      soilTop: '#b45309',
      soilMid: '#78350f',
      soilBot: '#451a03',
      crustOuter: '#f59e0b',
      crustInner: '#fef08a',
      water: 'rgba(217, 119, 6, 0.72)',
      particle: '#fde68a',
    },
  },
  {
    id: 'astral_nebula',
    name: 'หุบเขาคริสตัลเนบิวลา',
    season: 'มิติอวกาศ',
    icon: '🌌',
    weather: 'sparkles',
    effectText: 'แรงโน้มถ่วงต่ำ -28% กระสุนลอยโค้งสูง • เลเซอร์แรงขึ้น +15%',
    physics: {
      gravityMul: 0.72,
      windMul: 0.7,
      fuelCostMul: 0.8,
      damageMul: 1.0,
      laserDamageMul: 1.15,
      turnHeal: 0,
      turnHazardDmg: 0,
    },
    terrainShape: 'crystals',
    palette: {
      skyTop: '#07041c',
      skyMid: '#2e1065',
      skyBot: '#6d28d9',
      celestial: 'aurora',
      mountain: 'rgba(46, 16, 101, 0.55)',
      soilTop: '#4c1d95',
      soilMid: '#2e1065',
      soilBot: '#14072b',
      crustOuter: '#38bdf8',
      crustInner: '#e879f9',
      water: 'rgba(139, 92, 246, 0.65)',
      particle: '#e879f9',
    },
  },
  {
    id: 'crimson_autumn',
    name: 'หุบผาใบไม้ร่วงสีชาด',
    season: 'ฤดูใบไม้ร่วง',
    icon: '🍂',
    weather: 'leaves',
    effectText: 'อากาศโปร่งเดินไวประหยัดน้ำมัน -20% • ลมพัดสม่ำเสมอ',
    physics: {
      gravityMul: 1.0,
      windMul: 1.1,
      fuelCostMul: 0.8,
      damageMul: 1.0,
      laserDamageMul: 1.0,
      turnHeal: 0,
      turnHazardDmg: 0,
    },
    terrainShape: 'valley',
    palette: {
      skyTop: '#3b0764',
      skyMid: '#9a3412',
      skyBot: '#fb923c',
      celestial: 'sun_soft',
      mountain: 'rgba(124, 45, 18, 0.45)',
      soilTop: '#7c2d12',
      soilMid: '#522012',
      soilBot: '#29120c',
      crustOuter: '#ea580c',
      crustInner: '#fdba74',
      water: 'rgba(14, 116, 144, 0.7)',
      particle: '#fb923c',
    },
  },
  {
    id: 'luminous_mushroom',
    name: 'ป่าเห็ดเรืองแสงแฟนตาซี',
    season: 'รัตติกาลเวทมนตร์',
    icon: '🍄',
    weather: 'fireflies',
    effectText: 'สปอร์เวทฟื้นฟู +5 HP ทุกต้นเทิร์น • แรงโน้มถ่วงปกติ',
    physics: {
      gravityMul: 0.96,
      windMul: 0.75,
      fuelCostMul: 0.95,
      damageMul: 1.0,
      laserDamageMul: 1.0,
      turnHeal: 5,
      turnHazardDmg: 0,
    },
    terrainShape: 'rolling',
    palette: {
      skyTop: '#021c1e',
      skyMid: '#064e3b',
      skyBot: '#10b981',
      celestial: 'moon_giant',
      mountain: 'rgba(6, 78, 59, 0.5)',
      soilTop: '#1f3a3d',
      soilMid: '#132a2e',
      soilBot: '#09171a',
      crustOuter: '#14b8a6',
      crustInner: '#5eead4',
      water: 'rgba(20, 184, 166, 0.72)',
      particle: '#a7f3d0',
    },
  },
  {
    id: 'sky_kingdom',
    name: 'อาณาจักรเมฆาลอยฟ้า',
    season: 'เหนือชั้นเมฆ',
    icon: '☁️',
    weather: 'cloud_wind',
    effectText: 'ลมชั้นบรรยากาศแรง +40% • แรงโน้มถ่วงเบา -15%',
    physics: {
      gravityMul: 0.85,
      windMul: 1.4,
      fuelCostMul: 0.9,
      damageMul: 1.0,
      laserDamageMul: 1.0,
      turnHeal: 0,
      turnHazardDmg: 0,
    },
    terrainShape: 'plateau',
    palette: {
      skyTop: '#0284c7',
      skyMid: '#38bdf8',
      skyBot: '#e0f2fe',
      celestial: 'rainbow',
      mountain: 'rgba(255, 255, 255, 0.35)',
      soilTop: '#78716c',
      soilMid: '#57534e',
      soilBot: '#44403c',
      crustOuter: '#22c55e',
      crustInner: '#bbf7d0',
      water: 'rgba(224, 242, 254, 0.82)',
      particle: '#ffffff',
    },
  },
  {
    id: 'eclipse_ruins',
    name: 'ซากวิหารจันทรุปราคาสีเลือด',
    season: 'คืนจันทรุปราคา',
    icon: '🌙',
    weather: 'eclipse',
    effectText: 'แรงโน้มถ่วงหนัก +22% • พลังมืดเพิ่มดาเมจทุกอาวุธ +20%',
    physics: {
      gravityMul: 1.22,
      windMul: 1.05,
      fuelCostMul: 1.15,
      damageMul: 1.2,
      laserDamageMul: 1.2,
      turnHeal: 0,
      turnHazardDmg: 0,
    },
    terrainShape: 'jagged',
    palette: {
      skyTop: '#09040e',
      skyMid: '#3b0724',
      skyBot: '#881337',
      celestial: 'blood_eclipse',
      mountain: 'rgba(30, 8, 28, 0.72)',
      soilTop: '#3b2438',
      soilMid: '#241426',
      soilBot: '#120914',
      crustOuter: '#e11d48',
      crustInner: '#fda4af',
      water: 'rgba(159, 18, 57, 0.75)',
      particle: '#fda4af',
    },
  },
  {
    id: 'sky_temple',
    name: 'วิหารเมฆสวรรค์',
    season: 'ลมบนยอดเขา',
    icon: '⛩️',
    weather: 'leaves',
    effectText: 'แรงโน้มถ่วงเบา -18% • กระสุนลอยไกลบนยอดเขา',
    physics: {
      gravityMul: 0.82,
      windMul: 1.25,
      fuelCostMul: 1.0,
      damageMul: 1.0,
      laserDamageMul: 1.05,
      turnHeal: 0,
      turnHazardDmg: 0,
    },
    terrainShape: 'peaks',
    palette: {
      skyTop: '#0369a1',
      skyMid: '#38bdf8',
      skyBot: '#e0f2fe',
      celestial: 'sun_soft',
      mountain: 'rgba(14, 116, 144, 0.35)',
      soilTop: '#94a3b8',
      soilMid: '#64748b',
      soilBot: '#334155',
      crustOuter: '#f59e0b',
      crustInner: '#fef3c7',
      water: 'rgba(186, 230, 253, 0.7)',
      particle: '#fef08a',
    },
  },
  {
    id: 'candy_kingdom',
    name: 'อาณาจักรลูกกวาดมหัศจรรย์',
    season: 'เทศกาลขนมหวาน',
    icon: '🍭',
    weather: 'sakura',
    effectText: 'ฟื้นฟู +5 HP ทุกเทิร์น • พื้นหวานประหยัดน้ำมัน 25%',
    physics: {
      gravityMul: 0.95,
      windMul: 0.8,
      fuelCostMul: 0.75,
      damageMul: 1.0,
      laserDamageMul: 1.0,
      turnHeal: 5,
      turnHazardDmg: 0,
    },
    terrainShape: 'rolling',
    palette: {
      skyTop: '#831843',
      skyMid: '#ec4899',
      skyBot: '#fbcfe8',
      celestial: 'sun_soft',
      mountain: 'rgba(190, 24, 93, 0.3)',
      soilTop: '#f472b6',
      soilMid: '#db2777',
      soilBot: '#831843',
      crustOuter: '#38bdf8',
      crustInner: '#fef08a',
      water: 'rgba(244, 114, 182, 0.65)',
      particle: '#fde047',
    },
  },
  {
    id: 'crystal_cavern',
    name: 'ถ้ำคริสตัลเรืองแสง',
    season: 'ประกายอัญมณี',
    icon: '💎',
    weather: 'eclipse',
    effectText: 'ลำแสงเลเซอร์แรงขึ้น +25% • สนามหุบเหวคริสตัล',
    physics: {
      gravityMul: 1.04,
      windMul: 0.7,
      fuelCostMul: 1.0,
      damageMul: 1.05,
      laserDamageMul: 1.25,
      turnHeal: 0,
      turnHazardDmg: 0,
    },
    terrainShape: 'caldera',
    palette: {
      skyTop: '#0f172a',
      skyMid: '#312e81',
      skyBot: '#4338ca',
      celestial: 'moon',
      mountain: 'rgba(49, 46, 129, 0.55)',
      soilTop: '#475569',
      soilMid: '#1e293b',
      soilBot: '#090d16',
      crustOuter: '#22d3ee',
      crustInner: '#a5f3fc',
      water: 'rgba(34, 211, 238, 0.6)',
      particle: '#67e8f9',
    },
  },
  {
    id: 'toxic_swamp',
    name: 'บึงพิษมรกต',
    season: 'หมอกกรดกัดกร่อน',
    icon: '🧪',
    weather: 'embers',
    effectText: 'ดาเมจทุกอาวุธแรง +15% • ไอกรดลดเลือด -4 HP/เทิร์น',
    physics: {
      gravityMul: 1.0,
      windMul: 0.9,
      fuelCostMul: 1.15,
      damageMul: 1.15,
      laserDamageMul: 1.15,
      turnHeal: 0,
      turnHazardDmg: 4,
    },
    terrainShape: 'flat',
    palette: {
      skyTop: '#052e16',
      skyMid: '#14532d',
      skyBot: '#3f6212',
      celestial: 'moon',
      mountain: 'rgba(20, 83, 45, 0.6)',
      soilTop: '#3f6212',
      soilMid: '#1a2e05',
      soilBot: '#0a1403',
      crustOuter: '#84cc16',
      crustInner: '#d9f99d',
      water: 'rgba(132, 204, 22, 0.72)',
      particle: '#bef264',
    },
  },
  {
    id: 'mech_foundry',
    name: 'โรงหลอมจักรกลไอน้ำ',
    season: 'ควันไฟโรงหลอม',
    icon: '⚙️',
    weather: 'embers',
    effectText: 'โครงเหล็กบังลมอ่อนลง 35% • ประหยัดน้ำมัน 15%',
    physics: {
      gravityMul: 1.1,
      windMul: 0.65,
      fuelCostMul: 0.85,
      damageMul: 1.08,
      laserDamageMul: 1.0,
      turnHeal: 0,
      turnHazardDmg: 0,
    },
    terrainShape: 'jagged',
    palette: {
      skyTop: '#1c1917',
      skyMid: '#44403c',
      skyBot: '#78350f',
      celestial: 'sun_soft',
      mountain: 'rgba(41, 37, 36, 0.68)',
      soilTop: '#57534e',
      soilMid: '#292524',
      soilBot: '#0c0a09',
      crustOuter: '#f97316',
      crustInner: '#fed7aa',
      water: 'rgba(234, 88, 12, 0.7)',
      particle: '#fb923c',
    },
  },
];

/**
 * สร้างด่านใหม่แบบสุ่ม (ชื่อ, ไอคอน, สี, รูปทรงพื้นดิน, ฤดูกาล และฟิสิกส์)
 */
export function createRandomCustomStage() {
  const prefixes = ['หุบเขา', 'ป้อมปราการ', 'เกาะลอยฟ้า', 'สมรภูมิ', 'อาณาจักร', 'ห้วงมิติ', 'ผาชัน', 'สุสาน'];
  const themes = ['มังกรเพลิง', 'ดาวตก', 'พายุทมิฬ', 'แสงเหนือ', 'เกราะเหล็ก', 'จันทรา', 'สายรุ้ง', 'อัสนี'];
  const icons = ['🌋', '🌠', '🌪️', '🌌', '🛡️', '🌙', '🌈', '⚡', '🐉', '🛸'];
  const shapes = ['rolling', 'peaks', 'caldera', 'jagged', 'flat'];
  const seasonIds = Object.keys(SEASONS);
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const hue = Math.floor(Math.random() * 360);
  const id = 'stage_rnd_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  const name = `${pick(prefixes)}${pick(themes)}`;
  const grav = Number((0.8 + Math.random() * 0.4).toFixed(2));
  const wind = Number((0.7 + Math.random() * 0.6).toFixed(2));
  const dmg = Number((0.95 + Math.random() * 0.25).toFixed(2));
  return {
    id,
    name,
    icon: pick(icons),
    bgImage: '',
    groundImage: '',
    defaultSeason: pick(seasonIds),
    terrainShape: pick(shapes),
    effectText: `สุ่มฟิสิกส์: แรงโน้มถ่วง x${grav} • ลม x${wind} • ดาเมจ x${dmg}`,
    physics: {
      gravityMul: grav,
      windMul: wind,
      fuelCostMul: 1.0,
      damageMul: dmg,
      laserDamageMul: dmg,
      turnHeal: 0,
      turnHazardDmg: 0,
    },
    palette: {
      skyTop: `hsl(${hue}, 65%, 10%)`,
      skyMid: `hsl(${hue}, 55%, 24%)`,
      skyBot: `hsl(${(hue + 28) % 360}, 65%, 44%)`,
      celestial: Math.random() > 0.5 ? 'sun_soft' : 'moon',
      mountain: `hsla(${hue}, 45%, 18%, 0.52)`,
      soilTop: `hsl(${(hue + 140) % 360}, 28%, 32%)`,
      soilMid: `hsl(${(hue + 140) % 360}, 30%, 20%)`,
      soilBot: `hsl(${(hue + 140) % 360}, 35%, 10%)`,
      crustOuter: `hsl(${(hue + 160) % 360}, 75%, 50%)`,
      crustInner: `hsl(${(hue + 160) % 360}, 85%, 78%)`,
      water: `hsla(${(hue + 190) % 360}, 80%, 52%, 0.65)`,
      particle: `hsl(${(hue + 45) % 360}, 90%, 75%)`,
    },
    sound: { intro: { src: '', mode: 'count', count: 1, volume: 0.75 }, bgm: { src: '', mode: 'loop', count: 1, volume: 0.6 } },
  };
}

/**
 * สุ่มด่านจากทั้ง 10 ด่านแบบกำหนด Seed ได้ (ให้ทุกเครื่องในห้องออนไลน์ได้ด่านเดียวกัน)
 */
export function pickStageBySeed(seed) {
  const idx = Math.abs(seed | 0) % FANTASY_STAGES.length;
  return FANTASY_STAGES[idx];
}

/** ขนาดก้าวฟิสิกส์คงที่ (Fixed Timestep) เพื่อให้ทุกเครื่องจำลองวิถีกระสุนได้ผลเหมือนกัน */
export const PHYS_DT = 1 / 120;

/**
 * ============================================================================
 * สกิลติดตัวประจำยาน (Passive Vehicle Skills) — มีผลจริงในเกมและมีเอฟเฟกต์บน Canvas
 * ============================================================================
 */
export const VEHICLE_SKILLS = {
  armor: { id: 'armor', name: 'เกราะหนา (Heavy Armor)', icon: '🛡️', desc: 'ลดดาเมจที่ได้รับ 20% • เลือดอึด' },
  bunker: { id: 'bunker', name: 'ป้อมปืนยึดพื้น (Bunker)', icon: '🏰', desc: 'เพิ่ม HP สูงสุด +25 และยิงแรงขึ้น +10%' },
  windcutter: { id: 'windcutter', name: 'ตัดแรงลม (Wind Cutter)', icon: '🌬️', desc: 'กระสุนโดนแรงลมน้อยลง 50%' },
  radar: { id: 'radar', name: 'เรดาร์เก็บกล่อง (Scavenger Radar)', icon: '📡', desc: 'แรงระเบิดเก็บกล่องดรอปได้ไกลขึ้น +70px' },
  thruster: { id: 'thruster', name: 'ล้อเทอร์โบติดพื้น (Ground Turbo)', icon: '🔥', desc: 'วิ่งบนพื้นเร็วขึ้น +40% และกินน้ำมันน้อยลง 30%' },
};

/**
 * ท่าไม้ตายประจำยาน (Active Ultimate) — ใช้ได้เมื่อเกจเต็ม 100%
 */
export const ULTIMATES = {
  shellstorm: { id: 'shellstorm', name: 'กระสุนถล่มทลาย', icon: '💥', desc: 'ยิงกระสุนหนัก 3 นัดกระจายตามมุมเล็งและแรงชาร์จ' },
  tractor: { id: 'tractor', name: 'ลำแสงดูดกลืน', icon: '🛸', desc: 'ลำแสงดูดพลังชีวิตศัตรูที่ใกล้ที่สุด 34 HP และฟื้นฟูตัวเองครึ่งหนึ่ง' },
  barrage: { id: 'barrage', name: 'ระดมยิงจากทะเล', icon: '🚢', desc: 'ระดมปืนใหญ่ 6 นัดตกถล่มรอบตัวศัตรูที่ใกล้ที่สุด' },
  firecarpet: { id: 'firecarpet', name: 'พรมเพลิง', icon: '✈️', desc: 'บินทิ้งระเบิดเพลิง 7 ลูกเป็นแนวยาวตามทิศที่หัน' },
};

/**
 * ยานพาหนะเริ่มต้น 4 แบบ (Admin แก้ไข/ซ่อน และสร้างยานใหม่เพิ่มได้ใน Dashboard)
 * seat: 'open' (ห้องคนขับเปิด), 'dome' (โดมกระจก), 'throne' (บัลลังก์)
 * headX/headY/headR: ตำแหน่งและขนาดหัวผู้เล่นเทียบกับจุดกึ่งกลางล่างของยาน (หันขวา)
 */
export const DEFAULT_VEHICLES = {
  tank: {
    id: 'tank', name: 'รถถังประจัญบาน', tag: 'เกราะหนัก +10% DMG', icon: '🛡️', shape: 'tank', seat: 'open',
    headX: 0, headY: -36, headR: 13.5, turretX: 4, turretY: -20, turretW: 34,
    skill: 'armor', ultimate: 'shellstorm',
    speedMul: 0.9, fuelCostMul: 1.0, damageMul: 1.1, armorPct: 20, windResPct: 0, hpBonus: 15,
    bulletColor: '#fbbf24', bulletShape: 'round', bulletSize: 1, image: '', chassisImage: '', turretImage: '', imgW: 72,
    sound: { src: '', mode: 'count', count: 1 }, builtin: true, hidden: false,
  },
  spaceship: {
    id: 'spaceship', name: 'ป้อมปืนแคร์ริเออร์', tag: 'ป้อมปืน +25 HP', icon: '🏰', shape: 'spaceship', seat: 'dome',
    headX: 0, headY: -28, headR: 13, turretX: 4, turretY: -18, turretW: 34,
    skill: 'bunker', ultimate: 'tractor',
    speedMul: 0.78, fuelCostMul: 1.15, damageMul: 1.15, armorPct: 12, windResPct: 15, hpBonus: 25,
    bulletColor: '#a78bfa', bulletShape: 'plasma', bulletSize: 1, image: '', chassisImage: '', turretImage: '', imgW: 72,
    sound: { src: '', mode: 'count', count: 1 }, builtin: true, hidden: false,
  },
  battleship: {
    id: 'battleship', name: 'รถตีนตะขาบเรดาร์', tag: 'เรดาร์ + ตัดลม', icon: '📡', shape: 'battleship', seat: 'throne',
    headX: -1, headY: -36, headR: 12.5, turretX: 4, turretY: -19, turretW: 34,
    skill: 'radar', ultimate: 'barrage',
    speedMul: 1.05, fuelCostMul: 0.95, damageMul: 1.0, armorPct: 8, windResPct: 35, hpBonus: 0,
    bulletColor: '#cbd5e1', bulletShape: 'missile', bulletSize: 1, image: '', chassisImage: '', turretImage: '', imgW: 72,
    sound: { src: '', mode: 'count', count: 1 }, builtin: true, hidden: false,
  },
  jet: {
    id: 'jet', name: 'รถจี๊ปเทอร์โบ', tag: 'วิ่งไว +40% ประหยัดน้ำมัน', icon: '🏎️', shape: 'jet', seat: 'dome',
    headX: 2, headY: -27, headR: 12.5, turretX: 4, turretY: -18, turretW: 34,
    skill: 'thruster', ultimate: 'firecarpet',
    speedMul: 1.4, fuelCostMul: 0.7, damageMul: 0.95, armorPct: 0, windResPct: 10, hpBonus: -10,
    bulletColor: '#fb923c', bulletShape: 'missile', bulletSize: 1, image: '', chassisImage: '', turretImage: '', imgW: 72,
    sound: { src: '', mode: 'count', count: 1 }, builtin: true, hidden: false,
  },
};

/** แม่แบบยานใหม่ที่ Admin สร้างเพิ่ม (ติดพื้นเท่านั้น ห้ามบินลอย) */
export const DEFAULT_CUSTOM_VEHICLE = {
  name: 'ยานใหม่', tag: 'Custom Ground', icon: '🚙', shape: 'tank', seat: 'open',
  headX: 0, headY: -36, headR: 13, turretX: 4, turretY: -20, turretW: 34,
  skill: 'windcutter', ultimate: 'shellstorm',
  speedMul: 1.0, fuelCostMul: 1.0, damageMul: 1.0, armorPct: 5, windResPct: 10, hpBonus: 0,
  bulletColor: '#fde047', bulletShape: 'star', bulletSize: 1, image: '', chassisImage: '', turretImage: '', imgW: 72,
  sound: { src: '', mode: 'count', count: 1 }, builtin: false, hidden: false,
};

/** แม่แบบลูกกระสุนที่ Admin สร้างเพิ่ม (รองรับ .gif + Split/Scatter + Area/Splash + เสียง) */
export const DEFAULT_CUSTOM_BULLET = {
  name: 'กระสุนพิเศษ',
  icon: '🎇',
  image: '',
  shape: 'star',
  color: '#f43f5e',
  size: 1.15,
  damage: 32,
  radius: 56,
  splitCount: 0,  // 0 = ไม่แตก, 3 หรือ 5 = แตกกระจายกลางอากาศ (Split/Scatter)
  areaMul: 1.0,   // ตัวคูณระยะวงกว้าง (Area/Splash)
  windMul: 1.0,
  sound: { src: '', mode: 'count', count: 1 },
};

export const BULLET_SHAPES = { round: 'ลูกกลม', missile: 'มิสไซล์', star: 'ดาว', plasma: 'พลาสมา', image: 'ใช้รูป/GIF ที่อัปโหลด' };
export const SEAT_TYPES = { open: 'ห้องคนขับเปิด (Open)', dome: 'โดมกระจก (Dome)', throne: 'บัลลังก์ (Throne)' };
export const VEHICLE_SHAPES = { tank: 'ตัวถังรถถัง', spaceship: 'ตัวถัง UFO', battleship: 'ตัวถังเรือรบ', jet: 'ตัวถังเครื่องบิน', image: 'ใช้รูปที่อัปโหลด' };

/**
 * ชนิดเอฟเฟกต์ของกล่องดรอป (ใช้กับกล่องมาตรฐานและอุปกรณ์ดรอปที่ Admin สร้างเอง)
 */
export const CRATE_EFFECT_TYPES = {
  heal: 'ฟื้นฟู HP (ค่า = จำนวน HP)',
  mega: 'อาวุธทำลายล้าง (Mega Laser + ฝนมิสไซล์)',
  shield: 'เกราะสะท้อน (Reflect Shield)',
  swap: 'สลับตำแหน่งกับศัตรู',
  booby: 'กับดักหลอก (ระเบิดใส่/กระสุนเพี้ยน)',
  double: 'ยิงเบิ้ล 2x',
  coins: 'เหรียญรางวัล (ค่า = จำนวนเหรียญ)',
  ult: 'ชาร์จเกจไม้ตาย (ค่า = %)',
  ammo: 'กระสุนพิเศษสุ่ม (ค่า = จำนวนนัด)',
};

/** กล่องมาตรฐาน -> เอฟเฟกต์ */
export const STANDARD_CRATE_EFFECTS = {
  repair: { effect: 'heal', value: 35 },
  mega: { effect: 'mega', value: 1 },
  shield: { effect: 'shield', value: 1 },
  swap: { effect: 'swap', value: 1 },
  booby: { effect: 'booby', value: 22 },
  double: { effect: 'double', value: 1 },
};

/**
 * ============================================================================
 * ARTIFACTS — หมวก/มงกุฎ, กรอบรูป และฉายา (มี Passive Bonus จริง + ตีบวก +1 ถึง +5)
 * ============================================================================
 */
export const ARTIFACT_SLOTS = { hat: 'หมวก/มงกุฎ', frame: 'กรอบรูป', title: 'ฉายา' };

export const ARTIFACT_CATALOG = {
  crown_gold: { id: 'crown_gold', slot: 'hat', name: 'มงกุฎราชันย์', icon: '👑', price: 120, stat: 'dmgPct', base: 5, per: 2, offsetX: 0, offsetY: 0 },
  helmet_steel: { id: 'helmet_steel', slot: 'hat', name: 'หมวกเหล็กกล้า', icon: '⛑️', price: 90, stat: 'defPct', base: 5, per: 2, offsetX: 0, offsetY: 0 },
  wizard_hat: { id: 'wizard_hat', slot: 'hat', name: 'หมวกพ่อมด', icon: '🎩', price: 100, stat: 'ultPct', base: 10, per: 5, offsetX: 0, offsetY: 0 },
  pilot_cap: { id: 'pilot_cap', slot: 'hat', name: 'หมวกนักบิน', icon: '🧢', price: 70, stat: 'fuelPct', base: 15, per: 5, offsetX: 0, offsetY: 0 },
  hat_01: { id: 'hat_01', slot: 'hat', name: 'หมวกครูเดียวเหล็กกล้า', icon: '⛑️', price: 60, stat: 'defPct', base: 6, per: 2, offsetX: 0, offsetY: 0 },
  hat_02: { id: 'hat_02', slot: 'hat', name: 'หมวกแคปสายลม', icon: '🧢', price: 70, stat: 'windResPct', base: 14, per: 4, offsetX: 0, offsetY: 0 },
  hat_03: { id: 'hat_03', slot: 'hat', name: 'หมวกเบเร่ต์พลปืน', icon: '🪖', price: 85, stat: 'dmgPct', base: 6, per: 2, offsetX: 0, offsetY: 0 },
  hat_04: { id: 'hat_04', slot: 'hat', name: 'หมวกหม้อต้มนักวิทย์', icon: '⚗️', price: 95, stat: 'ultPct', base: 12, per: 4, offsetX: 0, offsetY: -2 },
  hat_05: { id: 'hat_05', slot: 'hat', name: 'หมวกฟางชาวนาสายชิล', icon: '👒', price: 65, stat: 'fuelPct', base: 15, per: 5, offsetX: 0, offsetY: 0 },
  hat_06: { id: 'hat_06', slot: 'hat', name: 'หมวกปีกกว้างทะเลทราย', icon: '🤠', price: 80, stat: 'windResPct', base: 16, per: 5, offsetX: 0, offsetY: -1 },
  hat_07: { id: 'hat_07', slot: 'hat', name: 'หมวกบีนนี่หิมะ', icon: '🧶', price: 75, stat: 'hpFlat', base: 14, per: 5, offsetX: 0, offsetY: 0 },
  hat_08: { id: 'hat_08', slot: 'hat', name: 'หมวกกันน็อกซิ่ง', icon: '🏍️', price: 90, stat: 'fuelPct', base: 20, per: 6, offsetX: 0, offsetY: 0 },
  hat_09: { id: 'hat_09', slot: 'hat', name: 'หมวกมงกุฎจิ๋วผู้ชนะ', icon: '👑', price: 150, stat: 'dmgPct', base: 10, per: 3, offsetX: 0, offsetY: -2 },
  hat_10: { id: 'hat_10', slot: 'hat', name: 'หมวกหูแมวไซเบอร์', icon: '🐱', price: 110, stat: 'critPct', base: 10, per: 3, offsetX: 0, offsetY: -1 },
  hat_11: { id: 'hat_11', slot: 'hat', name: 'หมวกกะลาสีเรือรบ', icon: '⚓', price: 85, stat: 'hpFlat', base: 16, per: 6, offsetX: 0, offsetY: -1 },
  hat_12: { id: 'hat_12', slot: 'hat', name: 'หมวกพ่อครัวกระทะร้อน', icon: '👨‍🍳', price: 95, stat: 'dmgPct', base: 7, per: 2, offsetX: 0, offsetY: -3 },
  hat_13: { id: 'hat_13', slot: 'hat', name: 'หมวกไวกิ้งเขาโค้ง', icon: '🛡️', price: 120, stat: 'defPct', base: 9, per: 3, offsetX: 0, offsetY: -1 },
  hat_14: { id: 'hat_14', slot: 'hat', name: 'หมวกนักบินอวกาศ', icon: '👩‍🚀', price: 130, stat: 'windResPct', base: 20, per: 6, offsetX: 0, offsetY: 0 },
  hat_15: { id: 'hat_15', slot: 'hat', name: 'หมวกปีศาจน้อยเดือด', icon: '😈', price: 140, stat: 'critPct', base: 12, per: 4, offsetX: 0, offsetY: -1 },
  hat_16: { id: 'hat_16', slot: 'hat', name: 'หมวกเทวดาน้อย', icon: '😇', price: 135, stat: 'hpFlat', base: 22, per: 7, offsetX: 0, offsetY: -3 },
  hat_17: { id: 'hat_17', slot: 'hat', name: 'หมวกนินจาเงา', icon: '🥷', price: 125, stat: 'critPct', base: 11, per: 3, offsetX: 0, offsetY: 0 },
  hat_18: { id: 'hat_18', slot: 'hat', name: 'หมวกเจ้าป่าสิงโต', icon: '🦁', price: 130, stat: 'ultPct', base: 15, per: 5, offsetX: 0, offsetY: -1 },
  hat_19: { id: 'hat_19', slot: 'hat', name: 'หมวกสายฟ้าฟาด', icon: '⚡', price: 145, stat: 'dmgPct', base: 9, per: 3, offsetX: 0, offsetY: -2 },
  hat_20: { id: 'hat_20', slot: 'hat', name: 'หมวกแห่งความสมดุล', icon: '☯️', price: 160, stat: 'coinPct', base: 20, per: 7, offsetX: 0, offsetY: -1 },
  frame_fire: { id: 'frame_fire', slot: 'frame', name: 'กรอบเพลิงมังกร', icon: '🔥', price: 110, stat: 'hpFlat', base: 10, per: 5, color: '#f97316' },
  frame_ice: { id: 'frame_ice', slot: 'frame', name: 'กรอบน้ำแข็งนิรันดร์', icon: '❄️', price: 100, stat: 'windResPct', base: 15, per: 6, color: '#38bdf8' },
  frame_gold: { id: 'frame_gold', slot: 'frame', name: 'กรอบทองคำ', icon: '🪙', price: 90, stat: 'coinPct', base: 15, per: 7, color: '#facc15' },
  title_sniper: { id: 'title_sniper', slot: 'title', name: 'ฉายา: จอมแม่นปืน', label: 'จอมแม่นปืน', icon: '🎯', price: 130, stat: 'critPct', base: 8, per: 3, color: '#fda4af' },
  title_titan: { id: 'title_titan', slot: 'title', name: 'ฉายา: ไททันเหล็ก', label: 'ไททันเหล็ก', icon: '🗿', price: 120, stat: 'hpFlat', base: 12, per: 6, color: '#cbd5e1' },
  title_lucky: { id: 'title_lucky', slot: 'title', name: 'ฉายา: ดวงเฮง', label: 'ดวงเฮง', icon: '🍀', price: 80, stat: 'coinPct', base: 10, per: 5, color: '#86efac' },
};

export const STAT_LABELS = {
  dmgPct: (v) => `ดาเมจ +${v}%`,
  defPct: (v) => `ลดดาเมจที่ได้รับ ${v}%`,
  ultPct: (v) => `ชาร์จเกจไม้ตาย +${v}%`,
  fuelPct: (v) => `น้ำมัน +${v}%`,
  hpFlat: (v) => `HP สูงสุด +${v}`,
  windResPct: (v) => `ต้านแรงลม ${v}%`,
  coinPct: (v) => `เหรียญรางวัล +${v}%`,
  critPct: (v) => `โอกาสคริติคอล ${v}%`,
};

/** กติกาตีบวก: ค่าเหรียญและอัตราสำเร็จตามระดับปัจจุบัน (ล้มเหลวไม่ลดระดับ) */
export const UPGRADE_RULES = {
  maxLevel: 5,
  cost: (level) => 40 * (level + 1),
  successRate: [100, 85, 70, 55, 40],
};

export function artifactStatValue(def, level = 0) {
  return def.base + def.per * level;
}

export function describeArtifact(base, level = 0) {
  const def = ARTIFACT_CATALOG[base];
  if (!def) return '';
  return `${def.icon} ${def.name} +${level} (${STAT_LABELS[def.stat](artifactStatValue(def, level))})`;
}

/**
 * รวมโบนัสจาก Artifact ที่สวมใส่ { hat: {base, level}, frame: {...}, title: {...} }
 */
export function computeArtifactBonuses(equipped) {
  const out = { dmgPct: 0, defPct: 0, ultPct: 0, fuelPct: 0, hpFlat: 0, windResPct: 0, coinPct: 0, critPct: 0 };
  if (!equipped) return out;
  for (const slot of Object.keys(ARTIFACT_SLOTS)) {
    const it = equipped[slot];
    if (!it || !it.base) continue;
    const def = ARTIFACT_CATALOG[it.base];
    if (!def) continue;
    out[def.stat] += artifactStatValue(def, it.level || 0);
  }
  out.defPct = Math.min(60, out.defPct);
  out.windResPct = Math.min(80, out.windResPct);
  return out;
}

/**
 * ============================================================================
 * SUDDEN DEATH — ระดับน้ำ/ลาวาหนุนสูงขึ้นทุกเทิร์นหลังเทิร์นที่กำหนด
 * ============================================================================
 */
export function isSuddenDeath(turnNumber, sd) {
  return !!(sd && sd.enabled && turnNumber >= (Number(sd.startTurn) || 14));
}

export function getWaterLevel(turnNumber, sd) {
  if (!isSuddenDeath(turnNumber, sd)) return WATER_LEVEL;
  const steps = turnNumber - (Number(sd.startTurn) || 14) + 1;
  return Math.max(WATER_LEVEL - 330, WATER_LEVEL - steps * (Number(sd.riseStep) || 16));
}

/**
 * ตัวสุ่มแบบกำหนด Seed ได้ (Mulberry32) เพื่อให้ทุกเครื่องในห้องสร้างภูเขาเหมือนกันเป๊ะ
 */
export function createSeededRandom(seed) {
  let a = (seed >>> 0) || 1337;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * รายการอาวุธทั้งหมด (4 อาวุธหลัก + 2 อาวุธทำลายล้างจากกล่องดรอป)
 */
export const WEAPONS = {
  cannon: {
    id: 'cannon',
    name: 'ปืนใหญ่',
    shortName: 'Cannon',
    icon: '💣',
    damage: 34,
    radius: 46,
    speedMul: 1.0,
    windMul: 1.0,
    infinite: true,
    color: '#fbbf24',
    desc: 'กระสุนปืนใหญ่มาตรฐาน ระเบิดพื้นแหว่ง',
  },
  cluster: {
    id: 'cluster',
    name: 'มิสไซล์ลูกปราย',
    shortName: 'Cluster',
    icon: '🚀',
    damage: 20,
    radius: 28,
    speedMul: 0.96,
    windMul: 1.05,
    infinite: false,
    defaultAmmo: 3,
    color: '#fb923c',
    desc: 'แตกตัวเป็นลูกระเบิด 5 ลูกกลางอากาศ',
  },
  laser: {
    id: 'laser',
    name: 'เลเซอร์',
    shortName: 'Laser',
    icon: '⚡',
    damage: 30,
    radius: 20,
    piercePixels: 145,
    isBeam: true,
    infinite: false,
    defaultAmmo: 3,
    color: '#38bdf8',
    desc: 'ยิงตรงไม่สนลม ทะลุสิ่งกีดขวางบางส่วน',
  },
  net: {
    id: 'net',
    name: 'ตาข่ายดักจับ',
    shortName: 'Net',
    icon: '🕸️',
    damage: 12,
    radius: 40,
    speedMul: 0.92,
    windMul: 0.85,
    infinite: false,
    defaultAmmo: 2,
    color: '#a3e635',
    desc: 'ล็อกการเคลื่อนที่ศัตรู 2 เทิร์น',
  },
  mega_laser: {
    id: 'mega_laser',
    name: 'เมก้าเลเซอร์',
    shortName: 'Mega',
    icon: '☢️',
    damage: 54,
    radius: 34,
    piercePixels: 340,
    isBeam: true,
    infinite: false,
    defaultAmmo: 0,
    color: '#f43f5e',
    desc: 'ลำแสงทำลายล้างสูง ทะลุภูเขาและไม่สนลม',
  },
  barrage: {
    id: 'barrage',
    name: 'ฝนมิสไซล์',
    shortName: 'Barrage',
    icon: '☄️',
    damage: 24,
    radius: 34,
    speedMul: 1.0,
    windMul: 1.0,
    infinite: false,
    defaultAmmo: 0,
    color: '#e879f9',
    desc: 'ปล่อยมิสไซล์รัว 4 ลูกปูพรมเป้าหมาย',
  },
};

/**
 * ชนิดของกล่องดรอปกลางสนาม (Air-Drop Crates)
 */
export const CRATE_TYPES = {
  repair: { id: 'repair', name: 'กล่องซ่อมแซม', icon: '🩹', color: '#22c55e' },
  mega:   { id: 'mega',   name: 'อาวุธทำลายล้าง', icon: '💥', color: '#f43f5e' },
  shield: { id: 'shield', name: 'เกราะสะท้อน', icon: '🛡️', color: '#38bdf8' },
  swap:   { id: 'swap',   name: 'สลับตำแหน่ง', icon: '🔀', color: '#a855f7' },
  booby:  { id: 'booby',  name: 'กับดักหลอก', icon: '☠️', color: '#f97316' },
  double: { id: 'double', name: 'ยิงเบิ้ล 2x', icon: '⚡', color: '#eab308' },
};

/**
 * สุ่มชนิดกล่องดรอปตามน้ำหนักเปอร์เซ็นต์จาก Admin Settings
 * รองรับทั้งกล่องมาตรฐาน 6 ชนิด และอุปกรณ์ดรอปที่ Admin เพิ่มเอง (customCrates)
 */
export function pickCrateType(dropRates, customCrates = [], rng = Math.random) {
  const pool = [];
  for (const key of Object.keys(CRATE_TYPES)) {
    const w = Math.max(0, Number(dropRates?.[key] ?? 15));
    if (w > 0) pool.push({ id: key, weight: w });
  }
  if (Array.isArray(customCrates)) {
    for (const cc of customCrates) {
      const w = Math.max(0, Number(cc?.rate ?? 15));
      if (cc?.id && w > 0) pool.push({ id: cc.id, weight: w });
    }
  }
  const total = pool.reduce((a, b) => a + b.weight, 0);
  if (total <= 0) return 'repair';

  let r = rng() * total;
  for (const item of pool) {
    r -= item.weight;
    if (r <= 0) return item.id;
  }
  return pool[pool.length - 1].id;
}

/**
 * ============================================================================
 * DestructibleTerrain — พื้นดินที่สามารถระเบิดแหว่งได้แบบ Pixel-Accurate
 * ============================================================================
 */
export class DestructibleTerrain {
  constructor(width = WORLD_WIDTH, height = WORLD_HEIGHT) {
    this.width = width;
    this.height = height;
    this.mask = new Uint8Array(width * height); // 1 = ดินแข็ง, 0 = อากาศ

    this.canvas = document.createElement('canvas');
    this.canvas.width = width;
    this.canvas.height = height;
    this.ctx = this.canvas.getContext('2d');
  }

  /**
   * สร้างภูมิประเทศภูเขา/หุบเขาจาก Seed และธีมด่านแฟนตาซี
   */
  generate(seed = 12345, stage = FANTASY_STAGES[0]) {
    const rng = createSeededRandom(seed);
    const heights = new Float32Array(this.width);
    const shape = stage?.terrainShape || 'rolling';
    const pal = { ...FANTASY_STAGES[0].palette, ...(stage?.palette || {}) };

    const p1 = rng() * Math.PI * 2;
    const p2 = rng() * Math.PI * 2;
    const p3 = rng() * Math.PI * 2;
    const p4 = rng() * Math.PI * 2;
    const baseH = 475 + rng() * 35;

    for (let x = 0; x < this.width; x++) {
      const nx = x / this.width;
      let y = baseH;

      if (shape === 'peaks' || shape === 'jagged') {
        // ยอดเขาสูงชันแบบเทือกเขาหิมะ / ป้อมพายุ
        y +=
          Math.sin(nx * Math.PI * 3.2 + p1) * 95 +
          Math.abs(Math.sin(nx * Math.PI * 6.5 + p2)) * -55 +
          Math.sin(nx * Math.PI * 14 + p3) * 18;
      } else if (shape === 'caldera') {
        // ปล่องภูเขาไฟตรงกลางลึก ขอบสองข้างสูง
        const bowl = Math.cos((nx - 0.5) * Math.PI * 1.9) * 115;
        y += bowl + Math.sin(nx * Math.PI * 7 + p2) * 28 + Math.sin(nx * Math.PI * 13 + p3) * 12;
      } else if (shape === 'dunes') {
        // เนินทรายพริ้วกว้าง
        y += Math.sin(nx * Math.PI * 2.6 + p1) * 68 + Math.sin(nx * Math.PI * 5.2 + p2) * 26;
      } else if (shape === 'crystals') {
        // แท่นคริสตัลเหลี่ยมขั้นบันไดแฟนตาซี
        const raw =
          Math.sin(nx * Math.PI * 3.0 + p1) * 88 +
          Math.cos(nx * Math.PI * 6.0 + p2) * 42;
        y += Math.round(raw / 28) * 28;
      } else if (shape === 'plateau') {
        // เกาะที่ราบสูงลอยฟ้ามีช่องเหวตรงกลาง
        const plateauWave = Math.tanh(Math.sin(nx * Math.PI * 3.0 + 0.4) * 3.2) * 85;
        y += plateauWave + Math.sin(nx * Math.PI * 9 + p3) * 12;
      } else if (shape === 'valley') {
        // หุบเขาตรงกลางสูงสลับหุบผา
        y +=
          -Math.cos(nx * Math.PI * 2.0) * 85 +
          Math.sin(nx * Math.PI * 5.5 + p2) * 38 +
          Math.sin(nx * Math.PI * 11 + p3) * 14;
      } else {
        // rolling (เนินเขานุ่มนวล)
        y +=
          Math.sin(nx * Math.PI * 2.2 + p1) * 76 +
          Math.sin(nx * Math.PI * 5.0 + p2) * 32 +
          Math.sin(nx * Math.PI * 10.5 + p3) * 14 +
          Math.cos(nx * Math.PI * 1.3 + p4) * 34;
      }

      // ยกขอบซ้ายและขวาขึ้นเล็กน้อยไม่ให้ผู้เล่นตกน้ำง่ายเกินไป
      const edgeLift = Math.pow(Math.abs(nx - 0.5) * 2, 3) * 42;
      y -= edgeLift;

      // พื้นที่กั้นกลางบริเวณกึ่งกลางฉาก (x ≈ 610..790) บังคับและเอื้อต่อการยิงวิถีโค้งข้ามสิ่งกีดขวาง
      const distCenter = Math.abs(nx - 0.5) / 0.075; // 0 ที่กึ่งกลาง, 1 ที่ขอบกำแพง
      if (distCenter < 1.0) {
        const barrierLift = Math.pow(Math.cos((distCenter * Math.PI) / 2), 1.35) * 245;
        y -= barrierLift;
      }

      heights[x] = Math.max(155, Math.min(this.height - 92, Math.round(y)));
    }

    // เติมลง solid mask
    this.mask.fill(0);
    for (let x = 0; x < this.width; x++) {
      const topY = heights[x];
      for (let y = topY; y < this.height; y++) {
        this.mask[y * this.width + x] = 1;
      }
    }

    // วาดกราฟิกพื้นดินตามธีมด่านลง Offscreen Canvas (รองรับรูปพื้นดินกำหนดเอง)
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.width, this.height);

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0, this.height);
    for (let x = 0; x < this.width; x++) {
      ctx.lineTo(x, heights[x]);
    }
    ctx.lineTo(this.width, this.height);
    ctx.closePath();

    // ชั้นดินและหินใต้พื้นตามสีด่าน
    const soilGrad = ctx.createLinearGradient(0, 240, 0, this.height);
    soilGrad.addColorStop(0, pal.soilTop);
    soilGrad.addColorStop(0.45, pal.soilMid);
    soilGrad.addColorStop(1, pal.soilBot);
    ctx.fillStyle = soilGrad;
    ctx.fill();

    ctx.clip();
    // ถ้าระบุรูปพื้นดินกำหนดเอง ให้วาดทับแบบ Pattern
    if (stage?.groundImage) {
      const gImg = new Image();
      gImg.crossOrigin = 'anonymous';
      gImg.onload = () => {
        try {
          const pat = ctx.createPattern(gImg, 'repeat');
          if (pat) {
            ctx.save();
            ctx.globalCompositeOperation = 'source-atop';
            ctx.fillStyle = pat;
            ctx.fillRect(0, 0, this.width, this.height);
            ctx.restore();
          }
        } catch {
          // fallback ใช้สี gradient เดิม
        }
      };
      gImg.src = stage.groundImage;
    }
    ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
    for (let i = 0; i < 48; i++) {
      const rx = rng() * this.width;
      const ry = 290 + rng() * (this.height - 290);
      const rw = 26 + rng() * 70;
      const rh = 10 + rng() * 24;
      ctx.beginPath();
      ctx.ellipse(rx, ry, rw, rh, rng() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }

    // ขอบผิวหน้าดิน (หญ้า / หิมะ / ลาวา / ทราย / คริสตัล)
    ctx.beginPath();
    ctx.moveTo(0, heights[0]);
    for (let x = 1; x < this.width; x++) {
      ctx.lineTo(x, heights[x]);
    }
    ctx.lineWidth = 14;
    ctx.strokeStyle = pal.crustOuter;
    ctx.stroke();

    ctx.lineWidth = 5;
    ctx.strokeStyle = pal.crustInner;
    ctx.stroke();

    ctx.restore();
  }

  /**
   * ตรวจสอบว่าพิกัด (x, y) เป็นพื้นดินหรือไม่
   */
  isSolid(x, y) {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (ix < 0 || ix >= this.width || iy < 0) return false;
    if (iy >= this.height) return true;
    return this.mask[iy * this.width + ix] === 1;
  }

  /**
   * หาความสูงพื้นผิว (Y) ณ ตำแหน่ง X เพื่อวางพาหนะหรือกล่องดรอป
   */
  getSurfaceY(x, startY = 0) {
    const ix = Math.max(0, Math.min(this.width - 1, Math.round(x)));
    const sy = Math.max(0, Math.min(this.height - 1, Math.round(startY)));
    for (let y = sy; y < this.height; y++) {
      if (this.mask[y * this.width + ix] === 1) {
        return y;
      }
    }
    return this.height;
  }

  /**
   * ระเบิดพื้นดินให้แหว่งเป็นหลุมวงกลม พร้อมขอบไหม้เกรียม
   */
  carveCrater(cx, cy, radius) {
    const r = Math.max(4, Math.round(radius));
    const rSq = r * r;
    const minX = Math.max(0, Math.floor(cx - r));
    const maxX = Math.min(this.width - 1, Math.ceil(cx + r));
    const minY = Math.max(0, Math.floor(cy - r));
    const maxY = Math.min(this.height - 1, Math.ceil(cy + r));

    // ลบข้อมูลออกจาก solid mask
    for (let y = minY; y <= maxY; y++) {
      const dy = y - cy;
      const dySq = dy * dy;
      const rowOffset = y * this.width;
      for (let x = minX; x <= maxX; x++) {
        const dx = x - cx;
        if (dx * dx + dySq <= rSq) {
          this.mask[rowOffset + x] = 0;
        }
      }
    }

    // วาดขอบหลุมไหม้เกรียมลงบนเนื้อดินที่เหลืออยู่ แล้วเจาะรูโปร่งใส
    const ctx = this.ctx;
    ctx.save();
    ctx.globalCompositeOperation = 'source-atop';
    ctx.beginPath();
    ctx.arc(cx, cy, r + 5, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(15, 10, 10, 0.72)';
    ctx.fill();

    ctx.globalCompositeOperation = 'destination-out';
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

/**
 * คำนวณจุดปลายกระบอกปืนและเวกเตอร์ความเร็วเริ่มต้นจากมุมและพลังชาร์จ
 */
export function computeLaunchVector(player, angleDeg, powerPct, weaponId) {
  const weapon = WEAPONS[weaponId] || WEAPONS.cannon;
  const facing = player.facing >= 0 ? 1 : -1;
  const rad = (angleDeg * Math.PI) / 180;
  const dirX = Math.cos(rad) * facing;
  const dirY = -Math.sin(rad);

  const muzzleDist = 30;
  const startX = player.x + dirX * muzzleDist;
  const startY = player.y - 20 + dirY * muzzleDist;

  // หากติดกับดักหลอก (Booby Trap) ทำให้น้ำหนัก/ความเร็วกระสุนเพี้ยน
  const boobyFactor = player.boobyWeightPenalty ? 0.72 : 1.0;
  const minSpeed = 240;
  const maxSpeed = 920;
  const speed = (minSpeed + (powerPct / 100) * (maxSpeed - minSpeed)) * (weapon.speedMul || 1) * boobyFactor;

  return {
    x: startX,
    y: startY,
    vx: dirX * speed,
    vy: dirY * speed,
    dirX,
    dirY,
  };
}

/**
 * ยิงลำแสงเลเซอร์แบบ Raycast (ไม่สนลม/แรงโน้มถ่วง ทะลุสิ่งกีดขวางได้บางส่วน)
 */
export function traceLaserBeam({ startX, startY, dirX, dirY, piercePixels, terrain, players, crates, shooterId }) {
  const step = 4;
  const maxDist = 1700;
  let solidTravel = 0;
  let endX = startX;
  let endY = startY;

  const hitPlayers = new Set();
  const hitCrates = new Set();
  const carvePoints = [];

  for (let d = 0; d < maxDist; d += step) {
    const x = startX + dirX * d;
    const y = startY + dirY * d;
    endX = x;
    endY = y;

    if (x < -40 || x > WORLD_WIDTH + 40 || y < -120 || y > WORLD_HEIGHT + 40) {
      break;
    }

    // เช็กโดนกล่องดรอป
    for (const c of crates) {
      if (!c.collected && Math.hypot(c.x - x, c.y - y) <= 24) {
        hitCrates.add(c.id);
      }
    }

    // เช็กโดนผู้เล่น
    for (const p of players) {
      if (!p.alive || p.id === shooterId) continue;
      if (Math.hypot(p.x - x, p.y - 20 - y) <= 28) {
        hitPlayers.add(p.id);
      }
    }

    // เช็กทะลุพื้นดิน
    if (terrain.isSolid(x, y)) {
      solidTravel += step;
      if (solidTravel % 16 === 0) {
        carvePoints.push({ x, y });
      }
      if (solidTravel >= piercePixels) {
        carvePoints.push({ x, y });
        break;
      }
    }
  }

  return {
    startX,
    startY,
    endX,
    endY,
    hitPlayerIds: Array.from(hitPlayers),
    hitCrateIds: Array.from(hitCrates),
    carvePoints,
  };
}

/**
 * วางพาหนะให้ตกแนบพื้นดินอย่างเป็นธรรมชาติ (หลังระเบิดหรือเคลื่อนที่)
 */
export function settleEntityOnGround(entity, terrain, waterLevel = WATER_LEVEL) {
  // หาจุดพื้นผิวใต้ตัวผู้เล่น (ห้ามยานพาหนะลอยเด็ดขาด — ติดพื้นเสมอ)
  const groundY = Math.min(WORLD_HEIGHT, terrain.getSurfaceY(entity.x, Math.max(0, entity.y - 12)));

  if (groundY >= waterLevel - 2) {
    entity.y = Math.min(groundY, waterLevel + 6);
    return { fellInWater: true };
  }
  entity.y = groundY;
  return { fellInWater: false };
}

/**
 * ระบบ AI Bot คำนวณมุมและพลังยิงที่แม่นยำ (มีค่าคลาดเคลื่อนเล็กน้อยให้ดูสมจริง)
 */
export function computeBotShot(bot, enemies, crates, wind, gravity) {
  const livingEnemies = enemies.filter((e) => e.alive);
  if (livingEnemies.length === 0) {
    return { angle: 45, power: 55, weaponId: 'cannon', facing: 1 };
  }

  // เลือกเป้าหมายที่ใกล้ที่สุด (หรือยิงกล่องดรอปถ้าอยู่ใกล้และ HP ต่ำ)
  let target = livingEnemies[0];
  let bestDist = Infinity;
  for (const e of livingEnemies) {
    const d = Math.hypot(e.x - bot.x, e.y - bot.y);
    if (d < bestDist) {
      bestDist = d;
      target = e;
    }
  }

  if (bot.hp < bot.maxHp * 0.65 && crates.length > 0) {
    const repairCrate = crates.find((c) => !c.collected && c.type === 'repair');
    if (repairCrate && Math.hypot(repairCrate.x - bot.x, repairCrate.y - bot.y) < 520) {
      target = repairCrate;
    }
  }

  const facing = target.x >= bot.x ? 1 : -1;
  bot.facing = facing;

  // เลือกอาวุธที่มีกระสุน
  let weaponId = 'cannon';
  if ((bot.ammo.mega_laser || 0) > 0) {
    weaponId = 'mega_laser';
  } else if ((bot.ammo.barrage || 0) > 0) {
    weaponId = 'barrage';
  } else if ((bot.ammo.cluster || 0) > 0 && Math.random() < 0.45) {
    weaponId = 'cluster';
  } else if ((bot.ammo.laser || 0) > 0 && Math.abs(target.y - bot.y) < 110 && Math.random() < 0.35) {
    weaponId = 'laser';
  }

  const weapon = WEAPONS[weaponId];

  // ถ้าเป็นเลเซอร์ คำนวณมุมตรงหาเป้าหมายได้เลย
  if (weapon.isBeam) {
    const dx = Math.abs(target.x - bot.x);
    const dy = (bot.y - 20) - (target.y - 18);
    let deg = Math.round((Math.atan2(dy, dx) * 180) / Math.PI);
    deg = Math.max(-20, Math.min(85, deg + Math.round((Math.random() - 0.5) * 4)));
    return { angle: deg, power: 80, weaponId, facing };
  }

  // ทดลองจำลองวิถีกระสุน (Ballistic Grid Search) เพื่อหาคู่ (angle, power) ที่ใกล้เป้าหมายที่สุด
  let bestAngle = 48;
  let bestPower = 60;
  let minMiss = Infinity;

  const candidateAngles = [28, 38, 48, 58, 68];
  for (const ang of candidateAngles) {
    for (let pwr = 20; pwr <= 100; pwr += 5) {
      const vec = computeLaunchVector(bot, ang, pwr, weaponId);
      let sx = vec.x;
      let sy = vec.y;
      let vx = vec.vx;
      let vy = vec.vy;
      const dt = 0.04;

      for (let t = 0; t < 4.5; t += dt) {
        vx += wind * (weapon.windMul || 1) * dt;
        vy += gravity * dt;
        sx += vx * dt;
        sy += vy * dt;

        const miss = Math.hypot(sx - target.x, sy - (target.y - 16));
        if (miss < minMiss) {
          minMiss = miss;
          bestAngle = ang;
          bestPower = pwr;
        }
        if (sy > WORLD_HEIGHT || sx < 0 || sx > WORLD_WIDTH) break;
      }
    }
  }

  // ใส่ความคลาดเคลื่อนเล็กน้อยให้ Bot ไม่โหดจนเกินไป
  const jitterAngle = Math.round((Math.random() - 0.5) * 6);
  const jitterPower = Math.round((Math.random() - 0.5) * 8);

  return {
    angle: Math.max(-15, Math.min(85, bestAngle + jitterAngle)),
    power: Math.max(15, Math.min(100, bestPower + jitterPower)),
    weaponId,
    facing,
  };
}

/**
 * ============================================================================
 * ขั้นที่ 5: 9 ฤดูกาล (Seasons) — สุ่มหรือเลือกเองได้ มีผลต่อฉากและตัวละครจริง
 * ============================================================================
 */
export const SEASONS = {
  normal:       { id: 'normal',       name: 'เวลาปกติ (Normal)',              icon: '☀️', windMul: 1.0,  speedMul: 1.0,  fog: false, tideStep: 0,  desc: 'สภาพอากาศปกติ ไม่มีผลกระทบพิเศษ' },
  thunderstorm: { id: 'thunderstorm', name: 'ฟ้าร้องฟ้าผ่า (Thunderstorm)', icon: '⛈️', windMul: 1.25, speedMul: 0.95, fog: false, tideStep: 0,  desc: 'สุ่มฟ้าผ่าลงมาโดนตัวละครหรือพื้นที่ทุกเทิร์น!' },
  rain:         { id: 'rain',         name: 'ฝนตก (Rain)',                   icon: '🌧️', windMul: 1.35, speedMul: 0.92, fog: false, tideStep: 0,  desc: 'ฝนตกหนักทำให้ลมแรงขึ้น +35%' },
  snow:         { id: 'snow',         name: 'หิมะตก (Snow)',                  icon: '❄️', windMul: 1.1,  speedMul: 0.7,  fog: false, tideStep: 0,  desc: 'หิมะตกหนาทำให้รถเคลื่อนที่ช้าลง -30%' },
  sandstorm:    { id: 'sandstorm',    name: 'พายุทราย (Sandstorm)',           icon: '🏜️', windMul: 1.3,  speedMul: 0.85, fog: false, tideStep: 0,  desc: 'พายุทรายพัดแรง ลม +30% เดินช้าลง -15%' },
  gale:         { id: 'gale',         name: 'ลมกรรโชกแรง (Gale Surge)',       icon: '💨', windMul: 1.65, speedMul: 1.0,  fog: false, tideStep: 0,  desc: 'ลมกรรโชกแรงมาก +65%!' },
  quake:        { id: 'quake',        name: 'แผ่นดินไหว/พื้นทรุด (Quake)',   icon: '🌋', windMul: 1.0,  speedMul: 0.9,  fog: false, tideStep: 0,  desc: 'แผ่นดินไหวสุ่มทำพื้นดินทรุดแหว่งทุกเทิร์น' },
  fog:          { id: 'fog',          name: 'หมอกหนาทึบ (Dense Fog)',         icon: '🌫️', windMul: 0.8,  speedMul: 0.95, fog: true,  tideStep: 0,  desc: 'หมอกหนาทึบคลุมสนามรบ บดบังทัศนวิสัย' },
  hightide:     { id: 'hightide',     name: 'น้ำขึ้นฉับพลัน (High Tide)',     icon: '🌊', windMul: 1.15, speedMul: 0.95, fog: false, tideStep: 14, desc: 'ระดับน้ำหนุนสูงขึ้นเรื่อยๆ ทุกเทิร์น!' },
};

/**
 * ============================================================================
 * ขั้นที่ 6: ฟังก์ชันพิเศษสไตล์ Gunbound (Dropdown) + ระบบเอฟเฟกต์ Front/Back
 * ============================================================================
 */
export const GUNBOUND_SPECIALS = {
  none:     { id: 'none',     name: 'ไม่มี (Normal)',          icon: '➖', desc: 'โจมตีปกติ' },
  stun:     { id: 'stun',     name: 'สตั้น (Stun)',            icon: '💫', desc: 'เป้าหมายมึนงง ข้ามเทิร์นถัดไป 1 เทิร์น' },
  vampire:  { id: 'vampire',  name: 'ดูดเลือด (Vampire)',       icon: '🧛', desc: 'ฟื้นฟู HP 40% ของดาเมจที่ทำได้' },
  freeze:   { id: 'freeze',   name: 'แช่แข็ง (Freeze)',        icon: '🧊', desc: 'เป้าหมายขยับไม่ได้และโดนแรงขึ้น +15%' },
  poison:   { id: 'poison',   name: 'วางยา/พิษ (Poison DOT)',  icon: '☠️', desc: 'ติดพิษลด HP -10 ทุกเทิร์น นาน 3 เทิร์น' },
  pierce:   { id: 'pierce',   name: 'ทะลุเกราะ (Armor Pierce)',icon: '🗡️', desc: 'เจาะเกราะและทะลุโล่สะท้อนทั้งหมด' },
  pushpull: { id: 'pushpull', name: 'ดึง/ผลัก (Push/Pull)',    icon: '🧲', desc: 'แรงกระแทกผลักศัตรูกระเด็นออกจากจุดระเบิด' },
};

export const DEFAULT_CUSTOM_EFFECT = {
  name: 'ออร่าเปลวเพลิง',
  icon: '✨',
  image: '',
  affectsPlayer: true,
  layer: 'front', // 'front' | 'back'
  offsetX: 0,
  offsetY: -20,
  scale: 1.0,
  stat: 'dmgPct',
  statVal: 10,
  special: 'none',
  sound: { src: '', mode: 'count', count: 1, volume: 0.75 },
};

export const DEFAULT_CUSTOM_STAGE = {
  name: 'ด่านใหม่แฟนตาซี',
  season: 'normal',
  icon: '🗺️',
  weather: 'sparkles',
  terrainShape: 'rolling',
  effectText: 'ด่านกำหนดเองโดย Admin',
  bgImage: '',
  groundImage: '',
  physics: { gravityMul: 1.0, windMul: 1.0, fuelCostMul: 1.0, damageMul: 1.0, laserDamageMul: 1.0, turnHeal: 0, turnHazardDmg: 0 },
  palette: {
    skyTop: '#0b1530', skyMid: '#1d3b66', skyBot: '#3b5278', celestial: 'sun_soft',
    mountain: 'rgba(15,23,42,0.5)', soilTop: '#5c4033', soilMid: '#3f2e26', soilBot: '#1e1b24',
    crustOuter: '#22c55e', crustInner: '#86efac', water: 'rgba(14,116,144,0.72)', particle: '#fde047',
  },
};

/**
 * ============================================================================
 * ขั้นที่ 7: เลเวล 3 คลาส (Tier Classes) + หมวก 20 ชิ้น (ปรับสเตตัส & X/Y ได้)
 * ============================================================================
 */
export const LEVEL_CLASSES = [
  { tier: 1, minLv: 1,  name: 'คลาส 1: ทหารใหม่',      icon: '🔰', color: '#94a3b8' },
  { tier: 2, minLv: 5,  name: 'คลาส 2: จอมทัพเหล็ก',   icon: '⚔️', color: '#38bdf8' },
  { tier: 3, minLv: 10, name: 'คลาส 3: ตำนานราชันย์', icon: '👑', color: '#fde047' },
];

export function getLevelFromXp(xp = 0) {
  let lv = 1;
  let rem = Math.max(0, Number(xp) || 0);
  while (rem >= lv * 100 && lv < 99) {
    rem -= lv * 100;
    lv += 1;
  }
  return { level: lv, currentXp: rem, nextXp: lv * 100 };
}

export function getLevelClass(level = 1) {
  let out = LEVEL_CLASSES[0];
  for (const c of LEVEL_CLASSES) {
    if (level >= c.minLv) out = c;
  }
  return out;
}

/** หมวกเริ่มต้น 20 ชิ้น (Admin ปรับค่าสเตตัส, X/Y, ราคา และเสียงได้อิสระ) */
export const DEFAULT_HATS_20 = {
  hat_01: { id: 'hat_01', name: 'หมวกครูเดียวเหล็กกล้า',     icon: '⛑️', price: 60,  stat: 'defPct',     base: 6,  per: 2, offsetX: 0, offsetY: 0 },
  hat_02: { id: 'hat_02', name: 'หมวกแคปสายลม',             icon: '🧢', price: 70,  stat: 'windResPct', base: 14, per: 4, offsetX: 0, offsetY: 0 },
  hat_03: { id: 'hat_03', name: 'หมวกเบเร่ต์พลปืน',          icon: '🪖', price: 85,  stat: 'dmgPct',     base: 6,  per: 2, offsetX: 0, offsetY: 0 },
  hat_04: { id: 'hat_04', name: 'หมวกหม้อต้มนักวิทย์',       icon: '⚗️', price: 95,  stat: 'ultPct',     base: 12, per: 4, offsetX: 0, offsetY: -2 },
  hat_05: { id: 'hat_05', name: 'หมวกฟางชาวนาสายชิล',        icon: '👒', price: 65,  stat: 'fuelPct',    base: 15, per: 5, offsetX: 0, offsetY: 0 },
  hat_06: { id: 'hat_06', name: 'หมวกปีกกว้างทะเลทราย',      icon: '🤠', price: 80,  stat: 'windResPct', base: 16, per: 5, offsetX: 0, offsetY: -1 },
  hat_07: { id: 'hat_07', name: 'หมวกบีนนี่หิมะ',             icon: '🧶', price: 75,  stat: 'hpFlat',     base: 14, per: 5, offsetX: 0, offsetY: 0 },
  hat_08: { id: 'hat_08', name: 'หมวกกันน็อกซิ่ง',            icon: '🏍️', price: 90,  stat: 'fuelPct',    base: 20, per: 6, offsetX: 0, offsetY: 0 },
  hat_09: { id: 'hat_09', name: 'หมวกมงกุฎจิ๋วผู้ชนะ',       icon: '👑', price: 150, stat: 'dmgPct',     base: 10, per: 3, offsetX: 0, offsetY: -2 },
  hat_10: { id: 'hat_10', name: 'หมวกหูแมวไซเบอร์',          icon: '🐱', price: 110, stat: 'critPct',    base: 10, per: 3, offsetX: 0, offsetY: -1 },
  hat_11: { id: 'hat_11', name: 'หมวกกะลาสีเรือรบ',          icon: '⚓', price: 85,  stat: 'hpFlat',     base: 16, per: 6, offsetX: 0, offsetY: -1 },
  hat_12: { id: 'hat_12', name: 'หมวกพ่อครัวกระทะร้อน',      icon: '👨‍🍳', price: 95,  stat: 'dmgPct',     base: 7,  per: 2, offsetX: 0, offsetY: -3 },
  hat_13: { id: 'hat_13', name: 'หมวกไวกิ้งเขาโค้ง',          icon: '🛡️', price: 120, stat: 'defPct',     base: 9,  per: 3, offsetX: 0, offsetY: -1 },
  hat_14: { id: 'hat_14', name: 'หมวกนักบินอวกาศ',           icon: '👩‍🚀', price: 130, stat: 'windResPct', base: 20, per: 6, offsetX: 0, offsetY: 0 },
  hat_15: { id: 'hat_15', name: 'หมวกปีศาจน้อยเดือด',         icon: '😈', price: 140, stat: 'critPct',    base: 12, per: 4, offsetX: 0, offsetY: -1 },
  hat_16: { id: 'hat_16', name: 'หมวกเทวดาน้อย',             icon: '😇', price: 135, stat: 'hpFlat',     base: 22, per: 7, offsetX: 0, offsetY: -3 },
  hat_17: { id: 'hat_17', name: 'หมวกนินจาเงา',              icon: '🥷', price: 125, stat: 'critPct',    base: 11, per: 3, offsetX: 0, offsetY: 0 },
  hat_18: { id: 'hat_18', name: 'หมวกเจ้าป่าสิงโต',          icon: '🦁', price: 130, stat: 'ultPct',     base: 15, per: 5, offsetX: 0, offsetY: -1 },
  hat_19: { id: 'hat_19', name: 'หมวกสายฟ้าฟาด',             icon: '⚡', price: 145, stat: 'dmgPct',     base: 9,  per: 3, offsetX: 0, offsetY: -2 },
  hat_20: { id: 'hat_20', name: 'หมวกแห่งความสมดุล',         icon: '☯️', price: 160, stat: 'coinPct',    base: 20, per: 7, offsetX: 0, offsetY: -1 },
};
