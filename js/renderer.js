/**
 * ============================================================================
 * js/renderer.js
 * วาดฉาก HTML5 Canvas 2D ทั้งหมด:
 * - ท้องฟ้า/สภาพอากาศแฟนตาซี 10 ด่าน, พื้นดินระเบิดแหว่ง, น้ำ/ลาวาหนุนสูง (Sudden Death)
 * - พาหนะ 4 แบบ + ยานที่ Admin สร้างเอง (ตัวถังวาดเอง หรือรูปที่อัปโหลด)
 * - ที่นั่งคนขับ open / dome / throne + หัวผู้เล่นพลิกซ้ายขวา + แผลหัวปูดหัวโน
 * - หมวก/มงกุฎ, กรอบรูป, ฉายาและระดับตีบวก
 * - เอฟเฟกต์สกิลยาน (Hover, Heavy Armor, Wind Cutter, Scavenger Radar, Turbo Thruster)
 * - กระสุนหลายรูปทรง, อุกกาบาต, เลเซอร์, ระเบิด, พาร์ติเคิล และ Cut-in ท่าไม้ตาย
 * ============================================================================
 */

import {
  WORLD_WIDTH,
  WORLD_HEIGHT,
  WATER_LEVEL,
  CRATE_TYPES,
  WEAPONS,
  FANTASY_STAGES,
  ARTIFACT_CATALOG,
} from './physics-weapons.js?v=step9';
import { drawInjuryOverlay } from './avatar-camera.js?v=step9';

const TEAM_COLORS = {
  alpha: { main: '#3b82f6', light: '#93c5fd' },
  beta: { main: '#f43f5e', light: '#fda4af' },
};

export class GameRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.imageCache = new Map();
    this.highVfx = true;

    this.clouds = Array.from({ length: 7 }, (_, i) => ({
      x: i * 220 + 60,
      y: 75 + (i % 3) * 48,
      scale: 0.75 + (i % 4) * 0.22,
    }));
    this.stars = Array.from({ length: 56 }, (_, i) => ({
      x: (i * 197) % WORLD_WIDTH,
      y: ((i * 89) % 260) + 12,
      r: i % 3 === 0 ? 2.0 : 1.1,
      phase: i * 0.7,
    }));
    this.weatherDrops = Array.from({ length: 85 }, (_, i) => ({
      x: (i * 173) % WORLD_WIDTH,
      y: (i * 97) % WORLD_HEIGHT,
      speed: 0.65 + (i % 5) * 0.25,
      size: 2.5 + (i % 4) * 1.4,
      phase: i * 0.83,
    }));

    this.scale = 1;
    this.offsetX = 0;
    this.offsetY = 0;
    this.cam = { x: WORLD_WIDTH / 2, y: WORLD_HEIGHT / 2, zoom: 1 };
    this.resize();
  }

  resetCamera() {
    this.cam = { x: WORLD_WIDTH / 2, y: WORLD_HEIGHT / 2, zoom: 1 };
  }

  /**
   * ตรึงจอไว้ตรงกลางเป็นหลัก และแพนตามเฉพาะกระสุนที่ผู้เล่นหรือบอทยิงออกไปเท่านั้น
   * (ไม่จับภาพอุกกาบาตหรือเหตุการณ์อื่นนอกเหนือจากกระสุนที่ยิง)
   */
  updateCamera(state, dt) {
    let tx = WORLD_WIDTH / 2;
    let ty = WORLD_HEIGHT / 2;
    let tz = 1.0;
    let speed = 5.0;

    // หาเฉพาะกระสุนที่ยิงโดยผู้เล่นหรือบอทในแมตช์ (ไม่รวมอุกกาบาต/สิ่งอื่น)
    const trackedProj = (state.projectiles || []).find(
      (p) => p.shooterId && p.shooterId !== 'meteor' && state.players?.some((pl) => pl.id === p.shooterId)
    );

    if (trackedProj) {
      tx = Math.max(120, Math.min(WORLD_WIDTH - 120, trackedProj.x));
      ty = Math.min(WORLD_HEIGHT - 150, trackedProj.y); // แพนตามได้แม้ลอยเลยขอบบน
      tz = 1.24;
      speed = 8.0;
    } else if (state.impactFocus && state.impactFocus.timer > 0) {
      tx = Math.max(180, Math.min(WORLD_WIDTH - 180, state.impactFocus.x));
      ty = Math.max(180, Math.min(WORLD_HEIGHT - 150, state.impactFocus.y));
      tz = 1.26;
      speed = 6.5;
    }

    const alpha = Math.min(1, dt * speed);
    this.cam.x += (tx - this.cam.x) * alpha;
    this.cam.y += (ty - this.cam.y) * alpha;
    this.cam.zoom += (tz - this.cam.zoom) * alpha;
  }

  /** ปรับขนาด Canvas ตามหน้าจอ + DevicePixelRatio */
  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.canvas.width = Math.floor(w * dpr);
    this.canvas.height = Math.floor(h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.scale = Math.min(w / WORLD_WIDTH, h / WORLD_HEIGHT);
    this.offsetX = (w - WORLD_WIDTH * this.scale) / 2;
    this.offsetY = (h - WORLD_HEIGHT * this.scale) / 2;
  }

  /** แคชรูป (Base64 / URL / .gif) พร้อมตั้ง crossOrigin='anonymous' และต่อเข้า hidden DOM เพื่อให้ .gif ขยับได้ */
  _img(src) {
    if (!src) return null;
    let entry = this.imageCache.get(src);
    if (!entry) {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      entry = { img, failed: false };
      img.onerror = () => {
        entry.failed = true;
      };
      img.src = src;
      // หากเป็น .gif ให้แนบเข้า DOM ที่ซ่อนไว้เพื่อไม่ให้เบราว์เซอร์หยุดเล่นเฟรม GIF
      if (src.startsWith('data:image/gif') || /\.gif(\?|$)/i.test(src)) {
        if (!this._gifBin) {
          this._gifBin = document.createElement('div');
          this._gifBin.style.cssText = 'position:fixed;left:-9999px;top:-9999px;width:2px;height:2px;opacity:0.001;pointer-events:none;overflow:hidden;';
          document.body.appendChild(this._gifBin);
        }
        img.style.cssText = 'width:1px;height:1px;';
        this._gifBin.appendChild(img);
      }
      this.imageCache.set(src, entry);
      if (this.imageCache.size > 120) {
        const firstKey = this.imageCache.keys().next().value;
        const old = this.imageCache.get(firstKey);
        if (old?.img?.parentNode) old.img.parentNode.removeChild(old.img);
        this.imageCache.delete(firstKey);
      }
    }
    if (entry.failed) return null;
    return entry.img.complete && entry.img.naturalWidth > 0 ? entry.img : null;
  }

  // ==========================================================================
  // MAIN RENDER
  // ==========================================================================
  render(state, timeSec) {
    const ctx = this.ctx;
    const cw = this.canvas.clientWidth || window.innerWidth;
    const ch = this.canvas.clientHeight || window.innerHeight;
    const stage = state.stage || FANTASY_STAGES[0];
    const waterLevel = state.waterLevel ?? WATER_LEVEL;

    ctx.fillStyle = stage.palette.skyTop || '#070b14';
    ctx.fillRect(0, 0, cw, ch);

    ctx.save();
    const shake = state.screenShake > 0 ? state.screenShake * 10 : 0;
    const viewScale = this.scale * this.cam.zoom;
    const tx = cw / 2 - this.cam.x * viewScale + (Math.random() - 0.5) * shake;
    const ty = ch / 2 - this.cam.y * viewScale + (Math.random() - 0.5) * shake;
    ctx.translate(tx, ty);
    ctx.scale(viewScale, viewScale);
    ctx.beginPath();
    ctx.rect(-500, -1400, WORLD_WIDTH + 1000, WORLD_HEIGHT + 1500);
    ctx.clip();

    this._drawSkyAndBackdrop(ctx, state.wind, timeSec, stage);
    if (state.terrain) ctx.drawImage(state.terrain.canvas, 0, 0);
    this._drawWater(ctx, timeSec, stage, waterLevel, state.suddenDeath);

    for (const crate of state.crates) {
      if (!crate.collected) this._drawCrate(ctx, crate, timeSec, state.crateMeta);
    }

    const active = state.players[state.activeTurnIndex];
    if (active && active.alive && state.phase === 'aiming') {
      this._drawRadarSweep(ctx, active, state.crates, timeSec);
      this._drawAimGuide(ctx, active, state.selectedWeapon, state.chargePower, state.ultArmed);
    }

    for (let i = 0; i < state.players.length; i++) {
      const p = state.players[i];
      if (p.alive) this._drawPlayer(ctx, p, i === state.activeTurnIndex, timeSec, state.hatOverrides);
    }

    for (const proj of state.projectiles) this._drawProjectile(ctx, proj, timeSec);
    for (const beam of state.beams) this._drawLaserBeam(ctx, beam);
    for (const exp of state.explosions) this._drawExplosion(ctx, exp);

    for (const pt of state.particles) {
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    this._drawWeatherOverlay(ctx, stage, state.wind, timeSec, state.season);

    for (const ft of state.floatingTexts) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, ft.life / 0.6));
      ctx.font = `800 ${ft.size || 18}px system-ui, "Noto Sans Thai", sans-serif`;
      ctx.textAlign = 'center';
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(0,0,0,0.85)';
      ctx.strokeText(ft.text, ft.x, ft.y);
      ctx.fillStyle = ft.color || '#fff';
      ctx.fillText(ft.text, ft.x, ft.y);
      ctx.restore();
    }
    ctx.restore();

    // Cut-in ท่าไม้ตาย (วาดทับเต็มจอในพิกัดหน้าจอ)
    if (state.cutIn) this._drawCutIn(ctx, state.cutIn, cw, ch);
  }

  // ==========================================================================
  // BACKGROUND / WEATHER
  // ==========================================================================
  _drawSkyAndBackdrop(ctx, wind, timeSec, stage) {
    const pal = stage.palette;
    // เติมสีท้องฟ้าด้านบนสุดเผื่อกล้องแพนตามกระสุนที่ลอยสูงเกิน y = 0
    ctx.fillStyle = pal.skyTop;
    ctx.fillRect(-500, -1400, WORLD_WIDTH + 1000, 1450);

    const sky = ctx.createLinearGradient(0, 0, 0, WORLD_HEIGHT);
    sky.addColorStop(0, pal.skyTop);
    sky.addColorStop(0.55, pal.skyMid);
    sky.addColorStop(1, pal.skyBot);
    ctx.fillStyle = sky;
    ctx.fillRect(-500, 0, WORLD_WIDTH + 1000, WORLD_HEIGHT);

    // หากด่านมีรูปพื้นหลังกำหนดเอง (.gif / PNG / WebP) ให้วาดเต็มฉาก
    const customBg = stage?.bgImage ? this._img(stage.bgImage) : null;
    if (customBg) {
      ctx.drawImage(customBg, 0, 0, WORLD_WIDTH, WORLD_HEIGHT);
    }

    if (pal.celestial !== 'rainbow' && pal.celestial !== 'twin_suns') {
      for (const s of this.stars) {
        const a = 0.3 + 0.55 * Math.sin(timeSec * 2.2 + s.phase);
        ctx.fillStyle = `rgba(241,245,249,${Math.max(0, a).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.save();
    const glow = (x, y, r, c0, c1) => {
      const g = ctx.createRadialGradient(x, y, r * 0.1, x, y, r);
      g.addColorStop(0, c0);
      g.addColorStop(0.5, c1);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    };

    switch (pal.celestial) {
      case 'aurora':
        for (let band = 0; band < 3; band++) {
          ctx.beginPath();
          const baseY = 95 + band * 42;
          ctx.moveTo(0, baseY);
          for (let x = 0; x <= WORLD_WIDTH; x += 60) {
            ctx.lineTo(x, baseY + Math.sin(x * 0.006 + timeSec * (0.9 + band * 0.3) + band) * 32);
          }
          ctx.strokeStyle = ['rgba(52,211,153,0.28)', 'rgba(56,189,248,0.25)', 'rgba(192,132,252,0.22)'][band];
          ctx.lineWidth = 34;
          ctx.stroke();
        }
        break;
      case 'blood_eclipse':
        glow(1080, 145, 150, 'rgba(244,63,94,0.95)', 'rgba(225,29,72,0.4)');
        ctx.fillStyle = '#09040e';
        ctx.beginPath();
        ctx.arc(1080, 145, 48, 0, Math.PI * 2);
        ctx.fill();
        break;
      case 'twin_suns':
        glow(1090, 120, 110, 'rgba(254,249,195,0.95)', 'rgba(251,191,36,0.4)');
        glow(985, 165, 65, 'rgba(254,249,195,0.95)', 'rgba(251,191,36,0.4)');
        break;
      case 'rainbow':
        ['#f87171', '#fb923c', '#facc15', '#4ade80', '#38bdf8', '#a855f7'].forEach((c, i) => {
          ctx.strokeStyle = c;
          ctx.globalAlpha = 0.22;
          ctx.lineWidth = 10;
          ctx.beginPath();
          ctx.arc(700, 480, 420 - i * 11, Math.PI, 0);
          ctx.stroke();
        });
        ctx.globalAlpha = 1;
        break;
      case 'moon_giant':
        glow(1110, 150, 140, 'rgba(209,250,229,0.95)', 'rgba(52,211,153,0.25)');
        break;
      case 'lightning':
        if ((timeSec * 0.7) % 4.5 < 0.14) {
          ctx.fillStyle = 'rgba(224,242,254,0.22)';
          ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
          ctx.strokeStyle = '#e0f2fe';
          ctx.lineWidth = 3.5;
          ctx.shadowColor = '#38bdf8';
          ctx.shadowBlur = 16;
          const lx = 300 + ((Math.floor(timeSec) * 317) % 850);
          ctx.beginPath();
          ctx.moveTo(lx, 0);
          ctx.lineTo(lx - 28, 120);
          ctx.lineTo(lx + 18, 220);
          ctx.lineTo(lx - 22, 360);
          ctx.stroke();
        }
        break;
      default:
        glow(1140, 135, 98, 'rgba(255,247,237,0.92)', 'rgba(253,186,116,0.32)');
    }
    ctx.restore();

    ctx.fillStyle = pal.mountain;
    ctx.beginPath();
    ctx.moveTo(0, WORLD_HEIGHT);
    [[0, 440], [220, 315], [440, 420], [680, 285], [920, 410], [1180, 305], [WORLD_WIDTH, 415]].forEach(([x, y]) =>
      ctx.lineTo(x, y)
    );
    ctx.lineTo(WORLD_WIDTH, WORLD_HEIGHT);
    ctx.closePath();
    ctx.fill();

    for (const c of this.clouds) {
      c.x += wind * 0.014;
      if (c.x > WORLD_WIDTH + 120) c.x = -120;
      if (c.x < -120) c.x = WORLD_WIDTH + 120;
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.scale(c.scale, c.scale);
      ctx.fillStyle = pal.celestial === 'lightning' ? 'rgba(15,23,42,0.52)' : 'rgba(241,245,249,0.18)';
      ctx.beginPath();
      ctx.arc(0, 0, 26, 0, Math.PI * 2);
      ctx.arc(28, -8, 32, 0, Math.PI * 2);
      ctx.arc(60, 0, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  _drawWater(ctx, timeSec, stage, level, suddenDeath) {
    ctx.save();
    ctx.fillStyle = stage?.palette?.water || 'rgba(14,116,144,0.68)';
    ctx.beginPath();
    ctx.moveTo(0, WORLD_HEIGHT);
    for (let x = 0; x <= WORLD_WIDTH; x += 28) {
      ctx.lineTo(x, level + Math.sin(x * 0.025 + timeSec * 3.5) * (suddenDeath ? 6 : 4));
    }
    ctx.lineTo(WORLD_WIDTH, WORLD_HEIGHT);
    ctx.closePath();
    ctx.fill();
    if (suddenDeath) {
      ctx.strokeStyle = `rgba(254, 202, 202, ${(0.5 + 0.3 * Math.sin(timeSec * 6)).toFixed(2)})`;
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    ctx.restore();

    // หมอกหนาทึบ (Dense Fog) ตามฤดูกาล
    if (season?.fog || season?.id === 'fog') {
      ctx.save();
      const fogGrad = ctx.createLinearGradient(0, 120, 0, WORLD_HEIGHT);
      fogGrad.addColorStop(0, 'rgba(226, 232, 240, 0.14)');
      fogGrad.addColorStop(0.5, 'rgba(203, 213, 225, 0.38)');
      fogGrad.addColorStop(1, 'rgba(148, 163, 184, 0.52)');
      ctx.fillStyle = fogGrad;
      ctx.fillRect(-400, 0, WORLD_WIDTH + 800, WORLD_HEIGHT);
      ctx.restore();
    }
  }

  _drawWeatherOverlay(ctx, stage, wind, timeSec, season) {
    if (!this.highVfx) return;
    const sId = season?.id || stage.season || 'normal';
    const type =
      sId === 'thunderstorm' || sId === 'rain'
        ? 'storm'
        : sId === 'snow'
        ? 'blizzard'
        : sId === 'sandstorm'
        ? 'sandstorm'
        : stage.weather;
    const color = stage.palette.particle || '#ffffff';
    const wrapX = (d) => {
      if (d.x > WORLD_WIDTH + 30) d.x -= WORLD_WIDTH + 60;
      if (d.x < -30) d.x += WORLD_WIDTH + 60;
    };

    ctx.save();
    for (const d of this.weatherDrops) {
      if (type === 'storm') {
        d.x += (wind * 0.08 + 2.5) * d.speed;
        d.y += 15 * d.speed;
        if (d.y > WORLD_HEIGHT) { d.y = -20; d.x = Math.random() * WORLD_WIDTH; }
        wrapX(d);
        ctx.strokeStyle = 'rgba(186,230,253,0.5)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(d.x, d.y);
        ctx.lineTo(d.x + wind * 0.09 + 3, d.y + 18);
        ctx.stroke();
      } else if (type === 'blizzard') {
        d.x += (wind * 0.08 + Math.sin(timeSec * 2 + d.phase) * 1.4) * d.speed;
        d.y += 3.8 * d.speed;
        if (d.y > WORLD_HEIGHT) { d.y = -10; d.x = Math.random() * WORLD_WIDTH; }
        wrapX(d);
        ctx.fillStyle = 'rgba(255,255,255,0.82)';
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.size * 0.7, 0, Math.PI * 2);
        ctx.fill();
      } else if (type === 'sakura' || type === 'leaves') {
        d.x += (wind * 0.05 + Math.sin(timeSec * 2.5 + d.phase) * 1.6) * d.speed;
        d.y += 1.9 * d.speed;
        if (d.y > WORLD_HEIGHT) { d.y = -12; d.x = Math.random() * WORLD_WIDTH; }
        wrapX(d);
        ctx.save();
        ctx.translate(d.x, d.y);
        ctx.rotate(timeSec * 2 + d.phase);
        ctx.fillStyle = type === 'sakura' ? 'rgba(251,207,232,0.85)' : 'rgba(251,146,60,0.85)';
        ctx.beginPath();
        ctx.ellipse(0, 0, d.size * 1.2, d.size * 0.55, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (type === 'embers' || type === 'eclipse') {
        d.x += (wind * 0.03 + Math.sin(timeSec * 3 + d.phase) * 1.1) * d.speed;
        d.y -= 2.4 * d.speed;
        if (d.y < -15) { d.y = WORLD_HEIGHT + 10; d.x = Math.random() * WORLD_WIDTH; }
        wrapX(d);
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.size * 0.6, 0, Math.PI * 2);
        ctx.fill();
      } else if (type === 'sandstorm') {
        const dir = wind >= 0 ? 1 : -1;
        d.x += (dir * 9 + wind * 0.09) * d.speed;
        d.y += Math.sin(timeSec * 4 + d.phase) * 0.8;
        wrapX(d);
        ctx.strokeStyle = 'rgba(253,230,138,0.32)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(d.x, d.y);
        ctx.lineTo(d.x + dir * 24, d.y);
        ctx.stroke();
      } else {
        d.x += (wind * 0.02 + Math.cos(timeSec + d.phase) * 0.9) * d.speed;
        d.y += Math.sin(timeSec * 1.8 + d.phase) * 0.9;
        wrapX(d);
        ctx.globalAlpha = 0.4 + 0.6 * Math.abs(Math.sin(timeSec * 2.5 + d.phase));
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.size * 0.65, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    }
    ctx.restore();

    // หมอกหนาทึบ (Dense Fog) ตามฤดูกาล
    if (season?.fog || season?.id === 'fog') {
      ctx.save();
      const fogGrad = ctx.createLinearGradient(0, 120, 0, WORLD_HEIGHT);
      fogGrad.addColorStop(0, 'rgba(226, 232, 240, 0.14)');
      fogGrad.addColorStop(0.5, 'rgba(203, 213, 225, 0.38)');
      fogGrad.addColorStop(1, 'rgba(148, 163, 184, 0.52)');
      ctx.fillStyle = fogGrad;
      ctx.fillRect(-400, 0, WORLD_WIDTH + 800, WORLD_HEIGHT);
      ctx.restore();
    }
  }

  // ==========================================================================
  // CRATES / AIM / RADAR
  // ==========================================================================
  _drawCrate(ctx, crate, timeSec, crateMeta) {
    const meta = crateMeta?.[crate.type] || CRATE_TYPES[crate.type] || CRATE_TYPES.repair;
    const color = meta.color || '#22d3ee';
    ctx.save();
    ctx.translate(crate.x, crate.y);

    if (!crate.landed) {
      ctx.rotate(Math.sin(timeSec * 4 + crate.x) * 0.14);
      ctx.strokeStyle = 'rgba(241,245,249,0.75)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-12, -14); ctx.lineTo(-22, -40);
      ctx.moveTo(12, -14); ctx.lineTo(22, -40);
      ctx.moveTo(0, -14); ctx.lineTo(0, -44);
      ctx.stroke();
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(0, -38, 24, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.stroke();
    }

    const pulse = 0.8 + 0.2 * Math.sin(timeSec * 5);
    ctx.shadowColor = color;
    ctx.shadowBlur = this.highVfx ? 12 * pulse : 0;
    ctx.fillStyle = '#1e293b';
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(-16, -16, 32, 32, 6);
    ctx.fill();
    ctx.stroke();
    ctx.shadowBlur = 0;

    const img = this._img(meta.image);
    if (img) {
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(-14, -14, 28, 28, 5);
      ctx.clip();
      ctx.drawImage(img, -14, -14, 28, 28);
      ctx.restore();
    } else {
      ctx.font = '18px system-ui, "Segoe UI Emoji", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(meta.icon || '🎁', 0, 1);
    }
    ctx.restore();

    // หมอกหนาทึบ (Dense Fog) ตามฤดูกาล
    if (season?.fog || season?.id === 'fog') {
      ctx.save();
      const fogGrad = ctx.createLinearGradient(0, 120, 0, WORLD_HEIGHT);
      fogGrad.addColorStop(0, 'rgba(226, 232, 240, 0.14)');
      fogGrad.addColorStop(0.5, 'rgba(203, 213, 225, 0.38)');
      fogGrad.addColorStop(1, 'rgba(148, 163, 184, 0.52)');
      ctx.fillStyle = fogGrad;
      ctx.fillRect(-400, 0, WORLD_WIDTH + 800, WORLD_HEIGHT);
      ctx.restore();
    }
  }

  _drawRadarSweep(ctx, player, crates, timeSec) {
    if (player.vdef?.skill !== 'radar') return;
    const live = crates.filter((c) => !c.collected);
    ctx.save();
    ctx.setLineDash([4, 6]);
    ctx.strokeStyle = 'rgba(74, 222, 128, 0.55)';
    ctx.lineWidth = 1.5;
    for (const c of live) {
      ctx.beginPath();
      ctx.moveTo(player.x, player.y - 20);
      ctx.lineTo(c.x, c.y);
      ctx.stroke();
      const r = 18 + ((timeSec * 30) % 18);
      ctx.beginPath();
      ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();

    // หมอกหนาทึบ (Dense Fog) ตามฤดูกาล
    if (season?.fog || season?.id === 'fog') {
      ctx.save();
      const fogGrad = ctx.createLinearGradient(0, 120, 0, WORLD_HEIGHT);
      fogGrad.addColorStop(0, 'rgba(226, 232, 240, 0.14)');
      fogGrad.addColorStop(0.5, 'rgba(203, 213, 225, 0.38)');
      fogGrad.addColorStop(1, 'rgba(148, 163, 184, 0.52)');
      ctx.fillStyle = fogGrad;
      ctx.fillRect(-400, 0, WORLD_WIDTH + 800, WORLD_HEIGHT);
      ctx.restore();
    }
  }

  _drawAimGuide(ctx, player, weaponId, chargePower, ultArmed) {
    const facing = player.facing >= 0 ? 1 : -1;
    const rad = (player.angle * Math.PI) / 180;
    const dirX = Math.cos(rad) * facing;
    const dirY = -Math.sin(rad);
    const ox = player.x;
    const oy = player.y - 20;
    const weapon = WEAPONS[weaponId] || WEAPONS.cannon;

    // เส้นไกด์ยืด-หดตามเปอร์เซ็นต์ที่กำลังชาร์จแบบ Real-time
    const len = weapon.isBeam ? 220 : 50 + (chargePower || 0) * 1.6;
    const pct = chargePower || 0;
    const color = ultArmed
      ? 'rgba(232, 121, 249, 0.9)'
      : weapon.isBeam
      ? 'rgba(56,189,248,0.8)'
      : pct > 75
      ? 'rgba(239,68,68,0.85)'
      : pct > 35
      ? 'rgba(245,158,11,0.85)'
      : 'rgba(74,222,128,0.8)';

    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = ultArmed ? 3.5 : 2.2;
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.moveTo(ox + dirX * 26, oy + dirY * 26);
    ctx.lineTo(ox + dirX * (26 + len), oy + dirY * (26 + len));
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(ox + dirX * (26 + len), oy + dirY * (26 + len), 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // หมอกหนาทึบ (Dense Fog) ตามฤดูกาล
    if (season?.fog || season?.id === 'fog') {
      ctx.save();
      const fogGrad = ctx.createLinearGradient(0, 120, 0, WORLD_HEIGHT);
      fogGrad.addColorStop(0, 'rgba(226, 232, 240, 0.14)');
      fogGrad.addColorStop(0.5, 'rgba(203, 213, 225, 0.38)');
      fogGrad.addColorStop(1, 'rgba(148, 163, 184, 0.52)');
      ctx.fillStyle = fogGrad;
      ctx.fillRect(-400, 0, WORLD_WIDTH + 800, WORLD_HEIGHT);
      ctx.restore();
    }
  }

  // ==========================================================================
  // PLAYER / VEHICLE / HEAD
  // ==========================================================================
  _drawCustomEffect(ctx, ef, timeSec) {
    if (!ef) return;
    const ex = Number(ef.offsetX || 0);
    const ey = Number(ef.offsetY ?? -20);
    const sc = Math.max(0.3, Math.min(3, Number(ef.scale || 1)));
    const img = ef.image ? this._img(ef.image) : null;
    ctx.save();
    ctx.translate(ex, ey);
    ctx.scale(sc, sc);
    if (img) {
      const w = 68;
      const h = (img.naturalHeight / img.naturalWidth) * w;
      ctx.drawImage(img, -w / 2, -h / 2, w, h);
    } else {
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.65)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, 26 + Math.sin(timeSec * 5) * 4, 0, Math.PI * 2);
      ctx.stroke();
      if (ef.icon) {
        ctx.font = '18px system-ui, "Segoe UI Emoji"';
        ctx.textAlign = 'center';
        ctx.fillText(ef.icon, 0, -24 + Math.sin(timeSec * 4) * 3);
      }
    }
    ctx.restore();
  }

  _drawPlayer(ctx, p, isActive, timeSec, hatOverrides = null) {
    const team = TEAM_COLORS[p.team] || TEAM_COLORS.alpha;
    const facing = p.facing >= 0 ? 1 : -1;
    const vdef = p.vdef || {};

    let shakeX = 0;
    let tilt = 0;
    if (p.hitTimer > 0) {
      shakeX = Math.sin(p.hitTimer * 55) * 6;
      tilt = Math.sin(p.hitTimer * 40) * 0.24;
    }
    // ห้ามมียานพาหนะบินลอยได้เด็ดขาด — อยู่บนพื้นติดพื้นเสมอ
    ctx.save();
    ctx.translate(p.x + shakeX, p.y);

    ctx.fillStyle = 'rgba(0,0,0,0.38)';
    ctx.beginPath();
    ctx.ellipse(0, 2, 26, 6, 0, 0, Math.PI * 2);
    ctx.fill();

    if (p.dbl) {
      ctx.strokeStyle = 'rgba(250,204,21,0.85)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, -22, 38 + Math.sin(timeSec * 8) * 3, 0, Math.PI * 2);
      ctx.stroke();
    }

    // เอฟเฟกต์ติดตัวละครด้านหลัง (Back)
    if (p.effectDef && p.effectDef.layer === 'back') {
      this._drawCustomEffect(ctx, p.effectDef, timeSec);
    }

    ctx.save();
    ctx.rotate(tilt);
    ctx.scale(facing, 1);

    // เอฟเฟกต์สกิลยาน: วาดใต้/หลังตัวถังเพื่อไม่บดบังใบหน้าและหมวก
    if (this.highVfx) this._drawSkillVfx(ctx, vdef.skill, timeSec, isActive);

    const head = this.drawVehicleBody(ctx, vdef, team, p.angle, timeSec);
    this.drawHead(ctx, {
      vdef,
      head,
      avatar: p.avatar,
      team,
      dmg: 1 - Math.max(0, Math.min(1, p.hp / Math.max(1, p.maxHp))),
      hitTimer: p.hitTimer,
      artifacts: p.art,
      hatOverrides,
      timeSec,
    });
    ctx.restore();

    // เอฟเฟกต์ติดตัวละครด้านหน้า (Front)
    if (p.effectDef && p.effectDef.layer !== 'back') {
      this._drawCustomEffect(ctx, p.effectDef, timeSec);
    }

    // สถานะ Gunbound: แช่แข็ง / สตั้น / พิษ
    if (p.frozen > 0) {
      ctx.fillStyle = 'rgba(56, 189, 248, 0.28)';
      ctx.strokeStyle = '#7dd3fc';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-28, -46, 56, 46, 8);
      ctx.fill();
      ctx.stroke();
    }
    if (p.stunned > 0) {
      ctx.font = '14px system-ui, "Segoe UI Emoji"';
      ctx.textAlign = 'center';
      ctx.fillText('💫', Math.cos(timeSec * 6) * 14, -52);
    }
    if (p.poison > 0) {
      ctx.font = '13px system-ui, "Segoe UI Emoji"';
      ctx.textAlign = 'center';
      ctx.fillText('☠️', Math.sin(timeSec * 4) * 12, -50);
    }

    if (p.shield) {
      ctx.fillStyle = 'rgba(56,189,248,0.14)';
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, -24, 40, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    if (p.net > 0) {
      ctx.strokeStyle = '#bef264';
      ctx.lineWidth = 2;
      for (let nx = -22; nx <= 22; nx += 11) {
        ctx.beginPath(); ctx.moveTo(nx, -26); ctx.lineTo(nx, 0); ctx.stroke();
      }
      for (let ny = -24; ny <= -4; ny += 10) {
        ctx.beginPath(); ctx.moveTo(-25, ny); ctx.lineTo(25, ny); ctx.stroke();
      }
    }

    // หลอดเลือด + ชื่อ + ฉายาและระดับตีบวก (ไม่พลิกตามทิศ)
    const topY = (vdef.headY ?? -34) - (vdef.headR ?? 13) - (p.art?.hat ? 30 : 14);
    const hpRatio = Math.max(0, Math.min(1, p.hp / Math.max(1, p.maxHp)));
    ctx.fillStyle = 'rgba(15,23,42,0.85)';
    ctx.fillRect(-26, topY - 6, 52, 6);
    ctx.fillStyle = hpRatio > 0.45 ? '#22c55e' : hpRatio > 0.2 ? '#facc15' : '#ef4444';
    ctx.fillRect(-25, topY - 5, 50 * hpRatio, 4);

    ctx.textAlign = 'center';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(0,0,0,0.85)';
    ctx.font = '700 12px system-ui, "Noto Sans Thai", sans-serif';
    ctx.strokeText(p.name, 0, topY - 10);
    ctx.fillStyle = isActive ? '#fde047' : '#f1f5f9';
    ctx.fillText(p.name, 0, topY - 10);

    let nameTop = topY - 22;
    const title = p.art?.title && ARTIFACT_CATALOG[p.art.title.base];
    if (title) {
      const label = `${title.icon} ${title.label || title.name} +${p.art.title.level || 0}`;
      ctx.font = '700 10px system-ui, "Noto Sans Thai", sans-serif';
      ctx.strokeText(label, 0, topY - 23);
      ctx.fillStyle = title.color || '#fda4af';
      ctx.fillText(label, 0, topY - 23);
      nameTop -= 12;
    }

    if (isActive) {
      const bob = Math.sin(timeSec * 7) * 4;
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.moveTo(0, nameTop - 2 + bob);
      ctx.lineTo(-7, nameTop - 13 + bob);
      ctx.lineTo(7, nameTop - 13 + bob);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // หมอกหนาทึบ (Dense Fog) ตามฤดูกาล
    if (season?.fog || season?.id === 'fog') {
      ctx.save();
      const fogGrad = ctx.createLinearGradient(0, 120, 0, WORLD_HEIGHT);
      fogGrad.addColorStop(0, 'rgba(226, 232, 240, 0.14)');
      fogGrad.addColorStop(0.5, 'rgba(203, 213, 225, 0.38)');
      fogGrad.addColorStop(1, 'rgba(148, 163, 184, 0.52)');
      ctx.fillStyle = fogGrad;
      ctx.fillRect(-400, 0, WORLD_WIDTH + 800, WORLD_HEIGHT);
      ctx.restore();
    }
  }

  /** เอฟเฟกต์สกิลประจำยาน (พิกัดหันขวา, อยู่ระดับตัวถังเท่านั้น) */
  _drawSkillVfx(ctx, skill, t, isActive) {
    ctx.save();
    const a = isActive ? 1 : 0.6;
    if (skill === 'bunker' || skill === 'hover') {
      // ป้อมปืนยึดพื้น: ขาหยั่งเหล็กยึดพื้น + วงคลื่นเสริมพลังบนพื้น
      ctx.strokeStyle = `rgba(167, 139, 250, ${(0.65 * a).toFixed(2)})`;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-34, 0); ctx.lineTo(-24, -10);
      ctx.moveTo(34, 0); ctx.lineTo(24, -10);
      ctx.stroke();
      ctx.fillStyle = `rgba(139, 92, 246, ${(0.18 * a).toFixed(2)})`;
      ctx.beginPath();
      ctx.ellipse(0, 0, 34, 6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (skill === 'armor') {
      ctx.strokeStyle = `rgba(251, 191, 36, ${(0.5 * a).toFixed(2)})`;
      ctx.fillStyle = `rgba(251, 191, 36, ${(0.08 * a).toFixed(2)})`;
      ctx.lineWidth = 2.4;
      ctx.setLineDash([7, 4]);
      ctx.lineDashOffset = -t * 20;
      ctx.beginPath();
      ctx.ellipse(0, -10, 36, 16, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);
      // ลายรังผึ้งเกราะด้านหน้า
      ctx.strokeStyle = `rgba(253, 230, 138, ${(0.45 * a).toFixed(2)})`;
      for (let i = 0; i < 3; i++) {
        const hx = 26;
        const hy = -18 + i * 8;
        ctx.beginPath();
        for (let k = 0; k < 6; k++) {
          const ang = (Math.PI / 3) * k;
          const px = hx + Math.cos(ang) * 4;
          const py = hy + Math.sin(ang) * 4;
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.stroke();
      }
    } else if (skill === 'windcutter') {
      ctx.lineCap = 'round';
      for (let i = 0; i < 4; i++) {
        const off = (t * 90 + i * 22) % 70;
        ctx.strokeStyle = `rgba(224, 242, 254, ${((1 - off / 70) * 0.7 * a).toFixed(2)})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        const y = -6 - i * 6;
        ctx.moveTo(-26 - off, y);
        ctx.quadraticCurveTo(-40 - off, y - 4, -54 - off, y);
        ctx.stroke();
      }
    } else if (skill === 'radar') {
      const ang = (t * 2.4) % (Math.PI * 2);
      ctx.strokeStyle = `rgba(74, 222, 128, ${(0.35 * a).toFixed(2)})`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(0, -14, 46, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = `rgba(74, 222, 128, ${(0.16 * a).toFixed(2)})`;
      ctx.beginPath();
      ctx.moveTo(0, -14);
      ctx.arc(0, -14, 46, ang, ang + 0.7);
      ctx.closePath();
      ctx.fill();
    } else if (skill === 'thruster') {
      const flick = 0.75 + Math.random() * 0.5;
      const g = ctx.createLinearGradient(-28, 0, -58, 0);
      g.addColorStop(0, `rgba(254, 240, 138, ${(0.95 * a).toFixed(2)})`);
      g.addColorStop(0.5, `rgba(249, 115, 22, ${(0.75 * a).toFixed(2)})`);
      g.addColorStop(1, 'rgba(239, 68, 68, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(-26, -16);
      ctx.lineTo(-26 - 30 * flick, -11);
      ctx.lineTo(-26, -6);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // หมอกหนาทึบ (Dense Fog) ตามฤดูกาล
    if (season?.fog || season?.id === 'fog') {
      ctx.save();
      const fogGrad = ctx.createLinearGradient(0, 120, 0, WORLD_HEIGHT);
      fogGrad.addColorStop(0, 'rgba(226, 232, 240, 0.14)');
      fogGrad.addColorStop(0.5, 'rgba(203, 213, 225, 0.38)');
      fogGrad.addColorStop(1, 'rgba(148, 163, 184, 0.52)');
      ctx.fillStyle = fogGrad;
      ctx.fillRect(-400, 0, WORLD_WIDTH + 800, WORLD_HEIGHT);
      ctx.restore();
    }
  }

  /**
   * วาดตัวรถ (Chassis) และตัวปืน (Turret) แยก 2 ส่วนเพื่อให้ตัวปืนก้ม-เงยได้อิสระ
   * รองรับ .gif / .png / .webp ทั้งตัวรถและตัวปืน
   */
  drawVehicleBody(ctx, vdef, team, angleDeg, timeSec) {
    const shape = vdef.shape || 'tank';
    const chassisSrc = vdef.chassisImage || (shape === 'image' ? vdef.image : '');
    const chassisImg = chassisSrc ? this._img(chassisSrc) : null;
    const pivotX = Number(vdef.turretX ?? 4);
    let pivotY = Number(vdef.turretY ?? -20);

    // 1. วาดตัวปืน (Turret) ด้านหลัง/บนตัวรถ หมุนตามองศา -angleDeg
    if (chassisImg) {
      const w = Number(vdef.imgW) || 72;
      const h = (chassisImg.naturalHeight / chassisImg.naturalWidth) * w;
      if (vdef.turretY === undefined) pivotY = -h * 0.55;
      this._drawBarrel(ctx, pivotX, pivotY, angleDeg, team, vdef);
      ctx.drawImage(chassisImg, -w / 2, -h, w, h);
    } else if (shape === 'image') {
      const w = Number(vdef.imgW) || 72;
      const h = w * 0.55;
      this._drawBarrel(ctx, pivotX, pivotY, angleDeg, team, vdef);
      ctx.fillStyle = team.main;
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-w / 2, -h, w, h, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.font = '700 10px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('CHASSIS', 0, -h / 2 + 3);
    } else {
      this._drawBarrel(ctx, pivotX, pivotY, angleDeg, team, vdef);
      if (shape === 'tank') {
        ctx.fillStyle = '#1e293b';
        ctx.strokeStyle = '#475569';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(-27, -11, 54, 12, 6);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#64748b';
        for (let wx = -19; wx <= 19; wx += 9.5) {
          ctx.beginPath();
          ctx.arc(wx, -5, 3.2, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = team.main;
        ctx.strokeStyle = '#0f172a';
        ctx.beginPath();
        ctx.roundRect(-23, -24, 46, 15, 5);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = team.light;
        ctx.beginPath();
        ctx.roundRect(-14, -30, 28, 8, 4);
        ctx.fill();
      } else if (shape === 'spaceship') {
        ctx.fillStyle = 'rgba(56,189,248,0.55)';
        ctx.beginPath();
        ctx.ellipse(0, -3, 14, 4, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#334155';
        ctx.strokeStyle = team.light;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(0, -14, 30, 10, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        for (const lx of [-18, -6, 6, 18]) {
          ctx.fillStyle = Math.sin(timeSec * 6 + lx) > 0 ? '#fde047' : '#f472b6';
          ctx.beginPath();
          ctx.arc(lx, -14, 2.5, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (shape === 'battleship') {
        ctx.fillStyle = '#334155';
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-29, -14);
        ctx.lineTo(31, -14);
        ctx.lineTo(22, -1);
        ctx.lineTo(-22, -1);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = team.main;
        ctx.fillRect(-23, -12, 46, 4);
        ctx.fillStyle = '#64748b';
        ctx.beginPath();
        ctx.roundRect(-16, -24, 30, 11, 3);
        ctx.fill();
        ctx.stroke();
      } else {
        // jet
        ctx.fillStyle = team.main;
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-25, -14);
        ctx.lineTo(-32, -29);
        ctx.lineTo(-14, -15);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#e2e8f0';
        ctx.beginPath();
        ctx.moveTo(-28, -10);
        ctx.lineTo(32, -12);
        ctx.lineTo(14, -20);
        ctx.lineTo(-24, -18);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = team.main;
        ctx.beginPath();
        ctx.moveTo(-6, -11);
        ctx.lineTo(12, -11);
        ctx.lineTo(0, -3);
        ctx.lineTo(-14, -3);
        ctx.closePath();
        ctx.fill();
      }
    }

    return {
      x: Number(vdef.headX ?? 0),
      y: Number(vdef.headY ?? -34),
      r: Math.max(6, Number(vdef.headR ?? 13)),
    };
  }

  _drawBarrel(ctx, px, py, angleDeg, team, vdef) {
    const turretImg = vdef.turretImage ? this._img(vdef.turretImage) : null;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate((-angleDeg * Math.PI) / 180);
    if (turretImg) {
      const tw = Number(vdef.turretW) || 36;
      const th = (turretImg.naturalHeight / turretImg.naturalWidth) * tw;
      ctx.drawImage(turretImg, -tw * 0.15, -th / 2, tw, th);
    } else {
      ctx.fillStyle = '#cbd5e1';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(0, -4, 30, 8, 3);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = vdef.bulletColor || team.main;
      ctx.fillRect(24, -5, 6, 10);
    }
    ctx.restore();

    // หมอกหนาทึบ (Dense Fog) ตามฤดูกาล
    if (season?.fog || season?.id === 'fog') {
      ctx.save();
      const fogGrad = ctx.createLinearGradient(0, 120, 0, WORLD_HEIGHT);
      fogGrad.addColorStop(0, 'rgba(226, 232, 240, 0.14)');
      fogGrad.addColorStop(0.5, 'rgba(203, 213, 225, 0.38)');
      fogGrad.addColorStop(1, 'rgba(148, 163, 184, 0.52)');
      ctx.fillStyle = fogGrad;
      ctx.fillRect(-400, 0, WORLD_WIDTH + 800, WORLD_HEIGHT);
      ctx.restore();
    }
  }

  /**
   * วาดที่นั่งคนขับ + หัวผู้เล่น + แผล + กรอบรูป + หมวก/มงกุฎ
   */
  drawHead(ctx, { vdef, head, avatar, team, dmg = 0, hitTimer = 0, artifacts = null, hatOverrides = null, timeSec = 0 }) {
    const { x: hx, y: hy, r: hr } = head;
    const seat = vdef.seat || 'open';

    // ที่นั่งด้านหลังหัว
    if (seat === 'throne') {
      const g = ctx.createLinearGradient(hx, hy - hr * 1.9, hx, hy + hr);
      g.addColorStop(0, '#fde047');
      g.addColorStop(1, '#a16207');
      ctx.fillStyle = g;
      ctx.strokeStyle = '#713f12';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(hx - hr * 1.3, hy + hr * 0.9);
      ctx.lineTo(hx - hr * 1.3, hy - hr * 1.2);
      ctx.lineTo(hx - hr * 0.8, hy - hr * 1.85);
      ctx.lineTo(hx - hr * 0.3, hy - hr * 1.35);
      ctx.lineTo(hx, hy - hr * 2.0);
      ctx.lineTo(hx + hr * 0.3, hy - hr * 1.35);
      ctx.lineTo(hx + hr * 0.8, hy - hr * 1.85);
      ctx.lineTo(hx + hr * 1.3, hy - hr * 1.2);
      ctx.lineTo(hx + hr * 1.3, hy + hr * 0.9);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#dc2626';
      ctx.beginPath();
      ctx.arc(hx, hy - hr * 1.55, hr * 0.16, 0, Math.PI * 2);
      ctx.fill();
    } else if (seat === 'open') {
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.ellipse(hx, hy + hr * 0.75, hr * 1.25, hr * 0.38, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // ใบหน้า
    const img = this._img(avatar);
    ctx.save();
    ctx.beginPath();
    ctx.arc(hx, hy, hr, 0, Math.PI * 2);
    ctx.clip();
    if (img) {
      ctx.drawImage(img, hx - hr, hy - hr, hr * 2, hr * 2);
    } else {
      ctx.fillStyle = '#fde047';
      ctx.fillRect(hx - hr, hy - hr, hr * 2, hr * 2);
    }
    ctx.restore();

    // กรอบรูป Artifact หรือขอบสีทีม
    const frame = artifacts?.frame && ARTIFACT_CATALOG[artifacts.frame.base];
    ctx.save();
    if (frame) {
      const lvl = artifacts.frame.level || 0;
      ctx.strokeStyle = frame.color || '#facc15';
      ctx.lineWidth = 2.6 + lvl * 0.35;
      if (this.highVfx) {
        ctx.shadowColor = frame.color || '#facc15';
        ctx.shadowBlur = 6 + lvl * 2;
      }
    } else {
      ctx.strokeStyle = team.light;
      ctx.lineWidth = 2.2;
    }
    ctx.beginPath();
    ctx.arc(hx, hy, hr, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // แผลหัวปูดหัวโน / หน้าเจ็บ
    if (dmg > 0.1 || hitTimer > 0) drawInjuryOverlay(ctx, hx, hy, hr, dmg, timeSec, hitTimer);

    // โดมกระจกครอบหัว
    if (seat === 'dome') {
      ctx.fillStyle = 'rgba(186,230,253,0.2)';
      ctx.strokeStyle = 'rgba(224,242,254,0.75)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(hx, hy + 1, hr + 4, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (seat === 'throne') {
      // ที่วางแขนบัลลังก์
      ctx.fillStyle = '#ca8a04';
      ctx.fillRect(hx - hr * 1.45, hy + hr * 0.45, hr * 0.5, hr * 0.45);
      ctx.fillRect(hx + hr * 0.95, hy + hr * 0.45, hr * 0.5, hr * 0.45);
    }

    // หมวก / มงกุฎ (รองรับปรับ X/Y ของหมวก 20 ชิ้น)
    if (artifacts?.hat) this._drawHat(ctx, artifacts.hat, hx, hy, hr, timeSec, hatOverrides);
  }

  _drawHat(ctx, hat, hx, hy, hr, t, hatOverrides = null) {
    const ov = hatOverrides?.[hat.base] || {};
    const defBase = ARTIFACT_CATALOG[hat.base] || {};
    hx += Number(ov.offsetX ?? defBase.offsetX ?? 0);
    hy += Number(ov.offsetY ?? defBase.offsetY ?? 0);
    const lvl = hat.level || 0;
    const top = hy - hr;
    ctx.save();
    if (this.highVfx && lvl >= 3) {
      ctx.shadowColor = '#fde047';
      ctx.shadowBlur = 4 + lvl * 2;
    }
    ctx.lineWidth = 1.4;
    switch (hat.base) {
      case 'crown_gold': {
        ctx.fillStyle = '#facc15';
        ctx.strokeStyle = '#854d0e';
        ctx.beginPath();
        ctx.moveTo(hx - hr * 0.85, top + 2);
        ctx.lineTo(hx - hr * 0.95, top - hr * 0.75);
        ctx.lineTo(hx - hr * 0.45, top - hr * 0.3);
        ctx.lineTo(hx, top - hr * 0.95);
        ctx.lineTo(hx + hr * 0.45, top - hr * 0.3);
        ctx.lineTo(hx + hr * 0.95, top - hr * 0.75);
        ctx.lineTo(hx + hr * 0.85, top + 2);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.arc(hx, top - hr * 0.2, hr * 0.14, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'helmet_steel': {
        const g = ctx.createLinearGradient(hx, top - hr * 0.6, hx, top + hr * 0.5);
        g.addColorStop(0, '#e2e8f0');
        g.addColorStop(1, '#64748b');
        ctx.fillStyle = g;
        ctx.strokeStyle = '#1e293b';
        ctx.beginPath();
        ctx.arc(hx, top + hr * 0.55, hr * 1.05, Math.PI * 1.08, Math.PI * 1.92);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(hx - hr * 1.1, top + hr * 0.3, hr * 2.2, hr * 0.22);
        break;
      }
      case 'wizard_hat': {
        ctx.fillStyle = '#6d28d9';
        ctx.strokeStyle = '#2e1065';
        ctx.beginPath();
        ctx.moveTo(hx - hr * 1.1, top + hr * 0.15);
        ctx.lineTo(hx + hr * 0.35, top - hr * 1.6);
        ctx.lineTo(hx + hr * 1.1, top + hr * 0.15);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#fde047';
        ctx.font = `${Math.round(hr * 0.7)}px system-ui, "Segoe UI Emoji"`;
        ctx.textAlign = 'center';
        ctx.fillText('★', hx + Math.sin(t * 3) * 1.5, top - hr * 0.25);
        break;
      }
      case 'pilot_cap': {
        ctx.fillStyle = '#7c2d12';
        ctx.strokeStyle = '#431407';
        ctx.beginPath();
        ctx.arc(hx, top + hr * 0.45, hr * 0.98, Math.PI, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#38bdf8';
        ctx.strokeStyle = '#0f172a';
        for (const gx of [-0.45, 0.45]) {
          ctx.beginPath();
          ctx.arc(hx + gx * hr, top + hr * 0.15, hr * 0.28, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
        break;
      }
      default: {
        const def = ARTIFACT_CATALOG[hat.base];
        if (def) {
          ctx.font = `${Math.round(hr * 1.2)}px system-ui, "Segoe UI Emoji"`;
          ctx.textAlign = 'center';
          ctx.fillText(def.icon, hx, top);
        }
      }
    }
    ctx.restore();

    if (lvl > 0) {
      ctx.save();
      ctx.font = '800 9px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#000';
      ctx.strokeText(`+${lvl}`, hx + hr * 1.05, top - hr * 0.3);
      ctx.fillStyle = '#fde047';
      ctx.fillText(`+${lvl}`, hx + hr * 1.05, top - hr * 0.3);
      ctx.restore();
    }
  }

  // ==========================================================================
  // PROJECTILES / BEAMS / EXPLOSIONS
  // ==========================================================================
  _drawProjectile(ctx, proj, t) {
    if (proj.trail && proj.trail.length > 1) {
      ctx.save();
      ctx.strokeStyle = proj.shape === 'meteor' ? '#f97316' : proj.color || '#fde047';
      ctx.lineWidth = proj.shape === 'meteor' ? 7 : 3;
      ctx.globalAlpha = 0.5;
      ctx.beginPath();
      ctx.moveTo(proj.trail[0].x, proj.trail[0].y);
      for (let i = 1; i < proj.trail.length; i++) ctx.lineTo(proj.trail[i].x, proj.trail[i].y);
      ctx.stroke();
      ctx.restore();
    }

    const size = (proj.isSub ? 4.5 : 6.5) * (proj.size || 1);
    const color = proj.color || '#fbbf24';
    ctx.save();
    ctx.translate(proj.x, proj.y);
    if (this.highVfx) {
      ctx.shadowColor = color;
      ctx.shadowBlur = 10;
    }
    ctx.fillStyle = color;

    const projImg = proj.image ? this._img(proj.image) : null;
    if (projImg) {
      ctx.rotate(Math.atan2(proj.vy, proj.vx));
      const w = size * 3.6;
      const h = (projImg.naturalHeight / projImg.naturalWidth) * w;
      ctx.drawImage(projImg, -w / 2, -h / 2, w, h);
    } else {
      switch (proj.shape) {
      case 'missile': {
        ctx.rotate(Math.atan2(proj.vy, proj.vx));
        ctx.beginPath();
        ctx.roundRect(-size * 1.6, -size * 0.6, size * 3, size * 1.2, size * 0.6);
        ctx.fill();
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.moveTo(-size * 1.6, -size * 0.6);
        ctx.lineTo(-size * 2.3, -size * 1.2);
        ctx.lineTo(-size * 1.2, -size * 0.6);
        ctx.moveTo(-size * 1.6, size * 0.6);
        ctx.lineTo(-size * 2.3, size * 1.2);
        ctx.lineTo(-size * 1.2, size * 0.6);
        ctx.fill();
        break;
      }
      case 'star': {
        ctx.rotate(t * 8);
        ctx.beginPath();
        for (let i = 0; i < 10; i++) {
          const rr = i % 2 === 0 ? size * 1.5 : size * 0.65;
          const a = (Math.PI / 5) * i - Math.PI / 2;
          if (i === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
          else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
        }
        ctx.closePath();
        ctx.fill();
        break;
      }
      case 'plasma': {
        ctx.beginPath();
        ctx.arc(0, 0, size * 1.1, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.8)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(0, 0, size * (1.6 + Math.sin(t * 20) * 0.25), 0, Math.PI * 2);
        ctx.stroke();
        break;
      }
      case 'meteor': {
        ctx.rotate(t * 3);
        ctx.fillStyle = '#57534e';
        ctx.beginPath();
        for (let i = 0; i < 7; i++) {
          const a = (Math.PI * 2 * i) / 7;
          const rr = 13 * (0.8 + ((i * 37) % 5) * 0.06);
          if (i === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
          else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
        }
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#f97316';
        ctx.lineWidth = 2.5;
        ctx.stroke();
        break;
      }
      default:
        ctx.beginPath();
        ctx.arc(0, 0, size, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();

    // หมอกหนาทึบ (Dense Fog) ตามฤดูกาล
    if (season?.fog || season?.id === 'fog') {
      ctx.save();
      const fogGrad = ctx.createLinearGradient(0, 120, 0, WORLD_HEIGHT);
      fogGrad.addColorStop(0, 'rgba(226, 232, 240, 0.14)');
      fogGrad.addColorStop(0.5, 'rgba(203, 213, 225, 0.38)');
      fogGrad.addColorStop(1, 'rgba(148, 163, 184, 0.52)');
      ctx.fillStyle = fogGrad;
      ctx.fillRect(-400, 0, WORLD_WIDTH + 800, WORLD_HEIGHT);
      ctx.restore();
    }
  }

  _drawLaserBeam(ctx, beam) {
    const alpha = Math.max(0, beam.life / beam.maxLife);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.lineCap = 'round';
    ctx.strokeStyle = beam.color;
    ctx.lineWidth = beam.width * 2.2;
    if (this.highVfx) {
      ctx.shadowColor = beam.color;
      ctx.shadowBlur = 18;
    }
    ctx.beginPath();
    ctx.moveTo(beam.startX, beam.startY);
    ctx.lineTo(beam.endX, beam.endY);
    ctx.stroke();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = beam.width * 0.65;
    ctx.beginPath();
    ctx.moveTo(beam.startX, beam.startY);
    ctx.lineTo(beam.endX, beam.endY);
    ctx.stroke();
    ctx.restore();

    // หมอกหนาทึบ (Dense Fog) ตามฤดูกาล
    if (season?.fog || season?.id === 'fog') {
      ctx.save();
      const fogGrad = ctx.createLinearGradient(0, 120, 0, WORLD_HEIGHT);
      fogGrad.addColorStop(0, 'rgba(226, 232, 240, 0.14)');
      fogGrad.addColorStop(0.5, 'rgba(203, 213, 225, 0.38)');
      fogGrad.addColorStop(1, 'rgba(148, 163, 184, 0.52)');
      ctx.fillStyle = fogGrad;
      ctx.fillRect(-400, 0, WORLD_WIDTH + 800, WORLD_HEIGHT);
      ctx.restore();
    }
  }

  _drawExplosion(ctx, exp) {
    const progress = 1 - exp.life / exp.maxLife;
    const r = exp.radius * (0.35 + progress * 0.85);
    const a = Math.max(0, 1 - progress);
    const g = ctx.createRadialGradient(exp.x, exp.y, 2, exp.x, exp.y, r);
    g.addColorStop(0, `rgba(255,255,255,${a})`);
    g.addColorStop(0.4, `rgba(251,191,36,${a * 0.9})`);
    g.addColorStop(0.75, `rgba(239,68,68,${a * 0.65})`);
    g.addColorStop(1, 'rgba(239,68,68,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(exp.x, exp.y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // ==========================================================================
  // ULTIMATE CUT-IN
  // ==========================================================================
  _drawCutIn(ctx, cut, cw, ch) {
    const p = Math.min(1, cut.t / cut.dur);
    let slide;
    if (p < 0.15) slide = 1 - p / 0.15;
    else if (p > 0.82) slide = -((p - 0.82) / 0.18);
    else slide = 0;
    const team = TEAM_COLORS[cut.team] || TEAM_COLORS.alpha;
    const bandH = Math.min(150, ch * 0.32);
    const cy = ch * 0.42;
    const dx = slide * cw;

    ctx.save();
    ctx.globalAlpha = 0.45 * (1 - Math.abs(slide));
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, cw, ch);
    ctx.globalAlpha = 1;

    ctx.translate(dx, 0);
    ctx.beginPath();
    ctx.moveTo(-40, cy - bandH / 2 + 22);
    ctx.lineTo(cw + 40, cy - bandH / 2 - 22);
    ctx.lineTo(cw + 40, cy + bandH / 2 - 22);
    ctx.lineTo(-40, cy + bandH / 2 + 22);
    ctx.closePath();
    const g = ctx.createLinearGradient(0, 0, cw, 0);
    g.addColorStop(0, team.main);
    g.addColorStop(0.55, '#0f172a');
    g.addColorStop(1, '#581c87');
    ctx.fillStyle = g;
    ctx.fill();

    // เส้นความเร็ว
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 14; i++) {
      const y = cy - bandH / 2 + (i / 14) * bandH;
      const off = ((cut.t * 1400 + i * 97) % (cw + 200)) - 100;
      ctx.beginPath();
      ctx.moveTo(cw - off, y);
      ctx.lineTo(cw - off - 120, y + 4);
      ctx.stroke();
    }

    const r = bandH * 0.38;
    const ax = cw * 0.2;
    const img = this._img(cut.avatar);
    ctx.save();
    ctx.beginPath();
    ctx.arc(ax, cy, r, 0, Math.PI * 2);
    ctx.clip();
    if (img) ctx.drawImage(img, ax - r, cy - r, r * 2, r * 2);
    else {
      ctx.fillStyle = '#fde047';
      ctx.fillRect(ax - r, cy - r, r * 2, r * 2);
    }
    ctx.restore();
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(ax, cy, r, 0, Math.PI * 2);
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#fde047';
    ctx.font = `900 ${Math.round(bandH * 0.2)}px system-ui, "Noto Sans Thai", sans-serif`;
    ctx.fillText('ULTIMATE!', ax + r + 24, cy - bandH * 0.08);
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 ${Math.round(bandH * 0.15)}px system-ui, "Noto Sans Thai", sans-serif`;
    ctx.fillText(`${cut.icon || ''} ${cut.ultName}`, ax + r + 24, cy + bandH * 0.14);
    ctx.fillStyle = 'rgba(226,232,240,0.85)';
    ctx.font = `700 ${Math.round(bandH * 0.1)}px system-ui, "Noto Sans Thai", sans-serif`;
    ctx.fillText(cut.name, ax + r + 24, cy + bandH * 0.3);
    ctx.restore();

    // หมอกหนาทึบ (Dense Fog) ตามฤดูกาล
    if (season?.fog || season?.id === 'fog') {
      ctx.save();
      const fogGrad = ctx.createLinearGradient(0, 120, 0, WORLD_HEIGHT);
      fogGrad.addColorStop(0, 'rgba(226, 232, 240, 0.14)');
      fogGrad.addColorStop(0.5, 'rgba(203, 213, 225, 0.38)');
      fogGrad.addColorStop(1, 'rgba(148, 163, 184, 0.52)');
      ctx.fillStyle = fogGrad;
      ctx.fillRect(-400, 0, WORLD_WIDTH + 800, WORLD_HEIGHT);
      ctx.restore();
    }
  }

  // ==========================================================================
  // PORTRAIT (HUD) & VEHICLE PREVIEW (Lobby / Admin)
  // ==========================================================================
  renderPortrait(canvas, player, timeSec) {
    if (!canvas || !player) return;
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    const hpRatio = Math.max(0, Math.min(1, player.hp / Math.max(1, player.maxHp)));

    ctx.save();
    if (player.hitTimer > 0) ctx.translate((Math.random() - 0.5) * 4, (Math.random() - 0.5) * 4);
    if (hpRatio <= 0) ctx.filter = 'grayscale(0.85) brightness(0.65)';
    const img = this._img(player.avatar);
    if (img) ctx.drawImage(img, 0, 0, w, h);
    else {
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(0, 0, w, h);
    }
    ctx.filter = 'none';

    // วาดแผลแบบเต็มกรอบ (หัวปูดล้นขอบได้ตามธรรมชาติ)
    drawInjuryOverlay(ctx, w / 2, h / 2, w / 2, 1 - hpRatio, timeSec, player.hitTimer || 0);

    if (hpRatio <= 0) {
      ctx.fillStyle = 'rgba(220,38,38,0.92)';
      ctx.font = '900 13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('K.O.', w / 2, h - 6);
    }
    ctx.restore();

    // หมอกหนาทึบ (Dense Fog) ตามฤดูกาล
    if (season?.fog || season?.id === 'fog') {
      ctx.save();
      const fogGrad = ctx.createLinearGradient(0, 120, 0, WORLD_HEIGHT);
      fogGrad.addColorStop(0, 'rgba(226, 232, 240, 0.14)');
      fogGrad.addColorStop(0.5, 'rgba(203, 213, 225, 0.38)');
      fogGrad.addColorStop(1, 'rgba(148, 163, 184, 0.52)');
      ctx.fillStyle = fogGrad;
      ctx.fillRect(-400, 0, WORLD_WIDTH + 800, WORLD_HEIGHT);
      ctx.restore();
    }
  }

  /**
   * พรีวิวยานพาหนะพร้อมหัวผู้เล่น (ใช้ในการ์ดเลือกยานและหน้า Admin)
   */
  drawVehiclePreview(canvas, vdef, avatar, { team = 'alpha', artifacts = null, angle = 30, timeSec = 0, scale = null } = {}) {
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    const s = scale || Math.min(w / 110, h / 95);
    ctx.save();
    ctx.translate(w / 2, h * 0.88);
    ctx.scale(s, s);
    const teamColors = TEAM_COLORS[team] || TEAM_COLORS.alpha;
    if (this.highVfx) this._drawSkillVfx(ctx, vdef.skill, timeSec, true);
    const head = this.drawVehicleBody(ctx, vdef, teamColors, angle, timeSec);
    this.drawHead(ctx, { vdef, head, avatar, team: teamColors, artifacts, timeSec });
    ctx.restore();

    // หมอกหนาทึบ (Dense Fog) ตามฤดูกาล
    if (season?.fog || season?.id === 'fog') {
      ctx.save();
      const fogGrad = ctx.createLinearGradient(0, 120, 0, WORLD_HEIGHT);
      fogGrad.addColorStop(0, 'rgba(226, 232, 240, 0.14)');
      fogGrad.addColorStop(0.5, 'rgba(203, 213, 225, 0.38)');
      fogGrad.addColorStop(1, 'rgba(148, 163, 184, 0.52)');
      ctx.fillStyle = fogGrad;
      ctx.fillRect(-400, 0, WORLD_WIDTH + 800, WORLD_HEIGHT);
      ctx.restore();
    }
  }
}
