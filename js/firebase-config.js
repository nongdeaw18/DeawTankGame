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
import { DEFAULT_VEHICLES, DEFAULT_CUSTOM_VEHICLE } from './physics-weapons.js?v=step7';

/**
 * ----------------------------------------------------------------------------
 * นำค่า Config จาก Firebase Console มาวางแทนที่ด้านล่างนี้
 * (Project Settings > General > Your apps > Web app)
 * และต้องเปิดใช้งาน Realtime Database แล้วนำ databaseURL มาใส่ด้วย
 * ----------------------------------------------------------------------------
 */
export const firebaseConfig = {
  apiKey: 'YOUR_API_KEY',
  authDomain: 'YOUR_PROJECT_ID.firebaseapp.com',
  databaseURL: 'https://YOUR_PROJECT_ID-default-rtdb.asia-southeast1.firebasedatabase.app',
  projectId: 'YOUR_PROJECT_ID',
  storageBucket: 'YOUR_PROJECT_ID.appspot.com',
  messagingSenderId: 'YOUR_MESSAGING_SENDER_ID',
  appId: 'YOUR_APP_ID',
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

  // เหรียญรางวัลจบแมตช์
  coins: { win: 60, lose: 15, botWin: 25, botLose: 5 },

  // กติกาชิง Artifact ของผู้แพ้ (Winner-Takes-All) ในโหมดออนไลน์
  artifactStakes: true,

  // กล่องดรอป
  cratesEnabled: true,
  crateIntervalTurns: 2,
  maxCratesOnField: 3,
  dropRates: { repair: 22, mega: 18, shield: 16, swap: 14, booby: 14, double: 16 },
  crateImages: {},   // รูปกำหนดเองของกล่องมาตรฐาน { repair: 'data:image/...' }
  customCrates: {},  // อุปกรณ์ดรอปที่ Admin สร้างเอง { id: { id, name, icon, image, effect, value, rate, color } }

  // ยานพาหนะ (แก้ไขยานเดิม + สร้างยานใหม่ได้)
  vehicles: DEFAULT_VEHICLES,

  // กระสุนที่ Admin สร้างเพิ่มเอง (รองรับ .gif + Split/Scatter + Area/Splash + เสียง)
  customBullets: {},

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
    customCrates: { ...(r.customCrates || {}) },
    customBullets: { ...(r.customBullets || {}) },
    missSound: { ...d.missSound, ...(r.missSound || {}) },
    stageAudio: { ...(r.stageAudio || {}) },
    vehicles,
  };
}

/**
 * ตรวจสอบว่ามีการตั้งค่า Firebase จริงแล้วหรือไม่
 */
function hasValidFirebaseConfig(cfg) {
  if (!cfg || !cfg.apiKey || !cfg.databaseURL || !cfg.projectId) return false;
  if ([cfg.apiKey, cfg.databaseURL, cfg.projectId].some((v) => v.includes('YOUR_'))) return false;
  return cfg.databaseURL.startsWith('https://');
}

let app = null;
let db = null;
let isFirebaseReady = false;

if (hasValidFirebaseConfig(firebaseConfig)) {
  try {
    app = initializeApp(firebaseConfig);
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
