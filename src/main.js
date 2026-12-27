// T-010 「다대포 인형가게」 — 게임 상태 머신 · 원한 풀이 밸런스 · 입력 · 사운드 · HUD
//
// 상태: IDLE → MOVE_XZ → DROP → GRAB → LIFT → SWING_TO_CHUTE → RESULT → (MOVE_XZ)
// 밸런스(원한 풀이):
//   정조준 80% · 살짝 어긋남 50% · 크게 어긋남 20% · 행운의 걸림 4%
//   3연속 실패 → 원한 게이지 100% → 황금 집게 타임(다음 시도 100% 보장)
//   잡는 순간부터 0.40초 안에 버튼 재입력 → 더블 캐치(악력 보너스, 실패도 1회 되잡음)

import * as THREE from 'three';
import { CONFIG } from './config.js';
import { createStage } from './scene.js';
import { ClawSim } from './physics.js';
import { createDollMesh, createRaritySparkles, DOLL_INFO, DOLL_ORDER, DOLL_PHOTO, preloadDollPhotos, setCustomFaceTexture, makeCustomFaceTexture, makeCustomPortrait, extractEdgeColor, applyFaceToDollGroup, getDollFabricTint, buildPhotoPlushMesh, updatePhotoPlushView, getPhotoPlushInfo } from './dolls.js';
import { initCustomStore, getCustom, getCustomState, setCustomPhoto, setCustomName, setCustomAdjust, clearCustom, clearAllCustom, countCustomStored, processImageFile, loadImage, isCustomPhoto, CUSTOM_TYPES } from './custom.js';

const CH = CONFIG.chute;
const K = CONFIG.claw;
const $ = (id) => document.getElementById(id);

// ─────────────────────────────────────────────────────────────────────────────
//  DOM
// ─────────────────────────────────────────────────────────────────────────────
const canvas = $('gl');
const els = {
  coinCount: $('coinCount'), btnCoins: $('btnCoins'), btnSound: $('btnSound'), btnBook: $('btnBook'),
  statLine: $('statLine'), aimHint: $('aimHint'), pity: $('pity'), pityCount: $('pityCount'),
  toast: $('toast'), banner: $('banner'), flash: $('flash'),
  joyZone: $('joyZone'), joyBase: $('joyBase'), joyKnob: $('joyKnob'),
  btnDrop: $('btnDrop'), dropMain: $('dropMain'), dropSub: $('dropSub'), timingRing: $('timingRing'),
  hintBar: $('hintBar'), bookModal: $('bookModal'), bookStats: $('bookStats'), bookGrid: $('bookGrid'),
  bookTotal: $('bookTotal'), btnBookClose: $('btnBookClose'), btnReset: $('btnReset'),
  bookProgress: $('bookProgress'), hapticNote: $('hapticNote'),
  btnCollection: $('btnCollection'), colCount: $('colCount'), colBadge: $('colBadge'), btnHaptic: $('btnHaptic'),
  bannerImg: $('bannerImg'), bannerPhoto: $('bannerPhoto'), bannerCollect: $('bannerCollect'), btnBannerView: $('btnBannerView'),
  detailModal: $('detailModal'), detailSheet: $('detailSheet'), detailStage: $('detailStage'), detailCard: $('detailCard'),
  detailImg: $('detailImg'), detailGlare: $('detailGlare'), detailRank: $('detailRank'), detailCardName: $('detailCardName'),
  detailBadge: $('detailBadge'), detailName: $('detailName'), detailRankChip: $('detailRankChip'), detailDesc: $('detailDesc'),
  detailCount: $('detailCount'), detailFirst: $('detailFirst'), detailRankVal: $('detailRankVal'), detailToast: $('detailToast'),
  btnDetailClose: $('btnDetailClose'), btnDetailClose2: $('btnDetailClose2'), btnPhotoCard: $('btnPhotoCard'),
  chips: Array.from(document.querySelectorAll('.chip[data-cam]')),
  // v4: 내 사진 인형 · 인앱 배너 · 저장 폴백
  btnCustom: $('btnCustom'), btnCustomInBook: $('btnCustomInBook'), btnCustomClose: $('btnCustomClose'), btnCustomDone: $('btnCustomDone'),
  btnCustomRestoreAll: $('btnCustomRestoreAll'), customModal: $('customModal'), customGrid: $('customGrid'), customToast: $('customToast'),
  inappBanner: $('inappBanner'), btnInappClose: $('btnInappClose'),
  saveModal: $('saveModal'), saveImg: $('saveImg'), saveHint: $('saveHint'), btnSaveClose: $('btnSaveClose'), btnSaveClose2: $('btnSaveClose2'), btnSaveDownload: $('btnSaveDownload'),
  // v4.1: ℹ️ 게임 안내 모달
  btnInfo: $('btnInfo'), infoModal: $('infoModal'), btnInfoClose: $('btnInfoClose'),
  // v4.3: 🪞 셀카 거울 버튼 · 숨은 <video>
  btnSelfie: $('btnSelfie'), selfieVideo: $('selfieVideo'),
  // v4.4: 🤲 인형 꺼내기(PICKUP_WAIT) — PRIZE 배출구 핫스팟 · 꺼내기 버튼 · 손 모션 오버레이
  btnPickup: $('btnPickup'), prizeHit: $('prizeHit'), handGrab: $('handGrab'), handStage: $('handStage'),
  handDollImg: $('handDollImg'), handSpark: $('handSpark'),
};

// ─────────────────────────────────────────────────────────────────────────────
//  스테이지 · 물리
// ─────────────────────────────────────────────────────────────────────────────
const stage = createStage(canvas);
const sim = new ClawSim();

// ─────────────────────────────────────────────────────────────────────────────
//  게임 상태
// ─────────────────────────────────────────────────────────────────────────────
const G = {
  state: 'IDLE', stateT: 0, clock: 0,
  attempt: null,
  pity: 0, golden: false,
  coins: CONFIG.economy.startCoins,
  stats: { attempts: 0, wins: 0, streak: 0, best: 0, doubles: 0, collection: { pobi: 0, mungchi: 0, dori: 0, nok: 0 }, firstAt: {} },
  soundOn: true,
  hapticOn: true,
  detailOpen: false, detailType: null, resultHold: 2.1,
  newDolls: {},
  camAutoAllowed: true, camAutoSwitched: false, prevCam: 'first',
  pickupPrevCam: null, pickupCam: false,   // v4.5: PICKUP_WAIT '꺼내기' 카메라(정면 PRIZE 문 프레임) 복귀용
  swingPhase: 'travel', swingPhaseT: 0, released: false, droppedDoll: null, collectedDolls: [],
  manual: false,
  inApp: false,            // v4: 카카오톡/인스타 인앱 브라우저 감지
};

let timingOpen = false;
let btnPressed = false;
// v4.4: PICKUP_WAIT → 손으로 인형 꺼내기 모션 상태
const PICKUP_ANIM = { active: false, animating: false, type: null, dollId: null, p: 0, startAt: 0, endedAt: 0, from: { x: 0, y: 0 }, prizePos: { x: 0, y: 0 }, doorCenter: { x: 0, y: 0 }, handAt: { x: 0, y: 0 } };

// ─────────────────────────────────────────────────────────────────────────────
//  저장 / 불러오기 (localStorage)
// ─────────────────────────────────────────────────────────────────────────────
function saveState() {
  try {
    localStorage.setItem(CONFIG.storageKey, JSON.stringify({
      coins: G.coins, pity: G.pity, golden: G.golden, stats: G.stats, soundOn: G.soundOn, hapticOn: G.hapticOn, v: CONFIG.version,
    }));
  } catch (e) { /* 사생활 보호 모드 등 */ }
}

function loadState() {
  try {
    const raw = localStorage.getItem(CONFIG.storageKey);
    if (!raw) return;
    const d = JSON.parse(raw);
    if (typeof d.coins === 'number') G.coins = Math.max(0, d.coins);
    if (typeof d.pity === 'number') G.pity = Math.max(0, Math.min(CONFIG.pity.failsForGolden, d.pity));
    G.golden = !!d.golden || G.pity >= CONFIG.pity.failsForGolden;
    if (d.stats) {
      G.stats.attempts = d.stats.attempts | 0;
      G.stats.wins = d.stats.wins | 0;
      G.stats.streak = d.stats.streak | 0;
      G.stats.best = d.stats.best | 0;
      G.stats.doubles = d.stats.doubles | 0;
      for (const t of DOLL_ORDER) G.stats.collection[t] = (d.stats.collection && d.stats.collection[t]) | 0;
      if (d.stats.firstAt && typeof d.stats.firstAt === 'object') {
        for (const t of DOLL_ORDER) if (typeof d.stats.firstAt[t] === 'string') G.stats.firstAt[t] = d.stats.firstAt[t];
      }
    }
    if (typeof d.soundOn === 'boolean') G.soundOn = d.soundOn;
    if (typeof d.hapticOn === 'boolean') G.hapticOn = d.hapticOn;
  } catch (e) { /* 손상된 저장값은 무시 */ }
}

// ─────────────────────────────────────────────────────────────────────────────
//  사운드 (Web Audio API 합성 · 토글)
// ─────────────────────────────────────────────────────────────────────────────
const Sound = {
  ctx: null, master: null,
  ensure() {
    try {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.42;
        this.master.connect(this.ctx.destination);
      }
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return this.ctx;
    } catch (e) { this.ctx = null; return null; }
  },
  tone(freq, dur, { type = 'sine', vol = 0.18, to = null, delay = 0 } = {}) {
    if (!G.soundOn) return;
    const ctx = this.ensure(); if (!ctx) return;
    try {
      const t0 = ctx.currentTime + delay;
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type;
      o.frequency.setValueAtTime(Math.max(20, freq), t0);
      if (to) o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t0 + dur);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t0 + Math.min(0.02, dur * 0.3));
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g); g.connect(this.master);
      o.start(t0); o.stop(t0 + dur + 0.04);
    } catch (e) { /* 무시 */ }
  },
  noise(dur, { vol = 0.1, delay = 0, freq = 1800, q = 1 } = {}) {
    if (!G.soundOn) return;
    const ctx = this.ensure(); if (!ctx) return;
    try {
      const t0 = ctx.currentTime + delay;
      const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const src = ctx.createBufferSource(); src.buffer = buf;
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
      const g = ctx.createGain(); g.gain.value = vol;
      src.connect(f); f.connect(g); g.connect(this.master);
      src.start(t0);
    } catch (e) { /* 무시 */ }
  },
};

function sfx(name) {
  switch (name) {
    case 'click': Sound.tone(700, 0.05, { type: 'square', vol: 0.07 }); break;
    case 'coin': Sound.tone(1046, 0.05, { type: 'square', vol: 0.08 }); Sound.tone(1568, 0.08, { type: 'square', vol: 0.08, delay: 0.05 }); break;
    case 'drop': Sound.noise(0.6, { vol: 0.05, freq: 380, q: 0.6 }); Sound.tone(150, 0.6, { type: 'sawtooth', vol: 0.055, to: 115 }); break;
    case 'grab': Sound.tone(210, 0.09, { type: 'square', vol: 0.1, to: 130 }); Sound.noise(0.06, { vol: 0.1, freq: 2600 }); break;
    case 'lift': Sound.tone(130, 0.5, { type: 'sawtooth', vol: 0.035, to: 180 }); break;
    case 'slip': Sound.tone(380, 0.28, { type: 'triangle', vol: 0.15, to: 110 }); Sound.noise(0.14, { vol: 0.08, freq: 900 }); break;
    case 'win':
      [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => Sound.tone(f, 0.2, { type: 'triangle', vol: 0.16, delay: i * 0.085 }));
      Sound.tone(1046.5, 0.5, { type: 'sine', vol: 0.1, delay: 0.42 });
      Sound.noise(0.5, { vol: 0.05, freq: 5200, q: 0.7, delay: 0.1 });
      break;
    case 'fail': Sound.tone(300, 0.28, { type: 'sawtooth', vol: 0.1, to: 110 }); Sound.tone(190, 0.34, { type: 'triangle', vol: 0.09, to: 85, delay: 0.16 }); break;
    case 'double': Sound.tone(880, 0.07, { type: 'square', vol: 0.12 }); Sound.tone(1320, 0.12, { type: 'square', vol: 0.12, delay: 0.075 }); Sound.noise(0.07, { vol: 0.08, freq: 4200 }); break;
    case 'golden': [659.25, 880, 1174.66, 1568].forEach((f, i) => Sound.tone(f, 0.24, { type: 'sine', vol: 0.13, delay: i * 0.07 })); Sound.noise(0.6, { vol: 0.04, freq: 7000, delay: 0.05 }); break;
    case 'pickupReady': Sound.tone(784, 0.12, { type: 'triangle', vol: 0.12 }); Sound.tone(1046.5, 0.16, { type: 'triangle', vol: 0.12, delay: 0.11 }); break;
    case 'pickup': Sound.tone(420, 0.32, { type: 'sine', vol: 0.1, to: 980 }); Sound.noise(0.24, { vol: 0.06, freq: 3200, delay: 0.04 }); Sound.tone(1318.5, 0.2, { type: 'sine', vol: 0.1, delay: 0.62 }); break;
    default: break;
  }
}

// ── v4: iOS Web Audio 잠금 해제 — 첫 터치/클릭마다 AudioContext.resume()을 확실히 호출 ──
const audioUnlock = { count: 0, resumeCalls: 0, lastAt: 0 };
function unlockAudio() {
  audioUnlock.count++; audioUnlock.lastAt = Date.now();
  try {
    const ctx = Sound.ensure();
    if (ctx && typeof ctx.resume === 'function') {
      audioUnlock.resumeCalls++;
      const p = ctx.resume();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    }
  } catch (e) { /* ignore */ }
}
['pointerdown', 'touchstart', 'click', 'keydown'].forEach((ev) => {
  try { window.addEventListener(ev, unlockAudio, { capture: true, passive: ev !== 'keydown' }); } catch (e) { window.addEventListener(ev, unlockAudio, true); }
});

// ── v2: 햅틱(진동) — DROP 시작 · GRAB 성공 · 더블 캐치 · 황금 · 미끄러짐 · 배출구 획득 ──
const hapticLog = [];
function hapticSupported() { return !!(typeof navigator !== 'undefined' && navigator && typeof navigator.vibrate === 'function'); }
function vibrate(pattern) {
  if (!G.hapticOn) return false;
  if (!hapticSupported()) return false;      // 미지원 브라우저(iOS Safari 등): 에러 없이 조용히 스킵
  hapticLog.push(pattern);
  try { navigator.vibrate(pattern); return true; } catch (e) { return false; }
}

function flashScreen(color, alpha = 0.4) {
  const el = els.flash;
  el.style.transition = 'none';
  el.style.background = color;
  el.style.opacity = String(alpha);
  // 다음 프레임에 페이드아웃
  requestAnimationFrame(() => {
    el.style.transition = 'opacity .55s ease-out';
    el.style.opacity = '0';
  });
}

// ── v4: 화면 셰이크(screenShake) + 팝 애니메이션 — 아이폰(진동 미지원)도 손맛을 화면·효과음으로 보완 ──
const screenShakeLog = [];
function screenShake(amp = 0.02, dur = 0.2, tag = '') {
  const j = Math.min(6, 1.5 + amp * 120);          // 캔버스 CSS 마이크로 셰이크(px)
  screenShakeLog.push({ tag, amp, dur, jitter: +j.toFixed(1), t: +G.clock.toFixed(2) });
  if (screenShakeLog.length > 80) screenShakeLog.shift();
  try { stage.rig.shakeCamera(amp, dur); } catch (e) { /* ignore */ }
  try {
    if (canvas && typeof canvas.animate === 'function') {
      canvas.animate([
        { transform: 'translate3d(0px, 0px, 0)' },
        { transform: `translate3d(${(-j).toFixed(1)}px, ${(j * 0.6).toFixed(1)}px, 0)` },
        { transform: `translate3d(${(j * 0.8).toFixed(1)}px, ${(-j * 0.5).toFixed(1)}px, 0)` },
        { transform: `translate3d(${(-j * 0.35).toFixed(1)}px, ${(j * 0.25).toFixed(1)}px, 0)` },
        { transform: 'translate3d(0px, 0px, 0)' },
      ], { duration: Math.max(140, Math.round(dur * 1000)), easing: 'ease-out' });
    }
  } catch (e) { /* ignore */ }
}
function popElement(el, scale = 1.1) {
  if (!el || typeof el.animate !== 'function') return;
  try {
    el.animate([
      { transform: 'scale(1)' }, { transform: `scale(${scale})` }, { transform: 'scale(1)' },
    ], { duration: 280, easing: 'ease-out' });
  } catch (e) { /* ignore */ }
}

let toastTimer = 0;
function showToast(text, kind = 'info', ms = 1500) {
  const el = els.toast;
  el.textContent = text;
  el.className = 'toast show ' + kind;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.className = 'toast ' + kind; }, ms);
}

// ─────────────────────────────────────────────────────────────────────────────
//  v4: 내 사진 인형 — 표시 이름/사진 해석 (컬렉션·상세·결과 모달·포토카드 공용)
// ─────────────────────────────────────────────────────────────────────────────
const customImgs = {};      // type -> HTMLImageElement (v4.2: 포토카드용 '봉제 초상' 이미지)
const customRawImgs = {};   // v4.2: type -> 원본(384×512) 사진 HTMLImageElement — 확대/위치 재가공용
const customPortraits = {}; // v4.2: type -> data:image/jpeg 봉제 초상 (컬렉션·상세·결과 모달·포토카드)
const customEdge = {};      // v4.2: type -> [r,g,b] 사진 가장자리 평균 색
const customView = {};      // v4.2: type -> { zoom, offY }
function displayName(type) {
  const r = getCustom(type);
  return (r && r.name) || DOLL_INFO[type].name;
}
function displayShort(type) {
  const r = getCustom(type);
  return (r && r.name) || DOLL_INFO[type].short;
}
function displayPhoto(type) {
  const r = getCustom(type);
  return (r && (customPortraits[type] || r.dataUrl)) || DOLL_PHOTO[type];
}
function isCustomType(type) { return isCustomPhoto(type); }
function escHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function showBanner(emoji, title, sub, kind, type = null) {
  const b = els.banner;
  b.querySelector('.banner-emoji').textContent = emoji;
  b.querySelector('.banner-title').textContent = title;
  b.querySelector('.banner-sub').textContent = sub;
  const win = kind === 'win' && !!(type && DOLL_INFO[type]);
  if (win) {
    const info = DOLL_INFO[type];
    const dn = displayName(type);
    els.bannerImg.src = displayPhoto(type);
    els.bannerImg.alt = dn;
    const owned = DOLL_ORDER.filter((t) => (G.stats.collection[t] || 0) > 0).length;
    els.bannerCollect.textContent = `🏆 ${dn}${isCustomType(type) ? ' (내 사진)' : ''} · 컬렉션 ${owned}/${DOLL_ORDER.length}에 보관됨`;
    els.btnBannerView.textContent = '🗂 컬렉션에 보관됨 · 크게 보기';
  }
  b.className = 'banner ' + kind + (win ? ' has-photo' : '');
  void b.offsetWidth; // 애니메이션 재시작
  b.classList.add('show');
}
function hideBanner() { els.banner.classList.remove('show'); }

// ─────────────────────────────────────────────────────────────────────────────
//  입력 (조이스틱 · 키보드)
// ─────────────────────────────────────────────────────────────────────────────
const joy = { active: false, id: null, x: 0, y: 0 };
const keys = new Set();
const swirl = { lastAngle: 0, prevMag: 0, level: 0, dir: { x: 0, z: 0 } };
const JOY_R = 44, DEADZONE = 0.12;

function readInput() {
  if (joy.active) return { x: joy.x, z: joy.y };
  let x = 0, z = 0;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) x -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) x += 1;
  if (keys.has('KeyW') || keys.has('ArrowUp')) z -= 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) z += 1;
  const l = Math.hypot(x, z);
  if (l > 0) { x /= l; z /= l; }
  return { x, z };
}

function setJoyFromEvent(e) {
  const r = els.joyBase.getBoundingClientRect();
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  const R = Math.max(30, r.width / 2 - 14);
  let dx = e.clientX - cx, dy = e.clientY - cy;
  const len = Math.hypot(dx, dy);
  if (len > R) { dx = (dx / len) * R; dy = (dy / len) * R; }
  els.joyKnob.style.transform = `translate(calc(-50% + ${dx.toFixed(1)}px), calc(-50% + ${dy.toFixed(1)}px))`;
  const nx = dx / R, ny = dy / R;
  const L = Math.hypot(nx, ny);
  if (L < DEADZONE) { joy.x = 0; joy.y = 0; }
  else {
    const power = Math.min(1, (L - DEADZONE) / (1 - DEADZONE));
    joy.x = (nx / L) * power;
    joy.y = (ny / L) * power;
  }
}

els.joyZone.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  ensureAudio();
  joy.active = true; joy.id = e.pointerId;
  try { els.joyZone.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
  setJoyFromEvent(e);
});
els.joyZone.addEventListener('pointermove', (e) => {
  if (joy.active && e.pointerId === joy.id) setJoyFromEvent(e);
});
function joyEnd(e) {
  if (!joy.active || (e && e.pointerId !== joy.id)) return;
  joy.active = false; joy.id = null; joy.x = 0; joy.y = 0;
  swirl.level = 0;
  els.joyKnob.style.transform = 'translate(-50%, -50%)';
}
els.joyZone.addEventListener('pointerup', joyEnd);
els.joyZone.addEventListener('pointercancel', joyEnd);
els.joyZone.addEventListener('lostpointercapture', joyEnd);

function updateSwirl(dt, input) {
  const mag = Math.hypot(input.x, input.z);
  const ang = Math.atan2(input.z, input.x);
  if (mag > 0.55 && swirl.prevMag > 0.55) {
    let d = ang - swirl.lastAngle;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    const w = Math.abs(d / dt);
    // 부드러운 원형 조작(2.5~20 rad/s)만 스윙 보너스로 인정 — 키보드 방향 전환 같은 급변은 제외
    const target = (w >= 2.5 && w <= 20) ? Math.min(1, w / 5.0) : 0;
    swirl.level += (target - swirl.level) * Math.min(1, dt * 8);
    if (target > 0) {
      // 빙빙 도는 접선 방향으로 집게를 더 흔들어 준다
      swirl.dir.x = (d > 0 ? -Math.sin(ang) : Math.sin(ang)) * Math.min(1, w / 4);
      swirl.dir.z = (d > 0 ? Math.cos(ang) : -Math.cos(ang)) * Math.min(1, w / 4);
    }
  } else {
    swirl.level *= Math.exp(-3.5 * dt);
  }
  swirl.lastAngle = ang; swirl.prevMag = mag;
}

// ─────────────────────────────────────────────────────────────────────────────
//  HUD
// ─────────────────────────────────────────────────────────────────────────────
function updateHud() {
  els.coinCount.textContent = String(G.coins);
  const s = G.stats;
  const rate = s.attempts ? Math.round((s.wins / s.attempts) * 100) : 0;
  els.statLine.textContent = `시도 ${s.attempts} · 성공 ${s.wins} (${rate}%) · 연승 ${s.streak}`;
  const segs = els.pity.querySelectorAll('.pity-segs i');
  segs.forEach((el, i) => el.classList.toggle('on', i < G.pity));
  els.pity.classList.toggle('full', G.golden || G.pity >= CONFIG.pity.failsForGolden);
  els.pityCount.textContent = G.golden ? '100%' : `${G.pity}/${CONFIG.pity.failsForGolden}`;
  els.btnSound.textContent = G.soundOn ? '🔊' : '🔇';
  els.btnCoins.classList.toggle('empty', G.coins <= 0);
  updateCollectionUi();
  updateHapticUi();
}

// v2: 컬렉션 N/4 버튼 · 획득 배지 · ㅇ벡틱 안내
function updateCollectionUi() {
  const owned = DOLL_ORDER.filter((t) => (G.stats.collection[t] || 0) > 0).length;
  const total = DOLL_ORDER.length;
  if (els.colCount) els.colCount.textContent = `${owned}/${total}`;
  if (els.colBadge) {
    const n = Object.keys(G.newDolls).length;
    els.colBadge.textContent = String(n);
    els.colBadge.classList.toggle('hidden', n <= 0);
  }
  if (els.btnCollection) els.btnCollection.setAttribute('aria-label', `내 인형 컬렉션 ${owned}/${total} 열기`);
}

function updateHapticUi() {
  const supp = hapticSupported();
  if (els.btnHaptic) {
    els.btnHaptic.classList.toggle('unsupported', !supp);
    els.btnHaptic.classList.toggle('off', !supp || !G.hapticOn);
    els.btnHaptic.textContent = supp ? '📳' : '📴';
    els.btnHaptic.title = supp
      ? (G.hapticOn ? '햅틱(진동) 켜짐 · 탭해서 끄기' : '햅틱(진동) 꺼짐 · 탭해서 켜기')
      : '이 브라우저는 진동(햅틱)을 지원하지 않아요 — 아이폰은 화면 진동·효과음으로 대체';
    els.btnHaptic.setAttribute('aria-label', els.btnHaptic.title);
  }
  if (els.hapticNote) {
    els.hapticNote.textContent = supp
      ? `📳 햅틱(진동): 이 기기에서 지원 · ${G.hapticOn ? '켜짐' : '꺼짐'}`
      : '📴 햅틱(진동): 이 브라우저는 미지원 — 아이폰은 화면 진동·효과음으로 대체';
  }
}

let lastAim = '', lastDropMain = '', lastDropSub = '', lastDropCls = '';

function updateLiveHud() {
  // 조준 힌트
  let text = '인형 위로 조준하세요', cls = 'aim-hint idle';
  if (G.state === 'MOVE_XZ' || G.state === 'IDLE') {
    if (G.golden || G.pity >= CONFIG.pity.failsForGolden) {
      text = '✨ 황금 집게 · 성공 100% 보장'; cls = 'aim-hint golden';
    } else {
      let h = Infinity;
      const k = sim.claw;
      for (const d of sim.dolls) {
        if (d.collected) continue;
        const p = d.body.position;
        if (p.y > CONFIG.aim.aimMaxY || p.y < -0.05) continue;
        const hh = Math.hypot(p.x - k.x, p.z - k.z);
        if (hh < h) h = hh;
      }
      const A = CONFIG.aim;
      if (h <= A.perfectDist) { text = '🎯 정조준 · 80%'; cls = 'aim-hint perfect'; }
      else if (h <= A.slightDist) { text = '🙂 살짝 어긋남 · 50%'; cls = 'aim-hint slight'; }
      else if (h <= A.farDist) { text = '😬 크게 어긋남 · 20%'; cls = 'aim-hint far'; }
    }
  } else if (G.state === 'PICKUP_WAIT') {
    text = '🤲 인형을 꺼내세요!'; cls = 'aim-hint golden';
  } else if (G.state === 'RESULT') {
    text = G.attempt && G.attempt.won ? '🎉 획득!' : '다음 도전!';
  } else {
    text = '집게 작동 중…';
  }
  if (text !== lastAim) { lastAim = text; els.aimHint.textContent = text; els.aimHint.className = cls; }

  // 뽑기 버튼 라벨/클래스
  let main = '뽑기', sub = '하강', bc = '';
  switch (G.state) {
    case 'DROP': main = '하강'; sub = '내려가는 중'; bc = 'busy'; break;
    case 'GRAB': main = '집기'; sub = '꽉!'; bc = 'busy'; break;
    case 'LIFT': main = '상승'; sub = '올리는 중'; bc = 'busy'; break;
    case 'SWING_TO_CHUTE': main = '이동'; sub = '출구로'; bc = 'busy'; break;
    case 'PICKUP_WAIT': main = '꺼내기'; sub = '배출구에서'; bc = 'gold'; break;
    case 'RESULT': main = '결과'; sub = '잠시 후'; bc = 'busy'; break;
    default: break;
  }
  if (timingOpen) { main = '지금!'; sub = '더블 캐치'; bc = 'timing'; }
  if (G.golden) bc += ' gold';
  if (btnPressed) bc += ' pressed';
  bc = bc.trim();
  if (main !== lastDropMain) { lastDropMain = main; els.dropMain.textContent = main; }
  if (sub !== lastDropSub) { lastDropSub = sub; els.dropSub.textContent = sub; }
  if (bc !== lastDropCls) { lastDropCls = bc; els.btnDrop.className = bc; }
}

function setTimingUI(open) {
  if (open === timingOpen) return;
  timingOpen = open;
  if (open) {
    els.timingRing.classList.remove('show');
    void els.timingRing.offsetWidth;
    els.timingRing.classList.add('show');
  } else {
    els.timingRing.classList.remove('show');
  }
}

// ─────────────────────────────────────────────────────────────────────────────
//  카메라
// ─────────────────────────────────────────────────────────────────────────────
function markChip(mode) {
  els.chips.forEach((c) => c.classList.toggle('active', c.dataset.cam === mode));
}

function setCameraMode(mode, byUser = true) {
  if (byUser) { G.camAutoAllowed = false; G.camAutoSwitched = false; G.pickupCam = false; }
  stage.rig.setMode(mode, !!byUser);   // 같은 칩을 다시 누르면 수동 회전을 풀고 프리셋(시선 연동)으로 복귀
  markChip(mode);
  sfx('click');
}

function autoFollow() {
  if (!G.camAutoAllowed) return;
  if (stage.rig.mode !== 'follow') {
    G.prevCam = stage.rig.mode;
    G.camAutoSwitched = true;
    stage.rig.setMode('follow');
    markChip('follow');
  }
}

function restoreCamera() {
  if (G.camAutoSwitched) {
    G.camAutoSwitched = false;
    stage.rig.setMode(G.prevCam);
    markChip(G.prevCam);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
//  인형 메시
// ─────────────────────────────────────────────────────────────────────────────
/** v4.4: 해당 타입의 3D 인형 그룹 생성 — 내 사진이 있으면 원래 몸통 대신 '사진 통째로 봉제 쿠션 인형' */
function createDollGroup(type) {
  if (isCustomPhoto(type)) {
    const img = customRawImgs[type];
    if (img) {
      const rec = getCustom(type);
      const v = customView[type] || { zoom: rec ? rec.zoom : 1, offY: rec ? rec.offY : 0 };
      const edge = customEdge[type] || (customEdge[type] = extractEdgeColor(img));
      return buildPhotoPlushMesh(type, img, { zoom: v.zoom, offY: v.offY, edge });
    }
  }
  return createDollMesh(type);
}
function attachMesh(rec) {
  const group = createDollGroup(rec.type);
  const sp = createRaritySparkles(rec.type);
  if (sp) group.add(sp);
  group.position.set(rec.body.position.x, rec.body.position.y, rec.body.position.z);
  group.quaternion.set(rec.body.quaternion.x, rec.body.quaternion.y, rec.body.quaternion.z, rec.body.quaternion.w);
  stage.scene.add(group);
  rec.mesh = { group, sparkle: sp };
}

/** v4.4: 교체된 이전 그룹 정리 — 공유 재질(오리지널)은 건드리지 않고, own 표시된 포토 쿠션 재질·지오메트리만 해제 */
function disposeDollGroup(group) {
  if (!group) return;
  group.traverse((o) => {
    if (!o.isMesh) return;
    if (o.geometry) { try { o.geometry.dispose(); } catch (e) { /* ignore */ } }
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      if (!m || !m.userData || !m.userData.own) continue;
      try { if (m.map) m.map.dispose(); } catch (e) { /* ignore */ }
      try { m.dispose(); } catch (e) { /* ignore */ }
    }
  });
}

function spawnInitialDolls() {
  for (const [type, x, z, y] of CONFIG.initialDolls) {
    const rec = sim.addDoll(type, x, z, y == null ? null : y);
    attachMesh(rec);
  }
}

function respawnDoll() {
  const w = CONFIG.dollSpawnWeights;
  let r = Math.random(), type = DOLL_ORDER[0];
  for (const t of DOLL_ORDER) { if (r < w[t]) { type = t; break; } r -= w[t]; }
  const rr = CONFIG.dollRadius[type];
  let x = 0, z = 0, bestX = 0, bestZ = 0, bestGap = -1;
  for (let i = 0; i < 40; i++) {
    // v3: 아담해진 캐비닛(2.24×1.96) 안에 새 인형이 들어갈 자리 찾기
    const cx = (Math.random() * 2 - 1) * (CONFIG.cabinet.halfW - rr - 0.10);
    const cz = (Math.random() * 2 - 1) * (CONFIG.cabinet.halfD - rr - 0.10);
    const farChute = !(Math.abs(cx - CH.x) < CH.halfX + rr + 0.03 + (CH.guardT || 0.03) && Math.abs(cz - CH.z) < CH.halfZ + rr + 0.03 + (CH.guardT || 0.03));
    const farClaw = Math.hypot(cx - sim.claw.x, cz - sim.claw.z) > 0.34;
    if (!farChute || !farClaw) continue;
    let gap = 10;
    for (const d of sim.dolls) {
      if (d.collected) continue;
      gap = Math.min(gap, Math.hypot(d.body.position.x - cx, d.body.position.z - cz));
    }
    if (gap > bestGap) { bestGap = gap; bestX = cx; bestZ = cz; }
    if (gap > 0.54) break;
  }
  x = bestX; z = bestZ;
  // v4.4: 새 인형은 더미 바로 위에서 떨어뜨린다 (높아진 hoverY 2.51을 그대로 쓰면 너무 높이서 떨어져 많이 튄다)
  const rec = sim.addDoll(type, x, z, Math.min(CONFIG.claw.hoverY - 0.18, 1.35));
  attachMesh(rec);
}

/** v4.3: 배출구 통로로 굴러 떨어진 인형(드롭된 인형 제외)을 바닥의 빈 자리로 되돌린다 — 통로가 막히지 않게 */
function rescueDollFromChute(doll) {
  const rr = doll.radius;
  let bx = 0, bz = 0, bestGap = -1;
  for (let i = 0; i < 48; i++) {
    const cx = (Math.random() * 2 - 1) * (CONFIG.cabinet.halfW - rr - 0.10);
    const cz = (Math.random() * 2 - 1) * (CONFIG.cabinet.halfD - rr - 0.10);
    const farChute = !(Math.abs(cx - CH.x) < CH.halfX + rr + 0.10 + (CH.guardT || 0.03) && Math.abs(cz - CH.z) < CH.halfZ + rr + 0.10 + (CH.guardT || 0.03));
    if (!farChute) continue;
    let gap = 10;
    for (const d of sim.dolls) {
      if (d.collected || d === doll) continue;
      const p = d.body.position;
      if (p.y < -0.05) continue;
      gap = Math.min(gap, Math.hypot(p.x - cx, p.z - cz));
    }
    if (gap > bestGap) { bestGap = gap; bx = cx; bz = cz; }
    if (gap > 0.54) break;
  }
  const b = doll.body;
  b.wakeUp();
  b.position.set(bx, rr + 0.06, bz);
  b.velocity.set(0, 0, 0);
  b.angularVelocity.set(0, 0, 0);
}

function collectDoll(doll) {
  doll.collected = true;
  if (doll.mesh) doll.mesh.group.visible = false;
  G.collectedDolls.push(doll);
}

// ─────────────────────────────────────────────────────────────────────────────
//  상태 전환
// ─────────────────────────────────────────────────────────────────────────────
function startAttempt() {
  if (G.state !== 'IDLE' && G.state !== 'MOVE_XZ') return;
  if (G.coins <= 0) {
    showToast('코인이 없어요! 🪙 무료+ 버튼을 눌러 충전하세요', 'bad', 1500);
    return;
  }
  G.coins--;
  G.stats.attempts++;
  G.attempt = {
    id: G.stats.attempts, guaranteed: G.golden,
    resolved: false, resolveClock: 0, timingOpen: false, timingClosed: false,
    target: null, type: null, level: null, chance: 0, dist: null,
    success: false, doubleCatch: false, rescued: false,
    slipped: false, slipPhase: 'lift', slipDelay: null, slipT: 0, gripBase: 0,
    won: null,
  };
  G.state = 'DROP'; G.stateT = 0;
  sim.setClawOpen(1);
  autoFollow();
  sfx('drop'); vibrate(25);                    // v2: DROP 시작 — 짧게
  els.hintBar.style.opacity = '0';
  updateHud(); updateLiveHud();
}

// v3: 커다란 집게는 인형을 만나면 '푹 감싸는' 각도(gripOpen)에서 멈춘다 — 인형이 없으면 끝까지 오므린다
function hasGrabCandidate() {
  const k = sim.claw, A = CONFIG.aim;
  for (const d of sim.dolls) {
    if (d.collected) continue;
    const p = d.body.position;
    if (p.y > A.aimMaxY || p.y < -0.05) continue;
    if (Math.hypot(p.x - k.x, p.z - k.z) <= A.luckyRange) return true;
  }
  return false;
}

function enterGrab() {
  G.state = 'GRAB'; G.stateT = 0;
  const cand = hasGrabCandidate();
  sim.setClawOpen(cand ? CONFIG.claw.gripOpen : 0);
  sim.startBounce(cand);      // v4.2: 인형에 닿는 순간 집게가 살짝 튀는 반동(0.26s)
  sfx('grab');
}

function enterLift() {
  G.state = 'LIFT'; G.stateT = 0;
  const a = G.attempt;
  if (a && a.resolved && sim.grip) {
    sfx('lift');
    sim.startLiftWeight();    // v4.2: 무게 처짐 스프링(0.15~0.25s·긴장 흔들림) 시작
  }
}

function enterSwing() {
  G.state = 'SWING_TO_CHUTE'; G.stateT = 0;
  G.swingPhase = 'travel'; G.swingPhaseT = 0; G.released = false; G.droppedDoll = null;
  sim.claw.sagY = 0; sim.claw.sagV = 0;   // v4.2: 상단 도착 — 처짐은 다 끝났다
  const a = G.attempt;
  if (a && a.resolved && !a.success && !a.doubleCatch && a.slipPhase === 'swing' && !a.slipped) {
    a.slipDelay = 0.06 + Math.random() * 0.2;
  }
}

function resolveGrip() {
  const a = G.attempt;
  if (!a || a.resolved) return;
  a.resolved = true;
  a.resolveClock = G.clock;
  a.timingOpen = true;
  a.resolveT = G.stateT;

  const k = sim.claw, A = CONFIG.aim;
  let best = null, bestH = Infinity, bestScore = Infinity;
  for (const d of sim.dolls) {
    if (d.collected) continue;
    const p = d.body.position;
    if (p.y > CONFIG.aim.aimMaxY || p.y < -0.05) continue;
    const h = Math.hypot(p.x - k.x, p.z - k.z);
    if (h > A.luckyRange) continue;
    const score = h + Math.abs(p.y - 0.3) * 0.25;
    if (score < bestScore) { bestScore = score; best = d; bestH = h; }
  }

  let level, chance, label, kind;
  if (!best) { level = 'none'; chance = 0; label = '빗나감! 인형이 없어요'; kind = 'bad'; }
  else if (bestH <= A.perfectDist) { level = 'perfect'; chance = A.chances.perfect; label = `🎯 정조준! 성공 확률 ${Math.round(chance * 100)}%`; kind = 'good'; }
  else if (bestH <= A.slightDist) { level = 'slight'; chance = A.chances.slight; label = `🙂 살짝 어긋남 · 성공 확률 ${Math.round(chance * 100)}%`; kind = 'info'; }
  else if (bestH <= A.farDist) { level = 'far'; chance = A.chances.far; label = `😬 크게 어긋남 · 성공 확률 ${Math.round(chance * 100)}%`; kind = 'info'; }
  else { level = 'miss'; chance = A.chances.miss; label = `💦 간신히 걸림 · 성공 확률 ${Math.round(chance * 100)}%`; kind = 'info'; }

  const guaranteed = !!a.guaranteed && !!best;
  let success = false;
  if (best) {
    success = guaranteed ? true : Math.random() < chance;
  }
  if (guaranteed) { chance = 1; label = '✨ 황금 집게! 100% 보장'; kind = 'good'; }

  a.target = best; a.type = best ? best.type : null; a.dist = best ? +bestH.toFixed(3) : null;
  a.level = level; a.chance = chance; a.success = success; a.guaranteed = guaranteed;
  a.label = label;

  if (best) {
    const base = 26 * (guaranteed ? 1.35 : 1.0);
    a.gripBase = base;
    sim.attachGrip(best, base);
    G.attachInfo = {
      dollId: best.id, doll: [+best.body.position.x.toFixed(3), +best.body.position.y.toFixed(3), +best.body.position.z.toFixed(3)],
      claw: [+k.x.toFixed(3), +k.y.toFixed(3), +k.z.toFixed(3)],
      pivot: sim.grip ? [+sim.grip.constraint.pivotA.x.toFixed(3), +sim.grip.constraint.pivotA.y.toFixed(3), +sim.grip.constraint.pivotA.z.toFixed(3)] : null,
    };
    if (!success) {
      // 실패 확정 → 미끄러짐 시점 계획 (출구 앞 낙하는 만들지 않는다)
      const r = Math.random();
      if (r < 0.5) { a.slipPhase = 'lift'; a.slipDelay = 0.12 + Math.random() * 0.22; }
      else if (r < 0.82) { a.slipPhase = 'lift'; a.slipDelay = 0.45 + Math.random() * 0.3; }
      else { a.slipPhase = 'swing'; a.slipDelay = 0.06 + Math.random() * 0.2; }
    }
  }

  showToast(label, kind, 1300);
  stage.pulseRing(success ? 0x7cf6ff : 0xff5a7a);
  if (success) {
    // v2: 인형을 잡은 순간 — 묵직하게 (황금 집게 보장 → 더 길고 묵직한 패턴)
    vibrate(guaranteed ? [60, 30, 60, 30, 120] : [45, 30, 80]);
    screenShake(0.012, 0.15, 'grab');      // v4: 아이폰은 카메라·캔버스 셰이크로 대체
  }
}

function updateTimingWindow() {
  const a = G.attempt;
  if (!a || !a.resolved) { setTimingUI(false); return; }
  const since = G.clock - a.resolveClock;
  const open = !a.doubleCatch && !a.slipped && !!a.target && since <= CONFIG.doubleCatch.window;
  a.timingOpen = open;
  if (!open && !a.timingClosed && since > CONFIG.doubleCatch.window) a.timingClosed = true;
  setTimingUI(open);
}

function triggerDoubleCatch() {
  const a = G.attempt;
  if (!a || a.doubleCatch || a.slipped || !a.target) return;
  a.doubleCatch = true;
  setTimingUI(false);
  const wasFail = !a.success;
  if (wasFail) { a.success = true; a.rescued = true; }
  a.slipDelay = null;
  if (sim.grip) sim.setGripForce(a.gripBase * CONFIG.doubleCatch.gripBonus);
  G.stats.doubles++;
  showToast(wasFail ? '⚡ 더블 캐치! 악력 보너스로 되잡았다!' : '⚡ 더블 캐치! 악력 보너스!', 'good', 1200);
  sfx('double'); vibrate([30, 20, 60, 25, 100]);       // v2: 더블 캐치 성공
  stage.pulseRing(0x7cf6ff); screenShake(0.014, 0.17, 'double'); popElement(els.btnDrop, 1.14);
  flashScreen('#3df5ff', 0.22);
}

function doSlip() {
  const a = G.attempt;
  if (!a || a.slipped) return;
  a.slipped = true; a.success = false; a.slipT = G.stateT;
  setTimingUI(false);
  const doll = sim.releaseGrip();
  if (doll) {
    doll.body.wakeUp();
    const ang = Math.random() * Math.PI * 2;
    doll.body.velocity.set(Math.cos(ang) * 0.22, 0.05, Math.sin(ang) * 0.22);
    doll.body.angularVelocity.set((Math.random() - 0.5) * 3.5, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 3.5);
  }
  showToast('앗! 미끄러졌어요 😤', 'bad', 1100);
  sfx('slip'); vibrate([80, 40, 40]); screenShake(0.022, 0.22, 'slip');   // v2: 둔탁하게 미끄러짐 · v4: 화면 셰이크
}

// ─────────────────────────────────────────────────────────────────────────────
//  v4.4: PICKUP_WAIT — 인형이 배출구로 빠지면 곧바로 결과 모달이 아니라,
//  하단 PRIZE 배출구나 [🤲 인형 꺼내기!] 버튼을 눌러 손 모션으로 꺼낸 뒤 RESULT 를 연다.
// ─────────────────────────────────────────────────────────────────────────────
function positionPickupUi() {
  if (!els.prizeHit || !els.btnPickup) return;
  const w = window.innerWidth, h = window.innerHeight;
  // v4.5: 3D 'PRIZE' 배출구 문(흰 테둘리 검은 네모 창)의 실제 중심·네 모서리를 화면 좌표로 정확히 투영
  const d = prizeDoorScreen();
  const halfW = Math.max(52, Math.min(96, (d.x1 - d.x0) / 2));
  const halfH = Math.max(29, Math.min(56, (d.y1 - d.y0) / 2));
  // 문이 하단 조작부(조이스틱·뽑기 버튼, 아래 ~215px) 뒤로 절대 숨지 않도록 clamp
  const topMax = Math.min(h * 0.70, h - 215) - halfH;
  const px = Math.max(halfW + 6, Math.min(w - halfW - 6, d.cx));
  const py = Math.max(140 + halfH, Math.min(topMax, d.cy));
  els.prizeHit.style.left = px.toFixed(1) + 'px';
  els.prizeHit.style.top = py.toFixed(1) + 'px';
  els.prizeHit.style.width = (halfW * 2).toFixed(1) + 'px';
  els.prizeHit.style.height = (halfH * 2).toFixed(1) + 'px';
  PICKUP_ANIM.prizePos = { x: px, y: py };
  PICKUP_ANIM.doorCenter = { x: d.cx, y: d.cy };
  // 손 모션 시작점 = PRIZE 네모 문 중앙 (손바닥이 문 안으로 들어가도록 스테이지 중심은 손 크기만큼 위)
  const offY = (CONFIG.pickup && CONFIG.pickup.handOffsetY) || 58;
  PICKUP_ANIM.from = { x: px, y: py - offY };
  PICKUP_ANIM.handAt = { x: px, y: py };
}

/** v4.5: PRIZE 배출구 문(검은 네모 창) 정면 중심·상하좌우 모서리의 화면 좌표(px) */
function prizeDoorScreen() {
  const PD = (CONFIG.chute && CONFIG.chute.prizeDoor) || { xo: -0.05, y: -0.55, zo: 0.365, w: 0.74, h: 0.40 };
  const D = CONFIG.cabinet.halfD;
  const cx = CH.x + PD.xo, cyy = PD.y, cz = D + PD.zo;
  const c = stage.projectWorld(cx, cyy, cz);
  const a = stage.projectWorld(cx - PD.w / 2, cyy - PD.h / 2, cz);
  const b = stage.projectWorld(cx + PD.w / 2, cyy + PD.h / 2, cz);
  return {
    cx: c.x, cy: c.y,
    x0: Math.min(a.x, b.x), x1: Math.max(a.x, b.x), y0: Math.min(a.y, b.y), y1: Math.max(a.y, b.y),
    world: [cx, cyy, cz],
  };
}

function updatePickupUi() {
  const on = G.state === 'PICKUP_WAIT' && !PICKUP_ANIM.animating;
  if (els.btnPickup) els.btnPickup.classList.toggle('hidden', !on);
  if (els.prizeHit) els.prizeHit.classList.toggle('hidden', !on);
  if (on) positionPickupUi();
}

function enterPickupWait() {
  if (G.state === 'PICKUP_WAIT') return;
  G.state = 'PICKUP_WAIT'; G.stateT = 0;
  const a = G.attempt;
  PICKUP_ANIM.active = true; PICKUP_ANIM.animating = false; PICKUP_ANIM.p = 0;
  PICKUP_ANIM.type = (a && a.type) || (G.droppedDoll && G.droppedDoll.type) || null;
  PICKUP_ANIM.dollId = G.droppedDoll ? G.droppedDoll.id : null;
  restoreCamera();
  // v4.5: PRIZE 네모 문이 HUD·조작부 사이에 보이도록 '꺼내기' 카메라로 전환 + 문 둘레 은은한 발광 링 ON
  if (!G.pickupCam) G.pickupPrevCam = stage.rig.mode;
  G.pickupCam = true;
  stage.rig.setMode('pickup');
  markChip('');
  stage.setPrizeGlow(true);
  updatePickupUi();
  showToast('🎉 인형이 나왔어요! 👆 PRIZE 배출구 또는 [🤲 인형 꺼내기!]를 누르세요', 'good', 2400);
  sfx('pickupReady'); vibrate([30, 40, 30]);
  updateHud(); updateLiveHud();
}

function startPickupAnim() {
  if (G.state !== 'PICKUP_WAIT' || PICKUP_ANIM.animating) return false;
  // v4.5: '꺼내기' 카메라가 아직 넘어오는 중이면 먼저 앉혀서 PRIZE 문 좌표를 정확히 잡는다 (사용자가 다른 카메라를 골랐으면 그대로 둠)
  if (stage.rig.mode === 'pickup' && stage.rig.transition) stage.rig.snapToPreset(sim.claw);
  positionPickupUi();
  PICKUP_ANIM.animating = true;
  PICKUP_ANIM.p = 0;
  PICKUP_ANIM.startAt = performance.now();
  PICKUP_ANIM.endedAt = 0;
  const t = PICKUP_ANIM.type;
  if (els.handDollImg) {
    els.handDollImg.src = t ? displayPhoto(t) : '';
    els.handDollImg.alt = t ? displayShort(t) : '인형';
  }
  if (els.handGrab) els.handGrab.classList.remove('hidden');
  if (els.btnPickup) els.btnPickup.classList.add('hidden');
  if (els.prizeHit) els.prizeHit.classList.add('hidden');
  applyPickupAnim(0);
  sfx('pickup'); vibrate([25, 30, 45]);
  try { requestAnimationFrame(tickPickupAnim); } catch (e) { finishPickupAnim(); }
  return true;
}

function tickPickupAnim(now) {
  if (!PICKUP_ANIM.animating) return;
  const ms = (CONFIG.pickup && CONFIG.pickup.animMs) || 1000;
  const p = Math.max(0, Math.min(1, (now - PICKUP_ANIM.startAt) / ms));
  PICKUP_ANIM.p = p;
  applyPickupAnim(p);
  if (p >= 1) { finishPickupAnim(); return; }
  requestAnimationFrame(tickPickupAnim);
}

function applyPickupAnim(p) {
  const st = els.handStage;
  if (!st) return;
  const w = window.innerWidth, h = window.innerHeight;
  const C = CONFIG.pickup || {};
  const from = PICKUP_ANIM.from || { x: w * 0.28, y: h * 0.62 };
  const to = { x: w * 0.5, y: h * 0.45 };
  const cl = (v, a, b) => Math.max(a, Math.min(b, v));
  const easeOut = (t) => 1 - Math.pow(1 - t, 3);
  const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  // v4.5 3단: ① PRIZE 네모 문 안으로 쑉 들어감 → ② 인형을 쥐고 문 밖으로 쏙 → ③ 화면 중앙 앞으로
  const dipEnd = C.dipEnd || 0.20, riseEnd = C.riseEnd || 0.46, moveEnd = C.moveEnd || 0.82;
  const tD = cl(p / dipEnd, 0, 1);
  const tR = cl((p - dipEnd) / Math.max(0.01, riseEnd - dipEnd), 0, 1);
  const tM = cl((p - riseEnd) / Math.max(0.01, moveEnd - riseEnd), 0, 1);
  const tP = cl((p - moveEnd) / Math.max(0.01, 1 - moveEnd), 0, 1);
  const eD = easeOut(tD), eR = easeOut(tR), eM = easeInOut(tM);
  const pullH = Math.max(72, Math.min(124, h * 0.145));  // 문 밖으로 빼올리는 높이(px) — 상단 HUD 버튼 아래에서 머무르게
  const dipY = 24;                                        // 문 안으로 들어가는 깊이(px)
  let x = from.x, y = from.y + dipY * eD;
  let scale = 0.46 + 0.20 * eD;
  let rot = -9 * eD;
  let opacity = Math.min(1, tD * 3.4);
  let dollS = 0.01, dollO = 0;
  if (tR > 0) {
    y = from.y + dipY - (dipY + pullH) * eR;
    scale = 0.66 + 0.30 * eR;
    rot = -9 * (1 - eR);
    dollS = 0.35 + 0.65 * cl(tR * 1.7, 0, 1);
    dollO = Math.min(1, tR * 4.5);
  }
  if (tM > 0) {
    const y0 = from.y + dipY - pullH;
    x = from.x + (to.x - from.x) * eM;
    y = y0 + (to.y - y0) * eM - Math.sin(Math.PI * tM) * 18;
    scale = 0.96 + (1.12 - 0.96) * eM;
    rot = 3 * eM;
    dollS = 1; dollO = 1;
  }
  if (tP > 0) {
    scale += Math.sin(Math.PI * tP) * 0.18;
    y -= Math.sin(Math.PI * tP) * 8;
    dollS = 1 + Math.sin(Math.PI * tP) * 0.12;
  }
  st.style.opacity = String(opacity);
  st.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%) scale(${scale.toFixed(3)}) rotate(${rot.toFixed(2)}deg)`;
  if (els.handSpark) els.handSpark.style.opacity = String(tP > 0 ? Math.min(1, tP * 1.8) : 0);
  if (els.handDollImg) {
    els.handDollImg.style.opacity = String(dollO);
    els.handDollImg.style.transform = `scale(${dollS.toFixed(3)})`;
    els.handDollImg.style.transformOrigin = '50% 80%';
    els.handDollImg.style.filter = tP > 0
      ? `drop-shadow(0 0 ${(10 + 18 * Math.sin(Math.PI * tP)).toFixed(1)}px rgba(255,225,130,.95))`
      : '';
  }
}

function finishPickupAnim() {
  if (!PICKUP_ANIM.animating) return;
  PICKUP_ANIM.animating = false;
  PICKUP_ANIM.p = 1;
  PICKUP_ANIM.endedAt = performance.now();
  if (els.handGrab) els.handGrab.classList.add('hidden');
  if (els.btnPickup) els.btnPickup.classList.add('hidden');
  if (els.prizeHit) els.prizeHit.classList.add('hidden');
  if (G.state === 'PICKUP_WAIT') enterResult(true);
}

function hidePickupUi() {
  PICKUP_ANIM.active = false; PICKUP_ANIM.animating = false; PICKUP_ANIM.p = 0;
  if (els.handGrab) els.handGrab.classList.add('hidden');
  if (els.btnPickup) els.btnPickup.classList.add('hidden');
  if (els.prizeHit) els.prizeHit.classList.add('hidden');
  stage.setPrizeGlow(false);
  if (G.pickupCam) {                         // v4.5: '꺼내기' 카메라 → 보던 카메라로 복귀
    G.pickupCam = false;
    const pc = G.pickupPrevCam || 'first';
    stage.rig.setMode(pc);
    markChip(pc);
  }
}

function enterResult(won) {
  if (G.state === 'RESULT') return;
  G.state = 'RESULT'; G.stateT = 0;
  hidePickupUi();
  setTimingUI(false);
  const a = G.attempt;
  if (!a) return;
  a.won = won;
  if (won) {
    const type = a.type;
    G.stats.wins++; G.stats.streak++; G.stats.best = Math.max(G.stats.best, G.stats.streak);
    G.stats.collection[type] = (G.stats.collection[type] || 0) + 1;
    if (!G.stats.firstAt) G.stats.firstAt = {};
    if (!G.stats.firstAt[type]) G.stats.firstAt[type] = new Date().toISOString();
    G.newDolls[type] = true;
    G.pity = 0;
    if (G.golden) setGolden(false);
    const info = DOLL_INFO[type];
    G.resultHold = 2.5;                       // v2: 결과 모달을 읽을 수 있게 잠깐 더
    showBanner(info.emoji, `${displayShort(type)} 획득!`, `${info.rank}${a.guaranteed ? ' · 황금 집게 보장' : ''} · ${G.stats.streak}연승`, 'win', type);
    sfx('win'); vibrate([50, 40, 50, 40, 140]);   // v2: 배출구 획득 — 축하 리듬
    screenShake(0.04, 0.36, 'win'); popElement(els.btnDrop, 1.12); flashScreen('#ffd23f', 0.32);
    respawnDoll();
  } else if (a.guaranteed && !a.target) {
    // 빈 집게 → 황금 게이지는 그대로 유지
    G.resultHold = 2.1;
    showBanner('🫥', '빈 집게!', '인형 위에 조준한 뒤 다시 눌러요 · 황금 게이지는 그대로!', 'fail');
    sfx('fail'); vibrate([80, 40, 40]);
  } else {
    G.stats.streak = 0;
    G.pity = Math.min(CONFIG.pity.failsForGolden, G.pity + 1);
    if (G.pity >= CONFIG.pity.failsForGolden) {
      setGolden(true);
      G.resultHold = 2.1;
      showBanner('✨', '황금 집게 타임!', '원한 게이지 100% · 다음 시도는 100% 성공!', 'golden');
      sfx('golden'); vibrate([50, 30, 50, 30, 80]); flashScreen('#ffd23f', 0.42); screenShake(0.032, 0.32, 'golden'); popElement(els.btnDrop, 1.1);
    } else {
      G.resultHold = 2.1;
      showBanner('😤', '아깝다!', `원한 게이지 ${G.pity}/3 · 다음 시도에서 더 잘 조준해 봐요`, 'fail');
      sfx('fail'); vibrate([80, 40, 40]); screenShake(0.026, 0.26, 'fail');
    }
  }
  updateHud(); saveState();
}

function exitResult() {
  hideBanner();
  hidePickupUi();
  for (const d of G.collectedDolls) {
    if (d.mesh) stage.scene.remove(d.mesh.group);
    sim.removeDoll(d);
  }
  G.collectedDolls = [];
  G.droppedDoll = null;
  G.attempt = null;
  if (G.detailOpen) closeDetail(true);
  restoreCamera();
  sim.setClawOpen(1);
  G.state = 'MOVE_XZ'; G.stateT = 0;
  updateHud(); updateLiveHud();
}

function setGolden(on) {
  G.golden = on;
  stage.setGolden(on);
}

// ─────────────────────────────────────────────────────────────────────────────
//  뽑기 버튼 / 코인 / 도감
// ─────────────────────────────────────────────────────────────────────────────
function onDropPress() {
  ensureAudio();
  if (G.state === 'PICKUP_WAIT') { startPickupAnim(); return; }
  if (G.state === 'IDLE' || G.state === 'MOVE_XZ') { startAttempt(); return; }
  const a = G.attempt;
  if (a && a.timingOpen && !a.doubleCatch && a.target && !a.slipped) { triggerDoubleCatch(); return; }
  if (G.state === 'RESULT' && G.stateT > 0.7) exitResult();
}

function refillCoins() {
  G.coins += CONFIG.economy.refillAmount;
  sfx('coin');
  showToast(`무료 코인 +${CONFIG.economy.refillAmount}! 🪙`, 'info', 1000);
  updateHud(); saveState();
}

// ─────────────────────────────────────────────────────────────────────────────
//  v2: 컬렉션(도감) · 상세 뷰어 · 포토카드 PNG
// ─────────────────────────────────────────────────────────────────────────────
const photoImgs = {};   // 포토카드 캔버스용 HTMLImageElement

function loadPhotoImages() {
  return Promise.all(DOLL_ORDER.map((t) => new Promise((res) => {
    const im = new Image();
    let done = false;
    const fin = (ok) => { if (!done) { done = true; if (ok) photoImgs[t] = im; res(ok); } };
    im.onload = () => fin(true);
    im.onerror = () => fin(false);
    im.src = DOLL_PHOTO[t];
    if (im.complete && im.naturalWidth) fin(true);
    setTimeout(() => fin(false), 6000);
  })));
}

function formatFirstAt(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '—';
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}.${p(d.getMonth() + 1)}.${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function renderBook() {
  const s = G.stats;
  const rate = s.attempts ? Math.round((s.wins / s.attempts) * 100) : 0;
  els.bookStats.innerHTML = [
    ['뽑은 횟수', s.attempts], ['성공', s.wins], ['성공률', rate + '%'], ['최고 연승', s.best + '연승'],
  ].map(([k, v]) => `<div class="stat-box"><b>${v}</b><span>${k}</span></div>`).join('');
  const owned = DOLL_ORDER.filter((t) => (s.collection[t] || 0) > 0).length;
  els.bookTotal.textContent = `${owned} / ${DOLL_ORDER.length}`;
  if (els.bookProgress) els.bookProgress.style.width = `${(owned / DOLL_ORDER.length) * 100}%`;
  els.bookGrid.innerHTML = DOLL_ORDER.map((t) => {
    const info = DOLL_INFO[t];
    const n = s.collection[t] || 0;
    const has = n > 0;
    const first = has ? formatFirstAt(s.firstAt && s.firstAt[t]).slice(0, 10) : '';
    const nm = displayName(t);
    const cust = isCustomType(t);
    return `<button type="button" class="doll-card rank-${info.rankKey} ${has ? 'owned' : 'locked'}${cust ? ' has-custom' : ''}" data-doll="${t}" data-owned="${has ? '1' : '0'}">
      <div class="doll-photo-wrap">
        <img class="doll-photo" src="${displayPhoto(t)}" alt="${has ? escHtml(nm) : '미획득 인형'}" draggable="false">
        ${has
          ? `<div class="doll-count">×${n}</div><span class="doll-rank doll-rank-badge">${info.rank} ${info.badge}</span>`
          : `<div class="lock-veil"><span>🔒</span><b>미획득</b></div>`}
      </div>
      <div class="doll-name">${has ? escHtml(nm) + (cust ? '<span class="doll-custom-tag">📷 내 사진</span>' : '') : '???'}</div>
      <span class="doll-rank">${info.rank} ${info.badge}</span>
      <div class="doll-desc">${has ? (cust ? `${escHtml(nm)} — 내 사진으로 만든 ${info.rank} 인형이에요.` : info.desc) : `${info.rank} 등급 · 아직 뽑지 못한 인형이에요`}</div>
      <div class="doll-cta">${has ? `크게 보기 ▸${first ? ' · ' + first : ''}` : '뽑으면 여기에 보관돼요'}</div>
    </button>`;
  }).join('');
  els.bookGrid.querySelectorAll('.doll-card').forEach((el) => {
    el.addEventListener('click', () => {
      const t = el.dataset.doll;
      if (el.dataset.owned === '1') openDetail(t);
      else { showToast('아직 못 뽑은 인형이에요! 🔒', 'info', 1100); sfx('click'); }
    });
  });
  updateHapticUi();
}

function openBook(open) {
  els.bookModal.classList.toggle('hidden', !open);
  if (open) {
    G.newDolls = {};                 // 컬렉션을 열어보면 획득 배지 초기화
    renderBook(); updateCollectionUi(); sfx('click');
  }
}

// ── 상세 뷰어 (드래그 틸트 + 빛 반사) ─────────────────────────
const tilt = { active: false, id: null, sx: 0, sy: 0, bx: 0, by: 0, rx: 0, ry: 0 };

function setCardTilt(rx, ry) {
  tilt.rx = rx; tilt.ry = ry;
  els.detailCard.style.transform = `perspective(1000px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg) scale(1.03)`;
  const gx = 50 - ry * 2.4, gy = 50 + rx * 2.4;
  els.detailGlare.style.background = `radial-gradient(circle at ${gx.toFixed(1)}% ${gy.toFixed(1)}%, rgba(255,255,255,.78), rgba(255,255,255,.14) 38%, rgba(255,255,255,0) 62%)`;
  els.detailGlare.style.opacity = String(Math.min(0.85, 0.22 + (Math.abs(rx) + Math.abs(ry)) / 55));
}

function openDetail(type) {
  const info = DOLL_INFO[type];
  if (!info) return;
  const n = G.stats.collection[type] || 0;
  const nm = displayName(type);
  const cust = isCustomType(type);
  G.detailOpen = true; G.detailType = type;
  els.detailSheet.className = `detail-sheet rank-${info.rankKey}${cust ? ' is-custom' : ''}`;
  els.detailImg.src = displayPhoto(type);
  els.detailImg.alt = nm;
  els.detailRank.textContent = info.rank;
  els.detailCardName.textContent = nm;
  els.detailBadge.textContent = info.badge;
  els.detailName.textContent = nm;
  els.detailRankChip.textContent = `${info.rank} ${info.emoji}${cust ? ' · 📷 내 사진' : ''}`;
  els.detailDesc.textContent = cust ? `${nm} — 내 사진으로 만든 ${info.rank} 인형이에요.` : info.desc;
  els.detailCount.textContent = `×${n}`;
  els.detailFirst.textContent = formatFirstAt(G.stats.firstAt && G.stats.firstAt[type]);
  els.detailRankVal.textContent = info.rank;
  els.detailToast.textContent = '';
  els.detailModal.classList.remove('hidden');
  setCardTilt(0, 0);
  sfx('click');
}

function closeDetail(silent = false) {
  if (!G.detailOpen && els.detailModal.classList.contains('hidden')) return;
  G.detailOpen = false;
  els.detailModal.classList.add('hidden');
  els.detailStage.classList.remove('dragging', 'springing');
  if (!silent) {
    sfx('click');
    // 결과 모달의 '크게 보기'로 열었다면, 닫을 때 이어서 결과 마무리
    if (G.state === 'RESULT' && G.stateT >= G.resultHold) exitResult();
  }
}

// ── 포토카드 PNG (1080×1920 · 9:16) ──────────────────────────
function roundRectPath(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

const RANK_COLOR = {
  normal: { main: '#9fc8ff', glow: 'rgba(120,180,255,.75)' },
  rare: { main: '#FFD23F', glow: 'rgba(255,210,63,.8)' },
  super: { main: '#23E5FF', glow: 'rgba(35,229,255,.8)' },
};

function drawPhotoCard(type) {
  const info = DOLL_INFO[type];
  const W = 1080, H = 1920;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  const rc = RANK_COLOR[info.rankKey] || RANK_COLOR.normal;
  const FONT = '"Noto Sans KR", "Malgun Gothic", sans-serif';

  // 1) 배경 — 심해 밤하늘 그라디언트 + 별
  const bg = g.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#251b6e'); bg.addColorStop(0.45, '#120d3c'); bg.addColorStop(1, '#07060f');
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  let seed = 20261226;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  for (let i = 0; i < 150; i++) {
    const x = rnd() * W, y = rnd() * H, r = rnd() * 2.6 + 0.7, a = rnd() * 0.6 + 0.2;
    g.fillStyle = rnd() > 0.72 ? `rgba(124,246,255,${a})` : `rgba(255,255,255,${a})`;
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  }
  // 등급 색 글로우
  const halo = g.createRadialGradient(W / 2, 860, 40, W / 2, 860, 760);
  halo.addColorStop(0, rc.glow); halo.addColorStop(1, 'rgba(0,0,0,0)');
  g.globalAlpha = 0.3; g.fillStyle = halo; g.fillRect(0, 0, W, H); g.globalAlpha = 1;

  // 2) 네온 프레임 (핑크 외곽 + 시안 내곽)
  g.save();
  g.lineWidth = 14; g.strokeStyle = '#FF2E93'; g.shadowColor = '#FF2E93'; g.shadowBlur = 44;
  roundRectPath(g, 34, 34, W - 68, H - 68, 54); g.stroke();
  g.lineWidth = 7; g.strokeStyle = '#00F0FF'; g.shadowColor = '#00F0FF'; g.shadowBlur = 24;
  roundRectPath(g, 62, 62, W - 124, H - 124, 42); g.stroke();
  g.restore();

  // 3) 상단 타이틀
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = `900 88px ${FONT}`;
  g.fillStyle = '#FFE4F3'; g.shadowColor = '#FF2E93'; g.shadowBlur = 36;
  g.fillText('다대포 인형가게', W / 2, 172);
  g.shadowBlur = 0;
  g.font = `700 30px ${FONT}`;
  g.fillStyle = '#8fefff'; g.fillText('DADAEPO CLAW · PHOTO CARD', W / 2, 250);

  // 4) 실사 사진 프레임 (3:4)
  const px = 140, py = 322, pw = 800, ph = 1066;
  g.save();
  g.shadowColor = rc.main; g.shadowBlur = 50; g.lineWidth = 10; g.strokeStyle = rc.main;
  roundRectPath(g, px, py, pw, ph, 40); g.fillStyle = '#0d0a24'; g.fill(); g.stroke();
  g.restore();
  g.save();
  roundRectPath(g, px + 8, py + 8, pw - 16, ph - 16, 34); g.clip();
  const im = customImgs[type] || photoImgs[type];   // v4: 내 사진이 있으면 내 사진으로
  if (im && im.naturalWidth) {
    const sc = Math.max((pw - 16) / im.naturalWidth, (ph - 16) / im.naturalHeight);
    const dw = im.naturalWidth * sc, dh = im.naturalHeight * sc;
    g.drawImage(im, px + (pw - dw) / 2, py + (ph - dh) / 2, dw, dh);
  }
  g.restore();

  // 5) 등급 배지
  const rankText = `${info.rank} ${info.badge}`;
  g.font = `900 40px ${FONT}`;
  const rtw = g.measureText(rankText).width + 60;
  g.save();
  g.fillStyle = 'rgba(8,6,22,.82)'; g.strokeStyle = rc.main; g.lineWidth = 4;
  g.shadowColor = rc.main; g.shadowBlur = 22;
  roundRectPath(g, W / 2 - rtw / 2, 1452, rtw, 70, 35); g.fill(); g.stroke();
  g.restore();
  g.fillStyle = rc.main; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(rankText, W / 2, 1489);

  // 6) 이름 (v4: 내 사진 인형이면 바꾼 이름 · 길면 자동 축소)
  const nm = displayName(type);
  const cust = isCustomType(type);
  let nameSize = 96;
  g.font = `900 ${nameSize}px ${FONT}`;
  const nmW = g.measureText(nm).width;
  if (nmW > 900) nameSize = Math.max(42, Math.floor(nameSize * 900 / nmW));
  g.font = `900 ${nameSize}px ${FONT}`;
  g.fillStyle = '#ffffff'; g.shadowColor = rc.main; g.shadowBlur = 26;
  g.fillText(nm, W / 2, 1592);
  g.shadowBlur = 0;

  // 7) 획득 정보
  const n = G.stats.collection[type] || 0;
  const first = formatFirstAt(G.stats.firstAt && G.stats.firstAt[type]).slice(0, 10);
  g.font = `700 36px ${FONT}`;
  g.fillStyle = '#b9f4ff';
  g.fillText(`${cust ? '내 사진 인형 · ' : ''}획득 ×${n}${first !== '—' ? '  ·  처음 뽑은 날 ' + first : ''}`, W / 2, 1692);

  // 8) 하단 브랜드
  g.font = `700 30px ${FONT}`;
  g.fillStyle = '#8f8bd0';
  g.fillText('다대포 인형가게 · 진짜 3D 인형뽑기', W / 2, 1796);
  return c;
}

function photoCardDataURL(type) {
  return drawPhotoCard(type).toDataURL('image/png');
}

async function savePhotoCard(type, { share = true } = {}) {
  const info = DOLL_INFO[type];
  if (!info) return { method: 'none' };
  const nm = displayName(type);
  const canvas = drawPhotoCard(type);
  const name = `dadepo-${type}.png`;
  const blob = await new Promise((res) => canvas.toBlob(res, 'image/png'));
  if (!blob) return { method: 'failed' };
  // 1) Web Share API(파일 공유) 우선 — 갤럭시 크롬·아이폰 사파리 모두 '사진에 저장' 시트로 연결
  if (share && typeof navigator !== 'undefined' && navigator.canShare && typeof File !== 'undefined') {
    try {
      const file = new File([blob], name, { type: 'image/png' });
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: `${nm} 포토카드`, text: `다대포 인형가게에서 뽑은 ${nm} 포토카드!` });
        return { method: 'share', size: blob.size, name };
      }
    } catch (e) {
      if (e && e.name === 'AbortError') return { method: 'aborted', size: blob.size, name };
      /* 공유 실패 → 다운로드 폴백 */
    }
  }
  // 2) <a download> 폴백
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name; a.style.display = 'none';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 8000);
  // 3) iOS Safari는 download가 무시될 수 있으므로 미리보기 + '길게 눌러 사진에 저장' 폴백 모달을 함께 띄운다
  const dataUrl = canvas.toDataURL('image/png');
  openSavePreview(dataUrl, type);
  return { method: 'download', size: blob.size, name };
}

// ── v4: 포토카드 저장 폴백 모달 (길게 눌러 사진에 저장) ────────────────
function isIOSDevice() {
  const ua = (typeof navigator !== 'undefined' && navigator.userAgent) || '';
  return /iP(hone|ad|od)/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}
function openSavePreview(dataUrl, type) {
  if (!els.saveModal) return;
  els.saveImg.src = dataUrl;
  els.saveImg.alt = `${displayName(type)} 포토카드`;
  const ios = isIOSDevice();
  els.saveHint.innerHTML = ios
    ? '아이폰(Safari)은 아래 이미지를 <b>길게 눌러 「사진에 저장」</b>을 선택하세요.<br>다운로드가 안 됐다면 이 방법이 확실해요!'
    : '포토카드를 저장했어요 (1080×1920 PNG).<br>아이폰에서는 아래 이미지를 <b>길게 눌러 「사진에 저장」</b>을 선택하세요.';
  els.saveModal.classList.remove('hidden');
}
function closeSavePreview(silent = false) {
  if (!els.saveModal) return;
  els.saveModal.classList.add('hidden');
  if (!silent) sfx('click');
}
function downloadPhotoCardAgain() {
  const url = els.saveImg.src;
  if (!url || !url.startsWith('data:image/png')) return;
  const a = document.createElement('a');
  a.href = url; a.download = `dadepo-${G.detailType || 'doll'}.png`;
  a.style.display = 'none';
  document.body.appendChild(a); a.click(); a.remove();
}

function resetSave() {
  G.stats = { attempts: 0, wins: 0, streak: 0, best: 0, doubles: 0, collection: { pobi: 0, mungchi: 0, dori: 0, nok: 0 }, firstAt: {} };
  G.newDolls = {};
  G.pity = 0; setGolden(false); G.coins = CONFIG.economy.startCoins;
  updateHud(); saveState(); renderBook();
  showToast('기록을 초기화했어요', 'info', 1000);
}

function ensureAudio() { try { Sound.ensure(); } catch (e) { /* ignore */ } }

// ─────────────────────────────────────────────────────────────────────────────
//  v4: 내 사진으로 인형 만들기 — 모달 · 실시간 3D 데칼 교체 · 컬렉션/상세/포토카드 반영
//  v4.1: 「🗑️ 내 사진 모두 삭제」는 clearAllCustom() 뒤 IndexedDB 를 되읽어 0건을 확인한다.
//  [광고 정책] 향후 광고를 붙일 때도 이 사진 업로드 모달(#customModal)과 컬렉션 상세 사진 화면
//  (#detailModal)에는 광고 슬롯을 절대 두지 않는다 — 사진이 보이는 화면에는 광고를 배치하지 않는다.
// ─────────────────────────────────────────────────────────────────────────────
let customBusy = false;
function setCustomToast(text) { if (els.customToast) els.customToast.textContent = text || ''; }

/** dataURL → 이미지 로드 → v4.2: 페더·천질감·틴트 데칼 CanvasTexture + 봉제 초상(portrait) 등록 → 포토카드용 이미지 캐시 */
async function prepareCustomVisual(type, dataUrl, opts = null) {
  const img = await loadImage(dataUrl);
  customRawImgs[type] = img;
  customEdge[type] = extractEdgeColor(img);
  const zoom = opts && opts.zoom != null ? opts.zoom : 1;
  const offY = opts && opts.offY != null ? opts.offY : 0;
  await applyCustomVisual(type, img, { zoom, offY });
  return img;
}

/** v4.2: 원본 이미지 + { zoom, offY } → 3D 데칼 텍스처·봉제 초상(dataURL)·이미지 캐시를 만든다 (동기부 동기) */
async function applyCustomVisual(type, img, view) {
  const zoom = Math.max(CONFIG.custom.zoomMin, Math.min(CONFIG.custom.zoomMax, view.zoom == null ? 1 : view.zoom));
  const offY = Math.max(-1, Math.min(1, view.offY == null ? 0 : view.offY));
  customView[type] = { zoom, offY };
  const edge = customEdge[type] || (customEdge[type] = extractEdgeColor(img));
  // v4.4: 3D는 앞면 데칼이 아니라 '사진 통째로 봉제 쿠션 인형'으로 통째 교체 (refreshDollMesh)
  setCustomFaceTexture(type, null);
  const portrait = makeCustomPortrait(img, type, { zoom, offY, edge });
  customPortraits[type] = portrait.toDataURL('image/jpeg', 0.9);
  try { customImgs[type] = await loadImage(customPortraits[type]); }
  catch (e) { delete customImgs[type]; }
  refreshDollMesh(type);
}
function restoreCustomVisual(type) {
  delete customImgs[type];
  delete customRawImgs[type];
  delete customPortraits[type];
  delete customEdge[type];
  delete customView[type];
  setCustomFaceTexture(type, null);
  refreshDollMesh(type);
}
/**
 * v4.4: 지금 배치된(3D 씬에 있는) 모든 해당 타입 인형을 현재 설정에 맞게 즉시 교체
 *  · 내 사진 있음 → 포토 쿠션 인형(photoPlush) / 없음 → 오리지널 인형(doll)
 *  · 이미 포토 쿠션이면 앞면 텍스처만 갱신(확대·위치 슬라이더 실시간)
 */
function refreshDollMesh(type) {
  for (const d of sim.dolls) {
    if (d.type !== type || !d.mesh || !d.mesh.group) continue;
    const oldG = d.mesh.group;
    const wantPlush = isCustomPhoto(type) && !!customRawImgs[type];
    const isPlush = !!(oldG.userData && oldG.userData.photoPlush);
    const rec = getCustom(type);
    if (wantPlush && isPlush) {
      const v = customView[type] || { zoom: rec ? rec.zoom : 1, offY: rec ? rec.offY : 0 };
      const edge = customEdge[type] || extractEdgeColor(customRawImgs[type]);
      updatePhotoPlushView(oldG, customRawImgs[type], { zoom: v.zoom, offY: v.offY, edge });
      continue;
    }
    if (wantPlush === isPlush) {
      // 둘 다 오리지널: 이름만 바뀐 경우 등은 얼굴 데칼만 현재 상태로
      if (!wantPlush) applyFaceToDollGroup(oldG, type);
      continue;
    }
    const newG = createDollGroup(type);
    const sp = d.mesh.sparkle;
    if (sp && sp.parent) sp.parent.remove(sp);
    stage.scene.remove(oldG);
    const px = oldG.position.x, py = oldG.position.y, pz = oldG.position.z;
    const qx = oldG.quaternion.x, qy = oldG.quaternion.y, qz = oldG.quaternion.z, qw = oldG.quaternion.w;
    disposeDollGroup(oldG);
    if (sp) newG.add(sp);
    newG.position.set(px, py, pz);
    newG.quaternion.set(qx, qy, qz, qw);
    stage.scene.add(newG);
    d.mesh.group = newG;
  }
}
// v4.4 이전 이름 호환 — 데칼만 바꾸는 함수는 더 이상 쓰지 않는다
function refreshDollFace(type) { refreshDollMesh(type); }
function refreshCustomViews(type) {
  if (!els.customModal.classList.contains('hidden')) renderCustomModal();
  if (!els.bookModal.classList.contains('hidden')) renderBook();
  if (G.detailOpen && G.detailType === type) openDetail(type);
  if (G.attempt && G.attempt.won && G.attempt.type === type && els.banner.classList.contains('show')) {
    els.bannerImg.src = displayPhoto(type);
  }
}

function renderCustomModal() {
  if (!els.customGrid) return;
  const zMin = CONFIG.custom.zoomMin, zMax = CONFIG.custom.zoomMax, zStep = CONFIG.custom.zoomStep;
  const oMin = CONFIG.custom.offYMin, oMax = CONFIG.custom.offYMax, oStep = CONFIG.custom.offYStep;
  els.customGrid.innerHTML = DOLL_ORDER.map((t) => {
    const info = DOLL_INFO[t];
    const rec = getCustom(t);
    const cust = !!(rec && rec.dataUrl);
    const named = !!(rec && rec.name);
    const name = displayName(t);
    const zoom = (rec && rec.zoom != null) ? rec.zoom : 1;
    const offY = (rec && rec.offY != null) ? rec.offY : 0;
    const zoomTxt = Number(zoom).toFixed(2) + '×';
    const offTxt = Math.abs(offY) < 0.005 ? '가운데' : (offY > 0 ? '아래 ' : '위 ') + Math.round(Math.abs(offY) * 100) + '%';
    // v4.2: 사진이 적용된 인형에는 확대·위·아래 위치 슬라이더 2개
    const adjust = cust ? `<div class="custom-adjust" data-doll="${t}">
        <label class="custom-sld-row"><span class="custom-sld-name">확대</span>
          <input type="range" class="custom-sld custom-zoom" data-doll="${t}" min="${zMin}" max="${zMax}" step="${zStep}" value="${zoom}" aria-label="${escHtml(info.short)} 사진 확대">
          <output class="custom-sld-val" data-for="zoom">${zoomTxt}</output></label>
        <label class="custom-sld-row"><span class="custom-sld-name">위·아래 위치</span>
          <input type="range" class="custom-sld custom-offy" data-doll="${t}" min="${oMin}" max="${oMax}" step="${oStep}" value="${offY}" aria-label="${escHtml(info.short)} 사진 위·아래 위치">
          <output class="custom-sld-val" data-for="offy">${offTxt}</output></label>
      </div>` : '';
    return `<div class="custom-card rank-${info.rankKey} ${cust ? 'is-custom' : ''}" data-doll="${t}" data-custom="${cust ? '1' : '0'}">
      <div class="custom-preview">
        <img class="custom-photo" data-doll="${t}" src="${displayPhoto(t)}" alt="${escHtml(name)}" draggable="false">
        <span class="custom-flag ${cust ? 'on' : ''}">${cust ? '📷 포토 쿠션 인형' : '오리지널'}</span>
        <span class="doll-rank doll-rank-badge">${info.rank} ${info.badge}</span>
      </div>
      <label class="custom-file-btn" for="customFile_${t}" data-doll="${t}" tabindex="0" role="button">
        <span class="cfb-ico" aria-hidden="true">📷</span><span class="cfb-txt">${cust ? '앨범에서 사진 바꾸기' : '앨범에서 사진 선택'}</span>
      </label>
      <input type="file" accept="image/*" class="custom-file" id="customFile_${t}" data-doll="${t}" aria-label="${escHtml(info.short)} 사진 선택 — 앨범·사진첩에서 고르기">
      ${adjust}
      <div class="custom-name-row">
        <label class="custom-name-tag" for="customName_${t}">✏️ 이름</label>
        <input type="text" class="custom-name" id="customName_${t}" data-doll="${t}" maxlength="${(CONFIG.custom && CONFIG.custom.nameMax) || 14}" value="${escHtml(name)}" placeholder="이름 직접 입력" aria-label="${escHtml(info.short)} 이름 직접 입력" autocomplete="off" enterkeyhint="done">
      </div>
      <button type="button" class="ghost-btn custom-restore" data-doll="${t}" ${(cust || named) ? '' : 'disabled'}>↩ 원래대로</button>
    </div>`;
  }).join('');
  const anyCustom = DOLL_ORDER.some((t) => { const r = getCustom(t); return !!(r && (r.dataUrl || r.name)); });
  if (els.btnCustomRestoreAll) els.btnCustomRestoreAll.disabled = !anyCustom;
}

/** v4.2: 모달을 다시 그리지 않고 해당 카드의 미리보기·슬라이더 값만 갱신 (슬라이더 드래그 끊김 방지) */
function updateCustomCardPreview(type) {
  if (!els.customGrid) return;
  const card = els.customGrid.querySelector(`.custom-card[data-doll="${type}"]`);
  if (!card) return;
  const img = card.querySelector('.custom-photo');
  if (img) img.src = displayPhoto(type);
  const v = customView[type] || { zoom: 1, offY: 0 };
  const zv = card.querySelector('output[data-for="zoom"]');
  const ov = card.querySelector('output[data-for="offy"]');
  if (zv) zv.textContent = Number(v.zoom).toFixed(2) + '×';
  if (ov) ov.textContent = Math.abs(v.offY) < 0.005 ? '가운데' : (v.offY > 0 ? '아래 ' : '위 ') + Math.round(Math.abs(v.offY) * 100) + '%';
}

/** v4.2: 확대·위·아래 위치 적용 — 3D 데칼·초상·카드·상세·결과 모달 즉시 갱신, persist면 저장 */
function applyCustomAdjustNow(type, patch, persist = false) {
  const img = customRawImgs[type];
  if (!img || !isCustomPhoto(type)) return;
  const cur = customView[type] || { zoom: 1, offY: 0 };
  const next = {
    zoom: patch.zoom != null ? patch.zoom : cur.zoom,
    offY: patch.offY != null ? patch.offY : cur.offY,
  };
  customView[type] = next;
  customEdge[type] = customEdge[type] || extractEdgeColor(img);
  const edge = customEdge[type];
  const portrait = makeCustomPortrait(img, type, { ...next, edge });
  customPortraits[type] = portrait.toDataURL('image/jpeg', 0.9);
  const pimg = new Image();
  pimg.onload = () => { customImgs[type] = pimg; };
  pimg.src = customPortraits[type];
  refreshDollMesh(type);
  updateCustomCardPreview(type);
  if (!els.bookModal.classList.contains('hidden')) renderBook();
  if (G.detailOpen && G.detailType === type) openDetail(type);
  if (G.attempt && G.attempt.won && G.attempt.type === type && els.banner.classList.contains('show')) {
    els.bannerImg.src = customPortraits[type];
  }
  if (persist) { setCustomAdjust(type, next).catch(() => {}); }
}
const adjustQueue = new Map();
let adjustFrame = 0;
function queueCustomAdjust(type, patch, persist = false) {
  const q = adjustQueue.get(type) || { patch: {}, persist: false };
  Object.assign(q.patch, patch);
  if (persist) q.persist = true;
  adjustQueue.set(type, q);
  if (adjustFrame) return;
  adjustFrame = requestAnimationFrame(() => {
    adjustFrame = 0;
    const items = Array.from(adjustQueue.entries());
    adjustQueue.clear();
    for (const [t, q2] of items) applyCustomAdjustNow(t, q2.patch, q2.persist);
  });
}

async function handleCustomFile(type, file) {
  if (customBusy) return;
  customBusy = true;
  setCustomToast('📷 사진을 처리하는 중… (이 기기 안에서만)');
  try {
    const { dataUrl, width, height } = await processImageFile(file);
    const rec = await setCustomPhoto(type, dataUrl);
    await prepareCustomVisual(type, rec.dataUrl, { zoom: rec.zoom, offY: rec.offY });
    refreshCustomViews(type);
    setCustomToast(`✅ ${displayShort(type)}가 사진 그대로 봉제 쿠션 인형으로 변신! (${width}×${height} JPEG · 이 기기에만 저장)`);
    showToast(`📷 ${displayShort(type)}가 포토 쿠션 인형이 됐어요!`, 'good', 1500);
    vibrate(30); screenShake(0.01, 0.14, 'custom'); sfx('win');
  } catch (e) {
    setCustomToast('❌ ' + (e && e.message ? e.message : '사진을 불러오지 못했어요'));
  }
  customBusy = false;
}

async function handleCustomName(type, value) {
  try {
    await setCustomName(type, value);
    refreshDollMesh(type);
    refreshCustomViews(type);
    setCustomToast(`✏️ 이름을 「${displayName(type)}」(으)로 저장했어요`);
  } catch (e) { setCustomToast('이름을 저장하지 못했어요'); }
}
// v4.4: 이름을 타이핑하는 동안에도 잠깐 멈추면 자동 저장(320ms)
const nameTimers = {};
function queueCustomName(type, value) {
  clearTimeout(nameTimers[type]);
  nameTimers[type] = setTimeout(() => { handleCustomName(type, value); }, 320);
}

async function handleCustomRestore(type) {
  await clearCustom(type);
  restoreCustomVisual(type);
  refreshCustomViews(type);
  setCustomToast(`↩ ${DOLL_INFO[type].short}을(를) 원래 오리지널 인형으로 되돌렸어요`);
  sfx('click');
}

async function handleCustomRestoreAll() {
  // v4.1: 「🗑️ 내 사진 모두 삭제」 — 저장소를 비운 뒤 IndexedDB 에 정말 아무것도 남지 않았는지 되읽어 확인한다.
  const left = await clearAllCustom();
  for (const t of DOLL_ORDER) {
    delete customImgs[t];
    delete customRawImgs[t];
    delete customPortraits[t];
    delete customEdge[t];
    delete customView[t];
    setCustomFaceTexture(t, null);
    refreshDollMesh(t);
  }
  refreshCustomViews();
  if (left && left.total === 0) {
    setCustomToast('🗑️ 내 사진을 모두 삭제했어요 — IndexedDB를 비우고 오리지널 4종으로 되돌렸어요');
    showToast('🗑️ 내 사진 모두 삭제 완료', 'info', 1300);
  } else {
    setCustomToast('⚠️ 저장소에 일부 기록이 남았어요 — 브라우저의 사이트 데이터를 직접 지워 주세요');
    showToast('⚠️ 삭제 확인에 실패했어요', 'bad', 1500);
  }
  sfx('click');
}

function openCustom(open) {
  if (!els.customModal) return;
  els.customModal.classList.toggle('hidden', !open);
  if (open) { renderCustomModal(); setCustomToast(''); sfx('click'); }
}

// ── v4.1: ℹ️ 게임 안내 모달 (게임 소개 · 조작 · 캐릭터 · 사진 저장 원리 · 확률 · 버전 + 법적 페이지 링크) ──
function openInfo(open) {
  if (!els.infoModal) return;
  els.infoModal.classList.toggle('hidden', !open);
  if (open) {
    const body = document.getElementById('infoBody');
    if (body) body.scrollTop = 0;
    sfx('click');
  }
}

// ── v4: 인앱 브라우저(카카오톡/인스타) 안내 배너 ──────────────────
function detectInApp(ua) {
  const re = new RegExp((CONFIG.custom && CONFIG.custom.inAppRe) || 'KAKAOTALK|Instagram|FBAN|FBAV', 'i');
  return re.test(ua || '');
}
function initInAppBanner() {
  const ua = (typeof navigator !== 'undefined' && navigator.userAgent) || '';
  G.inApp = detectInApp(ua);
  if (!els.inappBanner) return;
  els.inappBanner.classList.toggle('hidden', !G.inApp);
  document.body.classList.toggle('has-inapp', G.inApp);
  if (els.btnInappClose) {
    els.btnInappClose.addEventListener('click', () => {
      els.inappBanner.classList.add('hidden');
      document.body.classList.remove('has-inapp');
      sfx('click');
    });
  }
}

// ─────────────────────────────────────────────────────────────────────────────
//  v4.3: 🪞 셀카 거울 (전면 카메라 → 캐비닛 뒷면 패널 · 앞유리 반사 레이어)
//   · 100% 기기 안 표시: 서버 전송·녹화·저장 없음
//   · 사용자 탭(버튼 클릭)에서만 getUserMedia 요청 (모바일 브라우저 권한 안정적)
//   · 권한 거부·미지원·HTTP·웹뷰 → 게임은 멈추지 않고 기존 네온 배경으로 조용히 폴백 + 안내 토스트 1줄
// ─────────────────────────────────────────────────────────────────────────────
const SELFIE = { on: false, busy: false, error: null, stream: null, tex: null, videoW: 0, videoH: 0 };

function selfieSupported() {
  return !!(typeof navigator !== 'undefined' && navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function');
}

function updateSelfieUI() {
  const b = els.btnSelfie;
  if (!b) return;
  b.classList.toggle('on', SELFIE.on);
  b.classList.toggle('busy', SELFIE.busy);
  b.textContent = SELFIE.busy ? '🪞 셀카 …' : (SELFIE.on ? '🪞 셀카 ON' : '🪞 셀카 OFF');
  b.setAttribute('aria-pressed', SELFIE.on ? 'true' : 'false');
  const label = SELFIE.on ? '셀카 거울 끄기' : '셀카 거울 켜기';
  b.setAttribute('aria-label', label);
  b.title = label + ' — 화면은 기기 안에서만 표시되고 서버로 전송되지 않아요';
}

function stopSelfieStream() {
  if (SELFIE.stream) {
    try { SELFIE.stream.getTracks().forEach((t) => { try { t.stop(); } catch (e) { /* ignore */ } }); } catch (e) { /* ignore */ }
  }
  SELFIE.stream = null;
  const v = els.selfieVideo;
  if (v) {
    try { v.pause(); } catch (e) { /* ignore */ }
    try { v.srcObject = null; } catch (e) { /* ignore */ }
  }
  if (SELFIE.tex) { try { SELFIE.tex.dispose(); } catch (e) { /* ignore */ } SELFIE.tex = null; }
  try { stage.setSelfieTexture(null); } catch (e) { /* ignore */ }
  SELFIE.videoW = 0; SELFIE.videoH = 0;
}

function disableSelfie(reason) {
  const was = SELFIE.on;
  SELFIE.on = false;
  stopSelfieStream();
  updateSelfieUI();
  if (was && reason !== 'silent') showToast('🪞 셀카 거울을 껐어요 — 기존 네온 배경으로 돌아갑니다', 'info', 1400);
}

function selfieErrMsg(err) {
  const name = (err && err.name) || '';
  const insecure = !(typeof window !== 'undefined' && window.isSecureContext);
  if (insecure || name === 'SecurityError') return '🪞 보안(HTTPS) 연결이 아니라 셀카를 열 수 없어요 — 기존 네온 배경으로 계속해요';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') return '🪞 카메라 권한이 없어 셀카 대신 기존 네온 배경으로 계속해요';
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || name === 'NotSupportedError' || name === 'OverconstrainedError') return '🪞 셀카 카메라를 찾지 못해 기존 네온 배경으로 계속해요';
  if (name === 'NotReadableError' || name === 'TrackStartError') return '🪞 카메라가 다른 앱에서 사용 중이에요 — 기존 네온 배경으로 계속해요';
  return '🪞 셀카를 열 수 없어 기존 네온 배경으로 계속해요';
}

async function enableSelfie() {
  if (SELFIE.on || SELFIE.busy) return false;
  SELFIE.busy = true; SELFIE.error = null; updateSelfieUI();
  try {
    if (!selfieSupported()) throw Object.assign(new Error('unsupported'), { name: 'NotSupportedError' });
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false });
    } catch (e1) {
      // facingMode 제약으로 실패하면 기본 카메라로 한 번 더 시도 (전면 카메라가 없는 기기·PC)
      if (e1 && (e1.name === 'OverconstrainedError' || e1.name === 'NotFoundError' || e1.name === 'TypeError')) {
        stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      } else throw e1;
    }
    const video = els.selfieVideo;
    if (!video) { try { stream.getTracks().forEach((t) => t.stop()); } catch (e) { /* ignore */ } throw new Error('no video element'); }
    video.muted = true; video.playsInline = true;
    try { video.setAttribute('playsinline', ''); video.setAttribute('muted', ''); video.setAttribute('autoplay', ''); } catch (e) { /* ignore */ }
    video.srcObject = stream;
    try { await video.play(); } catch (e) { /* 자동재생 거부 시에도 아래에서 첫 프레임을 기다린다 */ }
    await new Promise((resolve) => {
      if (video.readyState >= 2 && video.videoWidth > 0) return resolve();
      let done = false;
      const fin = () => { if (!done) { done = true; resolve(); } };
      video.addEventListener('loadeddata', fin, { once: true });
      video.addEventListener('playing', fin, { once: true });
      setTimeout(fin, 2500);
    });
    const vw = video.videoWidth || 640, vh = video.videoHeight || 480;
    const tex = stage.createSelfieTexture(video);
    stage.setSelfieTexture(tex, vw, vh);
    SELFIE.stream = stream; SELFIE.tex = tex; SELFIE.videoW = vw; SELFIE.videoH = vh;
    SELFIE.on = true; SELFIE.busy = false;
    updateSelfieUI();
    showToast('🪞 셀카 거울 ON — 화면은 기기 안에서만 표시되고 서버로 전송되지 않아요', 'good', 2200);
    sfx('click');
    return true;
  } catch (err) {
    SELFIE.busy = false;
    SELFIE.error = (err && (err.name || err.message)) || 'Error';
    SELFIE.on = false;
    stopSelfieStream();
    updateSelfieUI();
    showToast(selfieErrMsg(err), 'info', 2400);
    return false;
  }
}

async function toggleSelfie() {
  if (SELFIE.busy) return;
  if (SELFIE.on) disableSelfie(); else await enableSelfie();
}

// ─────────────────────────────────────────────────────────────────────────────
//  이벤트 바인딩
// ─────────────────────────────────────────────────────────────────────────────
els.btnDrop.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  btnPressed = true;
  onDropPress();
});
const dropRelease = () => { btnPressed = false; };
els.btnDrop.addEventListener('pointerup', dropRelease);
els.btnDrop.addEventListener('pointercancel', dropRelease);
els.btnDrop.addEventListener('pointerleave', dropRelease);

els.btnCoins.addEventListener('click', refillCoins);
els.btnSound.addEventListener('click', () => {
  G.soundOn = !G.soundOn;
  if (G.soundOn) sfx('click');
  updateHud(); saveState();
});
els.btnBook.addEventListener('click', () => openBook(true));
els.btnBookClose.addEventListener('click', () => openBook(false));
els.bookModal.addEventListener('pointerdown', (e) => { if (e.target === els.bookModal) openBook(false); });
els.btnReset.addEventListener('click', resetSave);
els.btnCollection.addEventListener('click', () => openBook(true));

// v4: 내 사진 인형 모달 · 저장 폴백 · 인앱 배너
try {
  els.btnCustom.addEventListener('click', () => openCustom(true));
  els.btnCustomInBook.addEventListener('click', () => openCustom(true));
  els.btnCustomClose.addEventListener('click', () => openCustom(false));
  els.btnCustomDone.addEventListener('click', () => openCustom(false));
  els.btnCustomRestoreAll.addEventListener('click', handleCustomRestoreAll);
  // v4.3: 🪞 셀카 버튼 — 탭 제스처로 getUserMedia (권한 거부·미지원이면 조용히 폴백)
  if (els.btnSelfie) els.btnSelfie.addEventListener('click', () => { toggleSelfie(); });
  // v4.4: 🤲 인형 꺼내기 — 버튼 또는 PRIZE 배출구 영역 탭
  if (els.btnPickup) els.btnPickup.addEventListener('click', () => { ensureAudio(); startPickupAnim(); });
  if (els.prizeHit) els.prizeHit.addEventListener('click', () => { ensureAudio(); startPickupAnim(); });
  window.addEventListener('pagehide', () => { try { stopSelfieStream(); } catch (e) { /* ignore */ } });
  window.addEventListener('beforeunload', () => { try { stopSelfieStream(); } catch (e) { /* ignore */ } });
  els.customModal.addEventListener('pointerdown', (e) => { if (e.target === els.customModal) openCustom(false); });
  // v4.1: ℹ️ 안내 모달 — 버튼 · 닫기 · 바깥 탭
  if (els.btnInfo) els.btnInfo.addEventListener('click', () => openInfo(true));
  if (els.btnInfoClose) els.btnInfoClose.addEventListener('click', () => openInfo(false));
  if (els.infoModal) els.infoModal.addEventListener('pointerdown', (e) => { if (e.target === els.infoModal) openInfo(false); });
  els.customGrid.addEventListener('change', (e) => {
    const t = e.target;
    if (!t || !t.classList) return;
    if (t.classList.contains('custom-file')) {
      const doll = t.dataset.doll;
      const file = t.files && t.files[0];
      try { t.value = ''; } catch (err) { /* ignore */ }
      if (file) handleCustomFile(doll, file);
    } else if (t.classList.contains('custom-name')) {
      clearTimeout(nameTimers[t.dataset.doll]);
      handleCustomName(t.dataset.doll, t.value);
    } else if (t.classList.contains('custom-zoom')) {
      // v4.2: 확대 슬라이더 — 손을 떼면(change) 저장
      queueCustomAdjust(t.dataset.doll, { zoom: Number(t.value) }, true);
    } else if (t.classList.contains('custom-offy')) {
      // v4.2: 위·아래 위치 슬라이더
      queueCustomAdjust(t.dataset.doll, { offY: Number(t.value) }, true);
    }
  });
  // v4.2: 슬라이더를 움직이는 동안(input) 실시간 미리보기
  els.customGrid.addEventListener('input', (e) => {
    const t = e.target;
    if (!t || !t.classList) return;
    if (t.classList.contains('custom-zoom')) queueCustomAdjust(t.dataset.doll, { zoom: Number(t.value) }, false);
    else if (t.classList.contains('custom-offy')) queueCustomAdjust(t.dataset.doll, { offY: Number(t.value) }, false);
    else if (t.classList.contains('custom-name')) queueCustomName(t.dataset.doll, t.value);
  });
  els.customGrid.addEventListener('click', (e) => {
    const b = e.target && e.target.closest ? e.target.closest('.custom-restore') : null;
    if (b && !b.disabled) handleCustomRestore(b.dataset.doll);
  });
  els.customGrid.addEventListener('keydown', (e) => {
    // v4.3: 키보드로도 사진 선택 버튼(label[for])을 열 수 있다 — 마우스·터치는 네이티브 <label for>가 직접 연다
    if ((e.key === 'Enter' || e.key === ' ') && e.target && e.target.classList && e.target.classList.contains('custom-file-btn')) {
      e.preventDefault();
      const inp = document.getElementById(e.target.getAttribute('for') || '');
      if (inp && inp.classList.contains('custom-file')) inp.click();
      return;
    }
    if (e.key === 'Enter' && e.target && e.target.classList && e.target.classList.contains('custom-name')) {
      e.preventDefault(); e.target.blur();
    }
  });
  els.saveModal.addEventListener('pointerdown', (e) => { if (e.target === els.saveModal) closeSavePreview(); });
  els.btnSaveClose.addEventListener('click', () => closeSavePreview());
  els.btnSaveClose2.addEventListener('click', () => closeSavePreview());
  els.btnSaveDownload.addEventListener('click', downloadPhotoCardAgain);
} catch (e) { console.warn('[t010] v4 binding', e && e.message); }
els.btnHaptic.addEventListener('click', () => {
  if (!hapticSupported()) {
    showToast('이 브라우저는 진동(햅틱)을 지원하지 않아요 — 효과음으로 대신해요', 'info', 1500);
    return;
  }
  G.hapticOn = !G.hapticOn;
  updateHud(); saveState();
  if (G.hapticOn) vibrate(20);
  showToast(G.hapticOn ? '📳 햅틱 진동 켜짐' : '📴 햅틱 진동 꺼짐', 'info', 900);
});

// v2: 결과 모달 — '컬렉션에 보관됨 · 크게 보기'
els.btnBannerView.addEventListener('click', (e) => {
  e.stopPropagation();
  if (G.attempt && G.attempt.won && G.attempt.type) openDetail(G.attempt.type);
});

// v2: 상세 뷰어 — 닫기 · 포토카드 · 드래그 틸트
els.btnDetailClose.addEventListener('click', () => closeDetail());
els.btnDetailClose2.addEventListener('click', () => closeDetail());
els.detailModal.addEventListener('pointerdown', (e) => { if (e.target === els.detailModal) closeDetail(); });
els.btnPhotoCard.addEventListener('click', async () => {
  if (!G.detailType) return;
  els.btnPhotoCard.disabled = true;
  try {
    const r = await savePhotoCard(G.detailType, { share: true });
    if (r.method === 'download') els.detailToast.textContent = '🗂 저장 시작! 아이폰은 저장 화면을 길게 눌러 「사진에 저장」';
    else if (r.method === 'share') els.detailToast.textContent = '📤 포토카드를 공유했어요';
    else if (r.method === 'aborted') els.detailToast.textContent = '저장을 취소했어요';
    else els.detailToast.textContent = '';
  } catch (err) {
    els.detailToast.textContent = '포토카드 저장에 실패했어요';
  }
  els.btnPhotoCard.disabled = false;
});

els.detailStage.addEventListener('pointerdown', (e) => {
  tilt.active = true; tilt.id = e.pointerId; tilt.sx = e.clientX; tilt.sy = e.clientY;
  tilt.bx = tilt.rx; tilt.by = tilt.ry;
  els.detailStage.classList.add('dragging'); els.detailStage.classList.remove('springing');
  try { els.detailStage.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
  e.preventDefault();
});
els.detailStage.addEventListener('pointermove', (e) => {
  if (!tilt.active || e.pointerId !== tilt.id) return;
  const dx = e.clientX - tilt.sx, dy = e.clientY - tilt.sy;
  const ry = Math.max(-28, Math.min(28, tilt.by + dx * 0.42));
  const rx = Math.max(-24, Math.min(24, tilt.bx - dy * 0.42));
  setCardTilt(rx, ry);
});
function endTilt(e) {
  if (!tilt.active || (e && e.pointerId !== tilt.id)) return;
  tilt.active = false; tilt.id = null;
  els.detailStage.classList.remove('dragging');
  els.detailStage.classList.add('springing');
  setCardTilt(0, 0);
}
els.detailStage.addEventListener('pointerup', endTilt);
els.detailStage.addEventListener('pointercancel', endTilt);
els.detailStage.addEventListener('lostpointercapture', endTilt);
els.chips.forEach((c) => c.addEventListener('click', () => setCameraMode(c.dataset.cam, true)));

window.addEventListener('keydown', (e) => {
  if (e.code === 'Space') {
    e.preventDefault();
    if (e.repeat) return;
    ensureAudio();
    onDropPress();
    return;
  }
  if (e.code === 'Digit1') { setCameraMode('first', true); return; }
  if (e.code === 'Digit2') { setCameraMode('top', true); return; }
  if (e.code === 'Digit3') { setCameraMode('follow', true); return; }
  if (e.code === 'Escape') {
    if (els.infoModal && !els.infoModal.classList.contains('hidden')) openInfo(false);
    else if (els.saveModal && !els.saveModal.classList.contains('hidden')) closeSavePreview();
    else if (els.customModal && !els.customModal.classList.contains('hidden')) openCustom(false);
    else if (G.detailOpen) closeDetail(); else openBook(false);
    return;
  }
  if (e.code === 'KeyM') { G.soundOn = !G.soundOn; updateHud(); saveState(); return; }
  keys.add(e.code);
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => { keys.clear(); joyEnd(); });

// ─────────────────────────────────────────────────────────────────────────────
//  고정 스텝 게임 루프
// ─────────────────────────────────────────────────────────────────────────────
function stepGame(H) {
  G.clock += H; G.stateT += H;
  sim.updateFeel(H);          // v4.2: 반동·무게 처짐·감쌈 갱신
  const input = readInput();
  const a = G.attempt;

  switch (G.state) {
    case 'IDLE':
    case 'MOVE_XZ': {
      sim.updateCarriage(H, { type: 'input', x: input.x, z: input.z });
      sim.updatePendulum(H, CONFIG.pendulum.dampingAim, swirl.level, swirl.dir);
      sim.updateClawOpen(H);
      if (G.state === 'IDLE' && Math.hypot(input.x, input.z) > 0.15) { G.state = 'MOVE_XZ'; G.stateT = 0; }
      break;
    }
    case 'DROP': {
      sim.updateCarriage(H, { type: 'lock' });
      sim.moveClawY(H, K.dropY, K.dropSpeed);
      sim.updatePendulum(H, CONFIG.pendulum.dampingAim);
      sim.updateClawOpen(H);
      if (sim.claw.y <= K.dropY + 1e-4 || G.stateT > 3.4) enterGrab();
      break;
    }
    case 'GRAB': {
      sim.updateCarriage(H, { type: 'lock' });
      sim.updatePendulum(H, CONFIG.pendulum.dampingSeek);
      sim.updateClawOpen(H);
      if (a && !a.resolved && G.stateT >= K.closeTime * 0.66) resolveGrip();
      if (a && a.resolved) updateTimingWindow();
      if (G.stateT >= K.closeTime + 0.30) enterLift();
      break;
    }
    case 'LIFT': {
      sim.updateCarriage(H, { type: 'lock' });
      // v4.2: 무게감 — 처음 liftEaseTime(0.22s) 동안 서서히 가속하며 인형을 들어 올린다
      const liftK = Math.min(1, 0.22 + 0.78 * Math.min(1, G.stateT / K.liftEaseTime));
      sim.moveClawY(H, K.hoverY, K.liftSpeed * liftK);
      sim.updatePendulum(H, CONFIG.pendulum.dampingCarry);
      sim.updateClawOpen(H);
      if (a && a.resolved) updateTimingWindow();
      if (a && a.slipPhase === 'lift' && a.slipDelay != null && !a.slipped && !a.doubleCatch && G.stateT >= a.slipDelay) doSlip();
      if (a && a.slipped && G.stateT - a.slipT > 0.55) { enterResult(false); break; }
      if (sim.claw.y >= K.hoverY - 1e-4) enterSwing();
      break;
    }
    case 'SWING_TO_CHUTE': {
      sim.updatePendulum(H, CONFIG.pendulum.dampingSeek);
      sim.updateClawOpen(H);
      if (a && a.resolved) updateTimingWindow();
      if (G.swingPhase === 'travel') {
        const dist = sim.updateCarriage(H, { type: 'seek', x: CH.x, z: CH.z, speed: K.swingSpeed });
        if (a && a.slipPhase === 'swing' && a.slipDelay != null && !a.slipped && !a.doubleCatch && G.stateT >= a.slipDelay) doSlip();
        if (a && a.slipped && G.stateT - a.slipT > 0.5) { enterResult(false); break; }
        if (dist < 0.03 || G.stateT > 4.5) {
          G.swingPhase = 'release'; G.swingPhaseT = 0;
          sim.setClawOpen(1);
        }
      } else {
        // release: 집게를 열고, 진자가 멎은 뒤 인형을 떨어뜨려 구멍에 정확히 넣는다
        sim.updateCarriage(H, { type: 'lock' });
        sim.updatePendulum(H, CONFIG.pendulum.dampingRelease);
        G.swingPhaseT += H;
        const settled = Math.abs(sim.carriage.vx) < 0.05 && Math.abs(sim.carriage.vz) < 0.05
          && Math.abs(sim.cable.omegaX) < 0.4 && Math.abs(sim.cable.omegaZ) < 0.4
          && Math.abs(sim.cable.thetaX) < 0.03 && Math.abs(sim.cable.thetaZ) < 0.03;
        if (!G.released && ((sim.grip && G.swingPhaseT >= 0.08 && settled) || G.swingPhaseT >= 1.3 || !sim.grip)) {
          G.released = true;
          if (sim.grip) {
            G.dropInfo = {
              releaseAt: +G.swingPhaseT.toFixed(2), settled,
              claw: [+sim.claw.x.toFixed(3), +sim.claw.y.toFixed(3), +sim.claw.z.toFixed(3)],
              theta: [+sim.cable.thetaX.toFixed(3), +sim.cable.thetaZ.toFixed(3)],
              vel: [+sim.carriage.vx.toFixed(3), +sim.carriage.vz.toFixed(3)],
            };
            const d = sim.releaseGrip();
            G.droppedDoll = d;
            if (d) {
              d.body.wakeUp();
              // v4.3: 배출구 구멍 중앙으로 곧게 떨어지도록 수평 위치를 ±2cm 안으로 맞춘다 (집게 축 아래 4~5cm 오차 보정)
              d.body.position.x = CH.x + Math.max(-0.02, Math.min(0.02, d.body.position.x - CH.x));
              d.body.position.z = CH.z + Math.max(-0.02, Math.min(0.02, d.body.position.z - CH.z));
              d.body.velocity.x = 0; d.body.velocity.z = 0;
              d.body.angularVelocity.set(0, 0, 0);
              sfx('click');
            }
          }
        }
        if (a && a.slipPhase === 'swing' && a.slipDelay != null && !a.slipped && !a.doubleCatch && G.stateT >= a.slipDelay) doSlip();
        const dd = G.droppedDoll;
        // v4.4: 구멍 아래로 빠지면 바로 결과 모달이 아니라 PICKUP_WAIT — 배출구/🤲 버튼을 눌러 손으로 꺼낸다
        if (dd && !dd.collected && sim.isInChute(dd)) { collectDoll(dd); enterPickupWait(); break; }
        if (a && a.slipped && G.stateT - a.slipT > 0.45) { enterResult(false); break; }
        if (G.swingPhaseT > 2.7) {
          if (G.dropInfo && dd) G.dropInfo.dollAtTimeout = [+dd.body.position.x.toFixed(3), +dd.body.position.y.toFixed(3), +dd.body.position.z.toFixed(3)];
          if (dd && !dd.collected) showToast('아깝다! 출구를 살짝 빗나갔어요', 'bad', 1200);
          enterResult(false);
          break;
        }
      }
      break;
    }
    case 'PICKUP_WAIT': {
      // v4.4: 인형이 배출구에 나와 손을 기다리는 상태 — 사용자가 PRIZE 배출구/🤲 버튼을 누를 때까지 대기
      sim.updateCarriage(H, { type: 'lock' });
      sim.updatePendulum(H, CONFIG.pendulum.dampingAim);
      sim.updateClawOpen(H);
      break;
    }
    case 'RESULT': {
      sim.updateCarriage(H, { type: 'lock' });
      sim.updatePendulum(H, CONFIG.pendulum.dampingAim);
      sim.updateClawOpen(H);
      // v2: 획득 결과 모달을 읽을 수 있게 승리는 2.5초, 상세 뷰어가 열려 있으면 기다린다
      if (G.stateT >= G.resultHold && !G.detailOpen) exitResult();
      break;
    }
    default: break;
  }

  sim.step(H);

  // v4.3: 배출구 통로에 굴러 떨어진 인형(드롭 중인 인형 제외)은 바닥으로 되돌린다 (통로 막힘·매몰 방지)
  for (const d of sim.dolls) {
    if (d.collected || d === G.droppedDoll) continue;
    if (d.body.position.y < -0.05) rescueDollFromChute(d);
  }

  // 인형 메시 동기화
  for (const d of sim.dolls) {
    if (!d.mesh) continue;
    const p = d.body.position, q = d.body.quaternion;
    d.mesh.group.position.set(p.x, p.y, p.z);
    d.mesh.group.quaternion.set(q.x, q.y, q.z, q.w);
    if (d.mesh.sparkle) d.mesh.sparkle.rotation.y += H * 1.4;
  }

  updateSwirl(H, input);
}

// v2: '고개 쭉 빼서 들여다보는' 시선 연동 입력 — 상태·인형 근접도·조이스틱 방향을 CameraRig에 넘긴다
function computeLeanInfo() {
  const k = sim.claw, LC = CONFIG.camera.lean, st = G.state;
  let amount = 0;
  if (st === 'DROP' || st === 'GRAB') amount = 1;
  else if (st === 'LIFT') amount = 0.45;
  else if (st === 'MOVE_XZ') {
    let dmin = Infinity;
    for (const d of sim.dolls) {
      if (d.collected) continue;
      const p = d.body.position;
      if (p.y > CONFIG.aim.aimMaxY || p.y < -0.05) continue;
      const dd = Math.hypot(p.x - k.x, p.z - k.z);
      if (dd < dmin) dmin = dd;
    }
    let t = (LC.nearDist - dmin) / (LC.nearDist - LC.farDist);
    t = Math.max(0, Math.min(1, t));
    amount = t * t * (3 - 2 * t);
  }
  const inp = (st === 'MOVE_XZ' || st === 'IDLE') ? readInput() : { x: 0, z: 0 };
  stage.rig.setLean(amount, inp.x, inp.z);
  return amount;
}

let lastVisualClock = 0;
function updateVisuals(dt) {
  computeLeanInfo();
  if (G.state === 'PICKUP_WAIT' && !PICKUP_ANIM.animating) positionPickupUi();
  stage.syncClaw(sim.claw, G.clock);
  stage.update(dt, sim.claw, G.clock);
  updateLiveHud();
  lastVisualClock = G.clock;
}

let lastFrame = performance.now(), acc = 0;
function frame(now) {
  requestAnimationFrame(frame);
  if (G.manual) { lastFrame = now; return; }
  let dt = (now - lastFrame) / 1000;
  lastFrame = now;
  if (!(dt > 0)) dt = 1 / 60;
  dt = Math.min(dt, 0.1);
  acc += dt;
  const H = 1 / 60;
  let n = 0;
  while (acc >= H && n < 8) { stepGame(H); acc -= H; n++; }
  if (n === 8) acc = 0;
  updateVisuals(dt);
  stage.render();
}

function resize() {
  const w = Math.max(320, window.innerWidth), h = Math.max(320, window.innerHeight);
  stage.resize(w, h);
}

window.addEventListener('resize', resize);
window.addEventListener('orientationchange', () => setTimeout(resize, 120));
document.addEventListener('visibilitychange', () => { lastFrame = performance.now(); });

// ─────────────────────────────────────────────────────────────────────────────
//  부팅
// ─────────────────────────────────────────────────────────────────────────────
async function boot() {
  // v4: 카카오톡/인스타 인앱 브라우저 안내 배너 (감지되면 상단 1줄 표시)
  initInAppBanner();
  updateSelfieUI();     // v4.3: 🪞 셀카 버튼 초기 상태 (OFF)

  // 한글 폰트(웹폰트) 준비를 잠깐 기다렸다가 네온 간판/도감을 그림 (최대 1.2초)
  try {
    if (document.fonts && document.fonts.ready) {
      await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 1200))]);
    }
  } catch (e) { /* ignore */ }

  // v2: 실사 얼굴 텍스처(3D 앞면 데칼) + 포토카드용 실사 사진 미리 불러오기
  try { await preloadDollPhotos(); } catch (e) { console.warn('[t010] doll photo preload', e && e.message); }
  try { await loadPhotoImages(); } catch (e) { /* ignore */ }

  // v4: 내 사진 인형 저장소(IndexedDB → localStorage 폴백) 복원 + 데칼 텍스처 준비
  try {
    await initCustomStore();
    for (const t of DOLL_ORDER) {
      const rec = getCustom(t);
      if (rec && rec.dataUrl) {
        try { await prepareCustomVisual(t, rec.dataUrl, { zoom: rec.zoom, offY: rec.offY }); } catch (e) { console.warn('[t010] custom photo restore', t, e && e.message); }
      }
    }
  } catch (e) { console.warn('[t010] custom store init', e && e.message); }

  loadState();
  resize();
  spawnInitialDolls();

  // 첫 프레임 전에 인형 더미가 자리를 잡도록 2.5초 미리 시뮬레이션
  for (let i = 0; i < 150; i++) stepGame(1 / 60);
  updateHud();
  stage.rig.snapToPreset(sim.claw);     // v2: 세로 첫 화면 — 집게·케이블·인형 더미가 한 화면에 들어오는 cam1 프리셋으로 바로 앉힘
  updateVisuals(0);
  markChip(stage.rig.mode);
  stage.render();
  window.__t010Ready = true;
  requestAnimationFrame((t) => { lastFrame = t; frame(t); });
}

boot().catch((err) => {
  console.error('[t010] boot error', err);
  const el = document.createElement('div');
  el.style.cssText = 'position:fixed;inset:0;display:flex;align-items:center;justify-content:center;padding:24px;text-align:center;background:#090814;color:#fff;z-index:99;font-size:14px';
  el.textContent = '앱을 불러오지 못했어요: ' + (err && err.message ? err.message : err);
  document.body.appendChild(el);
});

// ─────────────────────────────────────────────────────────────────────────────
//  검수/테스트용 디버그 API (window.__t010)
// ─────────────────────────────────────────────────────────────────────────────
window.__t010 = {
  G, sim, stage, CONFIG,
  snapshot() {
    return {
      state: G.state, stateT: +G.stateT.toFixed(3), clock: +G.clock.toFixed(2),
      coins: G.coins, pity: G.pity, golden: G.golden,
      attempts: G.stats.attempts, wins: G.stats.wins, streak: G.stats.streak, best: G.stats.best,
      doubles: G.stats.doubles, collection: { ...G.stats.collection },
      claw: { x: +sim.claw.x.toFixed(3), y: +sim.claw.y.toFixed(3), z: +sim.claw.z.toFixed(3), open: +sim.claw.open.toFixed(2) },
      carriage: { x: +sim.carriage.x.toFixed(3), z: +sim.carriage.z.toFixed(3), vx: +sim.carriage.vx.toFixed(3), vz: +sim.carriage.vz.toFixed(3) },
      pendulum: { thetaX: +sim.cable.thetaX.toFixed(3), thetaZ: +sim.cable.thetaZ.toFixed(3) },
      camera: stage.rig.mode, cameraPos: stage.camera.position.toArray().map((v) => +v.toFixed(2)),
      cameraFov: +stage.camera.fov.toFixed(2),
      lean: +stage.rig.lean.toFixed(3), leanTarget: +stage.rig.leanTarget.toFixed(3),
      parallax: [+stage.rig.par.x.toFixed(3), +stage.rig.par.y.toFixed(3)],
      detailOpen: G.detailOpen, detailType: G.detailType,
      hapticOn: G.hapticOn, hapticCalls: hapticLog.slice(),
      attempt: G.attempt ? {
        resolved: G.attempt.resolved, success: G.attempt.success, guaranteed: G.attempt.guaranteed,
        level: G.attempt.level, chance: G.attempt.chance, dist: G.attempt.dist, type: G.attempt.type,
        doubleCatch: G.attempt.doubleCatch, rescued: G.attempt.rescued, slipped: G.attempt.slipped,
        timingOpen: !!G.attempt.timingOpen, won: G.attempt.won,
      } : null,
      dolls: sim.dolls.length, held: !!sim.grip, heldType: sim.grip ? sim.grip.doll.type : null,
      heldId: sim.grip ? sim.grip.doll.id : null,
      swing: { phase: G.swingPhase, t: +G.swingPhaseT.toFixed(2), released: G.released, dropped: G.droppedDoll ? G.droppedDoll.id : null,
               droppedPos: G.droppedDoll ? [+G.droppedDoll.body.position.x.toFixed(3), +G.droppedDoll.body.position.y.toFixed(3), +G.droppedDoll.body.position.z.toFixed(3)] : null },
      dropInfo: G.dropInfo, attachInfo: G.attachInfo,
      pickup: { waiting: G.state === 'PICKUP_WAIT', animating: PICKUP_ANIM.animating, p: +PICKUP_ANIM.p.toFixed(3), type: PICKUP_ANIM.type,
                btnVisible: !!(els.btnPickup && !els.btnPickup.classList.contains('hidden')), prizeVisible: !!(els.prizeHit && !els.prizeHit.classList.contains('hidden')), handVisible: !!(els.handGrab && !els.handGrab.classList.contains('hidden')) },
      feel: sim.feelSnapshot(),
      dollList: sim.snapshotDolls(),
      timingOpen, banner: els.banner.classList.contains('show') ? els.banner.querySelector('.banner-title').textContent : null,
      aimHint: els.aimHint.textContent, statLine: els.statLine.textContent,
    };
  },
  manual() { G.manual = true; },
  auto() { G.manual = false; lastFrame = performance.now(); acc = 0; },
  advance(seconds, doRender = true) {
    const H = 1 / 60;
    const n = Math.max(1, Math.round(seconds * 60));
    for (let i = 0; i < n; i++) { stepGame(H); updateVisuals(H); }
    if (doRender) stage.render();
    return this.snapshot();
  },
  render() { updateVisuals(0); stage.render(); return this.snapshot(); },
  setInput(x, z) { joy.active = true; joy.x = x; joy.y = z; },
  clearInput() { joy.active = false; joy.x = 0; joy.y = 0; swirl.level = 0; },
  pressDrop() { onDropPress(); return this.snapshot(); },
  teleportClaw(x, z) {
    sim.carriage.x = x; sim.carriage.z = z; sim.carriage.vx = 0; sim.carriage.vz = 0;
    sim.cable.thetaX = 0; sim.cable.thetaZ = 0; sim.cable.omegaX = 0; sim.cable.omegaZ = 0;
    sim.syncClaw();
  },
  /** 지정한 타입(없으면 가장 가까운 인형)의 바로 위로 집게를 순간이동 (바닥에 안정적으로 놓인 인형 우선) */
  aimAtDoll(type = null, dx = 0, dz = 0) {
    let best = null, bd = Infinity;
    for (const floorOnly of [true, false]) {
      for (const d of sim.dolls) {
        if (d.collected) continue;
        const p = d.body.position;
        if (p.y > CONFIG.aim.aimMaxY || p.y < -0.05) continue;
        if (floorOnly && p.y > 0.45) continue;
        if (type && d.type !== type) continue;
        const dd = Math.hypot(p.x - sim.carriage.x, p.z - sim.carriage.z);
        if (dd < bd) { bd = dd; best = d; }
      }
      if (best) break;
    }
    if (!best) return null;
    const p = best.body.position;
    this.teleportClaw(p.x + dx, p.z + dz);
    return { type: best.type, id: best.id, x: +p.x.toFixed(3), y: +p.y.toFixed(3), z: +p.z.toFixed(3) };
  },
  setPity(n) { G.pity = Math.max(0, Math.min(CONFIG.pity.failsForGolden, n | 0)); setGolden(G.pity >= CONFIG.pity.failsForGolden); updateHud(); return this.snapshot(); },
  /** 인형 더미를 처음 배치로 되돌린다 (테스트/검수용) */
  rebuildPile() {
    if (G.state !== 'IDLE' && G.state !== 'MOVE_XZ') return false;
    for (const d of [...sim.dolls]) {
      if (d.mesh) stage.scene.remove(d.mesh.group);
      sim.removeDoll(d);
    }
    spawnInitialDolls();
    for (let i = 0; i < 120; i++) stepGame(1 / 60);
    updateVisuals(0);
    return true;
  },
  /** 인형이 없는 빈틈(가장 가까운 인형이 minD~maxD 거리)으로 집게를 이동 */
  aimAtGap(minD = 0.36, maxD = 0.5) {
    let bestPt = null;
    const mid = (minD + maxD) / 2;
    for (let x = CONFIG.claw.xMin; x <= CONFIG.claw.xMax + 1e-6; x += 0.05) {
      for (let z = CONFIG.claw.zMin; z <= CONFIG.claw.zMax + 1e-6; z += 0.05) {
        let dmin = 99;
        for (const d of sim.dolls) {
          if (d.collected || d.body.position.y > CONFIG.aim.aimMaxY) continue;
          dmin = Math.min(dmin, Math.hypot(d.body.position.x - x, d.body.position.z - z));
        }
        if (dmin >= minD && dmin <= maxD && (!bestPt || Math.abs(dmin - mid) < Math.abs(bestPt.d - mid))) {
          bestPt = { x: +x.toFixed(3), z: +z.toFixed(3), d: +dmin.toFixed(3) };
        }
      }
    }
    if (!bestPt) return null;
    this.teleportClaw(bestPt.x, bestPt.z);
    return bestPt;
  },
  setCamera(mode) { setCameraMode(mode, true); },
  freeView(pos, target, fov = 44) { stage.rig.setFree(pos, target, fov); markChip(''); },
  skipResult() { if (G.state === 'RESULT') exitResult(); },
  // ── v4.4 debug API (PICKUP_WAIT · 손 꺼내기 · 아크릴 가드 · 포토 쿠션 인형) ──
  pickupInfo() {
    const rect = (el) => {
      if (!el) return null;
      const r = el.getBoundingClientRect(); const s = getComputedStyle(el);
      return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), visible: !el.classList.contains('hidden') && s.display !== 'none', text: el.textContent.replace(/\s+/g, ' ').trim(), fontSize: s.fontSize, animation: s.animationName, zIndex: s.zIndex };
    };
    const hs = els.handStage ? getComputedStyle(els.handStage) : null;
    const hr = els.handStage ? els.handStage.getBoundingClientRect() : null;
    return {
      state: G.state, active: PICKUP_ANIM.active, animating: PICKUP_ANIM.animating, p: +PICKUP_ANIM.p.toFixed(3), type: PICKUP_ANIM.type, dollId: PICKUP_ANIM.dollId, startAt: PICKUP_ANIM.startAt,
      animMs: (CONFIG.pickup && CONFIG.pickup.animMs) || 1000,
      durationMs: PICKUP_ANIM.endedAt ? Math.round(PICKUP_ANIM.endedAt - PICKUP_ANIM.startAt) : null,
      btn: rect(els.btnPickup), prize: rect(els.prizeHit), hand: rect(els.handGrab),
      handStage: hs ? { opacity: hs.opacity, transform: hs.transform } : null,
      handRect: hr ? { cx: Math.round(hr.left + hr.width / 2), cy: Math.round(hr.top + hr.height / 2), w: Math.round(hr.width), h: Math.round(hr.height), left: Math.round(hr.left), top: Math.round(hr.top) } : null,
      handDollSrc: els.handDollImg ? (els.handDollImg.src || '').slice(0, 40) : null,
      handDollNatural: els.handDollImg ? [els.handDollImg.naturalWidth, els.handDollImg.naturalHeight] : null,
      handSvgPresent: !!(els.handGrab && els.handGrab.querySelector('svg.hand-svg')),
      bannerVisible: els.banner.classList.contains('show'),
      from: { ...PICKUP_ANIM.from }, prizePos: { ...PICKUP_ANIM.prizePos },
      doorCenter: { ...PICKUP_ANIM.doorCenter }, handAt: { ...PICKUP_ANIM.handAt },
      door: prizeDoorScreen(), camMode: stage.rig.mode, camPos: stage.camera.position.toArray().map((v) => +v.toFixed(2)),
      viewport: [window.innerWidth, window.innerHeight],
    };
  },
  prizeDoorInfo() { return stage.prizeDoorInfo(); },
  clawInfo() { return stage.clawInfo(); },
  startPickup() { ensureAudio(); return startPickupAnim(); },
  finishPickup() { if (G.state === 'PICKUP_WAIT' && !PICKUP_ANIM.animating) { PICKUP_ANIM.animating = true; finishPickupAnim(); } return this.snapshot(); },
  photoPlushInfo(type) {
    const groups = sim.dolls.filter((d) => d.type === type && d.mesh && d.mesh.group);
    const g0 = groups[0] ? groups[0].mesh.group : null;
    return {
      count: groups.length,
      kinds: groups.map((d) => (d.mesh.group.userData && d.mesh.group.userData.photoPlush ? 'photoPlush' : 'original')),
      groupNames: groups.map((d) => d.mesh.group.name),
      info: g0 ? getPhotoPlushInfo(g0) : null,
      sparkleAttached: groups.map((d) => !!(d.mesh.sparkle && d.mesh.sparkle.parent === d.mesh.group)),
    };
  },
  guardPhysics() { return sim.guardPhysicsInfo(); },
  guardState() { return stage.guardInfo(); },
  projectWorld(x, y, z) { return stage.projectWorld(x, y, z); },
  plushFrontStats(type) {
    const g = sim.dolls.find((d) => d.type === type && d.mesh && d.mesh.group && d.mesh.group.userData.photoPlush);
    if (!g) return null;
    let body = null;
    g.mesh.group.traverse((o) => { if (o.isMesh && o.userData && o.userData.photoPlush) body = o; });
    const tex = body && body.material && body.material[4] && body.material[4].map;
    if (!tex || !tex.image || typeof tex.image.getContext !== 'function') return null;
    const c = tex.image, W = c.width, H = c.height;
    const cg = c.getContext('2d');
    const d = cg.getImageData(0, 0, W, H).data;
    const at = (x, y) => { const i = (Math.round(y) * W + Math.round(x)) * 4; return [d[i], d[i + 1], d[i + 2], d[i + 3]]; };
    const lum = (x, y) => { const p = at(x, y); return 0.299 * p[0] + 0.587 * p[1] + 0.114 * p[2]; };
    let s = 0, s2 = 0, n = 0;
    for (let y = H / 2 - 32; y < H / 2 + 32; y++) for (let x = W / 2 - 32; x < W / 2 + 32; x++) { const L = lum(x, y); s += L; s2 += L * L; n++; }
    const mean = s / n, std = Math.sqrt(Math.max(0, s2 / n - mean * mean));
    return {
      w: W, h: H, name: tex.name, zoom: tex.userData && tex.userData.zoom, offY: tex.userData && tex.userData.offY,
      corner: at(3, 3), center: at(W / 2, H / 2), lumStd: +std.toFixed(2), edge: tex.userData && tex.userData.edge,
    };
  },
  openBook(open) { openBook(open); },
  refillCoins() { refillCoins(); },
  resetSave() { resetSave(); },
  setGolden(on) { setGolden(!!on); updateHud(); },
  // ── v2 debug API ───────────────────────────────────────────
  openDetail(type) { openDetail(type); return this.snapshot(); },
  closeDetail() { closeDetail(); return this.snapshot(); },
  setDetailTilt(rx, ry) { setCardTilt(rx || 0, ry || 0); return { rx: tilt.rx, ry: tilt.ry, transform: els.detailCard.style.transform }; },
  photoCardDataURL(type) { return photoCardDataURL(type); },
  savePhotoCard(type, opts) { return savePhotoCard(type, opts || {}); },
  hapticLog() { return hapticLog.slice(); },
  clearHapticLog() { hapticLog.length = 0; return true; },
  // ── v4 debug API (내 사진 인형 · 삼성/아이폰 호환 검수) ────────
  openCustom(open) { openCustom(open); return this.customState(); },
  customState() {
    const decals = {};
    for (const t of DOLL_ORDER) {
      const rec = sim.dolls.find((d) => d.type === t && d.mesh && d.mesh.group);
      const dec = rec ? rec.mesh.group.getObjectByName('faceDecal:' + t) : null;
      const face3d = rec ? rec.mesh.group.getObjectByName('face3d') : null;
      decals[t] = dec
        ? { mapName: dec.material.map && dec.material.map.name, matName: dec.material.name, visible: dec.visible, face3dVisible: face3d ? face3d.visible : null }
        : { mapName: null, matName: null, visible: false, face3dVisible: face3d ? face3d.visible : null };
    }
    return {
      ...getCustomState(),
      display: Object.fromEntries(DOLL_ORDER.map((t) => [t, {
        name: displayName(t), short: displayShort(t), custom: isCustomType(t),
        photoIsData: displayPhoto(t).startsWith('data:'),
        photoHead: displayPhoto(t).slice(0, 30),
      }])),
      decals,
      meshKinds: Object.fromEntries(DOLL_ORDER.map((t) => { const d = sim.dolls.find((x) => x.type === t && x.mesh && x.mesh.group); return [t, d ? (d.mesh.group.userData && d.mesh.group.userData.photoPlush ? 'photoPlush' : 'original') : null]; })),
      customImgs: Object.keys(customImgs),
      // v4.2: 봉제 얼굴 조정 상태
      views: Object.fromEntries(DOLL_ORDER.map((t) => [t, customView[t] ? { zoom: +customView[t].zoom.toFixed(2), offY: +customView[t].offY.toFixed(2) } : null])),
      portraits: Object.fromEntries(DOLL_ORDER.map((t) => [t, customPortraits[t] ? { head: customPortraits[t].slice(0, 22), len: customPortraits[t].length } : null])),
      edgeColor: Object.fromEntries(DOLL_ORDER.map((t) => [t, customEdge[t] ? ('#' + customEdge[t].map((v) => v.toString(16).padStart(2, '0')).join('')) : null])),
      fabricTint: Object.fromEntries(DOLL_ORDER.map((t) => [t, (() => { const d = sim.dolls.find((x) => x.type === t && x.mesh && x.mesh.group); return d ? getDollFabricTint(d.mesh.group) : null; })()])),
      modalOpen: !!(els.customModal && !els.customModal.classList.contains('hidden')),
      savePreviewOpen: !!(els.saveModal && !els.saveModal.classList.contains('hidden')),
      bannerImgHead: (els.bannerImg && els.bannerImg.src || '').slice(0, 30),
      bannerTitle: els.banner.querySelector('.banner-title') ? els.banner.querySelector('.banner-title').textContent : null,
    };
  },
  /** v4.2: 3D 데칼 텍스처 캔버스 픽셀 통계 — 페더 마스크 (모서리 alpha 0 · 중심 255 · 테두리 중간값) */
  customTextureStats(type) {
    const rec = sim.dolls.find((d) => d.type === type && d.mesh && d.mesh.group);
    const dec = rec ? rec.mesh.group.getObjectByName('faceDecal:' + type) : null;
    const tex = dec && dec.material && dec.material.map;
    if (!tex || !tex.image || typeof tex.image.getContext !== 'function') return null;
    const c = tex.image, W = c.width, H = c.height;
    const g = c.getContext('2d');
    const d = g.getImageData(0, 0, W, H).data;
    const A = (x, y) => d[(Math.round(y) * W + Math.round(x)) * 4 + 3];
    const cx = W / 2, cy = H / 2, rx = W * 0.46, ry = H * 0.47;
    let rimA = 0, rimN = 0, solidA = 0, solidN = 0;
    const sampleA = (k) => {
      let s = 0, n = 0;
      for (let a = 0; a < 90; a++) {
        const rad = a / 90 * Math.PI * 2;
        const x = cx + Math.cos(rad) * rx * k, y = cy + Math.sin(rad) * ry * k;
        s += A(x, y); n++;
      }
      return Math.round(s / n);
    };
    // 천 질감·질감 분산: 중심 64×64 패치 휘도 표준편차 (0이면 텍스처 없음)
    let s = 0, s2 = 0, n = 0;
    for (let y = cy - 32; y < cy + 32; y++) for (let x = cx - 32; x < cx + 32; x++) {
      const i = (y * W + x) * 4;
      const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      s += lum; s2 += lum * lum; n++;
    }
    const mean = s / n;
    const std = Math.sqrt(Math.max(0, s2 / n - mean * mean));
    // v4.2 볼록 곡면 음영: 타원 위쪽 왼쪽(하이라이트) vs 아래 오른쪽(음영) 휘도 — 같은 반경 0.78
    const lumAt = (x, y) => {
      const i = (Math.round(y) * W + Math.round(x)) * 4;
      return 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    };
    const ringLum = (k, deg) => {
      const rad = deg * Math.PI / 180;
      let sum = 0;
      for (const dk of [-0.03, 0, 0.03]) {
        sum += lumAt(cx + Math.cos(rad) * rx * (k + dk), cy + Math.sin(rad) * ry * (k + dk));
      }
      return Math.round(sum / 3);
    };
    const lumaUL = ringLum(0.78, 225), lumaLR = ringLum(0.78, 45);
    return {
      w: W, h: H, name: tex.name,
      cornerA: [A(2, 2), A(W - 3, 2), A(2, H - 3), A(W - 3, H - 3)],
      centerA: A(cx, cy), solidA: sampleA(0.5), midA: sampleA(0.82), rimA: sampleA(0.94), edgeRingA: sampleA(1.0),
      lumStd: +std.toFixed(2), lumaUL, lumaLR, hasCanvas: true,
      zoom: tex.userData && tex.userData.zoom, offY: tex.userData && tex.userData.offY,
    };
  },
  screenShakeLog() { return screenShakeLog.slice(); },
  clearScreenShakeLog() { screenShakeLog.length = 0; return true; },
  audioState() { return { unlockCount: audioUnlock.count, resumeCalls: audioUnlock.resumeCalls, hasCtx: !!Sound.ctx, state: Sound.ctx ? Sound.ctx.state : null }; },
  inAppInfo() {
    return {
      inApp: G.inApp,
      bannerVisible: !!(els.inappBanner && !els.inappBanner.classList.contains('hidden')),
      hasBodyClass: document.body.classList.contains('has-inapp'),
      text: els.inappBanner ? els.inappBanner.querySelector('.inapp-text').textContent : '',
    };
  },
  compatInfo() {
    const cs = (id) => {
      const e = document.getElementById(id);
      if (!e) return null;
      const s = getComputedStyle(e);
      return { touchAction: s.touchAction, height: s.height };
    };
    let cssDvh = false, cssSafe = false;
    try {
      for (const sh of Array.from(document.styleSheets)) {
        let rules = [];
        try { rules = Array.from(sh.cssRules || []); } catch (e) { continue; }
        for (const r of rules) {
          const txt = r.cssText || '';
          if (/100dvh/.test(txt)) cssDvh = true;
          if (/env\(safe-area-inset/.test(txt)) cssSafe = true;
        }
      }
    } catch (e) { /* ignore */ }
    return {
      cssDvh, cssSafe,
      gl: cs('gl'), joy: cs('joyZone'), detailStage: cs('detailStage'),
      dpr: window.devicePixelRatio, rendererDpr: stage.renderer.getPixelRatio(),
      innerH: window.innerHeight, bodyH: Math.round(document.body.getBoundingClientRect().height),
      hudPadTop: getComputedStyle(document.getElementById('hud')).paddingTop,
    };
  },
  closeSavePreview() { closeSavePreview(); return true; },
  // ── v4.1 debug API (ℹ️ 안내 · 사진 삭제 확인) ──────────────────
  openInfo(open) { openInfo(!!open); return this.infoState(); },
  infoState() {
    return {
      open: !!(els.infoModal && !els.infoModal.classList.contains('hidden')),
      links: Array.from(document.querySelectorAll('#infoModal .info-links a')).map((a) => a.getAttribute('href')),
      footerLinks: Array.from(document.querySelectorAll('#siteFooter a')).map((a) => a.getAttribute('href')),
      footerText: (document.getElementById('siteFooter') && document.getElementById('siteFooter').innerText.replace(/\s+/g, ' ').trim()) || '',
    };
  },
  customStoredCount() { return countCustomStored(); },
  // ── v4.3 debug API (배출구 통로 · 투명 옆벽 · 셀카 · 높이 2배 · 사진 선택) ──
  selfieState() {
    const info = stage.selfieInfo();
    const tr = SELFIE.stream && SELFIE.stream.getVideoTracks ? SELFIE.stream.getVideoTracks()[0] : null;
    const v = els.selfieVideo;
    return {
      on: SELFIE.on, busy: SELFIE.busy, supported: selfieSupported(), error: SELFIE.error,
      hasStream: !!SELFIE.stream, trackState: tr ? tr.readyState : null,
      videoW: v ? v.videoWidth : 0, videoH: v ? v.videoHeight : 0, videoPaused: v ? v.paused : null,
      buttonText: els.btnSelfie ? els.btnSelfie.textContent : '', buttonOn: !!(els.btnSelfie && els.btnSelfie.classList.contains('on')),
      buttonPressed: els.btnSelfie ? els.btnSelfie.getAttribute('aria-pressed') : null,
      toastText: els.toast ? els.toast.textContent : '', toastShown: !!(els.toast && els.toast.classList.contains('show')),
      ...info,
    };
  },
  toggleSelfie() { return toggleSelfie(); },
  selfieFit(vw, vh) { if (!SELFIE.tex) return null; stage.setSelfieTexture(SELFIE.tex, vw, vh); return this.selfieState(); },
  enableSelfie() { return enableSelfie(); },
  disableSelfie(reason) { disableSelfie(reason || 'api'); return this.selfieState(); },
  heightMetrics() {
    const claw = stage.scene.getObjectByName('claw');
    if (!claw) return null;
    claw.updateMatrixWorld(true);
    let minY = Infinity, maxY = -Infinity;
    const v = new THREE.Vector3();
    claw.traverse((o) => {
      if (!o.isMesh) return;
      const mat = o.material;
      if (mat && mat.opacity === 0) return;
      const g = o.geometry;
      if (!g) return;
      if (!g.boundingBox) g.computeBoundingBox();
      const bb = g.boundingBox;
      if (!bb) return;
      for (const x of [bb.min.x, bb.max.x]) for (const y of [bb.min.y, bb.max.y]) for (const z of [bb.min.z, bb.max.z]) {
        v.set(x, y, z); o.localToWorld(v);
        if (v.y < minY) minY = v.y; if (v.y > maxY) maxY = v.y;
      }
    });
    let dollTop = -Infinity, floorDollTop = -Infinity;
    for (const d of sim.dolls) {
      if (d.collected) continue;
      const top = d.body.position.y + d.radius;
      if (top > dollTop) dollTop = top;
      if (d.body.position.y < 0.6 && top > floorDollTop) floorDollTop = top;
    }
    return {
      hoverY: CONFIG.claw.hoverY, dropY: CONFIG.claw.dropY,
      cabinet: { ...CONFIG.cabinet }, chute: { ...CONFIG.chute },
      hubY: +sim.claw.y.toFixed(3),
      clawBottomY: +minY.toFixed(3), clawTopY: +maxY.toFixed(3),
      clawBottomBelowHub: +(sim.claw.y - minY).toFixed(3),
      dollTopY: +dollTop.toFixed(3), floorDollTopY: +floorDollTop.toFixed(3),
      gapBottomToFloorDollTop: +(minY - floorDollTop).toFixed(3),
      gapBottomToHighestDoll: +(minY - dollTop).toFixed(3),
      gapHubToFloorDollTop: +(sim.claw.y - floorDollTop).toFixed(3),
      gapHubToHighestDoll: +(sim.claw.y - dollTop).toFixed(3),
    };
  },
  chuteProbe() {
    const R = new THREE.Raycaster();
    const down = new THREE.Vector3(0, -1, 0);
    const meshes = [];
    stage.scene.traverse((o) => { if (o.isMesh && o.visible) meshes.push(o); });
    const cast = (x, z) => {
      R.set(new THREE.Vector3(x, 2.15, z), down);
      R.far = 8;
      const hits = R.intersectObjects(meshes, false)
        .filter((h) => h.object && h.object.isMesh && h.object.visible);
      return hits.slice(0, 10).map((h) => ({
        name: h.object.name || '(unnamed)', y: +h.point.y.toFixed(3),
        mat: h.object.material && h.object.material.type,
        transparent: !!(h.object.material && h.object.material.transparent),
        opacity: h.object.material ? +h.object.material.opacity.toFixed(2) : 1,
      }));
    };
    const opaque = (arr) => arr.filter((h) => !h.transparent || h.opacity >= 0.9);
    const center = cast(CH.x, CH.z);
    const corner = cast(CH.x + CH.halfX - 0.04, CH.z + CH.halfZ - 0.04);
    const outside = cast(CH.x + CH.halfX + 0.12, CH.z);
    const names = [];
    stage.scene.traverse((o) => { if (o.name && /chute|sideGlass|selfie/i.test(o.name)) names.push(o.name); });
    // v4.3: 구멍 테두리 글로우 텍스처 알파 — 가운데(0.5,0.5)는 완전 투명, 테두리 픽셀은 불투명
    let rimAlpha = null;
    const rg = stage.scene.getObjectByName('chuteRimGlow');
    if (rg && rg.material && rg.material.map && rg.material.map.image && rg.material.map.image.getContext) {
      const img = rg.material.map.image, cg = img.getContext('2d');
      // 한 줄을 한 번에 읽는다 (getImageData 1회 — 다중 되읽기 경고 방지)
      const row = cg.getImageData(0, Math.floor(img.height / 2), img.width, 1).data;
      rimAlpha = { center: row[(Math.floor(img.width / 2)) * 4 + 3], rim: row[26 * 4 + 3] };
    }
    // 좌·우 옆면 '벽판' 자리(|x| ≈ halfW+0.05, 안쪽 z, 벽 높이 0.5 이상)에 불투명 메시가 남아 있는지 (얇은 프레임·하부 몸체는 제외)
    const W = CONFIG.cabinet.halfW, D = CONFIG.cabinet.halfD, HH = CONFIG.cabinet.height;
    const sideOpaqueHits = [];
    stage.scene.traverse((o) => {
      if (!o.isMesh || !o.material || (o.material.transparent && o.material.opacity < 0.5)) return;
      if (!o.geometry) return;
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      const bb = o.geometry.boundingBox; if (!bb) return;
      const h = bb.max.y - bb.min.y;
      const p = o.position;
      if (Math.abs(Math.abs(p.x) - (W + 0.05)) < 0.08 && p.z > -D + 0.25 && p.z < D - 0.25 && p.y > 0.3 && p.y < HH - 0.3 && h > 0.5) {
        sideOpaqueHits.push({ name: o.name || '(unnamed)', x: +p.x.toFixed(2), y: +p.y.toFixed(2), h: +h.toFixed(2) });
      }
    });
    const sideOpaque = sideOpaqueHits.length;
    return {
      chute: { ...CH }, center, corner, outside,
      centerOpaque: opaque(center), cornerOpaque: opaque(corner), outsideOpaque: opaque(outside),
      chuteObjects: names, rimAlpha, sideOpaque, sideOpaqueHits,
    };
  },
  screenInfo() {
    const cam = stage.camera;
    cam.updateMatrixWorld(true);
    const V = cam.position.constructor;
    const proj = (x, y, z) => {
      const v = new V(x, y, z).project(cam);
      return { x: +v.x.toFixed(3), y: +v.y.toFixed(3), z: +v.z.toFixed(3) };
    };
    let topDoll = null;
    for (const d of sim.dolls) {
      if (d.collected || d.body.position.y > 0.6) continue;
      if (!topDoll || d.body.position.z < topDoll.z) topDoll = { x: d.body.position.x, y: d.body.position.y + d.radius, z: d.body.position.z };
    }
    return {
      clawHub: proj(sim.claw.x, sim.claw.y, sim.claw.z),
      clawBottom: proj(sim.claw.x, sim.claw.y - 0.518, sim.claw.z),
      pileTop: topDoll ? proj(topDoll.x, topDoll.y, topDoll.z) : null,
      holeCenter: proj(CH.x, 0, CH.z),
      holeFarEdge: proj(CH.x, 0, CH.z - CH.halfZ),
      ceilingFront: proj(0, CONFIG.cabinet.height, CONFIG.cabinet.halfD),
      camera: { mode: stage.rig.mode, pos: cam.position.toArray().map((v) => +v.toFixed(2)), fov: +cam.fov.toFixed(1) },
    };
  },
  customFileInfo(type = 'pobi') {
    const inp = document.getElementById('customFile_' + type);
    const lbl = document.querySelector('label.custom-file-btn[for="customFile_' + type + '"]');
    if (!inp) return null;
    const cs = getComputedStyle(inp);
    const ir = inp.getBoundingClientRect();
    const lr = lbl ? lbl.getBoundingClientRect() : null;
    const ls = lbl ? getComputedStyle(lbl) : null;
    const guide = document.getElementById('customAlbumGuide');
    const fab = document.getElementById('btnCustom');
    const fr = fab ? fab.getBoundingClientRect() : null;
    const fs = fab ? getComputedStyle(fab) : null;
    return {
      exists: true, type, tag: inp.tagName, inputType: inp.type, id: inp.id,
      accept: inp.getAttribute('accept'), hasCapture: inp.hasAttribute('capture'),
      display: cs.display, visibility: cs.visibility, opacity: cs.opacity,
      width: +ir.width.toFixed(1), height: +ir.height.toFixed(1),
      insideLabel: !!(lbl && lbl.contains(inp)),
      labelFor: lbl ? lbl.getAttribute('for') : null,
      labelText: lbl ? lbl.textContent.replace(/\s+/g, ' ').trim() : null,
      labelRole: lbl ? lbl.getAttribute('role') : null,
      labelTabIndex: lbl ? lbl.tabIndex : null,
      labelRect: lr ? { w: Math.round(lr.width), h: Math.round(lr.height), top: Math.round(lr.top), left: Math.round(lr.left) } : null,
      labelFontSize: ls ? ls.fontSize : null,
      guideText: guide ? guide.textContent.replace(/\s+/g, ' ').trim() : null,
      guideVisible: guide ? getComputedStyle(guide).display !== 'none' : false,
      customFab: fab ? { text: fab.textContent.replace(/\s+/g, ' ').trim(), w: Math.round(fr.width), h: Math.round(fr.height), fontSize: fs.fontSize, top: Math.round(fr.top), right: Math.round(fr.right) } : null,
      inputIds: Array.from(document.querySelectorAll('#customGrid input.custom-file')).map((e) => e.id),
    };
  },
};
