/**
 * ============================================================================
 * js/firebase-config.js
 * ตั้งค่า Firebase SDK v10+ (Modular) สำหรับ Realtime Database
 * พร้อมโหมด Fallback เล่นกับ Bot / Local ทันทีหากยังไม่ได้ใส่ API Key
 * ============================================================================
 */

import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import {
  getDatabase,
  ref,
  set,
  get,
  update,
  remove,
  onValue,
  onChildAdded,
  off,
  push,
  onDisconnect,
  runTransaction,
  query,
  orderByChild,
  limitToLast,
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js';
import { DEFAULT_VEHICLES, DEFAULT_CUSTOM_VEHICLE } from './physics-weapons.js?v=step10';

/**
 * ----------------------------------------------------------------------------
 * นำค่า Config จาก Firebase Console มาวางแทนที่ด้านล่างนี้
 * (Project Settings > General > Your apps > Web app)
 * และต้องเปิดใช้งาน Realtime Database แล้วนำ databaseURL มาใส่ด้วย
 * ----------------------------------------------------------------------------
 */
export const firebaseConfig = {
  apiKey: 'AIzaSyDCJX2EHdMbRmVcLp2qmHWlE8Yl1Ch-jmA',
  authDomain: 'deaw-tank-game-2026.firebaseapp.com',
  databaseURL: 'https://deaw-tank-game-2026-default-rtdb.asia-southeast1.firebasedatabase.app',
  projectId: 'deaw-tank-game-2026',
  storageBucket: 'deaw-tank-game-2026.firebasestorage.app',
  messagingSenderId: '550866511400',
  appId: '1:550866511400:web:885b4c65e6962a49a0b71d',
};

/**
 * ค่าเริ่มต้นของระบบเกม (/gameSettings) — Admin Dashboard แก้ไขได้แบบ Real-time
 */
export const DEFAULT_GAME_SETTINGS = {
  initialHp: 120,
  turnTimeSec: 25,
  gravity: 320,
  maxWind: 70,

  // ปุ่ม FIRE: ความเร็วชาร์จ (% ต่อวินาที) และเวลากดแช่หลังเต็ม 100% ก่อนแคนเซิลอัตโนมัติ
  chargeSpeed: 60,
  overchargeHoldMs: 1200,

  // เกจท่าไม้ตาย (%)
  ultCharge: { perTurn: 10, perHitDealt: 22, perHitTaken: 14 },

  // โหมด Sudden Death
  suddenDeath: { enabled: true, startTurn: 14, riseStep: 18, meteors: 2, damageBonusPct: 25 },

  // เหรียญรางวัลจบแมตช์ (ได้เหรียญเฉพาะเมื่อชนะเท่านั้นตามกติกาขั้นที่ 7)
  coins: { win: 60, lose: 0, botWin: 30, botLose: 0 },

  // กติกาชิง Artifact ของผู้แพ้ (Winner-Takes-All) ในโหมดออนไลน์
  artifactStakes: true,

  // เลือกด่าน / ฤดูกาล (random หรือระบุ id) + ด่านเพิ่มเอง
  selectedStage: 'random',
  selectedSeason: 'random',
  customStages: {
    stage_deaw_arena: {
      id: 'stage_deaw_arena',
      name: 'สนามครูเดียวเดือด',
      icon: '🏟️',
      bgImage: '',
      groundImage: '',
      defaultSeason: 'thunderstorm',
      palette: {
        skyTop: '#1e1b4b',
        skyMid: '#312e81',
        skyBot: '#4f46e5',
        celestial: 'sun_soft',
        mountain: 'rgba(30, 27, 75, 0.45)',
        soilTop: '#6b4c35',
        soilMid: '#452c1e',
        soilBot: '#1c1917',
        crustOuter: '#16a34a',
        crustInner: '#4ade80',
        water: 'rgba(56, 189, 248, 0.65)',
        particle: '#fde047',
      },
      sound: { intro: { src: '', mode: 'count', count: 1, volume: 0.75 }, bgm: { src: '', mode: 'loop', count: 1, volume: 0.6 } },
    },
    stage_cyber_fortress: {
      id: 'stage_cyber_fortress',
      name: 'ป้อมปราการไซเบอร์',
      icon: '🏰',
      bgImage: '',
      groundImage: '',
      defaultSeason: 'gale',
      palette: {
        skyTop: '#020617',
        skyMid: '#0f172a',
        skyBot: '#1e3a8a',
        celestial: 'moon',
        mountain: 'rgba(15, 23, 42, 0.55)',
        soilTop: '#334155',
        soilMid: '#1e293b',
        soilBot: '#090d16',
        crustOuter: '#0ea5e9',
        crustInner: '#7dd3fc',
        water: 'rgba(14, 165, 233, 0.6)',
        particle: '#38bdf8',
      },
      sound: { intro: { src: '', mode: 'count', count: 1, volume: 0.75 }, bgm: { src: '', mode: 'loop', count: 1, volume: 0.6 } },
    },
  },

  // เอฟเฟกต์ติดตัวละคร (Front/Back, X/Y, .gif, สเตตัส, Gunbound Special)
  customEffects: {
    fx_flame_aura: {
      id: 'fx_flame_aura',
      name: 'ออร่าเปลวไฟเดือด',
      image: '',
      layer: 'front',
      offsetX: 0,
      offsetY: -12,
      scale: 1,
      affectsPlayer: true,
      hpBonus: 10,
      dmgPct: 8,
      special: 'vampire',
      sound: { src: '', mode: 'count', count: 1, volume: 0.75 },
    },
    fx_frost_shield: {
      id: 'fx_frost_shield',
      name: 'เกราะน้ำแข็งเยือกแข็ง',
      image: '',
      layer: 'back',
      offsetX: 0,
      offsetY: -14,
      scale: 1.1,
      affectsPlayer: true,
      hpBonus: 18,
      dmgPct: 0,
      special: 'freeze',
      sound: { src: '', mode: 'count', count: 1, volume: 0.75 },
    },
    fx_thunder_ring: {
      id: 'fx_thunder_ring',
      name: 'วงแหวนสายฟ้าสตั้น',
      image: '',
      layer: 'front',
      offsetX: 0,
      offsetY: -18,
      scale: 1,
      affectsPlayer: true,
      hpBonus: 0,
      dmgPct: 12,
      special: 'stun',
      sound: { src: '', mode: 'count', count: 1, volume: 0.75 },
    },
  },

  // ปรับแก้สเตตัส/พิกัด X,Y/เสียงของหมวกทั้ง 20+ ชิ้น
  hatOverrides: {},

  // เสียงทุกหมวดตามขั้นที่ 9 (เก็บเฉพาะ ID/DataURL พร้อม volume, mode, count)
  sfx: {
    engine: { src: '', mode: 'count', count: 1, volume: 0.6 },
    turret: { src: '', mode: 'count', count: 1, volume: 0.6 },
    vehHit: { src: '', mode: 'count', count: 1, volume: 0.75 },
    bulletSplit: { src: '', mode: 'count', count: 1, volume: 0.75 },
    bulletSplash: { src: '', mode: 'count', count: 1, volume: 0.75 },
    effectOn: { src: '', mode: 'count', count: 1, volume: 0.7 },
    walkGround: { src: '', mode: 'count', count: 1, volume: 0.5 },
    crateDrop: { src: '', mode: 'count', count: 1, volume: 0.75 },
    cratePickup: { src: '', mode: 'count', count: 1, volume: 0.75 },
    levelUp: { src: '', mode: 'count', count: 1, volume: 0.8 },
    marketBuy: { src: '', mode: 'count', count: 1, volume: 0.75 },
    leaderboardOpen: { src: '', mode: 'count', count: 1, volume: 0.6 },
    chargeRing: { src: '', mode: 'count', count: 1, volume: 0.5 },
    toastNotify: { src: '', mode: 'count', count: 1, volume: 0.65 },
    roomEvent: { src: '', mode: 'count', count: 1, volume: 0.7 },
    special_stun: { src: '', mode: 'count', count: 1, volume: 0.75 },
    special_vampire: { src: '', mode: 'count', count: 1, volume: 0.75 },
    special_freeze: { src: '', mode: 'count', count: 1, volume: 0.75 },
    special_poison: { src: '', mode: 'count', count: 1, volume: 0.75 },
    special_pierce: { src: '', mode: 'count', count: 1, volume: 0.75 },
    special_pushpull: { src: '', mode: 'count', count: 1, volume: 0.75 },
    season_normal: { src: '', mode: 'loop', count: 1, volume: 0.35 },
    season_thunderstorm: { src: '', mode: 'loop', count: 1, volume: 0.45 },
    season_rain: { src: '', mode: 'loop', count: 1, volume: 0.4 },
    season_snow: { src: '', mode: 'loop', count: 1, volume: 0.35 },
    season_sandstorm: { src: '', mode: 'loop', count: 1, volume: 0.4 },
    season_gale: { src: '', mode: 'loop', count: 1, volume: 0.4 },
    season_quake: { src: '', mode: 'loop', count: 1, volume: 0.45 },
    season_fog: { src: '', mode: 'loop', count: 1, volume: 0.35 },
    season_hightide: { src: '', mode: 'loop', count: 1, volume: 0.4 },
  },

  // กล่องดรอป
  cratesEnabled: true,
  crateIntervalTurns: 2,
  maxCratesOnField: 3,
  dropRates: { repair: 22, mega: 18, shield: 16, swap: 14, booby: 14, double: 16 },
  crateImages: {},   // รูปกำหนดเองของกล่องมาตรฐาน { repair: 'data:image/...' }
  customCrates: {
    crate_turbo_atk: {
      id: 'crate_turbo_atk',
      name: 'บูสต์พลังยิง +25%',
      icon: '🔥',
      image: '',
      effect: 'double',
      value: 25,
      rate: 14,
      color: '#f97316',
    },
    crate_mega_heal: {
      id: 'crate_mega_heal',
      name: 'ชุดซ่อมยักษ์ (+45 HP)',
      icon: '💖',
      image: '',
      effect: 'repair',
      value: 45,
      rate: 16,
      color: '#ec4899',
    },
  },

  // ยานพาหนะ (แก้ไขยานเดิม + สร้างยานใหม่ได้)
  vehicles: {
    ...DEFAULT_VEHICLES,
    howitzer: {
      ...DEFAULT_CUSTOM_VEHICLE,
      id: 'howitzer',
      name: 'ปืนใหญ่ครูเดียว',
      icon: '🔥',
      shape: 'tank',
      seat: 'open',
      skill: 'armor',
      skillName: 'เกราะหนัก +20% HP',
      hpMul: 1.2,
      dmgMul: 1.15,
      speedMul: 0.9,
      fuelCostMul: 1.0,
      bulletShape: 'cannon',
      bulletColor: '#f97316',
      unlockLevel: 1,
      builtin: false,
    },
    buggy: {
      ...DEFAULT_CUSTOM_VEHICLE,
      id: 'buggy',
      name: 'บักกี้สายฟ้า',
      icon: '⚡',
      shape: 'turbo',
      seat: 'open',
      skill: 'thruster',
      skillName: 'เทอร์โบเคลื่อนที่ไว',
      hpMul: 0.95,
      dmgMul: 1.08,
      speedMul: 1.35,
      fuelCostMul: 0.7,
      bulletShape: 'plasma',
      bulletColor: '#eab308',
      unlockLevel: 2,
      builtin: false,
    },
  },

  // กระสุนที่ Admin สร้างเพิ่มเอง (รองรับ .gif + Split/Scatter + Area/Splash + เสียง)
  customBullets: {
    bullet_meteor_split: {
      id: 'bullet_meteor_split',
      name: 'อุกกาบาตแตกกระจาย',
      icon: '☄️',
      image: '',
      shape: 'star',
      color: '#f97316',
      damage: 30,
      radius: 46,
      splitCount: 3,
      splashRadius: 56,
      sound: { src: '', mode: 'count', count: 1, volume: 0.8 },
    },
    bullet_venom_splash: {
      id: 'bullet_venom_splash',
      name: 'ระเบิดพิษวงกว้าง',
      icon: '☠️',
      image: '',
      shape: 'plasma',
      color: '#22c55e',
      damage: 28,
      radius: 64,
      splitCount: 1,
      splashRadius: 82,
      sound: { src: '', mode: 'count', count: 1, volume: 0.8 },
    },
  },

  // เสียงเอฟเฟกต์เมื่อยิงพลาด
  missSound: { src: '', mode: 'count', count: 1 },

  // เสียงประจำฉาก { [stageId]: { intro: { src, mode, count }, bgm: { src, mode, count } } }
  stageAudio: {},
};

/**
 * รวมค่าจาก Firebase เข้ากับค่าเริ่มต้นแบบ Deep Merge (กันค่าหายเมื่อเพิ่มฟีเจอร์ใหม่)
 */
export function mergeSettings(remote) {
  const r = remote || {};
  const d = DEFAULT_GAME_SETTINGS;

  const vehicles = {};
  for (const [id, v] of Object.entries(d.vehicles)) {
    vehicles[id] = { ...v, ...(r.vehicles?.[id] || {}), id, builtin: true };
  }
  for (const [id, v] of Object.entries(r.vehicles || {})) {
    if (!vehicles[id] && v) vehicles[id] = { ...DEFAULT_CUSTOM_VEHICLE, ...v, id, builtin: false };
  }

  return {
    ...d,
    ...r,
    ultCharge: { ...d.ultCharge, ...(r.ultCharge || {}) },
    suddenDeath: { ...d.suddenDeath, ...(r.suddenDeath || {}) },
    coins: { ...d.coins, ...(r.coins || {}) },
    dropRates: { ...d.dropRates, ...(r.dropRates || {}) },
    crateImages: { ...(r.crateImages || {}) },
    customCrates: r.customCrates !== undefined ? r.customCrates : d.customCrates,
    customBullets: r.customBullets !== undefined ? r.customBullets : d.customBullets,
    missSound: { ...d.missSound, ...(r.missSound || {}) },
    stageAudio: { ...(r.stageAudio || {}) },
    customStages: r.customStages !== undefined ? r.customStages : d.customStages,
    customEffects: r.customEffects !== undefined ? r.customEffects : d.customEffects,
    hatOverrides: { ...(r.hatOverrides || {}) },
    sfx: { ...d.sfx, ...(r.sfx || {}) },
    vehicles,
  };
}

/**
 * ตรวจสอบว่ามีการตั้งค่า Firebase จริงแล้วหรือไม่
 */
export function hasValidFirebaseConfig(cfg) {
  if (!cfg || !cfg.apiKey || !cfg.databaseURL || !cfg.projectId) return false;
  if ([cfg.apiKey, cfg.databaseURL, cfg.projectId].some((v) => String(v).includes('YOUR_'))) return false;
  return String(cfg.databaseURL).startsWith('https://');
}

const LS_FB_CFG = 'artillery_firebase_config_v1';

export function getStoredFirebaseConfig() {
  try {
    const raw = localStorage.getItem(LS_FB_CFG);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function saveLocalFirebaseConfig(cfg) {
  if (!hasValidFirebaseConfig(cfg)) {
    throw new Error('ข้อมูล Firebase Config ไม่ครบ (ต้องมี apiKey, databaseURL ที่ขึ้นต้นด้วย https:// และ projectId)');
  }
  localStorage.setItem(LS_FB_CFG, JSON.stringify(cfg));
}

const activeFirebaseConfig = hasValidFirebaseConfig(firebaseConfig)
  ? firebaseConfig
  : getStoredFirebaseConfig();

let app = null;
let db = null;
let isFirebaseReady = false;

if (hasValidFirebaseConfig(activeFirebaseConfig)) {
  try {
    app = initializeApp(activeFirebaseConfig);
    db = getDatabase(app);
    isFirebaseReady = true;
    console.info('[Firebase] เชื่อมต่อ Firebase Realtime Database สำเร็จ');
  } catch (err) {
    console.warn('[Firebase] เชื่อมต่อไม่ได้ สลับเป็นโหมด Local/Bot Fallback:', err);
    isFirebaseReady = false;
  }
} else {
  console.info('[Firebase] ยังไม่ได้ใส่ API Key — ทำงานในโหมด Local / Bot Fallback อัตโนมัติ');
}

/** ฟังก์ชัน Firebase Realtime Database แบบ Modular */
export const dbApi = {
  ref,
  set,
  get,
  update,
  remove,
  onValue,
  onChildAdded,
  off,
  push,
  onDisconnect,
  runTransaction,
  query,
  orderByChild,
  limitToLast,
};

export { app, db, isFirebaseReady };
