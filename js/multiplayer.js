/**
 * ============================================================================
 * js/multiplayer.js
 * ชั้นข้อมูลทั้งหมดของเกม ผ่าน Firebase Realtime Database (Fallback = localStorage)
 * - /gameSettings  : ค่าตั้งของ Admin (Real-time)
 * - /leaderboard   : อันดับผู้เล่น (runTransaction)
 * - /profiles      : เหรียญ + คลัง Artifact + ระดับตีบวก (runTransaction ทุกครั้ง)
 * - /rooms/<code>  : ห้อง 1v1 / 2v2
 *      meta     : สถานะห้อง, โฮสต์, seed ด่าน
 *      players  : ผู้เล่นในห้อง (onDisconnect ลบอัตโนมัติ)
 *      state    : ลำดับเทิร์น, turnNumber, turnEndsAt, สถานะผู้เล่นทุกคน (เปลี่ยนเทิร์นด้วย runTransaction)
 *      events   : การยิง / อุกกาบาต (เครื่องอื่นเล่นซ้ำแบบภาพ)
 *      craters  : หลุมระเบิดที่เกิดขึ้นจริงของแต่ละเทิร์น (ทุกเครื่องได้พื้นดินตรงกัน)
 *      crates   : กล่องดรอป (เก็บด้วย runTransaction กันเก็บซ้ำ)
 *      poses    : ตำแหน่ง/มุมเล็งสดของผู้ถือเทิร์น
 * ============================================================================
 */

import { db, dbApi, isFirebaseReady, DEFAULT_GAME_SETTINGS, mergeSettings } from './firebase-config.js?v=step10';

const LS = {
  settings: 'aa_settings_v2',
  leaderboard: 'aa_leaderboard_v2',
  profile: 'aa_profile_v2',
  profileKey: 'aa_profile_key',
  tabId: 'aa_tab_id',
};

const ARTIFACT_SLOT_KEYS = ['hat', 'frame', 'title'];

const randId = (len = 8) => Math.random().toString(36).slice(2, 2 + len);

/** รหัสผู้เล่นประจำแท็บ (ใช้ในห้อง — เปิด 2 แท็บทดสอบกันเองได้) */
export function getTabId() {
  let id = sessionStorage.getItem(LS.tabId);
  if (!id) {
    id = 'p_' + randId(8) + Date.now().toString(36).slice(-4);
    sessionStorage.setItem(LS.tabId, id);
  }
  return id;
}

/**
 * รหัสโปรไฟล์ถาวรของเครื่อง (เก็บเหรียญ/ไอเทม)
 * ทดสอบหลายบัญชีบนเครื่องเดียวได้ด้วย ?profile=ชื่อ ต่อท้าย URL
 */
/** แปลงชื่อผู้เล่นให้เป็น Profile Key ที่เหมือนกันทุกเครื่องและปลอดภัยสำหรับ Firebase */
export function nameToProfileKey(name) {
  const clean = String(name || 'Commander').trim().toLowerCase();
  if (!clean) return 'n_commander';
  const bytes = new TextEncoder().encode(clean);
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 80);
  return 'n_' + hex;
}

export function getProfileKey() {
  const fromUrl = new URLSearchParams(location.search).get('profile');
  if (fromUrl) return 'u_' + fromUrl.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 20);
  let key = localStorage.getItem(LS.profileKey);
  if (!key) {
    key = 'u_' + randId(10);
    localStorage.setItem(LS.profileKey, key);
  }
  return key;
}

/** โปรไฟล์เริ่มต้น (ผู้เล่นใหม่ได้เหรียญตั้งต้น 150) */
export function createDefaultProfile(key) {
  return {
    key,
    name: 'Commander',
    avatar: '',
    vehicleId: 'tank',
    coins: 150,
    winCoins: 0,
    xp: 0,
    inventory: {},
    equipped: { hat: '', frame: '', title: '' },
  };
}

/** ทำให้โปรไฟล์จาก Firebase มีรูปแบบครบเสมอ (Firebase ไม่เก็บ Object ว่าง) */
export function normalizeProfile(raw, key) {
  const d = createDefaultProfile(key);
  const out = { ...d, ...(raw || {}) };
  out.key = key;
  out.coins = Math.max(0, Math.floor(Number(out.coins) || 0));
  out.inventory = { ...((raw && raw.inventory) || {}) };
  out.equipped = { ...d.equipped, ...((raw && raw.equipped) || {}) };
  for (const slot of ARTIFACT_SLOT_KEYS) {
    if (out.equipped[slot] && !out.inventory[out.equipped[slot]]) out.equipped[slot] = '';
  }
  return out;
}

/** ดึง Artifact ที่สวมอยู่ในรูป { hat: {base, level}, frame, title } */
export function getEquippedArtifacts(profile) {
  const eq = {};
  if (!profile) return eq;
  for (const slot of ARTIFACT_SLOT_KEYS) {
    const uid = profile.equipped?.[slot];
    const it = uid ? profile.inventory?.[uid] : null;
    if (it) eq[slot] = { base: it.base, level: it.level || 0 };
  }
  return eq;
}

/** รหัสห้อง 6 ตัว (ไม่มีตัวที่สับสน O/0/I/1) */
function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return code;
}

function readLocalJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeLocalJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    console.warn('[Storage] เขียน localStorage ไม่สำเร็จ:', err);
  }
}

export class MultiplayerService {
  constructor() {
    this.tabId = getTabId();
    this.profileKey = getProfileKey();
    this.roomCode = null;
    this.isHost = false;
    this.roomUnsubs = [];
    this.serverOffset = 0;
    this._localProfileCb = null;

    if (isFirebaseReady) {
      // ใช้เวลาเซิร์ฟเวอร์ Firebase เป็นนาฬิกากลางของ turnEndsAt
      dbApi.onValue(dbApi.ref(db, '.info/serverTimeOffset'), (snap) => {
        this.serverOffset = Number(snap.val()) || 0;
      });
    }
  }

  get onlineEnabled() {
    return isFirebaseReady;
  }

  /** เวลาอ้างอิงฝั่งเซิร์ฟเวอร์ (ms) */
  serverNow() {
    return Date.now() + this.serverOffset;
  }

  _requireOnline() {
    if (!isFirebaseReady) {
      throw new Error('ยังไม่ได้ตั้งค่า Firebase — ใส่ค่าใน js/firebase-config.js ก่อน หรือเล่นโหมด Bot/Local');
    }
  }

  // ==========================================================================
  // 1. ADMIN SETTINGS (/gameSettings)
  // ==========================================================================
  subscribeSettings(callback) {
    callback(mergeSettings(readLocalJSON(LS.settings, null)));
    if (!isFirebaseReady) return;
    dbApi.onValue(dbApi.ref(db, 'gameSettings'), (snap) => {
      const merged = mergeSettings(snap.val());
      writeLocalJSON(LS.settings, merged);
      callback(merged);
    });
  }

  async saveSettings(newSettings) {
    const merged = mergeSettings({ ...newSettings, updatedAt: Date.now() });
    writeLocalJSON(LS.settings, merged);
    if (isFirebaseReady) await dbApi.set(dbApi.ref(db, 'gameSettings'), merged);
    return merged;
  }

  async clearAllRooms() {
    if (isFirebaseReady) await dbApi.remove(dbApi.ref(db, 'rooms'));
  }

  async resetLeaderboard() {
    try {
      localStorage.removeItem(LS.leaderboard);
    } catch {
      // ignore
    }
    if (isFirebaseReady) await dbApi.remove(dbApi.ref(db, 'leaderboard'));
  }

  async deletePlayer(playerKey) {
    if (!playerKey) return;
    const map = readLocalJSON(LS.leaderboard, {});
    if (map[playerKey]) {
      delete map[playerKey];
      writeLocalJSON(LS.leaderboard, map);
    }
    if (playerKey === this.profileKey) {
      try {
        localStorage.removeItem(LS.profile);
      } catch {
        // ignore
      }
      if (this._localProfileCb) {
        this._localProfileCb(normalizeProfile(null, this.profileKey));
      }
    }
    if (isFirebaseReady) {
      await dbApi.remove(dbApi.ref(db, `leaderboard/${playerKey}`));
      await dbApi.remove(dbApi.ref(db, `profiles/${playerKey}`));
    }
  }

  async deleteAllPlayers() {
    try {
      localStorage.removeItem(LS.leaderboard);
      localStorage.removeItem(LS.profile);
    } catch {
      // ignore
    }
    if (this._localProfileCb) {
      this._localProfileCb(normalizeProfile(null, this.profileKey));
    }
    if (isFirebaseReady) {
      await dbApi.remove(dbApi.ref(db, 'leaderboard'));
      await dbApi.remove(dbApi.ref(db, 'profiles'));
    }
  }

  // ==========================================================================
  // 2. LEADERBOARD (/leaderboard)
  // ==========================================================================
  subscribeLeaderboard(callback) {
    callback(Object.values(readLocalJSON(LS.leaderboard, {})));
    if (!isFirebaseReady) return;
    const q = dbApi.query(dbApi.ref(db, 'leaderboard'), dbApi.orderByChild('score'), dbApi.limitToLast(100));
    dbApi.onValue(q, (snap) => callback(Object.values(snap.val() || {})));
  }

  async recordMatchResult({ name, avatar, vehicleId, vehicleIcon, mode, won, artifacts, level = 1, tierClass = 1, winCoinsGain = 0 }) {
    const key = this.profileKey;
    const pointsGain = won ? (mode === '2v2' ? 35 : 25) : 0;

    const apply = (prev) => {
      const b = prev || {
        key, wins: 0, losses: 0, wins1v1: 0, losses1v1: 0, wins2v2: 0, losses2v2: 0, score: 0, winCoins: 0, level: 1, tierClass: 1,
      };
      return {
        ...b,
        key,
        name: name || b.name || 'Commander',
        avatar: avatar || b.avatar || '',
        vehicleId: vehicleId || b.vehicleId || 'tank',
        vehicleIcon: vehicleIcon || b.vehicleIcon || '🛡️',
        artifacts: artifacts || {},
        level: Math.max(b.level || 1, level),
        tierClass: Math.max(b.tierClass || 1, tierClass),
        winCoins: (b.winCoins || 0) + (won ? winCoinsGain : 0),
        wins: (b.wins || 0) + (won ? 1 : 0),
        losses: (b.losses || 0) + (won ? 0 : 1),
        wins1v1: (b.wins1v1 || 0) + (mode === '1v1' && won ? 1 : 0),
        losses1v1: (b.losses1v1 || 0) + (mode === '1v1' && !won ? 1 : 0),
        wins2v2: (b.wins2v2 || 0) + (mode === '2v2' && won ? 1 : 0),
        losses2v2: (b.losses2v2 || 0) + (mode === '2v2' && !won ? 1 : 0),
        score: Math.max(0, (b.score || 0) + pointsGain),
        updatedAt: Date.now(),
      };
    };

    if (!isFirebaseReady) {
      const map = readLocalJSON(LS.leaderboard, {});
      map[key] = apply(map[key]);
      writeLocalJSON(LS.leaderboard, map);
      return Object.values(map);
    }
    await dbApi.runTransaction(dbApi.ref(db, `leaderboard/${key}`), (cur) => apply(cur));
    return null;
  }

  /** อัปเดตชื่อ/รูป/Artifact ที่แสดงบน Leaderboard ทันทีหลังแต่งตัว */
  async syncLeaderboardDisplay({ name, avatar, artifacts }) {
    const key = this.profileKey;
    if (!isFirebaseReady) {
      const map = readLocalJSON(LS.leaderboard, {});
      if (map[key]) {
        map[key] = { ...map[key], name, avatar, artifacts: artifacts || {} };
        writeLocalJSON(LS.leaderboard, map);
      }
      return;
    }
    const snap = await dbApi.get(dbApi.ref(db, `leaderboard/${key}/key`));
    if (snap.exists()) {
      await dbApi.update(dbApi.ref(db, `leaderboard/${key}`), { name, avatar, artifacts: artifacts || {} });
    }
  }

  // ==========================================================================
  // 3. PROFILE: เหรียญ + Artifact + รถ + รูปดิสเพลย์ ผูกตามชื่อ (/profiles/<key>)
  // ==========================================================================
  _profileStorageKey(key = this.profileKey) {
    return `${LS.profile}_${key}`;
  }

  switchProfileByName(name) {
    const fromUrl = new URLSearchParams(location.search).get('profile');
    if (fromUrl) return;
    const nextKey = nameToProfileKey(name);
    if (nextKey === this.profileKey) return;
    if (this._profileUnsub) {
      this._profileUnsub();
      this._profileUnsub = null;
    }
    this.profileKey = nextKey;
    localStorage.setItem(LS.profileKey, nextKey);
    if (this._localProfileCb) {
      this.subscribeProfile(this._localProfileCb);
    }
  }

  subscribeProfile(callback) {
    this._localProfileCb = callback;
    if (this._profileUnsub) {
      this._profileUnsub();
      this._profileUnsub = null;
    }
    const key = this.profileKey;
    callback(normalizeProfile(readLocalJSON(this._profileStorageKey(key), null), key));
    if (!isFirebaseReady) return;
    const refObj = dbApi.ref(db, `profiles/${key}`);
    this._profileUnsub = dbApi.onValue(refObj, (snap) => {
      if (this.profileKey !== key) return;
      const norm = normalizeProfile(snap.val(), key);
      writeLocalJSON(this._profileStorageKey(key), norm);
      callback(norm);
    });
  }

  async updateProfileFields(fields) {
    await this.mutateProfile((cur) => ({ ...cur, ...fields }));
  }

  /**
   * แก้ไขโปรไฟล์แบบปลอดภัย (Transaction) — mutator คืนค่าโปรไฟล์ใหม่ หรือ undefined เพื่อยกเลิก
   * ใช้กับ: ซื้อของ, ตีบวก, สวมใส่, รับเหรียญรางวัล
   */
  async mutateProfile(mutator) {
    const key = this.profileKey;
    if (!isFirebaseReady) {
      const cur = normalizeProfile(readLocalJSON(this._profileStorageKey(key), null), key);
      const next = mutator(structuredClone(cur));
      if (!next) return { committed: false, profile: cur };
      writeLocalJSON(this._profileStorageKey(key), next);
      this._localProfileCb?.(next);
      return { committed: true, profile: next };
    }
    const res = await dbApi.runTransaction(dbApi.ref(db, `profiles/${key}`), (cur) => {
      const next = mutator(normalizeProfile(cur, key));
      return next === undefined || next === null ? undefined : next;
    });
    const norm = normalizeProfile(res.snapshot.val(), key);
    if (res.committed) writeLocalJSON(this._profileStorageKey(key), norm);
    return { committed: res.committed, profile: norm };
  }

  /**
   * ระบบชิงของเดิมพัน (Winner-Takes-All):
   * ดึง Artifact ที่ผู้แพ้สวมอยู่ (พร้อมระดับตีบวก) ออกจากคลังผู้แพ้ แล้วโอนเข้าคลังเรา
   * ทั้งสองขั้นตอนใช้ runTransaction กันการโอนซ้ำ/ชิงซ้อน
   */
  async claimStakes(loserKey) {
    if (!isFirebaseReady || !loserKey || loserKey === this.profileKey) return [];

    let taken = [];
    const res = await dbApi.runTransaction(dbApi.ref(db, `profiles/${loserKey}`), (cur) => {
      taken = [];
      if (!cur) return cur; // ยังไม่มีข้อมูลในแคช — ให้ Firebase ส่งค่าจริงมาแล้วรันใหม่
      const p = normalizeProfile(cur, loserKey);
      for (const slot of ARTIFACT_SLOT_KEYS) {
        const uid = p.equipped[slot];
        if (uid && p.inventory[uid]) {
          taken.push({ ...p.inventory[uid], slot });
          delete p.inventory[uid];
        }
        p.equipped[slot] = '';
      }
      if (taken.length === 0) return undefined; // ไม่มีของให้ชิง -> ยกเลิก
      return p;
    });

    if (!res.committed || taken.length === 0) return [];

    const won = taken.map((it) => ({ ...it }));
    await this.mutateProfile((p) => {
      for (const it of won) {
        const uid = 'a_' + randId(10);
        p.inventory[uid] = { uid, base: it.base, level: it.level || 0, wonFrom: loserKey, at: Date.now() };
      }
      return p;
    });
    return won;
  }

  // ==========================================================================
  // 4. ONLINE ROOMS (/rooms/<code>)
  // ==========================================================================
  async createRoom(mode, publicProfile, handlers) {
    this._requireOnline();
    const code = generateRoomCode();
    const maxPlayers = mode === '2v2' ? 4 : 2;

    await dbApi.set(dbApi.ref(db, `rooms/${code}`), {
      meta: {
        code,
        mode,
        maxPlayers,
        hostId: this.tabId,
        status: 'waiting',
        createdAt: Date.now(),
        seed: Math.floor(Math.random() * 900000) + 100000,
      },
      players: {
        [this.tabId]: { ...publicProfile, id: this.tabId, team: 'alpha', slot: 0, joinedAt: Date.now() },
      },
    });
    dbApi.onDisconnect(dbApi.ref(db, `rooms/${code}/players/${this.tabId}`)).remove();

    this.roomCode = code;
    this.isHost = true;
    this._listenRoom(code, handlers);
    return code;
  }

  async joinRoom(rawCode, publicProfile, handlers) {
    this._requireOnline();
    const code = (rawCode || '').trim().toUpperCase();
    if (code.length < 4) throw new Error('กรุณากรอกรหัสห้องให้ถูกต้อง');

    const snap = await dbApi.get(dbApi.ref(db, `rooms/${code}`));
    if (!snap.exists()) throw new Error(`ไม่พบห้องรหัส "${code}"`);
    const room = snap.val();
    if (room.meta?.status !== 'waiting') throw new Error('ห้องนี้เริ่มเกมไปแล้ว');

    const players = Object.values(room.players || {});
    const maxPlayers = room.meta?.maxPlayers || 2;
    if (!players.some((p) => p.id === this.tabId) && players.length >= maxPlayers) throw new Error('ห้องนี้เต็มแล้ว');

    // จัดทีม Alpha / Beta ให้สมดุลอัตโนมัติ
    const alpha = players.filter((p) => p.team === 'alpha').length;
    const beta = players.filter((p) => p.team === 'beta').length;
    const team = beta < alpha ? 'beta' : alpha < beta ? 'alpha' : 'beta';
    const slot = players.reduce((m, p) => Math.max(m, (p.slot ?? 0) + 1), 0);

    await dbApi.set(dbApi.ref(db, `rooms/${code}/players/${this.tabId}`), {
      ...publicProfile,
      id: this.tabId,
      team,
      slot,
      joinedAt: Date.now(),
    });
    dbApi.onDisconnect(dbApi.ref(db, `rooms/${code}/players/${this.tabId}`)).remove();

    this.roomCode = code;
    this.isHost = room.meta?.hostId === this.tabId;
    this._listenRoom(code, handlers);
    return code;
  }

  _listenRoom(code, h) {
    this.unsubscribeRoom();
    const base = `rooms/${code}`;
    const watch = (path, cb) => {
      const unsub = dbApi.onValue(dbApi.ref(db, `${base}/${path}`), (snap) => cb(snap.val()));
      this.roomUnsubs.push(unsub);
    };
    watch('meta', (v) => h.onMeta?.(v));
    watch('players', (v) => h.onPlayers?.(v || {}));
    watch('state', (v) => h.onState?.(v));
    watch('crates', (v) => h.onCrates?.(v || {}));
    watch('poses', (v) => h.onPoses?.(v || {}));
    this.roomUnsubs.push(
      dbApi.onChildAdded(dbApi.ref(db, `${base}/events`), (snap) => h.onEvent?.(snap.val(), snap.key))
    );
    this.roomUnsubs.push(
      dbApi.onChildAdded(dbApi.ref(db, `${base}/craters`), (snap) => h.onCraters?.(snap.key, snap.val()))
    );
  }

  unsubscribeRoom() {
    for (const u of this.roomUnsubs) {
      try {
        u();
      } catch {
        // ignore
      }
    }
    this.roomUnsubs = [];
  }

  async leaveRoom({ finished = false } = {}) {
    const code = this.roomCode;
    this.unsubscribeRoom();
    this.roomCode = null;
    if (!code || !isFirebaseReady) return;
    try {
      const metaSnap = await dbApi.get(dbApi.ref(db, `rooms/${code}/meta`));
      const meta = metaSnap.val();
      if (this.isHost && (meta?.status === 'waiting' || finished)) {
        await dbApi.remove(dbApi.ref(db, `rooms/${code}`));
      } else {
        await dbApi.remove(dbApi.ref(db, `rooms/${code}/players/${this.tabId}`));
      }
    } catch {
      // ignore
    }
    this.isHost = false;
  }

  async switchTeam(team, maxPerTeam) {
    if (!this.roomCode) return false;
    const playersRef = dbApi.ref(db, `rooms/${this.roomCode}/players`);
    const res = await dbApi.runTransaction(playersRef, (cur) => {
      if (!cur || !cur[this.tabId]) return cur;
      const count = Object.values(cur).filter((p) => p.team === team && p.id !== this.tabId).length;
      if (count >= maxPerTeam) return undefined;
      cur[this.tabId].team = team;
      return cur;
    });
    return res.committed;
  }

  async startMatch({ seed, state }) {
    if (!this.roomCode) return;
    await dbApi.update(dbApi.ref(db, `rooms/${this.roomCode}`), {
      'meta/status': 'playing',
      'meta/seed': seed,
      'meta/startedAt': Date.now(),
      state,
      events: null,
      craters: null,
      crates: null,
      poses: null,
    });
  }

  pushEvent(ev) {
    if (!this.roomCode) return null;
    return dbApi.push(dbApi.ref(db, `rooms/${this.roomCode}/events`), { ...ev, ts: Date.now() });
  }

  syncPose(id, pose) {
    if (!this.roomCode) return;
    dbApi.set(dbApi.ref(db, `rooms/${this.roomCode}/poses/${id}`), {
      x: Math.round(pose.x),
      y: Math.round(pose.y),
      angle: Math.round(pose.angle),
      facing: pose.facing >= 0 ? 1 : -1,
      t: Date.now(),
    });
  }

  /** ประกาศว่ากำลังยิง (ขยายเวลา turnEndsAt เพื่อรอผลการยิง) — ทำผ่าน Transaction */
  async markFiring(turnNumber, endsAt) {
    if (!this.roomCode) return;
    await dbApi.runTransaction(dbApi.ref(db, `rooms/${this.roomCode}/state`), (cur) => {
      if (!cur || cur.turnNumber !== turnNumber) return undefined;
      return { ...cur, phase: 'firing', turnEndsAt: endsAt };
    });
  }

  /**
   * เปลี่ยนเทิร์นแบบ Atomic ด้วย runTransaction
   * จะสำเร็จเฉพาะเมื่อ turnNumber บนเซิร์ฟเวอร์ยังเท่ากับที่คาดไว้ (กันข้ามเทิร์นซ้ำ/ยิงซ้ำจากหลายเครื่อง)
   */
  async commitTurn(expectedTurnNumber, mutator) {
    if (!this.roomCode) return { committed: false, state: null };
    const res = await dbApi.runTransaction(dbApi.ref(db, `rooms/${this.roomCode}/state`), (cur) => {
      if (!cur || cur.turnNumber !== expectedTurnNumber) return undefined;
      const next = mutator(cur);
      return next || undefined;
    });
    return { committed: res.committed, state: res.snapshot.val() };
  }

  async writeCraters(key, list) {
    if (!this.roomCode || !list || list.length === 0) return;
    await dbApi.set(dbApi.ref(db, `rooms/${this.roomCode}/craters/${key}`), list);
  }

  async spawnCrate(crate) {
    if (!this.roomCode) return;
    await dbApi.set(dbApi.ref(db, `rooms/${this.roomCode}/crates/${crate.id}`), crate);
  }

  /** เก็บกล่องดรอปแบบ Transaction: ใครเขียน collectedBy ได้ก่อนคนนั้นได้ของ */
  async claimCrate(crateId, byId) {
    if (!this.roomCode) return false;
    const res = await dbApi.runTransaction(dbApi.ref(db, `rooms/${this.roomCode}/crates/${crateId}`), (cur) => {
      if (!cur || cur.collectedBy) return undefined;
      return { ...cur, collectedBy: byId };
    });
    return res.committed;
  }

  async setRoomFinished() {
    if (!this.roomCode) return;
    await dbApi.update(dbApi.ref(db, `rooms/${this.roomCode}/meta`), { status: 'finished' });
  }
}

export { DEFAULT_GAME_SETTINGS };
