# 🎯 Artillery Arena Online

เว็บเกม **2D Artillery Turn-Based Multiplayer Online** แนว **Worms / Gunbound** พัฒนาด้วย HTML5 Canvas, Vanilla JavaScript (ES Modules), Web Audio API และ Firebase Realtime Database (SDK v10+ Modular) ออกแบบมาให้ใช้ **Relative Paths ทั้งหมด** พร้อม Push ขึ้น **GitHub** และเปิดใช้งาน **GitHub Pages** ได้ทันที!

---

## ✨ ฟีเจอร์หลัก

1. **Landscape Mobile-First UI (`100dvh`)**
   - ออกแบบปุ่มควบคุมแบบ **Thumb-Zone** สำหรับมือถือแนวนอน (ซ้าย: เดิน + ปรับองศา + สไลเดอร์ละเอียด / ขวา: เลือกอาวุธ + ปุ่ม FIRE กดค้างชาร์จพลัง)
   - แจ้งเตือนพร้อมไอคอนแอนิเมชันให้หมุนหน้าจอเป็นแนวนอนอัตโนมัติเมื่อเปิดในแนวตั้ง
   - รองรับคีย์บอร์ดสำหรับ Desktop (`A/D` เดิน, `W/S` ปรับมุม, `Space` กดค้างชาร์จยิง, `1-6` เลือกอาวุธ)

2. **ถ่ายรูปจากกล้อง / อัปโหลดใบหน้า + ย่อไฟล์อัตโนมัติ**
   - เรียกกล้องหน้า/หลัง (`getUserMedia`) หรืออัปโหลดไฟล์ `PNG, JPG, WebP`
   - ลากเลื่อนและซูมจัดตำแหน่งใบหน้าในกรอบวงกลม ย่อขนาดเป็น `96×96 px` JPEG (`quality: 0.65`) ขนาดเล็กเพียง ~8–15 KB เพื่อให้ซิงก์ผ่าน Firebase ได้รวดเร็ว
   - สวมใบหน้าลงในตำแหน่งคนขับ/โดมกระจกของพาหนะ 4 แบบ: **รถถัง (Tank)**, **ยานอวกาศ (UFO)**, **เรือรบ (Battleship)** และ **เครื่องบินรบ (Fighter Jet)** พร้อมหันซ้าย/ขวาตามทิศที่เล็งและสั่นเอียงเวลาโดนโจมตี

3. **ระบบฟิสิกส์ อาวุธ และกล่องดรอปสไตล์ Worms**
   - พื้นดินระเบิดแหว่งได้แบบ Pixel-Accurate, แรงลม และแรงโน้มถ่วง
   - **อาวุธหลัก 4 ชนิด:** กระสุนปืนใหญ่ (Cannonball), มิสไซล์ลูกปรายแตก 5 ลูกกลางอากาศ (Cluster Missile), ลำแสงเลเซอร์ไม่สนลมทะลุสิ่งกีดขวางบางส่วน (Laser Beam), ตาข่ายดักจับล็อกขา 2 เทิร์น (Net Trap)
   - **กล่องดรอปร่มชูชีพ 6 ชนิด:** ซ่อมแซม (+HP), อาวุธทำลายล้าง (Mega Laser & Barrage), เกราะสะท้อน (Reflect Shield), สลับตำแหน่ง (Position Swap), กับดักหลอก (Booby Trap), ยิงเบิ้ลแรงคูณสอง (Double Shot 2x)

4. **เล่นได้ทั้ง Offline (Bot / Local) และ Online (1v1 / 2v2)**
   - หากยังไม่ได้ใส่ Firebase API Key เกมจะเข้าสู่โหมด **Local / AI Bot Fallback** เล่นได้ทันทีทั้ง 1v1 และ 2v2
   - เมื่อใส่ Firebase Config แล้ว สามารถสร้างห้อง / กรอก Room Code เล่นออนไลน์กับเพื่อนได้แบบ Real-time

5. **Admin Dashboard (PIN: `12345`) & Leaderboard ออนไลน์**
   - กดปุ่ม `⚙️ ตั้งค่า Admin` กรอกรหัส `12345` เพื่อปรับค่าฟิสิกส์, HP, เวลาต่อเทิร์น, แรงลม, อัตราการดรอปกล่องแต่ละชนิด (%) และล้างห้อง/รีเซ็ตคะแนนได้แบบ Real-time ลงโหนด `/gameSettings`
   - ตารางอันดับ `/leaderboard` แสดงรูปใบหน้า พาหนะ ชนะ/แพ้ Win Rate % และแต้มสะสม พร้อมตัวกรอง `All / 1v1 / 2v2`

6. **เสียงเอฟเฟกต์สังเคราะห์ด้วย Web Audio API**
   - ไม่ต้องพึ่งไฟล์ MP3 ภายนอก โหลดเร็วและไม่พังบน GitHub Pages

---

## 📁 โครงสร้างไฟล์โปรเจกต์

```text
artillery-arena-online/
├── index.html              # โครงสร้างหน้าล็อบบี้, หน้าจอเกม, Modal กล้อง, Admin, Leaderboard
├── css/
│   └── style.css           # Responsive Landscape UI (100dvh), Thumb-Zone, Portrait Overlay
├── js/
│   ├── firebase-config.js  # ตั้งค่า Firebase SDK v10+ Modular + โหมด Fallback
│   ├── avatar-camera.js    # กล้อง getUserMedia, อัปโหลดรูป, ครอปวงกลม, ย่อไฟล์ 96x96 Base64
│   ├── physics-weapons.js  # พื้นดินระเบิดแหว่ง, ฟิสิกส์ลม/แรงโน้มถ่วง, อาวุธ, กล่องดรอป, AI Bot
│   ├── renderer.js         # HTML5 Canvas 2D, พาหนะ 4 แบบ + สวมใบหน้าคนขับ, เอฟเฟกต์ต่างๆ
│   ├── multiplayer.js      # ซิงก์ห้อง 1v1/2v2, /gameSettings, /leaderboard ผ่าน Firebase RTDB
│   └── main.js             # Game Loop, Mobile Touch & Keyboard Input, Web Audio API SFX
├── database.rules.json     # กฎความปลอดภัย Firebase Realtime Database Rules
└── README.md               # คู่มือการใช้งานและการ Deploy
```

---

## 🔥 วิธีตั้งค่า Firebase Realtime Database (สำหรับเล่นออนไลน์)

> หมายเหตุ: หากต้องการทดสอบเล่นกับ AI Bot หรือเล่นผลัดกันยิงบนเครื่องเดียว สามารถเปิดเกมเล่นได้ทันทีโดยไม่ต้องตั้งค่า Firebase

1. ไปที่ [Firebase Console](https://console.firebase.google.com/) แล้วกด **Add project** เพื่อสร้างโปรเจกต์ใหม่
2. ในเมนูด้านซ้าย เลือก **Build > Realtime Database** แล้วกด **Create Database** (แนะนำเลือกโซน `asia-southeast1` สิงคโปร์ เพื่อความเร็วในไทย)
3. ไปที่แท็บ **Rules** ของ Realtime Database แล้วคัดลอกเนื้อหาจากไฟล์ `database.rules.json` ในโปรเจกต์นี้ไปวางแทนที่ แล้วกด **Publish**
4. ไปที่ **Project Settings (ไอคอนฟันเฟือง) > General > Your apps** กดปุ่ม **`</>` (Web)** เพื่อลงทะเบียน Web App แล้วคัดลอกค่า `firebaseConfig`
5. เปิดไฟล์ `js/firebase-config.js` และนำค่าที่ได้มาวางแทนที่:

```javascript
export const firebaseConfig = {
  apiKey: 'AIzaSy...',
  authDomain: 'your-project.firebaseapp.com',
  databaseURL: 'https://your-project-default-rtdb.asia-southeast1.firebasedatabase.app',
  projectId: 'your-project',
  storageBucket: 'your-project.appspot.com',
  messagingSenderId: '1234567890',
  appId: '1:1234567890:web:abcdef123456',
};
```

> **สำคัญ:** ตรวจสอบว่ามีฟิลด์ `databaseURL` ครบถ้วน เมื่อบันทึกแล้วรีเฟรชหน้าเว็บ ป้ายด้านบนจะเปลี่ยนจาก `LOCAL / BOT MODE` เป็น `FIREBASE ONLINE` อัตโนมัติ

---

## 🚀 วิธี Push ขึ้น GitHub และเปิดใช้งาน GitHub Pages

1. สร้าง Repository ใหม่บน GitHub ชื่อเช่น `artillery-arena-online` (ตั้งเป็น Public)
2. เปิด Terminal ในโฟลเดอร์โปรเจกต์ แล้วรันคำสั่งต่อไปนี้:

```bash
git init
git add .
git commit -m "Initial commit: Artillery Arena Online"
git branch -M main
git remote add origin https://github.com/<USERNAME>/artillery-arena-online.git
git push -u origin main
```

3. เข้าไปที่หน้า Repository บน GitHub > **Settings** > **Pages** (เมนูด้านซ้าย)
4. ในหัวข้อ **Build and deployment**:
   - **Source:** เลือก `Deploy from a branch`
   - **Branch:** เลือก `main` และโฟลเดอร์ `/ (root)` แล้วกด **Save**
5. รอประมาณ 1–2 นาที เว็บเกมจะพร้อมใช้งานผ่าน HTTPS ที่ลิงก์:
   `https://<USERNAME>.github.io/artillery-arena-online/`
   *(เนื่องจาก GitHub Pages เป็น HTTPS ฟีเจอร์เปิดกล้องถ่ายใบหน้าบนมือถือจะทำงานได้สมบูรณ์ทันที!)*

---

## 🧪 การทดสอบรันบนเครื่อง (Local Development)

เนื่องจากโปรเจกต์ใช้ ES Modules (`<script type="module">`) แนะนำให้เปิดผ่าน Local Server แทนการดับเบิลคลิกไฟล์ `index.html` โดยตรง เช่น:

```bash
# ใช้ npx (Node.js)
npx serve .

# หรือใช้ Python 3
python -m http.server 8080
```

จากนั้นเปิดเบราว์เซอร์ไปที่ `http://localhost:8080`
