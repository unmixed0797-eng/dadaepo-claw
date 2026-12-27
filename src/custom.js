// T-010 v4 「내 사진으로 인형 만들기」 — 100% 브라우저 로컬 저장소 + 이미지 처리
//  · 사진은 어떤 서버로도 전송되지 않는다. 크롭·압축·보관 모두 이 기기 브라우저 안에서만.
//  · 저장: IndexedDB(사진 데이터) → 실패/미지원 시 localStorage 폴백 → 그래도 안 되면 메모리
//  · 압축: Canvas 중앙 3:4 크롭 → 384×512 → toDataURL('image/jpeg', 0.85)
//          (아이폰 Safari는 WebP 인코딩을 지원하지 않으므로 JPEG로 안전하게 통일)

import { CONFIG } from './config.js';

export const CUSTOM_TYPES = ['pobi', 'mungchi', 'dori', 'nok'];
const CFG = CONFIG.custom || {};
const DB_NAME = CFG.dbName || 't010_dadepo_custom';
const DB_VER = 1;
const STORE = 'photos';
const LS_KEY = CFG.lsKey || 't010_dadepo_custom_v1';
export const PHOTO_W = CFG.photoW || 384;
export const PHOTO_H = CFG.photoH || 512;
export const PHOTO_QUALITY = CFG.quality || 0.85;
export const NAME_MAX = CFG.nameMax || 14;

const store = new Map();     // type -> { type, dataUrl, name, updatedAt }
let db = null;
let backend = 'memory';

function hasIDB() {
  try { return typeof indexedDB !== 'undefined' && indexedDB !== null; } catch (e) { return false; }
}

function cleanName(raw) {
  const s = String(raw == null ? '' : raw).replace(/\s+/g, ' ').trim().slice(0, NAME_MAX);
  return s || null;
}

function normalizeRec(r) {
  if (!r || !CUSTOM_TYPES.includes(r.type)) return null;
  const dataUrl = (typeof r.dataUrl === 'string' && /^data:image\//.test(r.dataUrl)) ? r.dataUrl : null;
  const name = cleanName(r.name);
  if (!dataUrl && !name) return null;
  // v4.2: 확대(zoom 1.0~2.2) · 위·아래 위치(offY −1~1) — 없으면 기본값
  const zMin = CFG.zoomMin || 1.0, zMax = CFG.zoomMax || 2.2;
  let zoom = Number(r.zoom);
  if (!isFinite(zoom)) zoom = 1;
  zoom = Math.max(zMin, Math.min(zMax, Math.round(zoom * 100) / 100));
  let offY = Number(r.offY);
  if (!isFinite(offY)) offY = 0;
  offY = Math.max(-1, Math.min(1, Math.round(offY * 100) / 100));
  return { type: r.type, dataUrl, name, zoom, offY, updatedAt: r.updatedAt || Date.now() };
}

// ─────────────────────────────────────────────────────────────────────────────
//  IndexedDB (작은 래퍼)
// ─────────────────────────────────────────────────────────────────────────────
function openDB() {
  return new Promise((resolve) => {
    let settled = false;
    const done = (v) => { if (!settled) { settled = true; resolve(v); } };
    try {
      const req = indexedDB.open(DB_NAME, DB_VER);
      req.onupgradeneeded = () => {
        try {
          const d = req.result;
          if (!d.objectStoreNames.contains(STORE)) d.createObjectStore(STORE, { keyPath: 'type' });
        } catch (e) { /* ignore */ }
      };
      req.onsuccess = () => done(req.result);
      req.onerror = () => done(null);
      req.onblocked = () => done(null);
      setTimeout(() => done(null), 4000);
    } catch (e) { done(null); }
  });
}

function idbReq(mode, fn) {
  return new Promise((resolve, reject) => {
    try {
      const tx = db.transaction(STORE, mode);
      const req = fn(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req ? req.result : true);
      tx.onerror = () => reject(tx.error || new Error('idb tx error'));
      tx.onabort = () => reject(tx.error || new Error('idb tx abort'));
    } catch (e) { reject(e); }
  });
}

const idbGetAll = () => idbReq('readonly', (s) => s.getAll());
const idbPut = (rec) => idbReq('readwrite', (s) => s.put(rec));
const idbDelete = (type) => idbReq('readwrite', (s) => s.delete(type));
const idbClear = () => idbReq('readwrite', (s) => s.clear());

// ─────────────────────────────────────────────────────────────────────────────
//  localStorage 폴백
// ─────────────────────────────────────────────────────────────────────────────
function lsRead() {
  try { const v = JSON.parse(localStorage.getItem(LS_KEY) || '{}'); return (v && typeof v === 'object') ? v : {}; }
  catch (e) { return {}; }
}
function lsWrite(map) {
  try { localStorage.setItem(LS_KEY, JSON.stringify(map)); return true; } catch (e) { return false; }
}

async function persist(type, rec) {
  if (db) {
    try { await idbPut(rec); backend = 'indexeddb'; return 'indexeddb'; }
    catch (e) { /* 용량 초과 등 → localStorage 폴백 */ }
  }
  const map = lsRead();
  if (rec) map[type] = rec; else delete map[type];
  if (lsWrite(map)) { backend = 'localstorage'; return 'localstorage'; }
  return 'memory';
}

async function removePersisted(type) {
  if (db) {
    try { await idbDelete(type); } catch (e) { /* ignore */ }
  }
  const map = lsRead();
  if (type in map) { delete map[type]; lsWrite(map); }
}

// ─────────────────────────────────────────────────────────────────────────────
//  공개 API — 저장소
// ─────────────────────────────────────────────────────────────────────────────

/** 앱 부팅 시 1회: IndexedDB(폴백 localStorage)에서 저장된 내 사진 기록을 읽어온다 */
export async function initCustomStore() {
  store.clear();
  db = hasIDB() ? await openDB() : null;
  if (db) {
    try {
      const rows = await idbGetAll();
      for (const r of rows || []) {
        const rec = normalizeRec(r);
        if (rec) store.set(rec.type, rec);
      }
      backend = 'indexeddb';
    } catch (e) { db = null; }
  }
  if (!db) {
    const map = lsRead();
    for (const t of CUSTOM_TYPES) {
      const rec = normalizeRec({ ...(map[t] || {}), type: t });
      if (rec) store.set(t, rec);
    }
    backend = 'localstorage';
  }
  return getCustomState();
}

export function getCustomBackend() { return db ? 'indexeddb' : backend; }

export function getCustom(type) {
  const r = store.get(type);
  return r ? { ...r } : null;
}

export function isCustomPhoto(type) {
  const r = store.get(type);
  return !!(r && r.dataUrl);
}

export function getCustomState() {
  const items = {};
  const customTypes = [];
  for (const t of CUSTOM_TYPES) {
    const r = store.get(t);
    items[t] = r ? { ...r, photo: !!r.dataUrl, name: r.name || null } : null;
    if (r) customTypes.push(t);
  }
  return { backend: getCustomBackend(), dbOpen: !!db, items, customTypes };
}

/** 사진(dataURL) 저장 — 이름은 기존 값 유지 · v4.2: 새 사진은 확대 1.0× · 위치 가운데로 초기화 */
export async function setCustomPhoto(type, dataUrl) {
  if (!CUSTOM_TYPES.includes(type)) throw new Error('unknown doll type: ' + type);
  if (typeof dataUrl !== 'string' || !/^data:image\//.test(dataUrl)) throw new Error('잘못된 이미지 데이터예요');
  const prev = store.get(type) || {};
  const rec = normalizeRec({ type, dataUrl, name: prev.name || null, zoom: 1, offY: 0, updatedAt: Date.now() });
  store.set(type, rec);
  const where = await persist(type, rec);
  return { ...rec, where };
}

/** v4.2: 확대·위·아래 위치 미세 조정 저장 (사진이 있을 때만) */
export async function setCustomAdjust(type, patch = {}) {
  if (!CUSTOM_TYPES.includes(type)) throw new Error('unknown doll type: ' + type);
  const prev = store.get(type);
  if (!prev || !prev.dataUrl) return null;
  const rec = normalizeRec({
    ...prev,
    zoom: patch.zoom == null ? prev.zoom : patch.zoom,
    offY: patch.offY == null ? prev.offY : patch.offY,
    updatedAt: Date.now(),
  });
  store.set(type, rec);
  await persist(type, rec);
  return { ...rec };
}

/** 이름 변경 — 사진 없이 이름만 바꿔도 저장(원래 이름으로 비우면 오리지널) */
export async function setCustomName(type, rawName) {
  if (!CUSTOM_TYPES.includes(type)) throw new Error('unknown doll type: ' + type);
  const prev = store.get(type) || {};
  const name = cleanName(rawName);
  const rec = normalizeRec({ type, dataUrl: prev.dataUrl || null, name, updatedAt: Date.now() });
  if (!rec) {
    store.delete(type);
    await removePersisted(type);
    return null;
  }
  store.set(type, rec);
  await persist(type, rec);
  return { ...rec };
}

/** 한 타입 오리지널 복원 */
export async function clearCustom(type) {
  store.delete(type);
  await removePersisted(type);
  return true;
}

/**
 * v4.1: 지금 저장소(IndexedDB · localStorage 폴백)에 실제로 남아 있는 내 사진 레코드 수.
 *  「🗑️ 내 사진 모두 삭제」 뒤 IndexedDB 가 정말 비었는지 되읽어 확인하는 용도.
 */
export async function countCustomStored() {
  let idb = 0, idbOk = false;
  if (db) {
    try { idb = Number(await idbReq('readonly', (s) => s.count())) || 0; idbOk = true; }
    catch (e) { idb = -1; }
  }
  let ls = 0;
  try { ls = Object.keys(lsRead()).length; } catch (e) { ls = 0; }
  return { idb, localstorage: ls, total: (idb > 0 ? idb : 0) + ls, dbOpen: !!db, idbOk };
}

/** 전체 오리지널 복원 = 내 사진 모두 삭제 (v4.1: IndexedDB 를 실제로 비우고 남은 개수를 되읽어 돌려준다) */
export async function clearAllCustom() {
  store.clear();
  if (db) { try { await idbClear(); } catch (e) { /* ignore */ } }
  try { localStorage.removeItem(LS_KEY); } catch (e) { /* ignore */ }
  return countCustomStored();
}

// ─────────────────────────────────────────────────────────────────────────────
//  공개 API — 이미지 처리
// ─────────────────────────────────────────────────────────────────────────────

const IMG_EXT_RE = /\.(jpe?g|png|webp|gif|bmp|heic|heif|avif)$/i;

export function isImageFile(file) {
  if (!file) return false;
  if (file.type && /^image\//i.test(file.type)) return true;
  if (!file.type && IMG_EXT_RE.test(file.name || '')) return true;
  return false;
}

/**
 * 선택한 사진 파일 → Canvas 중앙 3:4 크롭 → 384×512 → JPEG(0.85) dataURL
 *  · FileReader 대신 createObjectURL + <img> (아이폰 HEIC도 Safari가 디코딩)
 */
export function processImageFile(file) {
  return new Promise((resolve, reject) => {
    if (!isImageFile(file)) { reject(new Error('이미지 파일(사진)만 넣을 수 있어요')); return; }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      try {
        const sw = img.naturalWidth || img.width, sh = img.naturalHeight || img.height;
        if (!sw || !sh) throw new Error('사진 크기를 읽지 못했어요');
        const TW = PHOTO_W, TH = PHOTO_H;
        const c = document.createElement('canvas');
        c.width = TW; c.height = TH;
        const g = c.getContext('2d');
        g.fillStyle = '#151038';            // 투명 PNG는 짙은 배경으로 채움
        g.fillRect(0, 0, TW, TH);
        // 중앙 3:4 크롭
        const targetAR = TW / TH;
        let cw = sw, ch = sh;
        if (sw / sh > targetAR) cw = sh * targetAR; else ch = sw / targetAR;
        const sx = (sw - cw) / 2, sy = (sh - ch) / 2;
        g.imageSmoothingEnabled = true;
        g.imageSmoothingQuality = 'high';
        g.drawImage(img, sx, sy, cw, ch, 0, 0, TW, TH);
        URL.revokeObjectURL(url);
        // 아이폰 Safari WebP 인코딩 미지원 폴백 → JPEG
        const dataUrl = c.toDataURL('image/jpeg', PHOTO_QUALITY);
        if (!/^data:image\/jpeg/.test(dataUrl)) throw new Error('사진을 JPEG로 압축하지 못했어요');
        resolve({
          dataUrl, width: TW, height: TH,
          srcWidth: sw, srcHeight: sh,
          bytes: Math.round(dataUrl.length * 0.75),
          mime: 'image/jpeg',
        });
      } catch (e) { URL.revokeObjectURL(url); reject(e); }
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('사진을 읽지 못했어요 — 다른 사진으로 시도해 주세요')); };
    img.src = url;
  });
}

/** dataURL → HTMLImageElement */
export function loadImage(dataUrl) {
  return new Promise((resolve, reject) => {
    const im = new Image();
    im.decoding = 'async';
    im.onload = () => resolve(im);
    im.onerror = () => reject(new Error('저장된 사진을 불러오지 못했어요'));
    im.src = dataUrl;
  });
}
