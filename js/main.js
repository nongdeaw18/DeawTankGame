/**
 * ============================================================================
 * js/main.js — ครูเดียวรถถังเดือด (Artillery Arena Online)
 * - Game Loop (Fixed Timestep Physics + Smooth Canvas Render)
 * - ป้องกัน Pinch-to-Zoom 2 นิ้ว & ล็อกแนวนอน
 * - ปุ่ม FIRE ชาร์จ Conic-Gradient % + Overcharge Auto-Cancel
 * - จอยสติ๊กเดียว (เดิน+เล็ง) + คีย์บอร์ด
 * - ท่าไม้ตายประจำยาน (Active Ultimate + Cut-in), Sudden Death, ร้านค้า/ตีบวก Artifact
 * - ซิงก์ออนไลน์แบบเบาน้ำหนัก (ส่งเฉพาะค่าสถานะ ไม่ส่งไฟล์รูปซ้ำ)
 * - เสียงสังเคราะห์ Web Audio API ในตัว
 * ============================================================================
 */

import { DEFAULT_GAME_SETTINGS, saveLocalFirebaseConfig, getStoredFirebaseConfig } from './firebase-config.js?v=step10';
import {
  AvatarUploadManager,
  createDefaultAvatar,
  estimateBase64KB,
  fileToMediaDataUrl,
  fileToAudioDataUrl,
} from './avatar-camera.js?v=step10';
import {
  WORLD_WIDTH,
  WORLD_HEIGHT,
  WATER_LEVEL,
  PHYS_DT,
  WEAPONS,
  CRATE_TYPES,
  CRATE_EFFECT_TYPES,
  STANDARD_CRATE_EFFECTS,
  FANTASY_STAGES,
  SEASONS,
  GUNBOUND_SPECIALS,
  DEFAULT_CUSTOM_EFFECT,
  DEFAULT_CUSTOM_STAGE,
  createRandomCustomStage,
  LEVEL_CLASSES,
  getLevelFromXp,
  getLevelClass,
  DEFAULT_HATS_20,
  VEHICLE_SKILLS,
  ULTIMATES,
  DEFAULT_VEHICLES,
  DEFAULT_CUSTOM_VEHICLE,
  DEFAULT_CUSTOM_BULLET,
  BULLET_SHAPES,
  SEAT_TYPES,
  VEHICLE_SHAPES,
  ARTIFACT_CATALOG,
  ARTIFACT_SLOTS,
  STAT_LABELS,
  UPGRADE_RULES,
  DestructibleTerrain,
  pickCrateType,
  pickStageBySeed,
  computeLaunchVector,
  traceLaserBeam,
  settleEntityOnGround,
  computeBotShot,
  computeArtifactBonuses,
  artifactStatValue,
  describeArtifact,
  isSuddenDeath,
  getWaterLevel,
} from './physics-weapons.js?v=step10';
import { GameRenderer } from './renderer.js?v=step10';
import { MultiplayerService, getEquippedArtifacts } from './multiplayer.js?v=step10';

const ADMIN_PIN = '12345';

/**
 * ============================================================================
 * SoundEngine — สังเคราะห์เสียงเอฟเฟกต์ทั้งหมดด้วย Web Audio API
 * ============================================================================
 */
class SoundEngine {
  constructor() {
    this.enabled = true;
    this.ctx = null;
    this.bgmAudio = null;
    this.activeLoops = new Set();
  }

  _ensureCtx() {
    if (!this.enabled) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  toggle() {
    this.enabled = !this.enabled;
    if (!this.enabled) this.stopBgm();
    return this.enabled;
  }

  /**
   * เล่นไฟล์เสียงที่อัปโหลดไว้ (รองรับทั้งโหมดวนลูป loop และพูด/เล่นซ้ำตามจำนวนครั้ง count)
   */
  playCustomAudio(cfg, { isBgm = false } = {}) {
    if (!this.enabled || !cfg || !cfg.src) return null;
    if (isBgm) this.stopBgm();

    const mode = cfg.mode || (isBgm ? 'loop' : 'count');
    const maxCount = Math.max(1, Math.min(10, Number(cfg.count) || 1));
    const vol = Math.max(0, Math.min(1, cfg.volume !== undefined ? Number(cfg.volume) : isBgm ? 0.35 : 0.78));
    let played = 0;

    try {
      const audio = new Audio(cfg.src);
      audio.crossOrigin = 'anonymous';
      audio.volume = vol;
      audio.onerror = () => {
        // กันไฟล์เสียงโหลดไม่เสร็จหรือล้มเหลวไม่ให้เกิด error บนเบราว์เซอร์
      };

      if (mode === 'loop') {
        audio.loop = true;
        if (isBgm) this.bgmAudio = audio;
        else this.activeLoops.add(audio);
        audio.play().catch(() => {});
        return audio;
      }

      audio.onended = () => {
        played += 1;
        if (played < maxCount && this.enabled) {
          audio.currentTime = 0;
          audio.play().catch(() => {});
        }
      };
      if (isBgm) this.bgmAudio = audio;
      audio.play().catch(() => {});
      return audio;
    } catch {
      return null;
    }
  }

  stopBgm() {
    if (this.bgmAudio) {
      try {
        this.bgmAudio.pause();
        this.bgmAudio.currentTime = 0;
      } catch {
        // ignore
      }
      this.bgmAudio = null;
    }
    for (const a of this.activeLoops) {
      try {
        a.pause();
      } catch {
        // ignore
      }
    }
    this.activeLoops.clear();
  }

  playClick() {
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(620, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(320, ctx.currentTime + 0.06);
    gain.gain.setValueAtTime(0.12, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.06);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.07);
  }

  playFire() {
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.22);
    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.25);
  }

  playLaser(isMega = false) {
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = isMega ? 'sawtooth' : 'sine';
    osc.frequency.setValueAtTime(isMega ? 1100 : 1450, now);
    osc.frequency.exponentialRampToValueAtTime(isMega ? 140 : 280, now + (isMega ? 0.45 : 0.28));
    gain.gain.setValueAtTime(isMega ? 0.28 : 0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (isMega ? 0.48 : 0.3));
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + (isMega ? 0.5 : 0.32));
  }

  playExplosion(big = false) {
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const duration = big ? 0.55 : 0.35;
    const bufferSize = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / bufferSize, 1.5);
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(big ? 750 : 950, now);
    filter.frequency.exponentialRampToValueAtTime(90, now + duration);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(big ? 0.38 : 0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    noise.connect(filter).connect(gain).connect(ctx.destination);
    noise.start(now);
  }

  playParachuteDrop() {
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    [523, 659, 784].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.08);
      gain.gain.setValueAtTime(0.11, now + idx * 0.08);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.08 + 0.16);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now + idx * 0.08);
      osc.stop(now + idx * 0.08 + 0.18);
    });
  }

  playPickup(positive = true) {
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = positive ? [587, 880, 1174] : [360, 260, 160];
    notes.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = positive ? 'triangle' : 'sawtooth';
      osc.frequency.setValueAtTime(f, now + idx * 0.07);
      gain.gain.setValueAtTime(0.14, now + idx * 0.07);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.07 + 0.14);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now + idx * 0.07);
      osc.stop(now + idx * 0.07 + 0.15);
    });
  }

  playFanfare(won = true) {
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const seq = won ? [523, 659, 784, 1046] : [392, 349, 311, 261];
    seq.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, now + idx * 0.12);
      gain.gain.setValueAtTime(0.18, now + idx * 0.12);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.12 + 0.25);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now + idx * 0.12);
      osc.stop(now + idx * 0.12 + 0.28);
    });
  }
}

/**
 * ============================================================================
 * ArtilleryArenaApp — ศูนย์ควบคุมหลัก
 * ============================================================================
 */
class ArtilleryArenaApp {
  constructor() {
    this.sound = new SoundEngine();
    this.mp = new MultiplayerService();
    this.settings = { ...DEFAULT_GAME_SETTINGS };
    this.leaderboardData = [];
    this.lbFilter = 'all';
    this.adminUnlocked = false;
    this.editingVehicleTargetId = null;

    // โปรไฟล์เหรียญและ Artifact
    this.accountProfile = null;
    this.profile = {
      name: this._generateRandomPlayerName(),
      vehicleId: localStorage.getItem('artillery_player_vehicle') || 'tank',
      effectId: localStorage.getItem('artillery_player_effect') || '',
      avatar: '',
    };
    this.mp.switchProfileByName(this.profile.name);
    this.selectedStageId = 'random';
    this.selectedSeasonId = 'random';
    this.selectedMode = '1v1';
    this.matchType = 'bot'; // 'bot' | 'local' | 'online'

    // สถานะห้องออนไลน์ (แคชรูป Avatar จากตอนเข้าห้องเพียงครั้งเดียว ไม่ส่งซ้ำตอนเล่น)
    this.roomMeta = null;
    this.roomPlayers = {};
    this.roomState = null;
    this.avatarByPlayerId = new Map();
    this.seenEvents = new Set();
    this.seenCraterKeys = new Set();
    this.turnCraters = [];
    this.turnCommitSent = false;

    // ตัวจัดการอัปโหลดและครอปใบหน้า (ตัดกล้องออกแล้ว)
    this.avatarMgr = new AvatarUploadManager({
      onAvatarReady: (b64, sizeKB) => {
        this.profile.avatar = b64;
        this._updateAvatarUI(b64, `${sizeKB} KB`);
        this._renderVehicleSelector();
        this.mp.updateProfileFields({ name: this.profile.name, avatar: b64 }).catch(() => {});
      },
      onNotify: (msg, type) => this.showToast(msg, type),
    });
    this.profile.avatar = this.avatarMgr.getAvatar();

    this.canvas = document.getElementById('game-canvas');
    this.renderer = new GameRenderer(this.canvas);
    this.game = this._createEmptyGameState();
    this.physAccum = 0;

    this.input = {
      moveLeft: false,
      moveRight: false,
      angleUp: false,
      angleDown: false,
      charging: false,
      overchargeLocked: false,
      overchargeMs: 0,
      ultArmed: false,
      joyActive: false,
      joyPointerId: null,
      joyX: 0,
      joyY: 0,
      joyAimOnly: false,
    };
    this.lastPoseSyncMs = 0;

    this.alphaPortraitCanvas = document.getElementById('hud-alpha-portrait-canvas');
    this.betaPortraitCanvas = document.getElementById('hud-beta-portrait-canvas');

    this._installPinchZoomGuard();
    this._installLandscapeFullscreen();
    this._bindLobbyUI();
    this._bindGameControls();
    this._bindShopUI();
    this._bindAdminUI();
    this._bindLeaderboardUI();
    this._initSubscriptions();

    this.lastFrameTime = performance.now();
    requestAnimationFrame((t) => this._loop(t));
  }

  /**
   * ป้องกันการซูมหน้าจอด้วย 2 นิ้ว (Pinch-to-Zoom) ทั้ง iOS Safari และ Android Chrome
   */
  _installPinchZoomGuard() {
    document.addEventListener(
      'touchstart',
      (e) => {
        if (e.touches && e.touches.length > 1) e.preventDefault();
      },
      { passive: false }
    );
    document.addEventListener(
      'touchmove',
      (e) => {
        if (e.touches && e.touches.length > 1) e.preventDefault();
      },
      { passive: false }
    );
    document.addEventListener('gesturestart', (e) => e.preventDefault());
    document.addEventListener('gesturechange', (e) => e.preventDefault());
    document.addEventListener(
      'wheel',
      (e) => {
        if (e.ctrlKey) e.preventDefault();
      },
      { passive: false }
    );
  }

  /**
   * เมื่อเอียงจอเป็นแนวนอนบนมือถือ ให้บังคับเข้าโหมดเต็มจอ (Fullscreen) อัตโนมัติ
   * พร้อมปุ่มกดเต็มจอสำรองเผื่อเบราว์เซอร์บางเครื่องบล็อกการเปิดอัตโนมัติ
   */
  _installLandscapeFullscreen() {
    const isMobile = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    const isLandscape = () => window.innerWidth > window.innerHeight;
    const lobbyFsBtn = document.getElementById('btn-lobby-fullscreen');
    const gameFsBtn = document.getElementById('btn-game-fullscreen');

    const isFs = () => !!(document.fullscreenElement || document.webkitFullscreenElement);

    const syncFsButtons = () => {
      const active = isFs();
      if (lobbyFsBtn) lobbyFsBtn.textContent = active ? '🗗 ออกเต็มจอ' : '⛶ เต็มจอ';
      if (gameFsBtn) {
        gameFsBtn.textContent = active ? '🗗' : '⛶';
        gameFsBtn.classList.toggle('needs-fs', !active);
      }
      setTimeout(() => this.renderer.resize(), 80);
    };

    const enterFullscreen = (manual = false) => {
      const el = document.documentElement;
      const req = el.requestFullscreen || el.webkitRequestFullscreen;
      if (!req) {
        if (manual) this.showToast('เบราว์เซอร์นี้ไม่รองรับโหมดเต็มจอ แนะนำเปิดผ่าน Chrome/Safari', 'warn');
        return;
      }
      Promise.resolve(req.call(el))
        .then(() => {
          if (screen.orientation && screen.orientation.lock) {
            screen.orientation.lock('landscape').catch(() => {});
          }
          syncFsButtons();
        })
        .catch(() => {
          if (manual) this.showToast('ไม่สามารถเปิดเต็มจอได้ ลองเปิดลิงก์ใน Chrome', 'warn');
        });
    };

    const toggleFullscreen = () => {
      this.sound.playClick();
      if (isFs()) {
        const exit = document.exitFullscreen || document.webkitExitFullscreen;
        if (exit) Promise.resolve(exit.call(document)).then(syncFsButtons).catch(() => {});
      } else {
        enterFullscreen(true);
      }
    };

    if (lobbyFsBtn) lobbyFsBtn.addEventListener('click', toggleFullscreen);
    if (gameFsBtn) gameFsBtn.addEventListener('click', toggleFullscreen);

    const tryAutoFs = () => {
      if (isMobile && isLandscape() && !isFs()) enterFullscreen(false);
    };

    document.addEventListener('fullscreenchange', syncFsButtons);
    document.addEventListener('webkitfullscreenchange', syncFsButtons);
    window.addEventListener('orientationchange', () => setTimeout(tryAutoFs, 120));
    if (screen.orientation && screen.orientation.addEventListener) {
      screen.orientation.addEventListener('change', () => setTimeout(tryAutoFs, 120));
    }
    document.addEventListener('pointerdown', tryAutoFs, { passive: true });
    syncFsButtons();
  }

  _createEmptyGameState() {
    return {
      running: false,
      mode: '1v1',
      stage: FANTASY_STAGES[0],
      terrain: null,
      terrainSeed: 12345,
      players: [],
      activeTurnIndex: 0,
      turnNumber: 1,
      turnTimer: 25,
      wind: 0,
      phase: 'aiming', // 'aiming' | 'firing' | 'gameover'
      selectedWeapon: 'cannon',
      chargePower: 0,
      lastPower: 0,
      ultArmed: false,
      suddenDeath: false,
      waterLevel: WATER_LEVEL,
      crateMeta: { ...CRATE_TYPES },
      projectiles: [],
      beams: [],
      crates: [],
      explosions: [],
      particles: [],
      floatingTexts: [],
      screenShake: 0,
      impactFocus: null,
      cutIn: null,
      pendingSecondShot: null,
      botThinkTimer: 0,
    };
  }

  showToast(message, type = 'info') {
    const container = document.getElementById('toast-container');
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = message;
    container.appendChild(el);
    this._playSfx('toastNotify');
    setTimeout(() => el.remove(), 3200);
  }

  _updateAvatarUI(b64, badgeText) {
    const img = document.getElementById('lobby-avatar-img');
    const badge = document.getElementById('avatar-size-badge');
    img.src = b64;
    badge.textContent = badgeText || `${estimateBase64KB(b64)} KB`;
  }

  _getVehicleDef(id) {
    return this.settings.vehicles?.[id] || DEFAULT_VEHICLES[id] || DEFAULT_VEHICLES.tank;
  }

  _getCrateMetaMap() {
    const out = {};
    for (const [k, v] of Object.entries(CRATE_TYPES)) {
      out[k] = {
        ...v,
        image: this.settings.crateImages?.[k] || '',
      };
    }
    for (const [k, v] of Object.entries(this.settings.customCrates || {})) {
      if (v) out[k] = v;
    }
    return out;
  }

  _initSubscriptions() {
    const badge = document.getElementById('connection-badge');
    if (this.mp.onlineEnabled) {
      badge.textContent = 'FIREBASE ONLINE';
      badge.classList.add('connected');
    } else {
      badge.textContent = 'LOCAL / BOT MODE';
    }

    this.mp.subscribeSettings((settings) => {
      this.settings = settings;
      this._populateLobbyPickers();
      this._renderVehicleSelector();
      this._populateAdminForm(settings);
      if (this.game.running) {
        this.game.crateMeta = this._getCrateMetaMap();
        this.game.hatOverrides = settings.hatOverrides || {};
      }
    });

    this.mp.subscribeLeaderboard((list) => {
      this.leaderboardData = list || [];
      this._renderLeaderboardTable();
      this._renderAdminPlayerList();
    });

    this.mp.subscribeProfile((prof) => {
      this.accountProfile = prof;
      if (prof.vehicleId) {
        this.profile.vehicleId = prof.vehicleId;
        localStorage.setItem('artillery_player_vehicle', prof.vehicleId);
      }
      if (prof.avatar) {
        this.profile.avatar = prof.avatar;
        this._updateAvatarUI(prof.avatar, `${estimateBase64KB(prof.avatar)} KB`);
      }
      const lvInfo = getLevelFromXp(prof.xp || 0);
      const cls = getLevelClass(lvInfo.level);
      const lvEl = document.getElementById('lobby-level-badge');
      if (lvEl) {
        lvEl.textContent = `${cls.icon} Lv.${lvInfo.level} (${cls.name.split(':')[0]})`;
        lvEl.style.borderColor = cls.color;
      }
      document.getElementById('lobby-coins').textContent = prof.coins;
      document.getElementById('shop-coins').textContent = prof.coins;
      this._renderEquippedSummary();
      this._renderVehicleSelector();
      if (!document.getElementById('modal-shop').classList.contains('hidden')) {
        this._renderShop();
      }
    });
  }

  _renderEquippedSummary() {
    const wrap = document.getElementById('lobby-equipped-summary');
    const eq = getEquippedArtifacts(this.accountProfile);
    const pills = Object.entries(eq).map(
      ([, it]) => `<span class="buff-pill">${this._esc(describeArtifact(it.base, it.level))}</span>`
    );
    wrap.innerHTML = pills.join('');
  }

  // ==========================================================================
  // LOBBY UI
  // ==========================================================================
  _bindLobbyUI() {
    const nameInput = document.getElementById('input-player-name');
    nameInput.value = this.profile.name;
    let nameSwitchTimer = null;
    const applyNameSwitch = () => {
      this.profile.name = nameInput.value.trim() || 'Commander';
      localStorage.setItem('artillery_player_name', this.profile.name);
      this.mp.switchProfileByName(this.profile.name);
    };
    nameInput.addEventListener('input', () => {
      this.profile.name = nameInput.value.trim() || 'Commander';
      localStorage.setItem('artillery_player_name', this.profile.name);
      clearTimeout(nameSwitchTimer);
      nameSwitchTimer = setTimeout(applyNameSwitch, 450);
    });
    nameInput.addEventListener('change', () => {
      clearTimeout(nameSwitchTimer);
      applyNameSwitch();
    });
    this._updateAvatarUI(this.profile.avatar, `${estimateBase64KB(this.profile.avatar)} KB`);

    document.getElementById('btn-upload-avatar').addEventListener('click', () => {
      this.sound.playClick();
      this.avatarMgr.openUpload();
    });

    // ตั้งค่าด่าน ฤดูกาล และเอฟเฟกต์จัดการใน Admin Dashboard (สุ่มออโต้ในเกม)

    const modeBtns = document.querySelectorAll('.mode-btn');
    modeBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.sound.playClick();
        this.selectedMode = btn.dataset.mode;
        modeBtns.forEach((b) => b.classList.toggle('selected', b === btn));
      });
    });

    const syncSoundIcons = () => {
      const icon = this.sound.enabled ? '🔊' : '🔇';
      document.getElementById('btn-sound-toggle').textContent = icon;
      document.getElementById('btn-game-sound').textContent = icon;
    };
    document.getElementById('btn-sound-toggle').addEventListener('click', () => {
      this.sound.toggle();
      syncSoundIcons();
    });
    document.getElementById('btn-game-sound').addEventListener('click', () => {
      this.sound.toggle();
      syncSoundIcons();
    });

    const toggleVfx = () => {
      this.sound.playClick();
      this.renderer.highVfx = !this.renderer.highVfx;
      document.getElementById('btn-vfx-toggle').textContent = `✨ VFX: ${this.renderer.highVfx ? 'ON' : 'OFF'}`;
      document.getElementById('btn-game-vfx').style.opacity = this.renderer.highVfx ? '1' : '0.45';
    };
    document.getElementById('btn-vfx-toggle').addEventListener('click', toggleVfx);
    document.getElementById('btn-game-vfx').addEventListener('click', toggleVfx);

    // เปิด/ปิด Modal เล่นออนไลน์ (เลือก 1v1 / 2v2, สร้างห้อง, เข้าร่วม)
    const onlineModal = document.getElementById('modal-online');
    document.getElementById('btn-open-online').addEventListener('click', () => {
      this.sound.playClick();
      onlineModal.classList.remove('hidden');
    });
    document.getElementById('btn-close-online').addEventListener('click', () => {
      onlineModal.classList.add('hidden');
    });

    document.getElementById('btn-play-bot').addEventListener('click', () => {
      this.sound.playClick();
      this.startOfflineMatch('bot');
    });
    document.getElementById('btn-play-local-pvp').addEventListener('click', () => {
      this.sound.playClick();
      onlineModal.classList.add('hidden');
      this.startOfflineMatch('local');
    });

    const fbBox = document.getElementById('firebase-setup-box');
    const fbTextarea = document.getElementById('input-firebase-config');
    const storedFb = getStoredFirebaseConfig();
    if (storedFb && fbTextarea) fbTextarea.value = JSON.stringify(storedFb, null, 2);

    document.getElementById('btn-toggle-fb-setup')?.addEventListener('click', () => {
      this.sound.playClick();
      fbBox?.classList.toggle('hidden');
    });
    document.getElementById('btn-close-fb-setup')?.addEventListener('click', () => {
      fbBox?.classList.add('hidden');
    });
    document.getElementById('btn-save-firebase-config')?.addEventListener('click', () => {
      const raw = (fbTextarea?.value || '').trim();
      try {
        // รองรับทั้ง JSON และ JS object literal จาก Firebase Console
        const cleaned = raw
          .replace(/^(const|let|var)\s+\w+\s*=\s*/, '')
          .replace(/;\s*$/, '')
          .replace(/([{,]\s*)([a-zA-Z0-9_]+)\s*:/g, '$1"$2":')
          .replace(/'/g, '"');
        const parsed = JSON.parse(cleaned);
        saveLocalFirebaseConfig(parsed);
        this.showToast('✅ บันทึก Firebase Config แล้ว! กำลังเชื่อมต่อ...', 'success');
        setTimeout(() => window.location.reload(), 650);
      } catch (err) {
        this.showToast(`Config ไม่ถูกต้อง: ${err.message}`, 'error');
      }
    });

    // สร้างห้องออนไลน์ (ส่งรูป Avatar ครั้งเดียวตอนเข้าห้อง)
    document.getElementById('btn-create-room').addEventListener('click', async () => {
      this.sound.playClick();
      if (!this.mp.onlineEnabled) {
        fbBox?.classList.remove('hidden');
        this.showToast('กรุณาวางค่า Firebase Config ด้านล่าง หรือเลือกเล่นโหมดเครื่องเดียว', 'warn');
        return;
      }
      try {
        const pub = this._buildPublicProfile();
        const code = await this.mp.createRoom(this.selectedMode, pub, this._roomHandlers());
        this._playSfx('roomEvent');
        this.showToast(`สร้างห้องสำเร็จ! รหัสห้อง: ${code}`, 'success');
      } catch (err) {
        this.showToast(err.message, 'warn');
      }
    });

    document.getElementById('btn-join-room').addEventListener('click', async () => {
      this.sound.playClick();
      if (!this.mp.onlineEnabled) {
        fbBox?.classList.remove('hidden');
        this.showToast('กรุณาวางค่า Firebase Config ด้านล่าง หรือเลือกเล่นโหมดเครื่องเดียว', 'warn');
        return;
      }
      const rawCode = document.getElementById('input-room-code').value;
      try {
        const pub = this._buildPublicProfile();
        const code = await this.mp.joinRoom(rawCode, pub, this._roomHandlers());
        this._playSfx('roomEvent');
        this.showToast(`เข้าร่วมห้อง ${code} แล้ว!`, 'success');
      } catch (err) {
        this.showToast(err.message, 'error');
      }
    });

    document.getElementById('btn-copy-code').addEventListener('click', async () => {
      const code = document.getElementById('display-room-code').textContent;
      try {
        await navigator.clipboard.writeText(code);
        this.showToast(`คัดลอกรหัส ${code} แล้ว`, 'success');
      } catch {
        this.showToast(`รหัสห้องคือ ${code}`, 'info');
      }
    });

    document.getElementById('btn-leave-room').addEventListener('click', async () => {
      this.sound.playClick();
      await this.mp.leaveRoom();
      this._resetWaitingRoomUI();
    });

    document.getElementById('btn-switch-left').addEventListener('click', async () => {
      const maxPer = this.roomMeta?.mode === '2v2' ? 2 : 1;
      if (!(await this.mp.switchTeam('alpha', maxPer))) {
        this.showToast('ฝั่งซ้ายเต็มแล้ว', 'warn');
      }
    });
    document.getElementById('btn-switch-right').addEventListener('click', async () => {
      const maxPer = this.roomMeta?.mode === '2v2' ? 2 : 1;
      if (!(await this.mp.switchTeam('beta', maxPer))) {
        this.showToast('ฝั่งขวาเต็มแล้ว', 'warn');
      }
    });

    document.getElementById('btn-start-online-match').addEventListener('click', () => {
      this.sound.playClick();
      this._hostStartOnlineMatch();
    });

    window.addEventListener('resize', () => this.renderer.resize());
  }

  _playSfx(sfxKey) {
    const cfg = this.settings.sfx?.[sfxKey];
    if (cfg && cfg.src) this.sound.playCustomAudio(cfg);
  }

  _emitOnlineSfx(sfxKey, x = 0, y = 0) {
    this._playSfx(sfxKey);
    if (this.matchType === 'online' && this.game.running) {
      // ซิงก์เสียงแบบเบาน้ำหนัก: ส่งเฉพาะ Sound ID กับพิกัดเท่านั้น
      this.mp.pushEvent({ type: 'sfx', soundId: sfxKey, x: Math.round(x), y: Math.round(y) });
    }
  }

  _getAllStages() {
    const map = {};
    for (const st of FANTASY_STAGES) {
      map[st.id] = { ...st, ...(this.settings.customStages?.[st.id] || {}), builtin: true };
    }
    for (const [id, st] of Object.entries(this.settings.customStages || {})) {
      if (!map[id] && st) map[id] = { ...DEFAULT_CUSTOM_STAGE, ...st, id, builtin: false };
    }
    return map;
  }

  _pickArenaStageAndSeason(seed) {
    const stages = Object.values(this._getAllStages());
    const chosenStageId = this.settings.selectedStage || 'random';
    let stage = stages[Math.abs(seed | 0) % stages.length] || FANTASY_STAGES[0];
    if (chosenStageId !== 'random') {
      const found = stages.find((s) => s.id === chosenStageId);
      if (found) stage = found;
    }

    const seasonKeys = Object.keys(SEASONS);
    const chosenSeasonId = this.settings.selectedSeason || 'random';
    const seasonId =
      chosenSeasonId !== 'random'
        ? chosenSeasonId
        : seasonKeys[Math.abs((seed * 7) | 0) % seasonKeys.length];
    const season = SEASONS[seasonId] || SEASONS.normal;
    return { stage, season };
  }

  _populateLobbyPickers() {
    const stSel = document.getElementById('set-admin-stage');
    const seSel = document.getElementById('set-admin-season');
    const efSel = document.getElementById('set-admin-default-effect');

    if (stSel) {
      stSel.innerHTML =
        '<option value="random">🗺️ สุ่มออโต้ทุกด่าน</option>' +
        Object.values(this._getAllStages())
          .map((s) => `<option value="${s.id}">${s.icon || '🗺️'} ${this._esc(s.name)}</option>`)
          .join('');
      stSel.value = this.settings.selectedStage || 'random';
    }
    if (seSel) {
      seSel.innerHTML =
        '<option value="random">🌤️ สุ่มออโต้ (9 แบบ)</option>' +
        Object.values(SEASONS)
          .map((s) => `<option value="${s.id}">${s.icon} ${this._esc(s.name)}</option>`)
          .join('');
      seSel.value = this.settings.selectedSeason || 'random';
    }
    if (efSel) {
      efSel.innerHTML =
        '<option value="">✨ ไม่มีเอฟเฟกต์</option>' +
        Object.values(this.settings.customEffects || {})
          .map((e) => `<option value="${e.id}">${e.icon || '✨'} ${this._esc(e.name)}</option>`)
          .join('');
      efSel.value = this.settings.defaultEffectId || '';
    }
  }

  _buildPublicProfile() {
    return {
      profileKey: this.mp.profileKey,
      name: this.profile.name,
      vehicleId: this.profile.vehicleId,
      effectId: this.settings.defaultEffectId || this.profile.effectId || '',
      avatar: this.profile.avatar,
      art: getEquippedArtifacts(this.accountProfile),
    };
  }

  _renderVehicleSelector() {
    const grid = document.getElementById('vehicle-selector');
    if (!grid) return;
    const vehicles = Object.values(this.settings.vehicles || DEFAULT_VEHICLES).filter((v) => !v.hidden);
    const myLevel = getLevelFromXp(this.accountProfile?.xp || 0).level;
    if (!vehicles.some((v) => v.id === this.profile.vehicleId) && vehicles[0]) {
      this.profile.vehicleId = vehicles[0].id;
    }

    const eq = getEquippedArtifacts(this.accountProfile);
    grid.innerHTML = '';
    for (const v of vehicles) {
      const sk = VEHICLE_SKILLS[v.skill] || VEHICLE_SKILLS.armor;
      const reqLv = Number(v.unlockLevel) || 1;
      const locked = myLevel < reqLv;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `vehicle-card ${v.id === this.profile.vehicleId ? 'selected' : ''} ${locked ? 'locked' : ''}`;
      btn.title = `${v.name} • ${v.tag || sk.name} • ${sk.desc}${locked ? ` (ปลดล็อกที่ Lv.${reqLv})` : ''}`;
      btn.innerHTML = `
        <canvas class="vehicle-preview-canvas" width="90" height="72"></canvas>
        <span class="vehicle-name">${this._esc(v.name)}</span>
        <span class="vehicle-tag">${locked ? `🔒 Lv.${reqLv}` : `${sk.icon} ${sk.name.split(' ')[0]}`}</span>
      `;
      btn.addEventListener('click', () => {
        if (locked) {
          this.showToast(`🔒 ปลดล็อก "${v.name}" เมื่อถึงเลเวล ${reqLv}!`, 'warn');
          return;
        }
        this.sound.playClick();
        this.profile.vehicleId = v.id;
        localStorage.setItem('artillery_player_vehicle', v.id);
        this.mp.updateProfileFields({ name: this.profile.name, vehicleId: v.id }).catch(() => {});
        this._renderVehicleSelector();
      });
      grid.appendChild(btn);
      this.renderer.drawVehiclePreview(btn.querySelector('canvas'), v, this.profile.avatar, {
        artifacts: eq,
        angle: 28,
      });
    }
  }

  // ==========================================================================
  // ONLINE ROOM HANDLERS (Lightweight Sync: ไม่ส่งรูปซ้ำหลังเข้าห้อง)
  // ==========================================================================
  _resetWaitingRoomUI() {
    document.getElementById('waiting-room-box').classList.add('hidden');
    this.roomMeta = null;
    this.roomPlayers = {};
    this.roomState = null;
  }

  _roomHandlers() {
    return {
      onMeta: (meta) => {
        this.roomMeta = meta;
        if (!meta) {
          this._resetWaitingRoomUI();
          if (this.game.running && this.matchType === 'online') {
            this.showToast('ห้องถูกปิดแล้ว', 'warn');
            this.exitToLobby();
          }
          return;
        }
        if (meta.status === 'waiting') {
          this._renderWaitingRoom();
        }
      },
      onPlayers: (players) => {
        this.roomPlayers = players || {};
        // แคช Avatar ไว้ในเครื่องครั้งเดียวเมื่อผู้เล่นเข้าห้อง
        for (const p of Object.values(this.roomPlayers)) {
          if (p.id && p.avatar) this.avatarByPlayerId.set(p.id, p.avatar);
        }
        if (this.roomMeta?.status === 'waiting') {
          this._renderWaitingRoom();
        }
      },
      onState: (state) => {
        if (!state) return;
        this.roomState = state;
        if (this.roomMeta?.status === 'playing') {
          if (!this.game.running) {
            this._enterOnlineMatch(this.roomMeta, state);
          } else {
            this._applyOnlineState(state);
          }
        }
      },
      onPoses: (poses) => {
        if (!this.game.running || this.matchType !== 'online' || !poses) return;
        for (const p of this.game.players) {
          if (p.id === this.mp.tabId) continue;
          const pose = poses[p.id];
          if (pose && this.game.phase === 'aiming') {
            p.x = pose.x;
            p.y = pose.y;
            p.angle = pose.angle;
            p.facing = pose.facing;
          }
        }
      },
      onCrates: (cratesMap) => {
        if (!this.game.running || this.matchType !== 'online') return;
        for (const c of Object.values(cratesMap || {})) {
          const local = this.game.crates.find((x) => x.id === c.id);
          if (!local) {
            this.game.crates.push({ ...c, collected: !!c.collectedBy, landed: false });
            if (!c.collectedBy) {
              this.sound.playParachuteDrop();
              const meta = this.game.crateMeta[c.type] || CRATE_TYPES.repair;
              this.showToast(`🪂 กล่อง "${meta.name}" กำลังร่วงลงสนาม!`, 'info');
            }
          } else if (c.collectedBy && !local.collected) {
            local.collected = true;
          }
        }
      },
      onEvent: (ev, key) => {
        if (!ev || !this.game.running || this.matchType !== 'online') return;
        if (this.seenEvents.has(key)) return;
        this.seenEvents.add(key);
        if (ev.type === 'sfx' && ev.soundId) {
          this._playSfx(ev.soundId);
        } else if (ev.type === 'shot' && ev.shooterId !== this.mp.tabId) {
          const shooter = this.game.players.find((p) => p.id === ev.shooterId);
          if (shooter) {
            shooter.x = ev.x;
            shooter.y = ev.y;
            shooter.angle = ev.angle;
            shooter.facing = ev.facing;
            if (ev.ultArmed) {
              this._executeUltimate(shooter, ev.power, false);
            } else {
              this._executeWeaponFire(shooter, ev.weaponId, ev.power, false);
            }
          }
        } else if (ev.type === 'meteors' && Array.isArray(ev.list)) {
          for (const m of ev.list) {
            this._spawnMeteor(m.x, m.vx);
          }
        }
      },
      onCraters: (key, list) => {
        if (!this.game.running || this.matchType !== 'online' || !Array.isArray(list)) return;
        if (this.seenCraterKeys.has(key)) return;
        this.seenCraterKeys.add(key);
        for (const c of list) {
          this.game.terrain?.carveCrater(c.x, c.y, c.r);
        }
        this._settleAllPlayers();
      },
    };
  }

  _renderWaitingRoom() {
    const waitingBox = document.getElementById('waiting-room-box');
    const meta = this.roomMeta;
    if (!meta) return;
    waitingBox.classList.remove('hidden');
    document.getElementById('display-room-code').textContent = meta.code;

    const players = Object.values(this.roomPlayers).sort((a, b) => (a.slot ?? 0) - (b.slot ?? 0));
    const listEl = document.getElementById('waiting-players-list');
    // แสดงเฉพาะชื่อผู้เล่นและฝั่งซ้าย/ขวา (ไม่มีคำว่าทีม Alpha/Beta)
    listEl.innerHTML = players
      .map((p) => {
        const sideLabel = p.team === 'alpha' ? 'ซ้าย' : 'ขวา';
        return `
        <div class="waiting-player-chip ${p.team}">
          <img src="${p.avatar || createDefaultAvatar()}" alt="" />
          <span><strong>${this._esc(p.name)}</strong> (${sideLabel})</span>
        </div>`;
      })
      .join('');

    const maxP = meta.maxPlayers || 2;
    document.getElementById('waiting-status-text').textContent = `ผู้เล่น ${players.length}/${maxP} คน (${meta.mode})`;
    const hasLeft = players.some((p) => p.team === 'alpha');
    const hasRight = players.some((p) => p.team === 'beta');
    const canStart = this.mp.isHost && players.length >= 2 && hasLeft && hasRight;
    document.getElementById('btn-start-online-match').classList.toggle('hidden', !canStart);
  }

  async _hostStartOnlineMatch() {
    if (!this.roomMeta) return;
    const rawPlayers = Object.values(this.roomPlayers).sort((a, b) => (a.slot ?? 0) - (b.slot ?? 0));
    const leftList = rawPlayers.filter((p) => p.team === 'alpha');
    const rightList = rawPlayers.filter((p) => p.team === 'beta');
    const ordered = [];
    const maxLen = Math.max(leftList.length, rightList.length);
    for (let i = 0; i < maxLen; i++) {
      if (leftList[i]) ordered.push(leftList[i]);
      if (rightList[i]) ordered.push(rightList[i]);
    }

    const seed = this.roomMeta.seed || Math.floor(Math.random() * 900000) + 100000;
    const stage = pickStageBySeed(seed);
    const tempTerrain = new DestructibleTerrain(WORLD_WIDTH, WORLD_HEIGHT);
    tempTerrain.generate(seed, stage);
    const spawnXs = this._computeSpawnXs(ordered);

    // ซิงก์ออนไลน์แบบเบาน้ำหนัก: ส่งเฉพาะค่าสถานะ (ห้ามส่ง avatar/image ซ้ำใน state)
    const playerStates = {};
    ordered.forEach((p, idx) => {
      const sx = spawnXs[idx];
      const sy = tempTerrain.getSurfaceY(sx, 80);
      const bonus = computeArtifactBonuses(p.art);
      const maxHp = this.settings.initialHp + (bonus.hpFlat || 0);
      playerStates[p.id] = {
        id: p.id,
        profileKey: p.profileKey || '',
        name: p.name,
        vehicleId: p.vehicleId || 'tank',
        art: p.art || {},
        team: p.team,
        slot: idx,
        x: sx,
        y: sy,
        angle: 45,
        facing: p.team === 'alpha' ? 1 : -1,
        hp: maxHp,
        maxHp,
        ult: 0,
        fuel: Math.round(100 * (1 + (bonus.fuelPct || 0) / 100)),
        shield: false,
        dbl: false,
        net: 0,
        booby: false,
        alive: true,
        ammo: {
          cannon: 999,
          cluster: WEAPONS.cluster.defaultAmmo,
          laser: WEAPONS.laser.defaultAmmo,
          net: WEAPONS.net.defaultAmmo,
          mega_laser: 0,
          barrage: 0,
        },
      };
    });

    const wind = this._randomWind(stage);
    await this.mp.startMatch({
      seed,
      state: {
        turnIndex: 0,
        turnNumber: 1,
        turnEndsAt: this.mp.serverNow() + this.settings.turnTimeSec * 1000,
        wind,
        phase: 'aiming',
        players: playerStates,
      },
    });
  }

  _enterOnlineMatch(meta, state) {
    this.matchType = 'online';
    this.seenEvents.clear();
    this.seenCraterKeys.clear();
    this.turnCraters = [];
    this.turnCommitSent = false;

    const list = Object.values(state.players || {}).sort((a, b) => (a.slot ?? 0) - (b.slot ?? 0));
    const players = list.map((s) =>
      this._createRuntimePlayer({
        ...s,
        avatar: this.avatarByPlayerId.get(s.id) || createDefaultAvatar(),
        isBot: false,
        isLocalControl: s.id === this.mp.tabId,
      })
    );

    this._launchArena({
      mode: meta.mode || '1v1',
      terrainSeed: meta.seed,
      wind: state.wind || 0,
      players,
    });
  }

  _applyOnlineState(state) {
    const g = this.game;
    const remotePlayers = state.players || {};

    for (const p of g.players) {
      const r = remotePlayers[p.id];
      if (!r) continue;
      p.hp = r.hp;
      p.maxHp = r.maxHp;
      p.alive = !!r.alive;
      p.ult = r.ult || 0;
      p.shield = !!r.shield;
      p.dbl = !!r.dbl;
      p.net = r.net || 0;
      p.booby = !!r.booby;
      if (r.ammo) p.ammo = { ...p.ammo, ...r.ammo };
      if (p.id !== this.mp.tabId || state.turnNumber > g.turnNumber) {
        p.x = r.x;
        p.y = r.y;
        p.angle = r.angle;
        p.facing = r.facing;
        p.fuel = r.fuel ?? 100;
      }
    }

    if (state.turnNumber > g.turnNumber) {
      g.turnNumber = state.turnNumber;
      g.activeTurnIndex = (state.turnIndex || 0) % g.players.length;
      g.wind = state.wind || 0;
      g.phase = 'aiming';
      g.chargePower = 0;
      g.ultArmed = false;
      g.projectiles = [];
      g.beams = [];
      g.pendingSecondShot = null;
      this.turnCraters = [];
      this.turnCommitSent = false;
      g.turnTimer = Math.max(1, (state.turnEndsAt - this.mp.serverNow()) / 1000);
      this._updateSuddenDeathState();
      this._renderWeaponBar();
      this._refreshGameHUD();
    } else if (state.turnEndsAt) {
      g.turnTimer = Math.max(0, (state.turnEndsAt - this.mp.serverNow()) / 1000);
    }

    this._checkVictory();
  }

  // ==========================================================================
  // START OFFLINE / BOT / LOCAL MATCH
  // ==========================================================================
  startOfflineMatch(type = 'bot') {
    this.matchType = type;
    const mode = this.selectedMode;
    const vIds = Object.keys(this.settings.vehicles || DEFAULT_VEHICLES);
    const botEmojis = ['🤖', '👽', '💀', '🦊'];
    const botColors = ['#ef4444', '#f97316', '#3b82f6', '#8b5cf6'];

    const roster = [];
    roster.push({
      id: 'local_p1',
      name: this.profile.name,
      avatar: this.profile.avatar,
      vehicleId: this.profile.vehicleId,
      effectId: this.profile.effectId || '',
      art: getEquippedArtifacts(this.accountProfile),
      team: 'alpha',
      isBot: false,
      isLocalControl: true,
    });

    if (mode === '1v1') {
      roster.push({
        id: 'local_p2',
        name: type === 'bot' ? 'CyberBot' : 'ผู้เล่น 2',
        avatar: createDefaultAvatar(botColors[0], type === 'bot' ? botEmojis[0] : '😎'),
        vehicleId: vIds[Math.floor(Math.random() * vIds.length)],
        art: {},
        team: 'beta',
        isBot: type === 'bot',
        isLocalControl: type !== 'bot',
      });
    } else {
      roster.push({
        id: 'local_p2',
        name: type === 'bot' ? 'คู่หูโรบอท' : 'ผู้เล่น 2',
        avatar: createDefaultAvatar(botColors[2], type === 'bot' ? '🦅' : '🤠'),
        vehicleId: vIds[1 % vIds.length],
        art: {},
        team: 'alpha',
        isBot: type === 'bot',
        isLocalControl: type !== 'bot',
      });
      roster.push({
        id: 'local_p3',
        name: type === 'bot' ? 'บอทไททัน' : 'ผู้เล่น 3',
        avatar: createDefaultAvatar(botColors[0], botEmojis[0]),
        vehicleId: vIds[0],
        art: {},
        team: 'beta',
        isBot: type === 'bot',
        isLocalControl: type !== 'bot',
      });
      roster.push({
        id: 'local_p4',
        name: type === 'bot' ? 'บอทโนวา' : 'ผู้เล่น 4',
        avatar: createDefaultAvatar(botColors[1], botEmojis[1]),
        vehicleId: vIds[3 % vIds.length],
        art: {},
        team: 'beta',
        isBot: type === 'bot',
        isLocalControl: type !== 'bot',
      });
    }

    const ordered = mode === '2v2' ? [roster[0], roster[2], roster[1], roster[3]] : roster;
    const seed = Math.floor(Math.random() * 900000) + 100000;
    const { stage, season } = this._pickArenaStageAndSeason(seed);
    const tempTerrain = new DestructibleTerrain(WORLD_WIDTH, WORLD_HEIGHT);
    tempTerrain.generate(seed, stage);
    const spawnXs = this._computeSpawnXs(ordered);

    const players = ordered.map((p, idx) => {
      const sx = spawnXs[idx];
      const sy = tempTerrain.getSurfaceY(sx, 80);
      return this._createRuntimePlayer({
        ...p,
        x: sx,
        y: sy,
        facing: p.team === 'alpha' ? 1 : -1,
      });
    });

    this._launchArena({
      mode,
      terrainSeed: seed,
      stage,
      season,
      wind: this._randomWind(stage, season),
      players,
    });
  }

  _computeSpawnXs(players) {
    const leftSlots = [210, 440];
    const rightSlots = [1190, 960];
    let l = 0;
    let r = 0;
    return players.map((p) => {
      if (p.team === 'alpha') {
        return leftSlots[l++ % leftSlots.length] + Math.round((Math.random() - 0.5) * 40);
      }
      return rightSlots[r++ % rightSlots.length] + Math.round((Math.random() - 0.5) * 40);
    });
  }

  _createRuntimePlayer(base) {
    const bonus = computeArtifactBonuses(base.art);
    const vdef = this._getVehicleDef(base.vehicleId);
    const effectDef = base.effectId ? this.settings.customEffects?.[base.effectId] || null : null;
    if (effectDef && effectDef.affectsPlayer && effectDef.stat && effectDef.statVal) {
      bonus[effectDef.stat] = (bonus[effectDef.stat] || 0) + Number(effectDef.statVal || 0);
    }
    const maxFuel = Math.round(100 * (1 + (bonus.fuelPct || 0) / 100));
    const baseHp = this.settings.initialHp + (bonus.hpFlat || 0) + (vdef.hpBonus || 0);
    return {
      id: base.id,
      profileKey: base.profileKey || '',
      name: base.name,
      avatar: base.avatar,
      vehicleId: base.vehicleId || 'tank',
      vdef,
      effectId: base.effectId || '',
      effectDef,
      art: base.art || {},
      bonus,
      team: base.team || 'alpha',
      isBot: !!base.isBot,
      isLocalControl: !!base.isLocalControl,
      x: base.x,
      y: base.y,
      angle: base.angle ?? 45,
      facing: base.facing ?? 1,
      hp: base.hp ?? Math.max(40, baseHp),
      maxHp: base.maxHp ?? Math.max(40, baseHp),
      fuel: base.fuel ?? maxFuel,
      maxFuel,
      ult: base.ult ?? 0,
      alive: base.alive !== undefined ? !!base.alive : true,
      hitTimer: 0,
      shield: !!base.shield,
      dbl: !!base.dbl,
      net: base.net || 0,
      booby: !!base.booby,
      stunned: base.stunned || 0,
      frozen: base.frozen || 0,
      poison: base.poison || 0,
      ammo: {
        cannon: Infinity,
        cluster: base.ammo?.cluster ?? WEAPONS.cluster.defaultAmmo,
        laser: base.ammo?.laser ?? WEAPONS.laser.defaultAmmo,
        net: base.ammo?.net ?? WEAPONS.net.defaultAmmo,
        mega_laser: base.ammo?.mega_laser ?? 0,
        barrage: base.ammo?.barrage ?? 0,
      },
    };
  }

  _launchArena({ mode, terrainSeed, stage: customStage, season: customSeason, wind, players }) {
    const picked = this._pickArenaStageAndSeason(terrainSeed);
    const stage = customStage || picked.stage;
    const season = customSeason || picked.season;
    this.game = this._createEmptyGameState();
    this.game.running = true;
    this.game.mode = mode;
    this.game.stage = stage;
    this.game.season = season;
    this.game.terrainSeed = terrainSeed;
    this.game.terrain = new DestructibleTerrain(WORLD_WIDTH, WORLD_HEIGHT);
    this.game.terrain.generate(terrainSeed, stage);
    this.game.players = players;
    this.game.wind = wind;
    this.game.turnTimer = this.settings.turnTimeSec;
    this.game.activeTurnIndex = 0;
    this.game.turnNumber = 1;
    this.game.phase = 'aiming';
    this.game.crateMeta = this._getCrateMetaMap();
    this.game.hatOverrides = this.settings.hatOverrides || {};

    document.getElementById('screen-lobby').classList.remove('screen-active');
    document.getElementById('screen-game').classList.add('screen-active');
    document.getElementById('modal-online').classList.add('hidden');
    document.getElementById('gameover-overlay').classList.add('hidden');

    if (screen.orientation && screen.orientation.lock) {
      screen.orientation.lock('landscape').catch(() => {});
    }

    const stageBadge = document.getElementById('hud-stage-badge');
    if (stageBadge) {
      stageBadge.textContent = `${stage.icon || '🗺️'} ${stage.name} • ${season.icon} ${season.name}`;
      stageBadge.title = `${season.desc} | ${stage.effectText}`;
    }
    this.showToast(`${stage.icon || '🗺️'} ${stage.name} | ${season.icon} ${season.name}: ${season.desc}`, 'info');

    this._updateSuddenDeathState();
    this.renderer.resize();
    this.renderer.resetCamera();
    this._renderWeaponBar();
    this._refreshGameHUD();

    // เล่นเสียงก่อนเข้าฉาก, เสียงวนลูปในฉาก, เสียงฤดูกาล, และเสียงเปิดเอฟเฟกต์
    this.sound.stopBgm();
    const sAudio = this.settings.stageAudio?.[stage.id];
    if (sAudio?.intro?.src) this.sound.playCustomAudio(sAudio.intro, { isBgm: false });
    if (sAudio?.bgm?.src) this.sound.playCustomAudio(sAudio.bgm, { isBgm: true });
    this._playSfx(`season_${season.id}`);
    if (players.some((p) => p.effectDef)) this._playSfx('effectOn');

    if (this.settings.cratesEnabled && this.settings.crateIntervalTurns === 1) {
      if (this.matchType !== 'online' || this.mp.isHost) {
        this._spawnAirDropCrate();
      }
    }
  }

  exitToLobby() {
    this.game.running = false;
    this.sound.stopBgm();
    this.input.charging = false;
    this.input.overchargeLocked = false;
    this._updateFireRingUI(0, false);
    document.getElementById('screen-game').classList.remove('screen-active');
    document.getElementById('screen-lobby').classList.add('screen-active');
    document.getElementById('gameover-overlay').classList.add('hidden');
    if (this.matchType === 'online') {
      this.mp.leaveRoom();
      this._resetWaitingRoomUI();
    }
  }

  // ==========================================================================
  // GAME CONTROLS (UNIFIED JOYSTICK + CONIC-RING OVERCHARGE FIRE + KEYBOARD)
  // ==========================================================================
  _bindGameControls() {
    const joyBase = document.getElementById('virtual-joystick');
    const joyKnob = document.getElementById('joystick-knob');
    const btnJoyMode = document.getElementById('btn-joystick-mode');

    btnJoyMode.addEventListener('click', () => {
      this.sound.playClick();
      this.input.joyAimOnly = !this.input.joyAimOnly;
      btnJoyMode.classList.toggle('aim-only', this.input.joyAimOnly);
      btnJoyMode.textContent = this.input.joyAimOnly ? '🎯 เล็งอย่างเดียว' : '🕹️ เดิน+เล็ง';
    });

    const updateJoystickFromEvent = (e) => {
      const rect = joyBase.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const maxR = rect.width * 0.38;

      let dx = e.clientX - cx;
      let dy = e.clientY - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > maxR) {
        dx = (dx / dist) * maxR;
        dy = (dy / dist) * maxR;
      }

      joyKnob.style.transform = `translate(${dx}px, ${dy}px)`;
      this.input.joyX = dx / maxR;
      this.input.joyY = dy / maxR;

      const p = this._getControllableActivePlayer();
      if (p && dist > 6) {
        if (Math.abs(this.input.joyX) > 0.14) p.facing = this.input.joyX >= 0 ? 1 : -1;
        const rawDeg = (Math.atan2(-this.input.joyY, Math.max(0.18, Math.abs(this.input.joyX))) * 180) / Math.PI;
        p.angle = Math.max(-20, Math.min(90, Math.round(rawDeg)));
        document.getElementById('hud-angle-val').textContent = `${p.angle}°`;
      }
    };

    const resetJoystick = () => {
      this.input.joyActive = false;
      this.input.joyPointerId = null;
      this.input.joyX = 0;
      this.input.joyY = 0;
      joyKnob.style.transform = 'translate(0px, 0px)';
    };

    joyBase.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.input.joyActive = true;
      this.input.joyPointerId = e.pointerId;
      joyBase.setPointerCapture(e.pointerId);
      updateJoystickFromEvent(e);
    });
    joyBase.addEventListener('pointermove', (e) => {
      if (!this.input.joyActive || e.pointerId !== this.input.joyPointerId) return;
      e.preventDefault();
      updateJoystickFromEvent(e);
    });
    joyBase.addEventListener('pointerup', (e) => {
      if (e.pointerId === this.input.joyPointerId) resetJoystick();
    });
    joyBase.addEventListener('pointercancel', resetJoystick);

    // ปุ่มท่าไม้ตาย (Ultimate)
    document.getElementById('btn-ultimate').addEventListener('click', () => {
      const p = this._getControllableActivePlayer();
      if (!p || (p.ult || 0) < 100) return;
      this.sound.playClick();
      this.game.ultArmed = !this.game.ultArmed;
      this._refreshGameHUD();
      if (this.game.ultArmed) {
        this.showToast('⚡ เตรียมท่าไม้ตายแล้ว! กดปุ่ม FIRE เพื่อปล่อย!', 'warn');
      }
    });

    // ปุ่ม FIRE แบบหลอดชาร์จวงกลม + Overcharge Auto-Cancel
    const fireBtn = document.getElementById('btn-fire');
    const startCharge = (e) => {
      if (e && e.preventDefault) e.preventDefault();
      if (this.input.overchargeLocked || !this._canLocalFire()) return;
      if (e && e.pointerId !== undefined && fireBtn.setPointerCapture) {
        try {
          fireBtn.setPointerCapture(e.pointerId);
        } catch {
          // ignore
        }
      }
      this.input.charging = true;
      this.input.overchargeMs = 0;
      this.game.chargePower = 1;
      fireBtn.classList.add('charging');
      fireBtn.classList.remove('overcharge');
      this._updateFireRingUI(1, false);
    };

    const releaseCharge = () => {
      if (this.input.overchargeLocked) {
        this.input.overchargeLocked = false;
        return;
      }
      if (!this.input.charging) return;
      this.input.charging = false;
      fireBtn.classList.remove('charging', 'overcharge');
      const pwr = Math.max(1, Math.min(100, Math.round(this.game.chargePower)));
      this._updateFireRingUI(0, false);
      this._commitPlayerFire(pwr);
    };

    const cancelCharge = () => {
      this.input.charging = false;
      this.input.overchargeLocked = false;
      this.game.chargePower = 0;
      fireBtn.classList.remove('charging', 'overcharge');
      this._updateFireRingUI(0, false);
    };

    fireBtn.addEventListener('pointerdown', startCharge);
    fireBtn.addEventListener('pointerup', releaseCharge);
    fireBtn.addEventListener('pointercancel', cancelCharge);

    // คีย์บอร์ด
    window.addEventListener('keydown', (e) => {
      if (!this.game.running || this.game.phase !== 'aiming') return;
      if (e.target.tagName === 'INPUT') return;

      if (e.code === 'ArrowLeft' || e.code === 'KeyA') this.input.moveLeft = true;
      if (e.code === 'ArrowRight' || e.code === 'KeyD') this.input.moveRight = true;
      if (e.code === 'ArrowUp' || e.code === 'KeyW') this.input.angleUp = true;
      if (e.code === 'ArrowDown' || e.code === 'KeyS') this.input.angleDown = true;

      if (e.code === 'Space' && !e.repeat) {
        e.preventDefault();
        startCharge();
      }
      const weaponKeys = Object.keys(WEAPONS);
      const digit = parseInt(e.key, 10);
      if (digit >= 1 && digit <= weaponKeys.length) {
        this._selectWeapon(weaponKeys[digit - 1]);
      }
    });

    window.addEventListener('keyup', (e) => {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') this.input.moveLeft = false;
      if (e.code === 'ArrowRight' || e.code === 'KeyD') this.input.moveRight = false;
      if (e.code === 'ArrowUp' || e.code === 'KeyW') this.input.angleUp = false;
      if (e.code === 'ArrowDown' || e.code === 'KeyS') this.input.angleDown = false;
      if (e.code === 'Space') {
        releaseCharge();
      }
    });

    document.getElementById('btn-exit-game').addEventListener('click', () => {
      this.sound.playClick();
      this.exitToLobby();
    });
    document.getElementById('btn-gameover-lobby').addEventListener('click', () => {
      this.sound.playClick();
      this.exitToLobby();
    });
    document.getElementById('btn-rematch').addEventListener('click', () => {
      this.sound.playClick();
      if (this.matchType === 'online') {
        this.exitToLobby();
      } else {
        this.startOfflineMatch(this.matchType);
      }
    });
  }

  _updateFireRingUI(pct, isOvercharge) {
    const btn = document.getElementById('btn-fire');
    const pctEl = document.getElementById('hud-power-val');
    const mainEl = document.getElementById('fire-btn-main');
    const subEl = document.getElementById('fire-btn-sub');

    const clamped = Math.max(0, Math.min(100, pct));
    const deg = (clamped / 100) * 360;
    const color = clamped <= 35 ? '#22c55e' : clamped <= 75 ? '#f59e0b' : '#ef4444';

    btn.style.setProperty('--charge-deg', `${deg}deg`);
    btn.style.setProperty('--charge-color', color);

    // อัปเดตหลอดเกจพาวเวอร์ภายในปุ่ม FIRE โดยตรง
    document.getElementById('hud-power-fill').style.height = `${clamped}%`;
    pctEl.textContent = `${Math.round(clamped)}%`;

    if (isOvercharge) {
      btn.classList.add('overcharge');
      pctEl.classList.add('hidden');
      mainEl.textContent = 'OVER!';
      subEl.textContent = 'OVERCHARGE!';
    } else if (this.input.charging) {
      btn.classList.remove('overcharge');
      pctEl.classList.remove('hidden');
      mainEl.textContent = 'ปล่อยยิง';
      subEl.textContent = '';
    } else {
      btn.classList.remove('overcharge');
      pctEl.classList.remove('hidden');
      mainEl.textContent = this.game.ultArmed ? 'ULT!' : 'FIRE';
      subEl.textContent = 'กดค้างชาร์จ';
    }
  }

  _triggerOverchargeCancel() {
    this.input.charging = false;
    this.input.overchargeLocked = true; // ต้องยกนิ้ว/Spacebar ออกก่อนจึงชาร์จใหม่ได้
    this.game.chargePower = 0;
    const btn = document.getElementById('btn-fire');
    btn.classList.remove('charging', 'overcharge');
    this._updateFireRingUI(0, false);
    this.sound.playPickup(false);
    if (navigator.vibrate) {
      try {
        navigator.vibrate([60, 40, 60]);
      } catch {
        // ignore
      }
    }
    this.showToast('⚠️ OVERCHARGE! ยกเลิกการยิงอัตโนมัติ (ปล่อยนิ้วแล้วกดชาร์จใหม่)', 'warn');
  }

  _getActivePlayer() {
    return this.game.players[this.game.activeTurnIndex] || null;
  }

  _getControllableActivePlayer() {
    const p = this._getActivePlayer();
    if (!p || !p.alive || p.isBot || !p.isLocalControl || this.game.phase !== 'aiming') {
      return null;
    }
    return p;
  }

  _canLocalFire() {
    return !!this._getControllableActivePlayer();
  }

  _getAllWeapons() {
    const out = { ...WEAPONS };
    for (const [id, b] of Object.entries(this.settings.customBullets || {})) {
      if (!b) continue;
      out[id] = {
        ...DEFAULT_CUSTOM_BULLET,
        ...b,
        id,
        shortName: (b.name || 'Custom').slice(0, 8),
        infinite: true,
        isCustom: true,
      };
    }
    return out;
  }

  _selectWeapon(weaponId) {
    const p = this._getControllableActivePlayer();
    if (!p) return;
    const allW = this._getAllWeapons();
    const weapon = allW[weaponId];
    if (!weapon) return;
    if (!weapon.infinite && (p.ammo[weaponId] || 0) <= 0) return;

    this.sound.playClick();
    this.game.selectedWeapon = weaponId;
    this.game.ultArmed = false;
    this._renderWeaponBar();
  }

  _renderWeaponBar() {
    const bar = document.getElementById('weapon-bar');
    const p = this._getActivePlayer();
    bar.innerHTML = '';

    for (const w of Object.values(this._getAllWeapons())) {
      const ammo = p ? (w.infinite ? '∞' : p.ammo[w.id] || 0) : 0;
      const disabled = !p || !p.isLocalControl || (!w.infinite && ammo <= 0);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `weapon-btn ${this.game.selectedWeapon === w.id ? 'selected' : ''}`;
      btn.disabled = disabled;
      btn.title = `${w.name}: ดาเมจ ${w.damage} • รัศมี ${Math.round((w.radius || 40) * (w.areaMul || 1))}${w.splitCount ? ` • แตก ${w.splitCount} ลูก` : ''}`;
      const iconHtml = w.image
        ? `<img src="${w.image}" alt="" style="width:18px;height:18px;object-fit:contain;" />`
        : `<span class="w-icon">${w.icon || '💣'}</span>`;
      btn.innerHTML = `
        ${iconHtml}
        <span class="w-name">${this._esc(w.shortName || w.name)}</span>
        <span class="w-ammo">${ammo}</span>
      `;
      btn.addEventListener('click', () => this._selectWeapon(w.id));
      bar.appendChild(btn);
    }
  }

  // ==========================================================================
  // FIRING, ULTIMATES & WEAPON EXECUTION
  // ==========================================================================
  _commitPlayerFire(power) {
    const p = this._getControllableActivePlayer();
    if (!p) return;

    const ultArmed = this.game.ultArmed && (p.ult || 0) >= 100;
    const weaponId = this.game.selectedWeapon;
    this.game.lastPower = power;
    document.getElementById('hud-power-last-marker').style.bottom = `${power}%`;

    // ซิงก์การยิงแบบเบาน้ำหนัก (ไม่ส่งรูปภาพ!)
    if (this.matchType === 'online') {
      this.mp.markFiring(this.game.turnNumber, this.mp.serverNow() + 18000);
      this.mp.pushEvent({
        type: 'shot',
        shooterId: p.id,
        x: Math.round(p.x),
        y: Math.round(p.y),
        angle: Math.round(p.angle),
        facing: p.facing,
        power,
        weaponId,
        ultArmed,
      });
    }

    if (ultArmed) {
      this._executeUltimate(p, power, true);
    } else {
      this._executeWeaponFire(p, weaponId, power, true);
    }
  }

  _executeUltimate(shooter, power, isLocal) {
    const ultId = shooter.vdef?.ultimate || 'shellstorm';
    const ultMeta = ULTIMATES[ultId] || ULTIMATES.shellstorm;
    shooter.ult = 0;
    this.game.ultArmed = false;
    this.game.phase = 'firing';

    this.game.cutIn = {
      name: shooter.name,
      avatar: shooter.avatar,
      team: shooter.team,
      ultName: ultMeta.name,
      icon: ultMeta.icon,
      t: 0,
      dur: 1.35,
    };
    this.sound.playFanfare(true);

    const enemies = this.game.players.filter((e) => e.alive && e.team !== shooter.team);
    const nearest = enemies.sort((a, b) => Math.hypot(a.x - shooter.x, a.y - shooter.y) - Math.hypot(b.x - shooter.x, b.y - shooter.y))[0];

    if (ultId === 'tractor') {
      // UFO ลำแสงดูดกลืน
      this.sound.playLaser(true);
      if (nearest) {
        this.game.beams.push({
          startX: shooter.x,
          startY: shooter.y - 20,
          endX: nearest.x,
          endY: nearest.y - 20,
          color: '#a855f7',
          width: 14,
          life: 0.75,
          maxLife: 0.75,
        });
        this._applyDamage(nearest, shooter, 34, 'mega_laser');
        const heal = 17;
        shooter.hp = Math.min(shooter.maxHp, shooter.hp + heal);
        this._spawnFloatingText(shooter.x, shooter.y - 60, `+${heal} HP`, '#4ade80');
      }
    } else if (ultId === 'barrage') {
      // เรือรบ ระดมยิง 6 นัดตกใส่ศัตรู
      this.sound.playFire();
      const targetX = nearest ? nearest.x : WORLD_WIDTH / 2;
      for (let i = 0; i < 6; i++) {
        const px = Math.max(40, Math.min(WORLD_WIDTH - 40, targetX + (i - 2.5) * 42));
        this.game.projectiles.push({
          id: Math.random().toString(36).slice(2),
          shooterId: shooter.id,
          weaponId: 'barrage',
          x: px,
          y: -40 - i * 45,
          vx: (Math.random() - 0.5) * 30,
          vy: 280,
          windMul: 0.2,
          damage: 22,
          radius: 34,
          color: '#38bdf8',
          shape: 'missile',
          size: 1.1,
          isSub: false,
          splitDone: false,
          age: 0,
          trail: [{ x: px, y: -40 }],
        });
      }
    } else if (ultId === 'firecarpet') {
      // เครื่องบินรบ พรมเพลิง 7 ลูก
      this.sound.playFire();
      const dir = shooter.facing >= 0 ? 1 : -1;
      for (let i = 0; i < 7; i++) {
        const px = Math.max(40, Math.min(WORLD_WIDTH - 40, shooter.x + dir * (90 + i * 75)));
        this.game.projectiles.push({
          id: Math.random().toString(36).slice(2),
          shooterId: shooter.id,
          weaponId: 'cannon',
          x: px,
          y: 25 + i * 18,
          vx: dir * 65,
          vy: 220,
          windMul: 0.15,
          damage: 20,
          radius: 38,
          color: '#f97316',
          shape: 'missile',
          size: 1.0,
          isSub: false,
          splitDone: false,
          age: 0,
          trail: [{ x: px, y: 25 }],
        });
      }
    } else {
      // รถถัง กระสุนถล่มทลาย 3 นัดกระจาย
      this.sound.playFire();
      for (const offset of [-7, 0, 7]) {
        const v = computeLaunchVector(shooter, shooter.angle + offset, power, 'cannon');
        this.game.projectiles.push({
          id: Math.random().toString(36).slice(2),
          shooterId: shooter.id,
          weaponId: 'cannon',
          x: v.x,
          y: v.y,
          vx: v.vx,
          vy: v.vy,
          windMul: shooter.vdef?.skill === 'windcutter' ? 0.5 : 1,
          damage: 28,
          radius: 44,
          color: '#fde047',
          shape: shooter.vdef?.bulletShape || 'round',
          size: 1.25,
          isSub: false,
          splitDone: false,
          age: 0,
          trail: [{ x: v.x, y: v.y }],
        });
      }
    }

    if (isLocal) {
      this._renderWeaponBar();
      this._refreshGameHUD();
    }
  }

  _executeWeaponFire(shooter, weaponId, power, consumeAmmo = true) {
    const allW = this._getAllWeapons();
    const weapon = allW[weaponId] || WEAPONS.cannon;
    if (consumeAmmo && !weapon.infinite) {
      shooter.ammo[weaponId] = Math.max(0, (shooter.ammo[weaponId] || 1) - 1);
      if (shooter.ammo[weaponId] === 0) {
        this.game.selectedWeapon = 'cannon';
      }
    }

    this.game.phase = 'firing';
    this.game.shotDealtDamage = false;
    this.game.ultArmed = false;
    const damageMultiplier = shooter.dbl ? 2.0 : 1.0;

    if (shooter.dbl && !this.game.pendingSecondShot) {
      this.game.pendingSecondShot = {
        shooter,
        weaponId,
        power: Math.min(100, power + 2),
        delay: 0.35,
      };
    }

    this._spawnShotVolley(shooter, weaponId, power, damageMultiplier);
    if (shooter.booby) shooter.booby = false;

    this._renderWeaponBar();
    this._refreshGameHUD();
  }

  _spawnShotVolley(shooter, weaponId, power, damageMultiplier) {
    const allW = this._getAllWeapons();
    const weapon = allW[weaponId] || WEAPONS.cannon;
    const vec = computeLaunchVector(shooter, shooter.angle, power, weaponId);
    const stagePhys = this.game.stage?.physics || {};
    const sdBonus = this.game.suddenDeath ? 1 + (this.settings.suddenDeath?.damageBonusPct || 25) / 100 : 1;
    const artDmgBonus = 1 + (shooter.bonus?.dmgPct || 0) / 100;
    const vehDmgMul = shooter.vdef?.damageMul || 1.0;
    const isCrit = Math.random() * 100 < (shooter.bonus?.critPct || 0);
    const critMul = isCrit ? 1.45 : 1.0;

    const envDmgMul = weapon.isBeam ? stagePhys.laserDamageMul || 1.0 : stagePhys.damageMul || 1.0;
    const totalDmgMul = damageMultiplier * envDmgMul * sdBonus * artDmgBonus * vehDmgMul * critMul;

    if (weapon.isBeam) {
      const isMega = weaponId === 'mega_laser';
      this.sound.playLaser(isMega);
      const res = traceLaserBeam({
        startX: vec.x,
        startY: vec.y,
        dirX: vec.dirX,
        dirY: vec.dirY,
        piercePixels: weapon.piercePixels,
        terrain: this.game.terrain,
        players: this.game.players,
        crates: this.game.crates,
        shooterId: shooter.id,
      });

      this.game.beams.push({
        startX: res.startX,
        startY: res.startY,
        endX: res.endX,
        endY: res.endY,
        color: weapon.color,
        width: isMega ? 12 : 6,
        life: isMega ? 0.55 : 0.38,
        maxLife: isMega ? 0.55 : 0.38,
      });

      const rCarve = isMega ? 24 : 14;
      for (const pt of res.carvePoints) {
        this.game.terrain.carveCrater(pt.x, pt.y, rCarve);
        this.turnCraters.push({ x: Math.round(pt.x), y: Math.round(pt.y), r: rCarve });
        this._spawnParticles(pt.x, pt.y, weapon.color, 6);
      }

      for (const cid of res.hitCrateIds) {
        const crate = this.game.crates.find((c) => c.id === cid && !c.collected);
        if (crate) this._tryCollectCrate(crate, shooter);
      }

      for (const pid of res.hitPlayerIds) {
        const victim = this.game.players.find((p) => p.id === pid);
        if (victim) {
          this._applyDamage(victim, shooter, Math.round(weapon.damage * totalDmgMul), weaponId, isCrit);
        }
      }

      this.game.screenShake = isMega ? 1.0 : 0.45;
      this._settleAllPlayers();
      return;
    }

    if (weapon.sound?.src) this.sound.playCustomAudio(weapon.sound);
    else this.sound.playFire();

    const volleyCount = weaponId === 'barrage' ? 4 : 1;
    const windRes = Math.max(0.15, 1 - ((shooter.bonus?.windResPct || 0) + (shooter.vdef?.windResPct || 0)) / 100);
    const skillWindMul = shooter.vdef?.skill === 'windcutter' ? 0.5 : 1.0;
    const effRadius = Math.round((weapon.radius || 40) * (weapon.areaMul || 1));

    for (let i = 0; i < volleyCount; i++) {
      const spreadAngle = volleyCount > 1 ? (i - 1.5) * 3.5 : 0;
      const v = computeLaunchVector(shooter, shooter.angle + spreadAngle, power, weaponId);
      const boobyMul = shooter.booby ? 0.72 : 1.0;
      const useCustomImg = weapon.image || (weaponId === 'cannon' && shooter.vdef?.bulletShape === 'image' ? shooter.vdef?.bulletImage : '');
      this.game.projectiles.push({
        id: Math.random().toString(36).slice(2),
        shooterId: shooter.id,
        weaponId,
        x: v.x,
        y: v.y,
        vx: v.vx * boobyMul,
        vy: v.vy * boobyMul,
        windMul: (weapon.windMul || 1) * windRes * skillWindMul,
        damage: Math.round(weapon.damage * totalDmgMul),
        isCrit,
        radius: effRadius,
        splitCount: weaponId === 'cluster' ? 5 : Number(weapon.splitCount) || 0,
        image: useCustomImg || '',
        color: weapon.isCustom ? weapon.color : weaponId === 'cannon' ? shooter.vdef?.bulletColor || weapon.color : weapon.color,
        shape: weapon.isCustom ? weapon.shape || 'star' : weaponId === 'cannon' ? shooter.vdef?.bulletShape || 'round' : 'missile',
        size: weapon.isCustom ? weapon.size || 1 : weaponId === 'cannon' ? shooter.vdef?.bulletSize || 1 : 1,
        isSub: false,
        splitDone: false,
        age: 0,
        trail: [{ x: v.x, y: v.y }],
      });
    }
  }

  _spawnMeteor(x, vx = 0) {
    this.game.projectiles.push({
      id: 'm_' + Math.random().toString(36).slice(2),
      shooterId: 'meteor',
      weaponId: 'cannon',
      x,
      y: -30,
      vx,
      vy: 260,
      windMul: 0.2,
      damage: 24,
      radius: 42,
      color: '#f97316',
      shape: 'meteor',
      size: 1.2,
      isSub: false,
      splitDone: false,
      age: 0,
      trail: [{ x, y: -30 }],
    });
  }

  // ==========================================================================
  // MAIN GAME LOOP
  // ==========================================================================
  _loop(now) {
    const dt = Math.min(0.05, (now - this.lastFrameTime) / 1000);
    this.lastFrameTime = now;

    if (this.game.running) {
      this._update(dt, now / 1000);
      this.renderer.updateCamera(this.game, dt);
      this.renderer.render(this.game, now / 1000);
      this._renderTopPortraits(now / 1000);
    }
    requestAnimationFrame((t) => this._loop(t));
  }

  _update(dt, timeSec) {
    const g = this.game;

    if (g.screenShake > 0) g.screenShake = Math.max(0, g.screenShake - dt * 2.5);
    if (g.impactFocus) {
      g.impactFocus.timer -= dt;
      if (g.impactFocus.timer <= 0) g.impactFocus = null;
    }
    if (g.cutIn) {
      g.cutIn.t += dt;
      if (g.cutIn.t >= g.cutIn.dur) g.cutIn = null;
    }
    for (const p of g.players) {
      if (p.hitTimer > 0) p.hitTimer = Math.max(0, p.hitTimer - dt);
    }

    g.beams = g.beams.filter((b) => ((b.life -= dt), b.life > 0));
    g.explosions = g.explosions.filter((e) => ((e.life -= dt), e.life > 0));
    g.particles = g.particles.filter((pt) => {
      pt.life -= dt;
      pt.vy += 260 * dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      return pt.life > 0;
    });
    g.floatingTexts = g.floatingTexts.filter((ft) => ((ft.life -= dt), (ft.y -= 36 * dt), ft.life > 0));

    for (const c of g.crates) {
      if (c.collected || c.landed) continue;
      c.y += 58 * dt;
      c.x += g.wind * 0.12 * dt;
      c.x = Math.max(50, Math.min(WORLD_WIDTH - 50, c.x));
      if (g.terrain.isSolid(c.x, c.y + 16) || c.y >= g.waterLevel - 10) {
        c.landed = true;
        c.y = Math.min(g.waterLevel - 14, g.terrain.getSurfaceY(c.x, Math.max(0, c.y - 10)) - 14);
      }
    }

    if (g.phase === 'gameover') return;
    if (g.phase === 'aiming') this._updateAimingPhase(dt, timeSec);
    else if (g.phase === 'firing') this._updateFiringPhase(dt);
  }

  _updateAimingPhase(dt) {
    const g = this.game;
    const active = this._getActivePlayer();
    if (!active || !active.alive) {
      this._advanceTurn();
      return;
    }

    if (this.matchType === 'online' && this.roomState?.turnEndsAt) {
      g.turnTimer = Math.max(0, (this.roomState.turnEndsAt - this.mp.serverNow()) / 1000);
    } else {
      g.turnTimer -= dt;
    }

    const secLeft = Math.max(0, Math.ceil(g.turnTimer));
    document.getElementById('hud-timer-val').textContent = secLeft;
    document.getElementById('hud-timer-box').classList.toggle('urgent', secLeft <= 5);

    // หมดเวลา: ข้ามเทิร์นอัตโนมัติ (ในออนไลน์ให้ทุกเครื่องที่มีสิทธิ์ช่วยกัน commit ด้วย Transaction กันค้าง)
    if (g.turnTimer <= 0) {
      this.input.charging = false;
      this._updateFireRingUI(0, false);
      if (this.matchType !== 'online' || !this.turnCommitSent) {
        this.showToast(`⏱️ หมดเวลาเทิร์นของ ${active.name}!`, 'warn');
        this._advanceTurn();
      }
      return;
    }

    if (active.isBot) {
      g.botThinkTimer += dt;
      if (g.botThinkTimer >= 1.15) {
        g.botThinkTimer = 0;
        const enemies = g.players.filter((p) => p.team !== active.team && p.alive);
        const plan = computeBotShot(active, enemies, g.crates, g.wind, this._getEffectiveGravity());
        active.facing = plan.facing;
        active.angle = plan.angle;
        if ((active.ult || 0) >= 100) {
          this._executeUltimate(active, plan.power, true);
        } else {
          this._executeWeaponFire(active, plan.weaponId, plan.power, true);
        }
      }
      return;
    }

    if (!active.isLocalControl) return;

    const seasonSpeedMul = g.season?.speedMul || 1.0;
    const isFrozen = active.frozen > 0;
    const isThruster = active.vdef?.skill === 'thruster';
    const vehSpeedMul = active.vdef?.speedMul || (isThruster ? 1.4 : 1.0);
    const vehFuelMul = active.vdef?.fuelCostMul || (isThruster ? 0.7 : 1.0);
    const moveSpeed = 135 * vehSpeedMul * seasonSpeedMul;
    let joyMoveAxis = 0;
    if (this.input.joyActive && !this.input.joyAimOnly && Math.abs(this.input.joyX) > 0.25) {
      joyMoveAxis = this.input.joyX;
    }
    const keyMoveAxis = (this.input.moveRight ? 1 : 0) - (this.input.moveLeft ? 1 : 0);
    const moveAxis = joyMoveAxis !== 0 ? joyMoveAxis : keyMoveAxis;
    let poseChanged = false;

    if (moveAxis !== 0 && (active.net > 0 || isFrozen)) {
      active.facing = moveAxis > 0 ? 1 : -1;
      poseChanged = true;
    } else if (moveAxis !== 0 && active.fuel > 0) {
      const dx = moveAxis * moveSpeed * dt;
      active.facing = moveAxis > 0 ? 1 : -1;
      const nextX = Math.max(36, Math.min(WORLD_WIDTH - 36, active.x + dx));
      const nextY = g.terrain.getSurfaceY(nextX, Math.max(0, active.y - 26));
      if (active.y - nextY <= 24 && nextY < g.waterLevel) {
        active.x = nextX;
        active.y = nextY;
        const fuelMul = (g.stage?.physics?.fuelCostMul || 1.0) * vehFuelMul;
        active.fuel = Math.max(0, active.fuel - Math.abs(dx) * 0.42 * fuelMul);
        document.getElementById('hud-fuel-fill').style.width = `${(active.fuel / active.maxFuel) * 100}%`;
        poseChanged = true;
        if (performance.now() - (this._lastMoveSfxMs || 0) > 650) {
          this._lastMoveSfxMs = performance.now();
          this._playSfx('engine');
          this._playSfx('walkGround');
        }

        for (const c of g.crates) {
          if (!c.collected && Math.hypot(c.x - active.x, c.y - (active.y - 18)) < 36) {
            this._tryCollectCrate(c, active);
          }
        }
      }
    }

    if (this.input.angleUp) {
      active.angle = Math.min(90, active.angle + 58 * dt);
      poseChanged = true;
      if (performance.now() - (this._lastTurretSfxMs || 0) > 380) {
        this._lastTurretSfxMs = performance.now();
        this._playSfx('turret');
      }
    }
    if (this.input.angleDown) {
      active.angle = Math.max(-20, active.angle - 58 * dt);
      poseChanged = true;
      if (performance.now() - (this._lastTurretSfxMs || 0) > 380) {
        this._lastTurretSfxMs = performance.now();
        this._playSfx('turret');
      }
    }
    if (this.input.joyActive) poseChanged = true;

    if (poseChanged) {
      const rounded = Math.round(active.angle);
      document.getElementById('hud-angle-val').textContent = `${rounded}°`;
      if (this.matchType === 'online' && performance.now() - this.lastPoseSyncMs > 120) {
        this.lastPoseSyncMs = performance.now();
        this.mp.syncPose(active.id, active);
      }
    }

    // ชาร์จเกจพลังยิง Conic-Gradient + Overcharge Auto-Cancel
    if (this.input.charging) {
      if (g.chargePower <= 2 && performance.now() - (this._lastChargeSfxMs || 0) > 500) {
        this._lastChargeSfxMs = performance.now();
        this._playSfx('chargeRing');
      }
      const spd = Number(this.settings.chargeSpeed) || 60;
      if (g.chargePower < 100) {
        g.chargePower = Math.min(100, g.chargePower + spd * dt);
        this._updateFireRingUI(g.chargePower, false);
      } else {
        this.input.overchargeMs += dt * 1000;
        const limit = Number(this.settings.overchargeHoldMs) || 1200;
        this._updateFireRingUI(100, true);
        if (this.input.overchargeMs >= limit) {
          this._triggerOverchargeCancel();
        }
      }
    }
  }

  _updateFiringPhase(dt) {
    const g = this.game;

    if (g.pendingSecondShot) {
      g.pendingSecondShot.delay -= dt;
      if (g.pendingSecondShot.delay <= 0) {
        const s = g.pendingSecondShot;
        g.pendingSecondShot = null;
        s.shooter.dbl = false;
        this._spawnShotVolley(s.shooter, s.weaponId, s.power, 2.0);
      }
    }

    this.physAccum += dt;
    const effGravity = this._getEffectiveGravity();

    while (this.physAccum >= PHYS_DT) {
      this.physAccum -= PHYS_DT;
      const surviving = [];

      for (const proj of g.projectiles) {
        proj.age += PHYS_DT;
        proj.vx += g.wind * proj.windMul * PHYS_DT;
        proj.vy += effGravity * PHYS_DT;
        proj.x += proj.vx * PHYS_DT;
        proj.y += proj.vy * PHYS_DT;

        if (proj.splitCount > 0 && !proj.isSub && !proj.splitDone && proj.vy > 30 && proj.age > 0.25) {
          proj.splitDone = true;
          this.sound.playExplosion(false);
          this._playSfx('bulletSplit');
          const half = Math.floor(proj.splitCount / 2);
          for (let k = -half; k <= half; k++) {
            surviving.push({
              ...proj,
              id: Math.random().toString(36).slice(2),
              vx: proj.vx + k * 65,
              vy: proj.vy - 45 + Math.abs(k) * 15,
              isSub: true,
              trail: [{ x: proj.x, y: proj.y }],
            });
          }
          continue;
        }

        if (proj.x < -80 || proj.x > WORLD_WIDTH + 80 || proj.y > g.waterLevel + 20) {
          continue;
        }

        const hitCrate = g.crates.find((c) => !c.collected && Math.hypot(c.x - proj.x, c.y - proj.y) <= 24);
        if (hitCrate) {
          const shooter = g.players.find((p) => p.id === proj.shooterId);
          if (shooter) this._tryCollectCrate(hitCrate, shooter);
          this._detonateProjectile(proj, false);
          continue;
        }

        const hitPlayer = g.players.find(
          (p) => p.alive && (p.id !== proj.shooterId || proj.age > 0.25) && Math.hypot(p.x - proj.x, p.y - 20 - proj.y) <= 24
        );
        if (hitPlayer || g.terrain.isSolid(proj.x, proj.y)) {
          this._detonateProjectile(proj, true);
          continue;
        }

        if (Math.floor(proj.age / 0.025) > (proj.trailStep || 0)) {
          proj.trailStep = Math.floor(proj.age / 0.025);
          proj.trail.push({ x: proj.x, y: proj.y });
          if (proj.trail.length > 16) proj.trail.shift();
        }
        surviving.push(proj);
      }

      g.projectiles = surviving;
    }

    if (g.projectiles.length === 0 && g.beams.length === 0 && !g.pendingSecondShot && !g.cutIn) {
      if (g.impactFocus && g.impactFocus.timer > 0.2) return;
      // หากยิงจบแล้วไม่โดนศัตรูเลย -> เล่นเสียงเอฟเฟกต์การยิงพลาด
      if (!g.shotDealtDamage && !g.missPlayed) {
        g.missPlayed = true;
        const ap = this._getActivePlayer();
        if (ap) this._spawnFloatingText(ap.x, ap.y - 68, '💨 MISS!', '#94a3b8');
        if (this.settings.missSound?.src) this.sound.playCustomAudio(this.settings.missSound);
      }
      if (!this._checkVictory()) {
        this._advanceTurn();
      }
    }
  }

  _detonateProjectile(proj, dealDamage) {
    const g = this.game;
    const shooter = g.players.find((p) => p.id === proj.shooterId);
    const isNet = proj.weaponId === 'net';

    if (proj.shooterId && proj.shooterId !== 'meteor' && shooter) {
      g.impactFocus = { x: proj.x, y: proj.y, timer: 0.85 };
    }
    this.sound.playExplosion(proj.radius >= 40);
    if (proj.radius >= 45) this._playSfx('bulletSplash');
    g.explosions.push({ x: proj.x, y: proj.y, radius: proj.radius, life: 0.35, maxLife: 0.35 });
    this._spawnParticles(proj.x, proj.y, proj.color, isNet ? 10 : 18);

    if (!isNet) {
      g.terrain.carveCrater(proj.x, proj.y, proj.radius);
      this.turnCraters.push({ x: Math.round(proj.x), y: Math.round(proj.y), r: Math.round(proj.radius) });
      g.screenShake = Math.max(g.screenShake, proj.radius >= 40 ? 0.85 : 0.45);
    }

    // สกิลเรดาร์เก็บกล่อง (Scavenger Radar): แรงระเบิดเก็บกล่องได้ไกลขึ้น +70px
    if (shooter && shooter.vdef?.skill === 'radar') {
      for (const c of g.crates) {
        if (!c.collected && Math.hypot(c.x - proj.x, c.y - proj.y) <= proj.radius + 70) {
          this._tryCollectCrate(c, shooter);
        }
      }
    }

    if (dealDamage) {
      for (const victim of g.players) {
        if (!victim.alive) continue;
        const dist = Math.hypot(victim.x - proj.x, victim.y - 20 - proj.y);
        const blastRange = proj.radius + 26;
        if (dist <= blastRange) {
          const falloff = Math.max(0.35, 1 - dist / (blastRange * 1.25));
          const dmg = Math.max(4, Math.round(proj.damage * falloff));
          this._applyDamage(victim, shooter, dmg, proj.weaponId, proj.isCrit);
        }
      }
    }

    this._settleAllPlayers();
  }

  _applyDamage(victim, attacker, rawDamage, weaponId, isCrit = false) {
    let finalDmg = rawDamage;
    const special = attacker?.effectDef?.special || 'none';
    const isPierce = special === 'pierce';

    // สกิลเกราะหนา + คุณสมบัติรถ + Artifact defPct (ข้ามถ้าเป็น Pierce ทะลุเกราะ)
    if (!isPierce) {
      const vehArmor = (victim.vdef?.armorPct ?? (victim.vdef?.skill === 'armor' ? 20 : 0)) / 100;
      const armorReduction = vehArmor + (victim.bonus?.defPct || 0) / 100;
      finalDmg = Math.max(2, Math.round(finalDmg * (1 - Math.min(0.65, armorReduction))));
    }
    if (victim.frozen > 0) finalDmg = Math.round(finalDmg * 1.15);
    if (attacker && victim.team !== attacker.team) this.game.shotDealtDamage = true;

    if (victim.shield && !isPierce && attacker && attacker.id !== victim.id) {
      victim.shield = false;
      const reflected = Math.round(finalDmg * 0.45);
      finalDmg = Math.round(finalDmg * 0.55);
      this._spawnFloatingText(victim.x, victim.y - 54, `🛡️ REFLECT ${reflected}!`, '#38bdf8');
      this.sound.playPickup(true);
      if (attacker.alive) {
        attacker.hp = Math.max(0, attacker.hp - reflected);
        attacker.hitTimer = 0.45;
        this._spawnFloatingText(attacker.x, attacker.y - 54, `-${reflected}`, '#fb7185');
        if (attacker.hp <= 0) attacker.alive = false;
      }
    }

    victim.hp = Math.max(0, victim.hp - finalDmg);
    victim.hitTimer = 0.55;
    this._playSfx('vehHit');
    this._spawnFloatingText(
      victim.x,
      victim.y - 42,
      isCrit ? `CRIT -${finalDmg}!` : `-${finalDmg}`,
      isCrit ? '#fde047' : '#f87171',
      isCrit ? 22 : 18
    );

    // ฟังก์ชันพิเศษสไตล์ Gunbound จากเอฟเฟกต์ที่ผู้ยิงสวมใส่
    if (attacker && victim.team !== attacker.team && special !== 'none') {
      this._emitOnlineSfx(`special_${special}`, victim.x, victim.y);
      if (special === 'stun' && victim.alive) {
        victim.stunned = 1;
        this._spawnFloatingText(victim.x, victim.y - 68, '💫 STUN!', '#fde047');
      } else if (special === 'vampire' && attacker.alive) {
        const heal = Math.max(4, Math.round(finalDmg * 0.4));
        attacker.hp = Math.min(attacker.maxHp, attacker.hp + heal);
        this._spawnFloatingText(attacker.x, attacker.y - 62, `🧛 +${heal}`, '#f43f5e');
      } else if (special === 'freeze' && victim.alive) {
        victim.frozen = 1;
        this._spawnFloatingText(victim.x, victim.y - 68, '🧊 FREEZE!', '#7dd3fc');
      } else if (special === 'poison' && victim.alive) {
        victim.poison = 3;
        this._spawnFloatingText(victim.x, victim.y - 68, '☠️ POISON!', '#a3e635');
      } else if (special === 'pierce') {
        this._spawnFloatingText(victim.x, victim.y - 68, '🗡️ PIERCE!', '#fca5a5');
      } else if (special === 'pushpull' && victim.alive) {
        const dir = victim.x >= attacker.x ? 1 : -1;
        victim.x = Math.max(40, Math.min(WORLD_WIDTH - 40, victim.x + dir * 48));
        this._spawnFloatingText(victim.x, victim.y - 68, '🧲 PUSH!', '#c084fc');
      }
    }

    // ชาร์จเกจท่าไม้ตายให้ทั้งผู้ยิงและผู้โดนตี
    const ultCfg = this.settings.ultCharge || { perHitDealt: 22, perHitTaken: 14 };
    if (attacker && attacker.alive && attacker.id !== victim.id) {
      const bonus = 1 + (attacker.bonus?.ultPct || 0) / 100;
      attacker.ult = Math.min(100, (attacker.ult || 0) + Math.round((ultCfg.perHitDealt || 22) * bonus));
    }
    if (victim.alive) {
      victim.ult = Math.min(100, (victim.ult || 0) + (ultCfg.perHitTaken || 14));
    }

    const pBox = document.getElementById(
      victim.team === 'alpha' ? 'hud-alpha-portrait-box' : 'hud-beta-portrait-box'
    );
    if (pBox) {
      pBox.classList.remove('hit-shake');
      void pBox.offsetWidth;
      pBox.classList.add('hit-shake');
    }

    if (weaponId === 'net' && victim.alive) {
      victim.net = 2;
      this._spawnFloatingText(victim.x, victim.y - 68, '🕸️ ล็อกขา 2 เทิร์น!', '#a3e635');
    }

    if (victim.hp <= 0) {
      victim.alive = false;
      this.sound.playExplosion(true);
      this._spawnParticles(victim.x, victim.y - 20, '#f97316', 28);
      this._spawnFloatingText(victim.x, victim.y - 60, '💥 KNOCKOUT!', '#fde047', 22);
    }
    this._refreshGameHUD();
  }

  _settleAllPlayers() {
    for (const p of this.game.players) {
      if (!p.alive) continue;
      const res = settleEntityOnGround(p, this.game.terrain, this.game.waterLevel);
      if (res.fellInWater) {
        p.hp = 0;
        p.alive = false;
        this._spawnFloatingText(p.x, this.game.waterLevel - 20, '🌊 จมน้ำ!', '#38bdf8');
      }
    }
    this._refreshGameHUD();
  }

  // ==========================================================================
  // AIR-DROP CRATES (ป้องกันเก็บซ้ำด้วย runTransaction ในโหมดออนไลน์)
  // ==========================================================================
  _spawnAirDropCrate() {
    const activeCrates = this.game.crates.filter((c) => !c.collected);
    if (activeCrates.length >= this.settings.maxCratesOnField) return null;

    const customList = Object.values(this.settings.customCrates || {});
    const type = pickCrateType(this.settings.dropRates, customList);
    const crate = {
      id: 'c_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
      type,
      x: 180 + Math.random() * (WORLD_WIDTH - 360),
      y: 45,
      landed: false,
      collected: false,
    };

    if (this.matchType === 'online') {
      this.mp.spawnCrate(crate);
    } else {
      this.game.crates.push(crate);
      this.sound.playParachuteDrop();
      this._playSfx('crateDrop');
      const meta = this.game.crateMeta[type] || CRATE_TYPES.repair;
      this.showToast(`🪂 กล่อง "${meta.name}" กำลังร่วงลงสนาม!`, 'info');
    }
    return crate;
  }

  async _tryCollectCrate(crate, collector) {
    if (crate.collected) return;
    crate.collected = true;
    if (this.matchType === 'online') {
      // ให้เฉพาะเครื่องผู้ถือเทิร์นหรือโฮสต์เป็นผู้ขอ claimCrate ผ่าน Transaction
      const ok = await this.mp.claimCrate(crate.id, collector.id);
      if (!ok) return;
    }
    this._applyCrateReward(crate, collector);
  }

  _applyCrateReward(crate, collector) {
    this._playSfx('cratePickup');
    const meta = this.game.crateMeta[crate.type] || CRATE_TYPES[crate.type];
    const eff = STANDARD_CRATE_EFFECTS[crate.type] || { effect: meta?.effect || 'heal', value: Number(meta?.value) || 30 };

    if (eff.effect === 'heal') {
      const heal = Number(eff.value) || 35;
      collector.hp = Math.min(collector.maxHp, collector.hp + heal);
      this.sound.playPickup(true);
      this._spawnFloatingText(collector.x, collector.y - 60, `🩹 +${heal} HP`, '#4ade80');
      this.showToast(`${collector.name} เก็บ ${meta?.name || 'ซ่อมแซม'} (+${heal} HP)`, 'success');
    } else if (eff.effect === 'mega') {
      collector.ammo.mega_laser = (collector.ammo.mega_laser || 0) + 1;
      collector.ammo.barrage = (collector.ammo.barrage || 0) + 1;
      this.sound.playPickup(true);
      this._spawnFloatingText(collector.x, collector.y - 60, '💥 +MEGA WEAPONS!', '#f43f5e');
      this.showToast(`${collector.name} ได้รับ Mega Laser & ฝนมิสไซล์!`, 'success');
    } else if (eff.effect === 'shield') {
      collector.shield = true;
      this.sound.playPickup(true);
      this._spawnFloatingText(collector.x, collector.y - 60, '🛡️ REFLECT SHIELD!', '#38bdf8');
      this.showToast(`${collector.name} เปิดเกราะสะท้อนการโจมตี!`, 'success');
    } else if (eff.effect === 'swap') {
      const enemies = this.game.players.filter((p) => p.alive && p.team !== collector.team);
      if (enemies.length > 0) {
        const target = enemies[Math.floor(Math.random() * enemies.length)];
        const tx = target.x;
        const ty = target.y;
        target.x = collector.x;
        target.y = collector.y;
        collector.x = tx;
        collector.y = ty;
        this.sound.playPickup(true);
        this._spawnFloatingText(collector.x, collector.y - 60, '🔀 SWAPPED!', '#c084fc');
        this._spawnFloatingText(target.x, target.y - 60, '🔀 SWAPPED!', '#c084fc');
        this.showToast(`🔀 ${collector.name} สลับตำแหน่งกับ ${target.name}!`, 'warn');
      }
    } else if (eff.effect === 'booby') {
      this.sound.playPickup(false);
      if (Math.random() < 0.5) {
        collector.hp = Math.max(1, collector.hp - 22);
        collector.hitTimer = 0.6;
        this._spawnFloatingText(collector.x, collector.y - 60, '☠️ BOOBY TRAP -22!', '#fb923c');
        this.showToast(`☠️ กล่องกับดักหลอก! ระเบิดใส่ ${collector.name} (-22 HP)`, 'error');
      } else {
        collector.booby = true;
        this._spawnFloatingText(collector.x, collector.y - 60, '☠️ กระสุนหนักเพี้ยน!', '#fb923c');
        this.showToast(`☠️ กับดักหลอก! กระสุนนัดถัดไปของ ${collector.name} จะหนักเพี้ยน`, 'error');
      }
    } else if (eff.effect === 'double') {
      collector.dbl = true;
      this.sound.playPickup(true);
      this._spawnFloatingText(collector.x, collector.y - 60, '⚡ DOUBLE SHOT 2x!', '#facc15');
      this.showToast(`⚡ ${collector.name} ได้รับ ยิงเบิ้ลแรงคูณสอง (2x)!`, 'success');
    } else if (eff.effect === 'ult') {
      collector.ult = Math.min(100, (collector.ult || 0) + (Number(eff.value) || 40));
      this.sound.playPickup(true);
      this._spawnFloatingText(collector.x, collector.y - 60, `⚡ ULT +${eff.value}%`, '#e879f9');
    } else if (eff.effect === 'coins' && collector.id === (this.matchType === 'online' ? this.mp.tabId : 'local_p1')) {
      const gain = Number(eff.value) || 25;
      this.mp.mutateProfile((prof) => ({ ...prof, coins: prof.coins + gain }));
      this.sound.playPickup(true);
      this._spawnFloatingText(collector.x, collector.y - 60, `🪙 +${gain}`, '#fde047');
    }

    this._renderWeaponBar();
    this._refreshGameHUD();
  }

  // ==========================================================================
  // TURN ADVANCE (ใช้ runTransaction ในโหมดออนไลน์เพื่อกันเทิร์นค้าง/ซ้ำ)
  // ==========================================================================
  _updateSuddenDeathState() {
    const g = this.game;
    const sd = this.settings.suddenDeath;
    const active = isSuddenDeath(g.turnNumber, sd);
    if (active && !g.suddenDeath) {
      this.sound.playExplosion(true);
      this.showToast('🔥 SUDDEN DEATH! น้ำหนุนสูงขึ้นทุกเทิร์นและดาเมจเพิ่มขึ้น!', 'error');
    }
    g.suddenDeath = active;
    const baseWater = getWaterLevel(g.turnNumber, sd);
    const tideRise = (g.season?.tideStep || 0) * Math.max(0, g.turnNumber - 1);
    g.waterLevel = Math.max(WATER_LEVEL - 340, baseWater - tideRise);
    document.getElementById('hud-sudden-death-badge').classList.toggle('hidden', !active);
  }

  async _advanceTurn() {
    const g = this.game;
    const prev = this._getActivePlayer();
    if (prev && prev.net > 0) prev.net -= 1;
    if (prev && prev.frozen > 0) prev.frozen -= 1;

    const total = g.players.length;
    let nextIdx = g.activeTurnIndex;
    for (let i = 1; i <= total; i++) {
      const cand = (g.activeTurnIndex + i) % total;
      if (g.players[cand].alive) {
        nextIdx = cand;
        break;
      }
    }

    const nextTurnNumber = g.turnNumber + 1;
    const nextWind = this._randomWind(g.stage, g.season);
    const nextPlayer = g.players[nextIdx];
    nextPlayer.fuel = nextPlayer.maxFuel;
    g.missPlayed = false;
    g.shotDealtDamage = false;
    if (nextPlayer.vdef?.sound?.src) {
      this.sound.playCustomAudio(nextPlayer.vdef.sound);
    }

    // พิษ DOT (Gunbound Poison)
    if (nextPlayer.poison > 0 && nextPlayer.alive) {
      nextPlayer.poison -= 1;
      const pdmg = Math.min(10, Math.max(1, nextPlayer.hp - 1));
      nextPlayer.hp = Math.max(1, nextPlayer.hp - pdmg);
      this._spawnFloatingText(nextPlayer.x, nextPlayer.y - 68, `☠️ -${pdmg}`, '#a3e635');
    }

    // เอฟเฟกต์ฤดูกาลทั้ง 9 แบบ (ฟ้าผ่าสุ่ม, แผ่นดินไหว)
    const sId = g.season?.id || 'normal';
    if (sId === 'thunderstorm' && Math.random() < 0.45 && this.matchType !== 'online') {
      const aliveList = g.players.filter((p) => p.alive);
      if (aliveList.length > 0 && Math.random() < 0.6) {
        const target = aliveList[Math.floor(Math.random() * aliveList.length)];
        this.game.beams.push({ startX: target.x, startY: -40, endX: target.x, endY: target.y - 16, color: '#e0f2fe', width: 10, life: 0.45, maxLife: 0.45 });
        this._applyDamage(target, null, 16, 'lightning', false);
        this.showToast(`⛈️ ฟ้าผ่าใส่ ${target.name}!`, 'warn');
      } else {
        const lx = 180 + Math.random() * (WORLD_WIDTH - 360);
        const ly = g.terrain.getSurfaceY(lx, 60);
        this.game.beams.push({ startX: lx, startY: -40, endX: lx, endY: ly, color: '#e0f2fe', width: 10, life: 0.45, maxLife: 0.45 });
        g.terrain.carveCrater(lx, ly, 36);
      }
      this._playSfx('season_thunderstorm');
    } else if (sId === 'quake' && this.matchType !== 'online') {
      for (let q = 0; q < 2; q++) {
        const qx = 160 + Math.random() * (WORLD_WIDTH - 320);
        const qy = g.terrain.getSurfaceY(qx, 60);
        g.terrain.carveCrater(qx, qy, 30);
      }
      g.screenShake = 0.7;
      this._playSfx('season_quake');
    }

    // ถ้าผู้เล่นติดสตั้น (Stun): แจ้งเตือนและข้ามเทิร์นอัตโนมัติในโหมด Offline
    if (nextPlayer.stunned > 0 && this.matchType !== 'online') {
      nextPlayer.stunned -= 1;
      this._spawnFloatingText(nextPlayer.x, nextPlayer.y - 68, '💫 STUNNED! ข้ามเทิร์น', '#fde047');
      this.showToast(`💫 ${nextPlayer.name} ติดสตั้น! ข้ามเทิร์น`, 'warn');
      g.activeTurnIndex = nextIdx;
      g.turnNumber = nextTurnNumber;
      return this._advanceTurn();
    }

    // ชาร์จเกจท่าไม้ตายรายเทิร์น
    const ultPerTurn = this.settings.ultCharge?.perTurn ?? 10;
    const ultBonus = 1 + (nextPlayer.bonus?.ultPct || 0) / 100;
    nextPlayer.ult = Math.min(100, (nextPlayer.ult || 0) + Math.round(ultPerTurn * ultBonus));

    // เอฟเฟกต์ฤดูกาล/ด่านตอนเริ่มเทิร์น
    const stagePhys = g.stage?.physics || {};
    if (stagePhys.turnHeal > 0 && nextPlayer.hp < nextPlayer.maxHp) {
      nextPlayer.hp = Math.min(nextPlayer.maxHp, nextPlayer.hp + stagePhys.turnHeal);
      this._spawnFloatingText(nextPlayer.x, nextPlayer.y - 62, `${g.stage.icon} +${stagePhys.turnHeal} HP`, '#4ade80');
    } else if (stagePhys.turnHazardDmg > 0 && !nextPlayer.shield && nextPlayer.hp > 1) {
      const dmg = Math.min(stagePhys.turnHazardDmg, nextPlayer.hp - 1);
      nextPlayer.hp -= dmg;
      nextPlayer.hitTimer = 0.25;
      this._spawnFloatingText(nextPlayer.x, nextPlayer.y - 62, stagePhys.hazardLabel || `❄️ -${dmg}`, '#bae6fd');
    }

    if (this.matchType === 'online') {
      if (this.turnCommitSent) return;
      this.turnCommitSent = true;

      if (this.turnCraters.length > 0) {
        await this.mp.writeCraters(`t_${g.turnNumber}_${this.mp.tabId}`, this.turnCraters);
      }

      // ซิงก์สถานะแบบเบาน้ำหนัก (ส่งเฉพาะค่าสถานะ ไม่ส่งรูปภาพ)
      const playerStates = {};
      for (const p of g.players) {
        playerStates[p.id] = {
          id: p.id,
          profileKey: p.profileKey,
          name: p.name,
          vehicleId: p.vehicleId,
          art: p.art,
          team: p.team,
          slot: g.players.indexOf(p),
          x: Math.round(p.x),
          y: Math.round(p.y),
          angle: Math.round(p.angle),
          facing: p.facing,
          hp: p.hp,
          maxHp: p.maxHp,
          ult: p.ult,
          fuel: p.fuel,
          shield: !!p.shield,
          dbl: !!p.dbl,
          net: p.net || 0,
          booby: !!p.booby,
          alive: !!p.alive,
          ammo: {
            cannon: 999,
            cluster: p.ammo.cluster || 0,
            laser: p.ammo.laser || 0,
            net: p.ammo.net || 0,
            mega_laser: p.ammo.mega_laser || 0,
            barrage: p.ammo.barrage || 0,
          },
        };
      }

      const res = await this.mp.commitTurn(g.turnNumber, () => ({
        turnIndex: nextIdx,
        turnNumber: nextTurnNumber,
        turnEndsAt: this.mp.serverNow() + this.settings.turnTimeSec * 1000,
        wind: nextWind,
        phase: 'aiming',
        players: playerStates,
      }));

      if (res.committed) {
        if (this.settings.cratesEnabled && nextTurnNumber % Math.max(1, this.settings.crateIntervalTurns) === 0) {
          this._spawnAirDropCrate();
        }
      }
      return;
    }

    // โหมด Offline / Bot / Hotseat
    g.activeTurnIndex = nextIdx;
    g.turnNumber = nextTurnNumber;
    g.turnTimer = this.settings.turnTimeSec;
    g.wind = nextWind;
    g.phase = 'aiming';
    g.chargePower = 0;
    g.ultArmed = false;
    g.botThinkTimer = 0;

    this._updateSuddenDeathState();
    this._settleAllPlayers();
    if (this._checkVictory()) return;

    if (this.settings.cratesEnabled && g.turnNumber % Math.max(1, this.settings.crateIntervalTurns) === 0) {
      this._spawnAirDropCrate();
    }

    const curW = WEAPONS[g.selectedWeapon];
    if (curW && !curW.infinite && (nextPlayer.ammo[curW.id] || 0) <= 0) {
      g.selectedWeapon = 'cannon';
    }
    this._renderWeaponBar();
    this._refreshGameHUD();
  }

  _checkVictory() {
    const g = this.game;
    if (g.phase === 'gameover') return true;
    const leftAlive = g.players.some((p) => p.team === 'alpha' && p.alive);
    const rightAlive = g.players.some((p) => p.team === 'beta' && p.alive);
    if (leftAlive && rightAlive) return false;

    g.phase = 'gameover';
    const winnerSide = leftAlive ? 'alpha' : rightAlive ? 'beta' : 'draw';
    const localPlayer = g.players.find((p) => p.isLocalControl) || g.players[0];
    const didLocalWin = winnerSide === localPlayer.team;
    const winners = g.players.filter((p) => p.team === winnerSide).map((p) => p.name).join(', ');

    this.sound.stopBgm();
    this.sound.playFanfare(didLocalWin);
    if (this.matchType === 'online' && this.mp.isHost) {
      this.mp.setRoomFinished();
    }

    // เหรียญรางวัล: ได้เหรียญเฉพาะเมื่อชนะเท่านั้นตามกติกาขั้นที่ 7
    const cCfg = this.settings.coins || DEFAULT_GAME_SETTINGS.coins;
    const baseCoin = didLocalWin ? (this.matchType === 'online' ? cCfg.win : cCfg.botWin || 30) : 0;
    const coinMul = 1 + (localPlayer.bonus?.coinPct || 0) / 100;
    const earnedCoins = didLocalWin ? Math.round(baseCoin * coinMul) : 0;
    const earnedXp = didLocalWin ? (this.matchType === 'online' ? 60 : 35) : 0;

    document.getElementById('gameover-icon').textContent =
      winnerSide === 'draw' ? '🤝' : didLocalWin ? '🏆' : '💀';
    document.getElementById('gameover-title').textContent =
      winnerSide === 'draw' ? 'เสมอกัน!' : `${winners} ชนะ!`;
    document.getElementById('gameover-subtitle').textContent = didLocalWin
      ? 'ยอดเยี่ยมมาก! ได้รับเหรียญและ XP เลื่อนระดับแล้ว'
      : 'แพ้รอบนี้ไม่ได้รับเหรียญ — ลองแก้มือใหม่!';
    document.getElementById('gameover-stats').innerHTML = `
      <div>โหมด: <strong>${g.mode.toUpperCase()}</strong> • จำนวนเทิร์น: <strong>${g.turnNumber}</strong></div>
      <div>พาหนะ: <strong>${this._esc(localPlayer.vdef?.name || 'รถถัง')}</strong> • เหรียญ: <strong style="color:#fde047">+${earnedCoins} 🪙</strong> • XP: <strong style="color:#7dd3fc">+${earnedXp}</strong></div>
    `;
    document.getElementById('gameover-overlay').classList.remove('hidden');

    this._applyVictoryRewards({ g, winnerSide, localPlayer, didLocalWin, earnedCoins, earnedXp }).catch(() => {});
    return true;
  }

  async _applyVictoryRewards({ g, winnerSide, localPlayer, didLocalWin, earnedCoins, earnedXp }) {
    const oldLv = getLevelFromXp(this.accountProfile?.xp || 0).level;
    const oldClass = getLevelClass(oldLv).tier;
    const profRes = await this.mp.mutateProfile((prof) => ({
      ...prof,
      coins: prof.coins + earnedCoins,
      winCoins: (prof.winCoins || 0) + (didLocalWin ? earnedCoins : 0),
      xp: (prof.xp || 0) + earnedXp,
    }));
    const newLvInfo = getLevelFromXp(profRes.profile?.xp || 0);
    const newClass = getLevelClass(newLvInfo.level);
    if (newLvInfo.level > oldLv) {
      this._playSfx('levelUp');
      this.showToast(`🎉 เลเวลอัป! Lv.${newLvInfo.level} (${newClass.icon} ${newClass.name})`, 'success');
    }

    let claimedItems = [];
    if (this.matchType === 'online' && didLocalWin && this.settings.artifactStakes) {
      const losers = g.players.filter((p) => p.team !== winnerSide && p.profileKey);
      for (const loser of losers) {
        const won = await this.mp.claimStakes(loser.profileKey);
        claimedItems.push(...won);
      }
    }

    if (claimedItems.length > 0) {
      const statsEl = document.getElementById('gameover-stats');
      statsEl.insertAdjacentHTML(
        'beforeend',
        `<div style="color:#fde047">🎁 ชิง Artifact จากฝ่ายแพ้: ${claimedItems
          .map((it) => this._esc(describeArtifact(it.base, it.level)))
          .join(', ')}</div>`
      );
    }

    if (winnerSide !== 'draw') {
      const list = await this.mp.recordMatchResult({
        name: this.profile.name,
        avatar: this.profile.avatar,
        vehicleId: this.profile.vehicleId,
        vehicleIcon: this._getVehicleDef(this.profile.vehicleId).icon || '🛡️',
        mode: g.mode,
        won: didLocalWin,
        artifacts: getEquippedArtifacts(profRes.profile),
        level: newLvInfo.level,
        tierClass: newClass.tier,
        winCoinsGain: didLocalWin ? earnedCoins : 0,
      });
      if (list) {
        this.leaderboardData = list;
        this._renderLeaderboardTable();
        this._renderAdminPlayerList();
      }
    }
  }

  _getEffectiveGravity() {
    return this.settings.gravity * (this.game.stage?.physics?.gravityMul || 1);
  }

  _randomWind(stage, season = null) {
    const maxW = Math.max(0, Number(this.settings.maxWind) || 0);
    if (maxW === 0) return 0;
    const windMul = (stage?.physics?.windMul || 1.0) * (season?.windMul || 1.0);
    return Math.round((Math.random() * 2 - 1) * maxW * windMul);
  }

  _spawnParticles(x, y, color, count = 12) {
    const max = this.renderer.highVfx ? count : Math.ceil(count / 2);
    for (let i = 0; i < max; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 45 + Math.random() * 190;
      this.game.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 40,
        size: 2 + Math.random() * 3.5,
        color,
        life: 0.4 + Math.random() * 0.45,
        maxLife: 0.85,
      });
    }
  }

  _spawnFloatingText(x, y, text, color, size = 18) {
    this.game.floatingTexts.push({ x, y, text, color, size, life: 1.25 });
  }

  // ==========================================================================
  // HUD UPDATE (ไม่มีคำว่าทีม Alpha/Beta — แสดงเฉพาะชื่อผู้เล่น)
  // ==========================================================================
  _refreshGameHUD() {
    const g = this.game;
    const leftPlayers = g.players.filter((p) => p.team === 'alpha');
    const rightPlayers = g.players.filter((p) => p.team === 'beta');

    const sumHp = (arr) => arr.reduce((s, p) => s + Math.max(0, p.hp), 0);
    const sumMax = (arr) => Math.max(1, arr.reduce((s, p) => s + p.maxHp, 0));

    const lHp = sumHp(leftPlayers);
    const lMax = sumMax(leftPlayers);
    const rHp = sumHp(rightPlayers);
    const rMax = sumMax(rightPlayers);

    document.getElementById('hud-left-name').textContent =
      leftPlayers.map((p) => p.name).join(' & ') || 'ผู้เล่น 1';
    document.getElementById('hud-right-name').textContent =
      rightPlayers.map((p) => p.name).join(' & ') || 'ผู้เล่น 2';

    document.getElementById('hud-alpha-hp-text').textContent = `${lHp} / ${lMax}`;
    document.getElementById('hud-alpha-hp-fill').style.width = `${(lHp / lMax) * 100}%`;
    document.getElementById('hud-beta-hp-text').textContent = `${rHp} / ${rMax}`;
    document.getElementById('hud-beta-hp-fill').style.width = `${(rHp / rMax) * 100}%`;

    document.getElementById('hud-alpha-roster').innerHTML = leftPlayers
      .map((p) => `<span>${p.alive ? '●' : '✖'} ${this._esc(p.name)} (${p.hp})</span>`)
      .join('');
    document.getElementById('hud-beta-roster').innerHTML = rightPlayers
      .map((p) => `<span>${p.alive ? '●' : '✖'} ${this._esc(p.name)} (${p.hp})</span>`)
      .join('');

    const windVal = Math.round(g.wind);
    const windArrow = document.getElementById('hud-wind-arrow');
    document.getElementById('hud-wind-val').textContent = Math.abs(windVal);
    windArrow.textContent = windVal === 0 ? '•' : '➔';
    windArrow.style.transform = windVal < 0 ? 'rotate(180deg)' : 'rotate(0deg)';

    const active = this._getActivePlayer();
    if (active) {
      document.getElementById('hud-turn-banner').textContent = `เทิร์น #${g.turnNumber}: ${active.name}`;
      document.getElementById('hud-angle-val').textContent = `${Math.round(active.angle)}°`;
      document.getElementById('hud-fuel-fill').style.width = `${(active.fuel / active.maxFuel) * 100}%`;

      const canAct = this._canLocalFire();
      document.getElementById('btn-fire').disabled = !canAct;

      // ปุ่ม Ultimate
      const ultBtn = document.getElementById('btn-ultimate');
      const ultPct = Math.round(active.ult || 0);
      const ultMeta = ULTIMATES[active.vdef?.ultimate || 'shellstorm'];
      document.getElementById('ult-bar-fill').style.width = `${ultPct}%`;
      document.getElementById('ult-btn-label').textContent = g.ultArmed
        ? `🔥 กด FIRE ใช้ ${ultMeta.name}!`
        : `${ultMeta.icon} ${ultMeta.name} (${ultPct}%)`;
      ultBtn.disabled = !canAct || ultPct < 100;
      ultBtn.classList.toggle('ready', canAct && ultPct >= 100);

      const buffs = [];
      if (active.shield) buffs.push('🛡️ เกราะสะท้อน');
      if (active.dbl) buffs.push('⚡ ยิงเบิ้ล 2x');
      if (active.net > 0) buffs.push(`🕸️ ล็อกขา (${active.net})`);
      if (active.booby) buffs.push('☠️ กระสุนหนักเพี้ยน');
      document.getElementById('hud-active-buffs').innerHTML = buffs
        .map((b) => `<span class="buff-pill">${b}</span>`)
        .join('');
    }
  }

  _renderTopPortraits(timeSec) {
    const g = this.game;
    const active = this._getActivePlayer();
    const pickHero = (side) => {
      if (active && active.team === side && active.alive) return active;
      return g.players.find((p) => p.team === side && p.alive) || g.players.find((p) => p.team === side);
    };
    const leftHero = pickHero('alpha');
    const rightHero = pickHero('beta');

    if (leftHero && this.alphaPortraitCanvas) {
      this.renderer.renderPortrait(this.alphaPortraitCanvas, leftHero, timeSec);
      const tag = document.getElementById('hud-alpha-dmg-tag');
      const ratio = leftHero.hp / Math.max(1, leftHero.maxHp);
      tag.classList.toggle('hidden', ratio > 0.85);
      tag.textContent = ratio <= 0 ? '💀' : ratio < 0.4 ? '🩸' : '🤕';
    }
    if (rightHero && this.betaPortraitCanvas) {
      this.renderer.renderPortrait(this.betaPortraitCanvas, rightHero, timeSec);
      const tag = document.getElementById('hud-beta-dmg-tag');
      const ratio = rightHero.hp / Math.max(1, rightHero.maxHp);
      tag.classList.toggle('hidden', ratio > 0.85);
      tag.textContent = ratio <= 0 ? '💀' : ratio < 0.4 ? '🩸' : '🤕';
    }
  }

  // ==========================================================================
  // SHOP / UPGRADE (+1 ถึง +5) / EQUIP ARTIFACTS
  // ==========================================================================
  _bindShopUI() {
    const modal = document.getElementById('modal-shop');
    document.getElementById('btn-open-shop').addEventListener('click', () => {
      this.sound.playClick();
      modal.classList.remove('hidden');
      this._renderShop();
    });
    document.getElementById('btn-close-shop').addEventListener('click', () => modal.classList.add('hidden'));
    document.querySelectorAll('.shop-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        this.sound.playClick();
        document.querySelectorAll('.shop-tab').forEach((t) => t.classList.toggle('active', t === tab));
        document.getElementById('shop-tab-buy').classList.toggle('hidden', tab.dataset.tab !== 'buy');
        document.getElementById('shop-tab-bag').classList.toggle('hidden', tab.dataset.tab !== 'bag');
        this._renderShop();
      });
    });
  }

  _renderShop() {
    const prof = this.accountProfile;
    if (!prof) return;
    const buyEl = document.getElementById('shop-tab-buy');
    const bagEl = document.getElementById('shop-tab-bag');

    buyEl.innerHTML = Object.values(ARTIFACT_CATALOG)
      .map(
        (def) => `
      <div class="shop-item-card">
        <div class="shop-item-head">
          <span>${def.icon} ${this._esc(def.name)}</span>
          <span class="badge-online">${ARTIFACT_SLOTS[def.slot]}</span>
        </div>
        <div class="shop-item-stat">${STAT_LABELS[def.stat](def.base)} (ตีบวกได้ถึง +5)</div>
        <div class="shop-item-actions">
          <button type="button" class="btn btn-accent btn-sm btn-buy-art" data-id="${def.id}" ${
          prof.coins < def.price ? 'disabled' : ''
        }>🪙 ซื้อ (${def.price})</button>
        </div>
      </div>`
      )
      .join('');

    buyEl.querySelectorAll('.btn-buy-art').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const def = ARTIFACT_CATALOG[btn.dataset.id];
        if (!def) return;
        const res = await this.mp.mutateProfile((p) => {
          if (p.coins < def.price) return undefined;
          p.coins -= def.price;
          const uid = 'a_' + Math.random().toString(36).slice(2, 10);
          p.inventory[uid] = { uid, base: def.id, level: 0, at: Date.now() };
          if (!p.equipped[def.slot]) p.equipped[def.slot] = uid;
          return p;
        });
        if (res.committed) {
          this.sound.playPickup(true);
          this._playSfx('marketBuy');
          this.showToast(`ซื้อ ${def.name} สำเร็จ!`, 'success');
          this.mp.syncLeaderboardDisplay({
            name: this.profile.name,
            avatar: this.profile.avatar,
            artifacts: getEquippedArtifacts(res.profile),
          });
        } else {
          this.showToast('เหรียญไม่พอ!', 'error');
        }
      });
    });

    const items = Object.values(prof.inventory || {});
    if (items.length === 0) {
      bagEl.innerHTML = '<div class="lb-empty">ยังไม่มี Artifact ในคลัง — ซื้อได้ในแท็บซื้อของ!</div>';
      return;
    }

    bagEl.innerHTML = items
      .map((it) => {
        const def = ARTIFACT_CATALOG[it.base];
        if (!def) return '';
        const lvl = it.level || 0;
        const isEq = prof.equipped?.[def.slot] === it.uid;
        const isMax = lvl >= UPGRADE_RULES.maxLevel;
        const cost = UPGRADE_RULES.cost(lvl);
        const rate = UPGRADE_RULES.successRate[lvl] || 40;
        return `
        <div class="shop-item-card ${isEq ? 'equipped' : ''}">
          <div class="shop-item-head">
            <span>${def.icon} ${this._esc(def.name)} <strong style="color:#fde047">+${lvl}</strong></span>
            <span>${isEq ? '✅ ใส่อยู่' : ARTIFACT_SLOTS[def.slot]}</span>
          </div>
          <div class="shop-item-stat">${STAT_LABELS[def.stat](artifactStatValue(def, lvl))}</div>
          <div class="shop-item-actions">
            <button type="button" class="btn ${isEq ? 'btn-secondary' : 'btn-primary'} btn-xs btn-equip-art" data-uid="${it.uid}" data-slot="${def.slot}">
              ${isEq ? 'ถอด' : 'สวมใส่'}
            </button>
            <button type="button" class="btn btn-accent btn-xs btn-upg-art" data-uid="${it.uid}" ${
          isMax || prof.coins < cost ? 'disabled' : ''
        }>
              ${isMax ? 'MAX +5' : `🔨 ตีบวก (${cost}🪙 • ${rate}%)`}
            </button>
          </div>
        </div>`;
      })
      .join('');

    bagEl.querySelectorAll('.btn-equip-art').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const { uid, slot } = btn.dataset;
        const res = await this.mp.mutateProfile((p) => {
          p.equipped[slot] = p.equipped[slot] === uid ? '' : uid;
          return p;
        });
        if (res.committed) {
          this.sound.playClick();
          this.mp.syncLeaderboardDisplay({
            name: this.profile.name,
            avatar: this.profile.avatar,
            artifacts: getEquippedArtifacts(res.profile),
          });
        }
      });
    });

    bagEl.querySelectorAll('.btn-upg-art').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const uid = btn.dataset.uid;
        let success = false;
        let newLvl = 0;
        const res = await this.mp.mutateProfile((p) => {
          const it = p.inventory[uid];
          if (!it || (it.level || 0) >= UPGRADE_RULES.maxLevel) return undefined;
          const cost = UPGRADE_RULES.cost(it.level || 0);
          if (p.coins < cost) return undefined;
          p.coins -= cost;
          const rate = UPGRADE_RULES.successRate[it.level || 0] || 40;
          success = Math.random() * 100 < rate;
          if (success) it.level = (it.level || 0) + 1;
          newLvl = it.level || 0;
          return p;
        });
        if (res.committed) {
          this.sound.playPickup(success);
          this.showToast(
            success ? `✨ ตีบวกสำเร็จเป็น +${newLvl}!` : '💥 ตีบวกล้มเหลว (ระดับไม่ลด)',
            success ? 'success' : 'warn'
          );
        }
      });
    });
  }

  // ==========================================================================
  // ADMIN DASHBOARD (ซ่อนรหัสผ่าน — ไม่แสดง PIN บน UI)
  // ==========================================================================
  _bindAdminUI() {
    const modal = document.getElementById('modal-admin');
    const pinGate = document.getElementById('admin-pin-gate');
    const settingsPanel = document.getElementById('admin-settings-panel');
    const pinInput = document.getElementById('input-admin-pin');
    const pinError = document.getElementById('admin-pin-error');

    const openAdmin = () => {
      this.sound.playClick();
      modal.classList.remove('hidden');
      pinError.classList.add('hidden');
      pinInput.value = '';
      if (this.adminUnlocked) {
        pinGate.classList.add('hidden');
        settingsPanel.classList.remove('hidden');
        this._populateAdminForm(this.settings);
      } else {
        pinGate.classList.remove('hidden');
        settingsPanel.classList.add('hidden');
        setTimeout(() => pinInput.focus(), 60);
      }
    };

    document.getElementById('btn-open-admin').addEventListener('click', openAdmin);
    document.getElementById('btn-game-settings').addEventListener('click', openAdmin);
    document.getElementById('btn-close-admin').addEventListener('click', () => modal.classList.add('hidden'));

    const tryUnlock = () => {
      if (pinInput.value.trim() === ADMIN_PIN) {
        this.sound.playPickup(true);
        this.adminUnlocked = true;
        pinGate.classList.add('hidden');
        settingsPanel.classList.remove('hidden');
        this._populateAdminForm(this.settings);
      } else {
        this.sound.playPickup(false);
        pinError.classList.remove('hidden');
      }
    };

    document.getElementById('btn-unlock-admin').addEventListener('click', tryUnlock);
    pinInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') tryUnlock();
    });

    // เพิ่มยานใหม่
    document.getElementById('btn-admin-add-vehicle').addEventListener('click', () => {
      const id = 'v_' + Math.random().toString(36).slice(2, 7);
      this.settings.vehicles[id] = { ...DEFAULT_CUSTOM_VEHICLE, id, name: 'ยานใหม่ ' + id.slice(-2) };
      this._renderAdminVehicleList();
    });

    // อัปโหลดตัวรถ (Chassis) .gif / รูป
    const vImgInput = document.getElementById('input-admin-vehicle-img');
    vImgInput.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      vImgInput.value = '';
      if (!file || !this.editingVehicleTargetId) return;
      try {
        const dataUrl = await fileToMediaDataUrl(file, 160, 110);
        const v = this.settings.vehicles[this.editingVehicleTargetId];
        if (v) {
          v.chassisImage = dataUrl;
          v.image = dataUrl;
          v.shape = 'image';
          this._renderAdminVehicleList();
        }
      } catch (err) {
        this.showToast(err.message, 'error');
      }
    });

    // อัปโหลดตัวปืน (Turret) .gif / รูป
    const tImgInput = document.getElementById('input-admin-turret-img');
    tImgInput.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      tImgInput.value = '';
      if (!file || !this.editingVehicleTargetId) return;
      try {
        const dataUrl = await fileToMediaDataUrl(file, 120, 70);
        const v = this.settings.vehicles[this.editingVehicleTargetId];
        if (v) {
          v.turretImage = dataUrl;
          this._renderAdminVehicleList();
        }
      } catch (err) {
        this.showToast(err.message, 'error');
      }
    });

    // เพิ่มลูกกระสุนใหม่
    document.getElementById('btn-admin-add-bullet').addEventListener('click', () => {
      const id = 'b_' + Math.random().toString(36).slice(2, 7);
      if (!this.settings.customBullets) this.settings.customBullets = {};
      this.settings.customBullets[id] = { ...DEFAULT_CUSTOM_BULLET, id, name: 'กระสุน ' + id.slice(-2) };
      this._renderAdminBulletList();
    });

    // อัปโหลดรูป / .gif ลูกกระสุน
    const bImgInput = document.getElementById('input-admin-bullet-img');
    bImgInput.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      bImgInput.value = '';
      if (!file || !this.editingBulletTargetId) return;
      try {
        const dataUrl = await fileToMediaDataUrl(file, 80, 80);
        const b = this.settings.customBullets?.[this.editingBulletTargetId];
        if (b) {
          b.image = dataUrl;
          b.shape = 'image';
          this._renderAdminBulletList();
        }
      } catch (err) {
        this.showToast(err.message, 'error');
      }
    });

    // อัปโหลดไฟล์เสียงกลาง (รถถัง, กระสุน, ยิงพลาด, ฉาก, เอฟเฟกต์, ฤดูกาล, UI)
    const audioInput = document.getElementById('input-admin-audio');
    audioInput.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      audioInput.value = '';
      if (!file || !this.editingAudioCallback) return;
      try {
        const dataUrl = await fileToAudioDataUrl(file);
        this.editingAudioCallback(dataUrl);
        this.editingAudioCallback = null;
        this.showToast('🔊 อัปโหลดไฟล์เสียงสำเร็จ!', 'success');
      } catch (err) {
        this.showToast(err.message, 'error');
      }
    });

    // สลับแท็บใน Admin Dashboard
    const adminTabs = document.querySelectorAll('#admin-tabs .admin-tab');
    const adminPanes = document.querySelectorAll('.admin-tab-pane');
    adminTabs.forEach((tab) => {
      tab.addEventListener('click', () => {
        this.sound.playClick();
        const target = tab.dataset.atab;
        adminTabs.forEach((t) => t.classList.toggle('active', t === tab));
        adminPanes.forEach((p) => p.classList.toggle('hidden', p.dataset.apane !== target));
      });
    });

    // เพิ่ม/อัปโหลดรูปด่าน & พื้นดิน
    document.getElementById('btn-admin-random-stage')?.addEventListener('click', () => {
      this.sound.playClick();
      const st = createRandomCustomStage();
      if (!this.settings.customStages) this.settings.customStages = {};
      this.settings.customStages[st.id] = st;
      this._renderAdminStageList();
      this._populateLobbyPickers();
      this.showToast(`🎲 สุ่มสร้างด่าน: ${st.icon} ${st.name}`, 'success');
    });

    document.getElementById('btn-admin-add-stage')?.addEventListener('click', () => {
      const id = 'stage_' + Date.now().toString(36);
      if (!this.settings.customStages) this.settings.customStages = {};
      this.settings.customStages[id] = {
        ...DEFAULT_CUSTOM_STAGE,
        id,
        name: `ด่านใหม่ ${Object.keys(this.settings.customStages).length + 1}`,
        bgImage: '',
        groundImage: '',
        sound: { intro: { src: '', mode: 'count', count: 1, volume: 0.75 }, bgm: { src: '', mode: 'loop', count: 1, volume: 0.6 } },
      };
      this._renderAdminStageList();
      this._populateLobbyPickers();
    });

    const stBgInp = document.getElementById('input-admin-stage-bg');
    stBgInp?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      stBgInp.value = '';
      if (!file || !this.editingStageTargetId) return;
      try {
        const dataUrl = await fileToMediaDataUrl(file, 960, 540);
        const st = this.settings.customStages?.[this.editingStageTargetId];
        if (st) {
          st.bgImage = dataUrl;
          this._renderAdminStageList();
        }
      } catch (err) {
        this.showToast(err.message, 'error');
      }
    });

    const stGndInp = document.getElementById('input-admin-stage-ground');
    stGndInp?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      stGndInp.value = '';
      if (!file || !this.editingStageTargetId) return;
      try {
        const dataUrl = await fileToMediaDataUrl(file, 256, 256);
        const st = this.settings.customStages?.[this.editingStageTargetId];
        if (st) {
          st.groundImage = dataUrl;
          this._renderAdminStageList();
        }
      } catch (err) {
        this.showToast(err.message, 'error');
      }
    });

    // เพิ่ม/อัปโหลดรูปเอฟเฟกต์
    document.getElementById('btn-admin-add-effect')?.addEventListener('click', () => {
      const id = 'fx_' + Date.now().toString(36);
      if (!this.settings.customEffects) this.settings.customEffects = {};
      this.settings.customEffects[id] = {
        ...DEFAULT_CUSTOM_EFFECT,
        id,
        name: `ออร่าใหม่ ${Object.keys(this.settings.customEffects).length + 1}`,
        sound: { src: '', mode: 'count', count: 1, volume: 0.75 },
      };
      this._renderAdminEffectList();
      this._populateLobbyPickers();
    });

    const fxImgInp = document.getElementById('input-admin-effect-img');
    fxImgInp?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      fxImgInp.value = '';
      if (!file || !this.editingEffectTargetId) return;
      try {
        const dataUrl = await fileToMediaDataUrl(file, 160, 160);
        const fx = this.settings.customEffects?.[this.editingEffectTargetId];
        if (fx) {
          fx.image = dataUrl;
          this._renderAdminEffectList();
        }
      } catch (err) {
        this.showToast(err.message, 'error');
      }
    });

    document.getElementById('btn-admin-save').addEventListener('click', async () => {
      this.sound.playClick();
      const newSettings = {
        ...this.settings,
        initialHp: Number(document.getElementById('set-initial-hp').value) || 120,
        turnTimeSec: Number(document.getElementById('set-turn-time').value) || 25,
        gravity: Number(document.getElementById('set-gravity').value) || 320,
        maxWind: Number(document.getElementById('set-max-wind').value) || 70,
        overchargeHoldMs: Number(document.getElementById('set-overcharge-ms').value) || 1200,
        selectedStage: document.getElementById('set-admin-stage')?.value || 'random',
        selectedSeason: document.getElementById('set-admin-season')?.value || 'random',
        defaultEffectId: document.getElementById('set-admin-default-effect')?.value || '',
        suddenDeath: {
          ...this.settings.suddenDeath,
          enabled: document.getElementById('set-sd-enabled').checked,
          startTurn: Number(document.getElementById('set-sd-turn').value) || 14,
        },
        artifactStakes: document.getElementById('set-stakes-enabled').checked,
        coins: {
          ...this.settings.coins,
          win: Number(document.getElementById('set-coin-win').value) || 60,
        },
        cratesEnabled: document.getElementById('set-crates-enabled').checked,
        crateIntervalTurns: Number(document.getElementById('set-crate-interval').value) || 2,
        maxCratesOnField: Number(document.getElementById('set-crate-max').value) || 3,
        dropRates: {
          repair: Number(document.getElementById('rate-repair').value) || 0,
          mega: Number(document.getElementById('rate-mega').value) || 0,
          shield: Number(document.getElementById('rate-shield').value) || 0,
          swap: Number(document.getElementById('rate-swap').value) || 0,
          booby: Number(document.getElementById('rate-booby').value) || 0,
          double: Number(document.getElementById('rate-double').value) || 0,
        },
      };

      try {
        this.settings = await this.mp.saveSettings(newSettings);
        this.showToast('💾 บันทึกการตั้งค่าลง /gameSettings สำเร็จ!', 'success');
        modal.classList.add('hidden');
      } catch (err) {
        this.showToast(`บันทึกไม่สำเร็จ: ${err.message}`, 'error');
      }
    });

    document.getElementById('btn-admin-clear-rooms').addEventListener('click', async () => {
      if (!confirm('ยืนยันล้างห้องออนไลน์ที่ค้างอยู่ทั้งหมด?')) return;
      await this.mp.clearAllRooms();
      this.showToast('🧹 ล้างห้องค้างทั้งหมดแล้ว', 'success');
    });

    document.getElementById('btn-admin-reset-lb').addEventListener('click', async () => {
      if (!confirm('ยืนยันรีเซ็ตคะแนน Leaderboard ทั้งหมด?')) return;
      await this.mp.resetLeaderboard();
      this.leaderboardData = [];
      this._renderLeaderboardTable();
      this._renderAdminPlayerList();
      this.showToast('🗑️ รีเซ็ต Leaderboard เรียบร้อยแล้ว', 'warn');
    });

    document.getElementById('btn-admin-delete-all-players')?.addEventListener('click', async () => {
      if (!confirm('ยืนยันลบข้อมูลผู้เล่นทั้งหมดออกจากระบบ?')) return;
      await this.mp.deleteAllPlayers();
      this.leaderboardData = [];
      this._renderLeaderboardTable();
      this._renderAdminPlayerList();
      this.showToast('🗑️ ลบผู้เล่นทั้งหมดเรียบร้อยแล้ว', 'warn');
    });
  }

  _populateAdminForm(s) {
    document.getElementById('set-initial-hp').value = s.initialHp;
    document.getElementById('set-turn-time').value = s.turnTimeSec;
    document.getElementById('set-gravity').value = s.gravity;
    document.getElementById('set-max-wind').value = s.maxWind;
    document.getElementById('set-overcharge-ms').value = s.overchargeHoldMs || 1200;
    document.getElementById('set-sd-enabled').checked = !!s.suddenDeath?.enabled;
    document.getElementById('set-sd-turn').value = s.suddenDeath?.startTurn || 14;
    document.getElementById('set-stakes-enabled').checked = !!s.artifactStakes;
    document.getElementById('set-coin-win').value = s.coins?.win ?? 60;
    document.getElementById('set-crates-enabled').checked = !!s.cratesEnabled;
    document.getElementById('set-crate-interval').value = s.crateIntervalTurns;
    document.getElementById('set-crate-max').value = s.maxCratesOnField;

    const r = s.dropRates || DEFAULT_GAME_SETTINGS.dropRates;
    document.getElementById('rate-repair').value = r.repair;
    document.getElementById('rate-mega').value = r.mega;
    document.getElementById('rate-shield').value = r.shield;
    document.getElementById('rate-swap').value = r.swap;
    document.getElementById('rate-booby').value = r.booby;
    document.getElementById('rate-double').value = r.double;
    this._renderAdminVehicleList();
    this._renderAdminBulletList();
    this._renderAdminStageList();
    this._renderAdminEffectList();
    this._renderAdminHatList();
    this._renderAdminAudioSettings();
    this._renderAdminAllSfxList();
    this._renderAdminPlayerList();
  }

  /** สร้างตัวควบคุมไฟล์เสียง + ระดับเสียง + โหมดวนลูป/จำนวนครั้งที่ใช้ซ้ำได้ทุกที่ใน Admin */
  _buildAudioWidget(label, audioObj, onChanged, { allowLoop = true } = {}) {
    const wrap = document.createElement('div');
    wrap.className = 'admin-audio-inline';
    const hasAudio = !!(audioObj && audioObj.src);
    const mode = audioObj?.mode || 'count';
    const count = audioObj?.count || 1;
    const vol = audioObj?.volume ?? 0.75;

    wrap.innerHTML = `
      <span><strong>${label}:</strong> ${hasAudio ? '✅ มีเสียง' : '—'}</span>
      <button type="button" class="btn btn-secondary btn-xs btn-up-aud">🔊 อัปโหลด</button>
      ${hasAudio ? '<button type="button" class="btn btn-primary btn-xs btn-test-aud">▶️</button><button type="button" class="btn btn-danger btn-xs btn-clr-aud">✖</button>' : ''}
      <label style="font-size:0.72rem;display:inline-flex;align-items:center;gap:3px;">ดัง <input type="range" class="inp-aud-vol" min="0" max="1" step="0.05" value="${vol}" style="width:54px;" /></label>
      <select class="sel-aud-mode">
        <option value="count" ${mode === 'count' ? 'selected' : ''}>พูด/เล่นตามจำนวนครั้ง</option>
        ${allowLoop ? `<option value="loop" ${mode === 'loop' ? 'selected' : ''}>วนลูปตลอด</option>` : ''}
      </select>
      <input type="number" class="inp-aud-count" min="1" max="10" value="${count}" style="width:44px; ${mode === 'loop' ? 'display:none' : ''}" title="จำนวนครั้ง" />
    `;

    wrap.querySelector('.btn-up-aud').addEventListener('click', () => {
      this.editingAudioCallback = (src) => {
        audioObj.src = src;
        onChanged();
      };
      document.getElementById('input-admin-audio').click();
    });
    const testBtn = wrap.querySelector('.btn-test-aud');
    if (testBtn) testBtn.addEventListener('click', () => this.sound.playCustomAudio(audioObj));
    const clrBtn = wrap.querySelector('.btn-clr-aud');
    if (clrBtn) {
      clrBtn.addEventListener('click', () => {
        audioObj.src = '';
        onChanged();
      });
    }
    const volInp = wrap.querySelector('.inp-aud-vol');
    volInp?.addEventListener('input', () => {
      audioObj.volume = Math.max(0, Math.min(1, Number(volInp.value) || 0.75));
    });
    const modeSel = wrap.querySelector('.sel-aud-mode');
    const countInp = wrap.querySelector('.inp-aud-count');
    modeSel.addEventListener('change', () => {
      audioObj.mode = modeSel.value;
      countInp.style.display = audioObj.mode === 'loop' ? 'none' : '';
    });
    countInp.addEventListener('input', () => {
      audioObj.count = Math.max(1, Math.min(10, Number(countInp.value) || 1));
    });
    return wrap;
  }

  _renderAdminVehicleList() {
    const listEl = document.getElementById('admin-vehicle-list');
    if (!listEl) return;
    listEl.innerHTML = '';

    for (const v of Object.values(this.settings.vehicles || {})) {
      if (!v.sound) v.sound = { src: '', mode: 'count', count: 1 };
      const row = document.createElement('div');
      row.className = 'admin-vehicle-row';
      row.innerHTML = `
        <canvas width="76" height="62"></canvas>
        <div class="admin-vehicle-fields">
          <input type="text" data-k="name" value="${this._esc(v.name)}" style="width:92px" placeholder="ชื่อยาน" />
          <select data-k="shape">${Object.entries(VEHICLE_SHAPES).map(([k, l]) => `<option value="${k}" ${v.shape === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
          <select data-k="seat">${Object.entries(SEAT_TYPES).map(([k, l]) => `<option value="${k}" ${v.seat === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
          <select data-k="skill">${Object.entries(VEHICLE_SKILLS).map(([k, s]) => `<option value="${k}" ${v.skill === k ? 'selected' : ''}>${s.name}</option>`).join('')}</select>
          <select data-k="ultimate">${Object.entries(ULTIMATES).map(([k, u]) => `<option value="${k}" ${v.ultimate === k ? 'selected' : ''}>${u.name}</option>`).join('')}</select>
          <label>เร็ว <input type="number" step="0.1" min="0.5" max="2" data-k="speedMul" value="${v.speedMul ?? 1}" style="width:48px" /></label>
          <label>DMGคูณ <input type="number" step="0.05" min="0.5" max="2" data-k="damageMul" value="${v.damageMul ?? 1}" style="width:48px" /></label>
          <label>เกราะ% <input type="number" min="0" max="50" data-k="armorPct" value="${v.armorPct ?? 0}" style="width:46px" /></label>
          <label>หัวX <input type="number" data-k="headX" value="${v.headX ?? 0}" style="width:46px" /></label>
          <label>หัวY <input type="number" data-k="headY" value="${v.headY ?? -34}" style="width:48px" /></label>
          <label>ปืนX <input type="number" data-k="turretX" value="${v.turretX ?? 4}" style="width:46px" /></label>
          <label>ปืนY <input type="number" data-k="turretY" value="${v.turretY ?? -20}" style="width:48px" /></label>
          <button type="button" class="btn btn-secondary btn-xs btn-upload-vimg">🚗 ตัวรถ (.gif)</button>
          <button type="button" class="btn btn-secondary btn-xs btn-upload-timg">🔫 ตัวปืน (.gif)</button>
          ${!v.builtin ? '<button type="button" class="btn btn-danger btn-xs btn-del-v">🗑️</button>' : ''}
        </div>
      `;
      const prevCanvas = row.querySelector('canvas');
      this.renderer.drawVehiclePreview(prevCanvas, v, this.profile.avatar, { angle: 25 });

      row.querySelectorAll('[data-k]').forEach((inp) => {
        inp.addEventListener('input', () => {
          const k = inp.dataset.k;
          v[k] = inp.type === 'number' ? Number(inp.value) : inp.value;
          this.renderer.drawVehiclePreview(prevCanvas, v, this.profile.avatar, { angle: 25 });
        });
      });

      row.querySelector('.btn-upload-vimg').addEventListener('click', () => {
        this.editingVehicleTargetId = v.id;
        document.getElementById('input-admin-vehicle-img').click();
      });
      row.querySelector('.btn-upload-timg').addEventListener('click', () => {
        this.editingVehicleTargetId = v.id;
        document.getElementById('input-admin-turret-img').click();
      });

      row.querySelector('.admin-vehicle-fields').appendChild(
        this._buildAudioWidget('เสียงรถ', v.sound, () => this._renderAdminVehicleList())
      );

      const delBtn = row.querySelector('.btn-del-v');
      if (delBtn) {
        delBtn.addEventListener('click', () => {
          delete this.settings.vehicles[v.id];
          this._renderAdminVehicleList();
        });
      }
      listEl.appendChild(row);
    }
  }

  _renderAdminBulletList() {
    const listEl = document.getElementById('admin-bullet-list');
    if (!listEl) return;
    listEl.innerHTML = '';
    const bullets = Object.values(this.settings.customBullets || {});
    if (bullets.length === 0) {
      listEl.innerHTML = '<div style="font-size:0.76rem;color:#94a3b8;padding:4px;">ยังไม่มีกระสุนเพิ่มเอง — กด "➕ เพิ่มกระสุนใหม่" เพื่ออัปโหลดรูป/.gif ตั้งค่า Split/Area และเสียง</div>';
      return;
    }

    for (const b of bullets) {
      if (!b.sound) b.sound = { src: '', mode: 'count', count: 1 };
      const row = document.createElement('div');
      row.className = 'admin-vehicle-row';
      row.innerHTML = `
        <div class="bullet-preview-thumb">${b.image ? `<img src="${b.image}" alt="" />` : b.icon || '🎇'}</div>
        <div class="admin-vehicle-fields">
          <input type="text" data-k="name" value="${this._esc(b.name)}" style="width:92px" placeholder="ชื่อกระสุน" />
          <select data-k="shape">${Object.entries(BULLET_SHAPES).map(([k, l]) => `<option value="${k}" ${b.shape === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
          <label>DMG <input type="number" min="5" max="150" data-k="damage" value="${b.damage ?? 32}" style="width:48px" /></label>
          <label>รัศมี <input type="number" min="15" max="120" data-k="radius" value="${b.radius ?? 56}" style="width:48px" /></label>
          <label>วงกว้าง(x) <input type="number" step="0.1" min="0.5" max="2.5" data-k="areaMul" value="${b.areaMul ?? 1}" style="width:48px" /></label>
          <label>แตกกระจาย <input type="number" min="0" max="9" data-k="splitCount" value="${b.splitCount ?? 0}" style="width:44px" title="0 = ไม่แตก, 3/5/7 = แตกกลางอากาศ" /></label>
          <label>สี <input type="color" data-k="color" value="${b.color || '#f43f5e'}" /></label>
          <button type="button" class="btn btn-secondary btn-xs btn-upload-bimg">🖼️ รูป/.gif</button>
          <button type="button" class="btn btn-danger btn-xs btn-del-b">🗑️</button>
        </div>
      `;

      row.querySelectorAll('[data-k]').forEach((inp) => {
        inp.addEventListener('input', () => {
          const k = inp.dataset.k;
          b[k] = inp.type === 'number' ? Number(inp.value) : inp.value;
        });
      });

      row.querySelector('.btn-upload-bimg').addEventListener('click', () => {
        this.editingBulletTargetId = b.id;
        document.getElementById('input-admin-bullet-img').click();
      });
      row.querySelector('.btn-del-b').addEventListener('click', () => {
        delete this.settings.customBullets[b.id];
        this._renderAdminBulletList();
      });

      row.querySelector('.admin-vehicle-fields').appendChild(
        this._buildAudioWidget('เสียงกระสุน', b.sound, () => this._renderAdminBulletList())
      );

      listEl.appendChild(row);
    }
  }

  _renderAdminAudioSettings() {
    const missEl = document.getElementById('admin-miss-audio');
    if (missEl) {
      missEl.innerHTML = '';
      if (!this.settings.missSound) this.settings.missSound = { src: '', mode: 'count', count: 1 };
      missEl.appendChild(
        this._buildAudioWidget('💨 เสียงเมื่อยิงพลาด (Miss)', this.settings.missSound, () => this._renderAdminAudioSettings())
      );
    }

    const stageList = document.getElementById('admin-stage-audio-list');
    if (!stageList) return;
    stageList.innerHTML = '';
    if (!this.settings.stageAudio) this.settings.stageAudio = {};

    for (const st of FANTASY_STAGES) {
      if (!this.settings.stageAudio[st.id]) {
        this.settings.stageAudio[st.id] = {
          intro: { src: '', mode: 'count', count: 1 },
          bgm: { src: '', mode: 'loop', count: 1 },
        };
      }
      const sa = this.settings.stageAudio[st.id];
      const row = document.createElement('div');
      row.className = 'admin-audio-row';
      row.innerHTML = `<span style="min-width:165px;"><strong>${st.icon} ${this._esc(st.name)}</strong></span>`;
      row.appendChild(this._buildAudioWidget('ก่อนเข้าฉาก', sa.intro, () => this._renderAdminAudioSettings()));
      row.appendChild(this._buildAudioWidget('ในฉาก', sa.bgm, () => this._renderAdminAudioSettings()));
      stageList.appendChild(row);
    }
  }

  _renderAdminStageList() {
    const el = document.getElementById('admin-stage-list');
    if (!el) return;
    el.innerHTML = '';
    if (!this.settings.customStages) this.settings.customStages = {};
    for (const st of Object.values(this.settings.customStages)) {
      if (!st.sound) st.sound = { intro: { src: '', mode: 'count', count: 1, volume: 0.75 }, bgm: { src: '', mode: 'loop', count: 1, volume: 0.6 } };
      const row = document.createElement('div');
      row.className = 'admin-vehicle-row';
      row.innerHTML = `
        <div class="admin-vehicle-fields" style="flex:1">
          <input type="text" data-k="name" value="${this._esc(st.name)}" style="width:130px" placeholder="ชื่อด่าน" />
          <input type="text" data-k="icon" value="${this._esc(st.icon || '🗺️')}" style="width:44px" placeholder="ไอคอน" />
          <select data-k="defaultSeason">${Object.values(SEASONS).map((sn) => `<option value="${sn.id}" ${st.defaultSeason === sn.id ? 'selected' : ''}>${sn.icon} ${sn.name}</option>`).join('')}</select>
          <button type="button" class="btn btn-secondary btn-xs btn-up-st-bg">🖼️ พื้นหลัง ${st.bgImage ? '✅' : ''}</button>
          <button type="button" class="btn btn-secondary btn-xs btn-up-st-gnd">⛰️ พื้นดิน ${st.groundImage ? '✅' : ''}</button>
          <button type="button" class="btn btn-danger btn-xs btn-del-st">🗑️</button>
        </div>
      `;
      row.querySelector('[data-k="name"]').addEventListener('input', (e) => {
        st.name = e.target.value;
        this._populateLobbyPickers();
      });
      row.querySelector('[data-k="icon"]').addEventListener('input', (e) => { st.icon = e.target.value; });
      row.querySelector('[data-k="defaultSeason"]').addEventListener('change', (e) => { st.defaultSeason = e.target.value; });
      row.querySelector('.btn-up-st-bg').addEventListener('click', () => {
        this.editingStageTargetId = st.id;
        document.getElementById('input-admin-stage-bg').click();
      });
      row.querySelector('.btn-up-st-gnd').addEventListener('click', () => {
        this.editingStageTargetId = st.id;
        document.getElementById('input-admin-stage-ground').click();
      });
      row.querySelector('.btn-del-st').addEventListener('click', () => {
        delete this.settings.customStages[st.id];
        this._renderAdminStageList();
        this._populateLobbyPickers();
      });
      row.querySelector('.admin-vehicle-fields').appendChild(
        this._buildAudioWidget('เสียงเข้าด่าน', st.sound.intro, () => this._renderAdminStageList())
      );
      row.querySelector('.admin-vehicle-fields').appendChild(
        this._buildAudioWidget('เสียงในด่าน', st.sound.bgm, () => this._renderAdminStageList())
      );
      el.appendChild(row);
    }
  }

  _renderAdminEffectList() {
    const el = document.getElementById('admin-effect-list');
    if (!el) return;
    el.innerHTML = '';
    if (!this.settings.customEffects) this.settings.customEffects = {};
    for (const fx of Object.values(this.settings.customEffects)) {
      if (!fx.sound) fx.sound = { src: '', mode: 'count', count: 1, volume: 0.75 };
      const row = document.createElement('div');
      row.className = 'admin-vehicle-row';
      row.innerHTML = `
        <div class="admin-vehicle-fields" style="flex:1">
          <input type="text" data-k="name" value="${this._esc(fx.name)}" style="width:120px" placeholder="ชื่อเอฟเฟกต์" />
          <select data-k="layer">
            <option value="front" ${fx.layer === 'front' ? 'selected' : ''}>ด้านหน้าตัวละคร (Front)</option>
            <option value="back" ${fx.layer === 'back' ? 'selected' : ''}>ด้านหลังตัวละคร (Back)</option>
          </select>
          <label>X <input type="number" data-k="offsetX" value="${fx.offsetX || 0}" style="width:52px" /></label>
          <label>Y <input type="number" data-k="offsetY" value="${fx.offsetY || 0}" style="width:52px" /></label>
          <label>ขนาด <input type="number" step="0.1" min="0.4" max="2.5" data-k="scale" value="${fx.scale || 1}" style="width:52px" /></label>
          <label><input type="checkbox" data-k="affectsPlayer" ${fx.affectsPlayer ? 'checked' : ''} /> มีผลสเตตัส</label>
          <label>HP+ <input type="number" data-k="hpBonus" value="${fx.hpBonus || 0}" style="width:50px" /></label>
          <label>DMG% <input type="number" data-k="dmgPct" value="${fx.dmgPct || 0}" style="width:50px" /></label>
          <label>พิเศษ
            <select data-k="special">${Object.entries(GUNBOUND_SPECIALS).map(([k, sp]) => `<option value="${k}" ${fx.special === k ? 'selected' : ''}>${sp.icon} ${sp.name}</option>`).join('')}</select>
          </label>
          <button type="button" class="btn btn-secondary btn-xs btn-up-fx-img">✨ รูป/.gif ${fx.image ? '✅' : ''}</button>
          <button type="button" class="btn btn-danger btn-xs btn-del-fx">🗑️</button>
        </div>
      `;
      row.querySelector('[data-k="name"]').addEventListener('input', (e) => { fx.name = e.target.value; this._populateLobbyPickers(); });
      row.querySelector('[data-k="layer"]').addEventListener('change', (e) => { fx.layer = e.target.value; });
      row.querySelector('[data-k="offsetX"]').addEventListener('input', (e) => { fx.offsetX = Number(e.target.value) || 0; });
      row.querySelector('[data-k="offsetY"]').addEventListener('input', (e) => { fx.offsetY = Number(e.target.value) || 0; });
      row.querySelector('[data-k="scale"]').addEventListener('input', (e) => { fx.scale = Number(e.target.value) || 1; });
      row.querySelector('[data-k="affectsPlayer"]').addEventListener('change', (e) => { fx.affectsPlayer = e.target.checked; });
      row.querySelector('[data-k="hpBonus"]').addEventListener('input', (e) => { fx.hpBonus = Number(e.target.value) || 0; });
      row.querySelector('[data-k="dmgPct"]').addEventListener('input', (e) => { fx.dmgPct = Number(e.target.value) || 0; });
      row.querySelector('[data-k="special"]').addEventListener('change', (e) => { fx.special = e.target.value; });
      row.querySelector('.btn-up-fx-img').addEventListener('click', () => {
        this.editingEffectTargetId = fx.id;
        document.getElementById('input-admin-effect-img').click();
      });
      row.querySelector('.btn-del-fx').addEventListener('click', () => {
        delete this.settings.customEffects[fx.id];
        this._renderAdminEffectList();
        this._populateLobbyPickers();
      });
      row.querySelector('.admin-vehicle-fields').appendChild(
        this._buildAudioWidget('เสียงเอฟเฟกต์', fx.sound, () => this._renderAdminEffectList())
      );
      el.appendChild(row);
    }
  }

  _renderAdminHatList() {
    const el = document.getElementById('admin-hat-list');
    if (!el) return;
    el.innerHTML = '';
    if (!this.settings.hatOverrides) this.settings.hatOverrides = {};
    const hats = Object.values(ARTIFACT_CATALOG).filter((a) => a.slot === 'hat');
    for (const h of hats) {
      if (!this.settings.hatOverrides[h.id]) {
        this.settings.hatOverrides[h.id] = {
          base: h.base,
          price: h.price,
          offsetX: h.offsetX || 0,
          offsetY: h.offsetY || 0,
        };
      }
      const ov = this.settings.hatOverrides[h.id];
      const row = document.createElement('div');
      row.className = 'admin-vehicle-row';
      row.innerHTML = `
        <div class="admin-vehicle-fields" style="flex:1">
          <span style="min-width:170px;"><strong>${h.icon} ${this._esc(h.name)}</strong> (${h.stat})</span>
          <label>ค่าพลัง <input type="number" data-k="base" value="${ov.base}" style="width:58px" /></label>
          <label>ราคา <input type="number" data-k="price" value="${ov.price}" style="width:64px" /></label>
          <label>X <input type="number" data-k="offsetX" value="${ov.offsetX || 0}" style="width:52px" /></label>
          <label>Y <input type="number" data-k="offsetY" value="${ov.offsetY || 0}" style="width:52px" /></label>
        </div>
      `;
      ['base', 'price', 'offsetX', 'offsetY'].forEach((k) => {
        row.querySelector(`[data-k="${k}"]`).addEventListener('input', (e) => {
          ov[k] = Number(e.target.value) || 0;
          h[k] = ov[k];
        });
      });
      el.appendChild(row);
    }
  }

  _renderAdminAllSfxList() {
    const el = document.getElementById('admin-all-sfx-list');
    if (!el) return;
    el.innerHTML = '';
    if (!this.settings.sfx) this.settings.sfx = {};
    const labels = {
      engine: '🚗 เสียงเครื่องยนต์/เดินรถ',
      turret: '🎯 เสียงปรับมุมปืนก้ม-เงย',
      vehHit: '💥 เสียงรถโดนโจมตี/พัง',
      bulletSplit: '🔀 เสียงกระสุนแตกกระจาย (Split)',
      bulletSplash: '💣 เสียงกระสุนระเบิดวงกว้าง (Splash)',
      effectOn: '✨ เสียงเปิดเอฟเฟกต์ (หน้า/หลัง)',
      walkGround: '👣 เสียงเดินบนพื้นดิน',
      crateDrop: '🪂 เสียงไอเทมดรอปลงฉาก',
      cratePickup: '🎁 เสียงเก็บไอเทม/ได้เหรียญ',
      levelUp: '⬆️ เสียงอัปเลเวล / เลื่อนคลาส 1-3',
      marketBuy: '🛒 เสียงซื้อของในมาร์เก็ต',
      leaderboardOpen: '🏆 เสียงเปิดหน้าลีดเดอร์บอร์ด',
      chargeRing: '⚡ เสียงชาร์จเกจในปุ่มยิง',
      toastNotify: '🔔 เสียงแจ้งเตือนด้านล่าง',
      roomEvent: '🌐 เสียงสร้าง/เข้า/จบห้องออนไลน์',
      special_stun: '💫 สถานะ Stun',
      special_vampire: '🧛 สถานะ Vampire ดูดเลือด',
      special_freeze: '🧊 สถานะ Freeze แช่แข็ง',
      special_poison: '☠️ สถานะ Poison วางยาพิษ',
      special_pierce: '🗡️ สถานะ Armor Pierce ทะลุเกราะ',
      special_pushpull: '🧲 สถานะ Push/Pull ดึง-ผลัก',
      season_normal: '☀️ ฤดูกาลปกติ',
      season_thunderstorm: '⛈️ ฤดูกาลฟ้าร้องฟ้าผ่า',
      season_rain: '🌧️ ฤดูกาลฝนตก',
      season_snow: '❄️ ฤดูกาลหิมะตก',
      season_sandstorm: '🏜️ ฤดูกาลพายุทราย',
      season_gale: '💨 ฤดูกาลลมกรรโชกแรง',
      season_quake: '🌋 ฤดูกาลแผ่นดินไหว/พื้นทรุด',
      season_fog: '🌫️ ฤดูกาลหมอกหนาทึบ',
      season_hightide: '🌊 ฤดูกาลน้ำขึ้นฉับพลัน',
    };
    for (const [k, label] of Object.entries(labels)) {
      if (!this.settings.sfx[k]) this.settings.sfx[k] = { src: '', mode: 'count', count: 1, volume: 0.75 };
      const row = document.createElement('div');
      row.className = 'admin-audio-row';
      row.appendChild(this._buildAudioWidget(label, this.settings.sfx[k], () => this._renderAdminAllSfxList()));
      el.appendChild(row);
    }
  }

  _generateRandomPlayerName() {
    const prefixes = ['นักรบสายฟ้า', 'พลปืนเทพ', 'มังกรเหล็ก', 'ราชันย์รถถัง', 'อัศวินไซเบอร์', 'จอมแม่นปืน', 'เสือสมิง', 'พยัคฆ์เมฆา'];
    const blocked = ['ครูเดียว', 'krudeaw'];
    let name = '';
    do {
      const num = Math.floor(100 + Math.random() * 900);
      name = `${prefixes[Math.floor(Math.random() * prefixes.length)]}_${num}`;
    } while (blocked.some((b) => name.toLowerCase().includes(b.toLowerCase())));
    return name;
  }

  _renderAdminPlayerList() {
    const el = document.getElementById('admin-player-list');
    if (!el) return;
    const list = [...(this.leaderboardData || [])].sort(
      (a, b) => (b.level || 1) - (a.level || 1) || (b.winCoins || 0) - (a.winCoins || 0) || (b.score || 0) - (a.score || 0)
    );
    if (list.length === 0) {
      el.innerHTML = '<div style="font-size:0.8rem;color:#94a3b8;padding:8px;">ยังไม่มีรายชื่อผู้เล่นในระบบ</div>';
      return;
    }
    el.innerHTML = '';
    for (const p of list) {
      const lv = p.level || 1;
      const cls = getLevelClass(lv);
      const key = p.key || '';
      const row = document.createElement('div');
      row.className = 'admin-vehicle-row';
      row.innerHTML = `
        <div class="admin-vehicle-fields" style="flex:1;align-items:center;">
          <img class="lb-avatar" src="${p.avatar || createDefaultAvatar()}" alt="" />
          <strong style="min-width:120px;">${this._esc(p.name)}</strong>
          <span class="level-pill" style="border-color:${cls.color}">Lv.${lv} ${cls.icon}</span>
          <span style="font-size:0.78rem;color:#fde047;">🪙 ${p.winCoins ?? p.score ?? 0}</span>
          <span style="font-size:0.75rem;color:#94a3b8;">W:${p.wins || 0} / L:${p.losses || 0}</span>
          <span class="spacer"></span>
          <button type="button" class="btn btn-danger btn-xs btn-del-player">🗑️ ลบ</button>
        </div>
      `;
      row.querySelector('.btn-del-player').addEventListener('click', async () => {
        if (!key) return;
        await this.mp.deletePlayer(key);
        this.leaderboardData = this.leaderboardData.filter((item) => item.key !== key);
        this._renderLeaderboardTable();
        this._renderAdminPlayerList();
        this.showToast(`🗑️ ลบผู้เล่น "${p.name}" แล้ว`, 'warn');
      });
      el.appendChild(row);
    }
  }

  // ==========================================================================
  // LEADERBOARD
  // ==========================================================================
  _bindLeaderboardUI() {
    const modal = document.getElementById('modal-leaderboard');
    document.getElementById('btn-open-leaderboard').addEventListener('click', () => {
      this.sound.playClick();
      this._playSfx('leaderboardOpen');
      modal.classList.remove('hidden');
      this._renderLeaderboardTable();
    });
    document.getElementById('btn-close-leaderboard').addEventListener('click', () => modal.classList.add('hidden'));

    const tabs = document.querySelectorAll('.lb-tab');
    tabs.forEach((tab) => {
      tab.addEventListener('click', () => {
        this.sound.playClick();
        this.lbFilter = tab.dataset.filter;
        tabs.forEach((t) => t.classList.toggle('active', t.dataset.filter === this.lbFilter));
        this._renderLeaderboardTable();
      });
    });
  }

  _renderLeaderboardTable() {
    const tbody = document.getElementById('leaderboard-tbody');
    const lobbyTbody = document.getElementById('lobby-leaderboard-tbody');
    const rows = this.leaderboardData
      .map((item) => {
        const w = this.lbFilter === '1v1' ? item.wins1v1 || 0 : this.lbFilter === '2v2' ? item.wins2v2 || 0 : item.wins || 0;
        const l = this.lbFilter === '1v1' ? item.losses1v1 || 0 : this.lbFilter === '2v2' ? item.losses2v2 || 0 : item.losses || 0;
        const total = w + l;
        const winRate = total > 0 ? Math.round((w / total) * 100) : 0;
        return { ...item, displayW: w, displayL: l, total, winRate };
      })
      .filter((r) => this.lbFilter === 'all' || r.total > 0)
      .sort((a, b) => (b.level || 1) - (a.level || 1) || (b.winCoins || 0) - (a.winCoins || 0) || (b.score || 0) - (a.score || 0));

    if (rows.length === 0) {
      const emptyMsg = 'ยังไม่มีประวัติการแข่งขันในโหมดนี้ — ลองเล่นสักเกมเลย!';
      if (tbody) tbody.innerHTML = `<tr><td colspan="6" class="lb-empty">${emptyMsg}</td></tr>`;
      if (lobbyTbody) lobbyTbody.innerHTML = `<tr><td colspan="4" class="lb-empty">${emptyMsg}</td></tr>`;
      return;
    }

    const artBadges = (arts) => {
      if (!arts) return '';
      return Object.values(arts)
        .filter((a) => a && ARTIFACT_CATALOG[a.base])
        .map((a) => `${ARTIFACT_CATALOG[a.base].icon}+${a.level || 0}`)
        .join(' ');
    };

    if (tbody) {
      tbody.innerHTML = rows
        .slice(0, 50)
        .map((r, i) => {
          const lv = r.level || 1;
          const cls = getLevelClass(lv);
          return `
        <tr>
          <td><strong>${i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : i + 1}</strong></td>
          <td>
            <div class="lb-player-cell">
              <img class="lb-avatar" src="${r.avatar || createDefaultAvatar()}" alt="" />
              <span><strong>${this._esc(r.name)}</strong> <small>${artBadges(r.artifacts)}</small></span>
            </div>
          </td>
          <td><span class="level-pill" style="border-color:${cls.color}">Lv.${lv} ${cls.icon} ${cls.name}</span></td>
          <td><span style="color:#4ade80">${r.displayW}</span> / <span style="color:#fb7185">${r.displayL}</span></td>
          <td>${r.winRate}%</td>
          <td><strong style="color:#fde047">🪙 ${r.winCoins ?? r.score ?? 0}</strong></td>
        </tr>`;
        })
        .join('');
    }

    if (lobbyTbody) {
      lobbyTbody.innerHTML = rows
        .slice(0, 12)
        .map((r, i) => {
          const lv = r.level || 1;
          const cls = getLevelClass(lv);
          return `
        <tr>
          <td><strong>${i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : i + 1}</strong></td>
          <td>
            <div class="lb-player-cell">
              <img class="lb-avatar" src="${r.avatar || createDefaultAvatar()}" alt="" />
              <span><strong>${this._esc(r.name)}</strong> <small>${artBadges(r.artifacts)}</small></span>
            </div>
          </td>
          <td><span class="level-pill" style="border-color:${cls.color}">Lv.${lv} ${cls.icon}</span></td>
          <td><strong style="color:#fde047">🪙 ${r.winCoins ?? r.score ?? 0}</strong></td>
        </tr>`;
        })
        .join('');
    }
  }

  _esc(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
}

window.addEventListener('DOMContentLoaded', () => {
  window.__artilleryApp = new ArtilleryArenaApp();
});
