/**
 * ============================================================================
 * js/avatar-camera.js
 * ระบบอัปโหลดรูปภาพใบหน้า, ครอปวงกลม (ลาก/ซูม), ย่อไฟล์ 96x96 JPEG (~8-15 KB)
 * และวาดเอฟเฟกต์หน้าเจ็บ / หัวปูดหัวโน / เลือดออก
 * (ตัดฟังก์ชันเปิดกล้อง Webcam ออกแล้วตามสเปคขั้นที่ 1)
 * ============================================================================
 */

const STORAGE_KEY_AVATAR = 'artillery_arena_avatar_b64';
const OUTPUT_SIZE = 96;
const JPEG_QUALITY = 0.65;

/**
 * สร้างภาพ Avatar เริ่มต้น (กรณีผู้เล่นยังไม่อัปโหลดรูป หรือรูปภายนอกโหลดไม่สำเร็จ)
 */
export function createDefaultAvatar(seedColor = '#38bdf8', label = '😎') {
  const canvas = document.createElement('canvas');
  canvas.width = OUTPUT_SIZE;
  canvas.height = OUTPUT_SIZE;
  const ctx = canvas.getContext('2d');

  const grad = ctx.createRadialGradient(34, 30, 8, 48, 48, 52);
  grad.addColorStop(0, '#fde047');
  grad.addColorStop(1, seedColor);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, OUTPUT_SIZE, OUTPUT_SIZE);

  ctx.font = '52px system-ui, "Segoe UI Emoji", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, OUTPUT_SIZE / 2, OUTPUT_SIZE / 2 + 4);

  return canvas.toDataURL('image/jpeg', 0.72);
}

/**
 * คำนวณขนาดไฟล์ Base64 โดยประมาณเป็น KB
 */
export function estimateBase64KB(dataUrl) {
  if (!dataUrl) return 0;
  const base64Part = dataUrl.split(',')[1] || dataUrl;
  const bytes = Math.ceil((base64Part.length * 3) / 4);
  return Math.max(1, Math.round(bytes / 1024));
}

export class AvatarUploadManager {
  /**
   * @param {Object} options
   * @param {Function} options.onAvatarReady - callback(base64DataUrl, sizeKB)
   * @param {Function} options.onNotify - callback(message, type)
   */
  constructor({ onAvatarReady, onNotify }) {
    this.onAvatarReady = onAvatarReady;
    this.onNotify = onNotify || (() => {});

    this.modal = document.getElementById('modal-avatar');
    this.btnClose = document.getElementById('btn-close-avatar-modal');
    this.cropCanvas = document.getElementById('crop-canvas');
    this.cropCtx = this.cropCanvas.getContext('2d');
    this.zoomSlider = document.getElementById('input-crop-zoom');
    this.btnReupload = document.getElementById('btn-retake-photo');
    this.btnConfirm = document.getElementById('btn-confirm-avatar');
    this.fileInput = document.getElementById('input-avatar-file');

    this.sourceImage = null;
    this.cropState = {
      zoom: 1.2,
      offsetX: 0,
      offsetY: 0,
      dragging: false,
      lastX: 0,
      lastY: 0,
    };

    this.currentAvatar = this.loadSavedAvatar();
    this._bindEvents();
  }

  loadSavedAvatar() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_AVATAR);
      if (saved && saved.startsWith('data:image/')) {
        return saved;
      }
    } catch {
      // ignore
    }
    return createDefaultAvatar('#0284c7', '😎');
  }

  getAvatar() {
    return this.currentAvatar;
  }

  _bindEvents() {
    this.btnClose.addEventListener('click', () => this.closeModal());
    this.modal.addEventListener('click', (e) => {
      if (e.target === this.modal) this.closeModal();
    });

    this.fileInput.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      this.fileInput.value = '';
      this._loadImageFile(file);
    });

    this.btnReupload.addEventListener('click', () => {
      this.closeModal();
      this.fileInput.click();
    });

    this.zoomSlider.addEventListener('input', () => {
      this.cropState.zoom = parseFloat(this.zoomSlider.value);
      this._renderCropPreview();
    });

    this.cropCanvas.addEventListener('pointerdown', (e) => {
      this.cropState.dragging = true;
      this.cropState.lastX = e.clientX;
      this.cropState.lastY = e.clientY;
      this.cropCanvas.setPointerCapture(e.pointerId);
    });

    this.cropCanvas.addEventListener('pointermove', (e) => {
      if (!this.cropState.dragging) return;
      const dx = e.clientX - this.cropState.lastX;
      const dy = e.clientY - this.cropState.lastY;
      this.cropState.lastX = e.clientX;
      this.cropState.lastY = e.clientY;
      this.cropState.offsetX += dx;
      this.cropState.offsetY += dy;
      this._renderCropPreview();
    });

    const stopDrag = () => {
      this.cropState.dragging = false;
    };
    this.cropCanvas.addEventListener('pointerup', stopDrag);
    this.cropCanvas.addEventListener('pointercancel', stopDrag);

    this.btnConfirm.addEventListener('click', () => this._exportCroppedAvatar());
  }

  openUpload() {
    this.fileInput.click();
  }

  _loadImageFile(file) {
    if (!file.type.startsWith('image/')) {
      this.onNotify('กรุณาเลือกไฟล์รูปภาพ (PNG, JPG, WebP)', 'error');
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => this.onNotify('อ่านไฟล์รูปไม่สำเร็จ', 'error');
    reader.onload = (ev) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onerror = () => this.onNotify('ไม่สามารถโหลดไฟล์รูปนี้ได้', 'error');
      img.onload = () => {
        this.modal.classList.remove('hidden');
        this._enterCropStage(img);
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  }

  _enterCropStage(img) {
    this.sourceImage = img;
    this.cropState = {
      zoom: 1.2,
      offsetX: 0,
      offsetY: 0,
      dragging: false,
      lastX: 0,
      lastY: 0,
    };
    this.zoomSlider.value = '1.2';
    this._renderCropPreview();
  }

  _drawImageToCanvas(ctx, targetSize) {
    if (!this.sourceImage) return;
    const img = this.sourceImage;
    const previewSize = this.cropCanvas.width;
    const scaleFactor = targetSize / previewSize;

    const baseScale = Math.max(targetSize / img.width, targetSize / img.height);
    const drawW = img.width * baseScale * this.cropState.zoom;
    const drawH = img.height * baseScale * this.cropState.zoom;

    const cx = targetSize / 2 + this.cropState.offsetX * scaleFactor;
    const cy = targetSize / 2 + this.cropState.offsetY * scaleFactor;

    ctx.clearRect(0, 0, targetSize, targetSize);
    ctx.save();
    ctx.beginPath();
    ctx.arc(targetSize / 2, targetSize / 2, targetSize / 2, 0, Math.PI * 2);
    ctx.closePath();
    ctx.clip();

    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, targetSize, targetSize);
    ctx.drawImage(img, cx - drawW / 2, cy - drawH / 2, drawW, drawH);
    ctx.restore();
  }

  _renderCropPreview() {
    this._drawImageToCanvas(this.cropCtx, this.cropCanvas.width);
  }

  _exportCroppedAvatar() {
    if (!this.sourceImage) return;

    const outCanvas = document.createElement('canvas');
    outCanvas.width = OUTPUT_SIZE;
    outCanvas.height = OUTPUT_SIZE;
    const outCtx = outCanvas.getContext('2d');

    this._drawImageToCanvas(outCtx, OUTPUT_SIZE);

    const base64 = outCanvas.toDataURL('image/jpeg', JPEG_QUALITY);
    const sizeKB = estimateBase64KB(base64);

    this.currentAvatar = base64;
    try {
      localStorage.setItem(STORAGE_KEY_AVATAR, base64);
    } catch {
      // ignore quota
    }

    this.onAvatarReady(base64, sizeKB);
    this.onNotify(`บันทึกใบหน้าแล้ว (${OUTPUT_SIZE}×${OUTPUT_SIZE}px, ~${sizeKB} KB)`, 'success');
    this.closeModal();
  }

  closeModal() {
    this.modal.classList.add('hidden');
  }
}

/**
 * ============================================================================
 * ย่อไฟล์รูปทั่วไป (รูปยานพาหนะ / รูปกล่องดรอป) โดยคงพื้นหลังโปร่งใส
 * ตั้งค่า crossOrigin = 'anonymous' เสมอเพื่อกัน Canvas ดำ / ติด CORS
 * ============================================================================
 */
export function fileToResizedDataUrl(file, maxW = 160, maxH = 110) {
  return new Promise((resolve, reject) => {
    if (!file || !file.type.startsWith('image/')) {
      reject(new Error('กรุณาเลือกไฟล์รูปภาพ (PNG, JPG, WebP)'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('อ่านไฟล์ไม่สำเร็จ'));
    reader.onload = (ev) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onerror = () => reject(new Error('ไฟล์รูปเสียหาย'));
      img.onload = () => {
        const scale = Math.min(1, maxW / img.width, maxH / img.height);
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        c.getContext('2d').drawImage(img, 0, 0, w, h);
        let url = c.toDataURL('image/webp', 0.86);
        if (!url.startsWith('data:image/webp')) url = c.toDataURL('image/png');
        resolve(url);
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  });
}

/**
 * ============================================================================
 * วาดเอฟเฟกต์ "ใบหน้าเจ็บ / หัวปูดหัวโน / ฟกช้ำ / เลือดออก" ทับบนใบหน้าวงกลม
 * ============================================================================
 */
export function drawInjuryOverlay(ctx, cx, cy, r, dmg, timeSec = 0, hitTimer = 0) {
  const s = r / 38;
  const X = (x) => cx + (x - 38) * s;
  const Y = (y) => cy + (y - 38) * s;
  const S = (v) => v * s;

  ctx.save();
  ctx.lineJoin = 'round';

  if (hitTimer > 0) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = `rgba(239, 68, 68, ${Math.min(0.45, hitTimer * 0.8).toFixed(2)})`;
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    ctx.restore();

    ctx.strokeStyle = '#1f2937';
    ctx.lineWidth = Math.max(1.2, S(3));
    ctx.beginPath();
    ctx.moveTo(X(20), Y(30)); ctx.lineTo(X(28), Y(35)); ctx.lineTo(X(20), Y(40));
    ctx.moveTo(X(56), Y(30)); ctx.lineTo(X(48), Y(35)); ctx.lineTo(X(56), Y(40));
    ctx.stroke();

    ctx.fillStyle = '#7dd3fc';
    ctx.beginPath();
    ctx.moveTo(X(64), Y(14));
    ctx.quadraticCurveTo(X(70), Y(24), X(64), Y(27));
    ctx.quadraticCurveTo(X(58), Y(24), X(64), Y(14));
    ctx.fill();
  }

  if (dmg > 0.15) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.clip();
    const pulse = dmg > 0.6 ? 0.32 + 0.2 * Math.sin(timeSec * 8) : 0.15;
    const vig = ctx.createRadialGradient(cx, cy, r * 0.45, cx, cy, r * 1.05);
    vig.addColorStop(0, 'rgba(220, 38, 38, 0)');
    vig.addColorStop(1, `rgba(220, 38, 38, ${pulse.toFixed(2)})`);
    ctx.fillStyle = vig;
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    ctx.restore();
  }

  if (dmg > 0.12) {
    const throb = 1 + Math.sin(timeSec * 8) * 0.1;
    ctx.fillStyle = '#f87171';
    ctx.strokeStyle = '#7f1d1d';
    ctx.lineWidth = Math.max(1, S(2));
    ctx.beginPath();
    ctx.ellipse(X(24), Y(6), S(11) * throb, S(8.5) * throb, -0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath();
    ctx.ellipse(X(21), Y(4), S(3.2), S(1.8), -0.3, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(X(54), Y(50));
    ctx.rotate(-0.45);
    ctx.fillStyle = '#fde68a';
    ctx.strokeStyle = '#92400e';
    ctx.lineWidth = Math.max(0.8, S(1.2));
    ctx.beginPath();
    ctx.roundRect(-S(10), -S(4), S(20), S(8), S(3));
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fef3c7';
    ctx.fillRect(-S(3.5), -S(3), S(7), S(6));
    ctx.restore();
  }

  if (dmg > 0.35) {
    ctx.fillStyle = 'rgba(88, 28, 135, 0.5)';
    ctx.beginPath();
    ctx.ellipse(X(25), Y(42), S(9), S(5.5), 0.15, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#dc2626';
    ctx.beginPath();
    ctx.moveTo(X(17), Y(16));
    ctx.quadraticCurveTo(X(15), Y(28), X(18), Y(37));
    ctx.lineTo(X(21), Y(36));
    ctx.quadraticCurveTo(X(19), Y(27), X(21), Y(16));
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.arc(X(19.5), Y(40), S(2.6), 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(X(40), Y(52));
    ctx.lineTo(X(42), Y(63));
    ctx.lineTo(X(38), Y(62));
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.arc(X(40), Y(65), S(2.6), 0, Math.PI * 2);
    ctx.fill();
  }

  if (dmg > 0.62) {
    const throb2 = 1 + Math.sin(timeSec * 12 + 1.2) * 0.14;
    ctx.fillStyle = '#ef4444';
    ctx.strokeStyle = '#7f1d1d';
    ctx.lineWidth = Math.max(1, S(2.2));
    ctx.beginPath();
    ctx.ellipse(X(56), Y(8), S(12.5) * throb2, S(10) * throb2, 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.beginPath();
    ctx.ellipse(X(53), Y(5), S(3.5), S(2), 0.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#b91c1c';
    ctx.beginPath();
    ctx.moveTo(X(57), Y(18));
    ctx.lineTo(X(60), Y(42));
    ctx.lineTo(X(55), Y(41));
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.arc(X(58), Y(45), S(2.9), 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#991b1b';
    ctx.lineWidth = Math.max(1, S(1.6));
    ctx.beginPath();
    ctx.moveTo(X(26), Y(54)); ctx.lineTo(X(34), Y(60));
    ctx.moveTo(X(29), Y(52)); ctx.lineTo(X(37), Y(58));
    ctx.stroke();
  }

  if (dmg >= 1) {
    ctx.strokeStyle = '#fef2f2';
    ctx.lineWidth = Math.max(1.4, S(3));
    const cross = (x, y) => {
      ctx.beginPath();
      ctx.moveTo(X(x - 6), Y(y - 6)); ctx.lineTo(X(x + 6), Y(y + 6));
      ctx.moveTo(X(x + 6), Y(y - 6)); ctx.lineTo(X(x - 6), Y(y + 6));
      ctx.stroke();
    };
    cross(26, 36);
    cross(50, 36);
  }

  ctx.restore();
}

/**
 * ============================================================================
 * อัปโหลดรูปภาพหรือ .gif (รักษาแอนิเมชัน .gif ต้นฉบับไว้ ไม่แปลงเป็นภาพนิ่ง)
 * ============================================================================
 */
export function fileToMediaDataUrl(file, maxW = 160, maxH = 110, maxGifBytes = 650000) {
  return new Promise((resolve, reject) => {
    if (!file || !file.type.startsWith('image/')) {
      reject(new Error('กรุณาเลือกไฟล์รูปภาพหรือ .gif (GIF, PNG, JPG, WebP)'));
      return;
    }
    if (file.type === 'image/gif') {
      if (file.size > maxGifBytes) {
        reject(new Error(`ไฟล์ .gif ใหญ่เกินไป (${Math.round(file.size / 1024)} KB) กรุณาใช้ไฟล์ไม่เกิน ${Math.round(maxGifBytes / 1024)} KB`));
        return;
      }
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('อ่านไฟล์ .gif ไม่สำเร็จ'));
      reader.onload = (ev) => resolve(ev.target.result);
      reader.readAsDataURL(file);
      return;
    }
    fileToResizedDataUrl(file, maxW, maxH).then(resolve, reject);
  });
}

/**
 * ============================================================================
 * อัปโหลดไฟล์เสียง (.mp3, .wav, .ogg, .m4a, .webm) เป็น Base64 Data URL
 * ============================================================================
 */
export function fileToAudioDataUrl(file, maxBytes = 1500000) {
  return new Promise((resolve, reject) => {
    if (!file || !file.type.startsWith('audio/')) {
      reject(new Error('กรุณาเลือกไฟล์เสียง (MP3, WAV, OGG, M4A, WebM)'));
      return;
    }
    if (file.size > maxBytes) {
      reject(new Error(`ไฟล์เสียงใหญ่เกินไป (${Math.round(file.size / 1024)} KB) กรุณาใช้ไฟล์ไม่เกิน ${Math.round(maxBytes / 1024)} KB`));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('อ่านไฟล์เสียงไม่สำเร็จ'));
    reader.onload = (ev) => resolve(ev.target.result);
    reader.readAsDataURL(file);
  });
}
