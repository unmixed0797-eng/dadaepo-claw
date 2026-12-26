// T-010 「다대포 인형가게」 — 4종 오리지널 3D 봉제인형 절차적 생성
// 평면 이미지가 아니라 진짜 둥근 3D 메시(구·캡슐·원뿔·튜브)로 만들고,
// 재질별로 지오메트리를 병합(mergeGeometries)해 드로우콜을 최소화한다.
//  - pobi    갈매기 선장 포비 (일반)   : 회백 #F7F9FC + 빨간 선장모자/스카프 + 금빛 닻 와펜 + 노란 부리/발
//  - mungchi 어묵꼬치 뭉치   (일반)   : 크림/구릿빛 #EED4A6 #C98A4B 물결 원통 3단 + 꼬치 + 눈·미소
//  - dori    씨앗호떡 도리   (레어)   : 꿀갈색 #C67D3B 납작 둥근 몸통 + 해바라기·호박씨 3D 장식 + 단추 눈
//  - nok     심해등불 해파리 노크 (슈퍼레어) : 심해남색 #1B263B 갓 + 청록/보라 니트 촉수 + 은사 별 + 은은한 emissive

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const DOLL_INFO = {
  pobi: {
    id: 'pobi', name: '갈매기 선장 포비', short: '포비', rank: '일반', rankKey: 'normal',
    emoji: '🕊️', color: '#F7F9FC', accent: '#E63946', badge: '⚓',
    desc: '다대포 바닷바람을 맞은 갈매기 선장. 빨간 선장모자와 스카프, 금빛 닻 와펜이 트레이드마크.',
  },
  mungchi: {
    id: 'mungchi', name: '어묵꼬치 뭉치', short: '뭉치', rank: '일반', rankKey: 'normal',
    emoji: '🍢', color: '#EED4A6', accent: '#C98A4B', badge: '🍡',
    desc: '노릇노릇 어묵 세 조각이 꼬치에 차곡차곡. 겉은 폭신, 속은 쫄깃한 부산 바다 간식.',
  },
  dori: {
    id: 'dori', name: '씨앗호떡 도리', short: '도리', rank: '레어', rankKey: 'rare',
    emoji: '🥞', color: '#C67D3B', accent: '#F4D35E', badge: '🌻',
    desc: '꿀 갈색 호떡 속에 해바라기·호박씨가 콕콕. 납작하고 동글동글해서 굴러가기 쉬워요.',
  },
  nok: {
    id: 'nok', name: '심해등불 해파리 노크', short: '노크', rank: '슈퍼레어', rankKey: 'super',
    emoji: '🪼', color: '#1B263B', accent: '#23E5FF', badge: '✨',
    desc: '깊은 바다에서 등불을 밝히는 해파리. 은사 별자리 수놓인 갓과 청록·보라 니트 촉수가 은은히 빛나요.',
  },
};

export const DOLL_ORDER = ['pobi', 'mungchi', 'dori', 'nok'];

// ─────────────────────────────────────────────────────────────────────────────
//  v2: 실사 봉제인형 사진 (assets/*.webp) — 컬렉션·상세·포토카드·결과 모달용
// ─────────────────────────────────────────────────────────────────────────────
export const DOLL_PHOTO = {
  pobi: './assets/pobi.webp',
  mungchi: './assets/mungchi.webp',
  dori: './assets/dori.webp',
  nok: './assets/nok.webp',
};

// 앞면에 얹는 실사 얼굴 텍스처 (원본 사진에서 얼굴만 오려 부드러운 알파로 가장자리를 흐린 것)
const FACE_TEX_URL = {
  pobi: './assets/face_pobi.webp',
  mungchi: './assets/face_mungchi.webp',
  dori: './assets/face_dori.webp',
  nok: './assets/face_nok.webp',
};

// 얼굴 텍스처를 얹을 둥근 3D 표면 파라미터 (단위 m · rad)
//  sphere : 중심·반지름(타원체) + thetaCenter(위에서부터 각) / thetaHalf / phiHalf(정면 +Z 중심)
//  cylX   : X축 둥근 기둥(어묵 조각 앞면에 따라 굽은 원통 조각) — ry/rz 반지름, halfWidth, halfAngle
const FACE_DECAL = {
  pobi: { kind: 'sphere', center: [0, 0.145, 0.02], radius: [0.168, 0.174, 0.166], thetaCenter: 1.571, thetaHalf: 0.75, phiHalf: 0.79 },
  mungchi: { kind: 'cylX', center: [0, 0.155, 0], ry: 0.106, rz: 0.063, halfWidth: 0.15, halfAngle: 1.45 },
  dori: { kind: 'sphere', center: [0, -0.075, 0], radius: [0.305, 0.165, 0.293], thetaCenter: 1.289, thetaHalf: 1.03, phiHalf: 0.59 },
  nok: { kind: 'sphere', center: [0, 0.03, 0], radius: [0.279, 0.266, 0.279], thetaCenter: 1.56, thetaHalf: 0.52, phiHalf: 0.72, lift: { color: '#9fc8e8', intensity: 0.32 } },
};

const _faceTex = new Map();
const _customFaceTex = new Map();   // v4: 내 사진(캔버스) 데칼 텍스처 — 있으면 오리지널 얼굴보다 우선
let _photoReady = false;

/** 실사 얼굴 텍스처 4장을 미리 불러둔다 (실패한 종은 3D 얼굴 그대로 유지) */
export async function preloadDollPhotos() {
  const loader = new THREE.TextureLoader();
  await Promise.all(DOLL_ORDER.map(async (t) => {
    try {
      const tex = await loader.loadAsync(FACE_TEX_URL[t]);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
      tex.name = 'face:' + t;
      _faceTex.set(t, tex);
    } catch (e) {
      console.warn('[t010] 얼굴 사진 텍스처를 불러오지 못했습니다:', t, e && e.message);
    }
  }));
  _photoReady = true;
  return _faceTex.size;
}
export function areDollPhotosReady() { return _photoReady; }

// ─────────────────────────────────────────────────────────────────────────────
//  공유 텍스처 · 재질 (같은 인형끼리 재질을 공유해 셰이더/드로우콜 절약)
// ─────────────────────────────────────────────────────────────────────────────

let _velboaBump = null;
/** 절차적 벨보아(벨벳 단모) 노이즈 범프 텍스처 */
export function getVelboaBump() {
  if (_velboaBump) return _velboaBump;
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#808080';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 7000; i++) {
    const x = Math.random() * 256, y = Math.random() * 256;
    const v = (60 + Math.random() * 150) | 0;
    g.fillStyle = `rgba(${v},${v},${v},0.45)`;
    const l = 1.5 + Math.random() * 4.5;
    const a = Math.random() * Math.PI;
    g.save();
    g.translate(x, y); g.rotate(a);
    g.fillRect(0, 0, l, 1.3);
    g.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(3, 3);
  t.colorSpace = THREE.NoColorSpace;
  _velboaBump = t;
  return t;
}

// ─────────────────────────────────────────────────────────────────────────────
//  v2: 실사 얼굴 텍스처를 둥근 3D 표면에 감싸는 데칼 메시
// ─────────────────────────────────────────────────────────────────────────────
function makeSpherePatch(cfg) {
  const [rx, ry, rz] = cfg.radius;
  const phiStart = Math.PI / 2 - cfg.phiHalf;
  const geo = new THREE.SphereGeometry(1, 26, 20, phiStart, cfg.phiHalf * 2,
    cfg.thetaCenter - cfg.thetaHalf, cfg.thetaHalf * 2);
  geo.scale(rx, ry, rz);
  geo.translate(cfg.center[0], cfg.center[1], cfg.center[2]);
  return geo;
}
function makeCylXPatch(cfg) {
  // X축을 따라 굽은 원통 조각: 정면(+Z)을 향한 호(angle) 구간만 만든다
  const cols = 14, rows = 18;
  const pos = [], uv = [], idx = [];
  for (let j = 0; j <= rows; j++) {
    const v = j / rows;                          // 0 = 위
    const a = cfg.halfAngle - v * cfg.halfAngle * 2;
    for (let i = 0; i <= cols; i++) {
      const u = i / cols;
      const x = (u * 2 - 1) * cfg.halfWidth;
      pos.push(cfg.center[0] + x, cfg.center[1] + cfg.ry * Math.sin(a), cfg.center[2] + cfg.rz * Math.cos(a));
      uv.push(u, 1 - v);
    }
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const a0 = j * (cols + 1) + i, b0 = a0 + 1, c0 = a0 + cols + 1, d0 = c0 + 1;
    idx.push(a0, c0, b0, b0, c0, d0);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function buildFaceDecal(type, tex, custom = false) {
  const cfg = FACE_DECAL[type];
  if (!cfg) return null;
  const geo = cfg.kind === 'cylX' ? makeCylXPatch(cfg) : makeSpherePatch(cfg);
  const mat = new THREE.MeshStandardMaterial({
    map: tex, transparent: true, depthWrite: false, roughness: 0.9, metalness: 0,
    polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
    color: 0xffffff, emissive: 0x000000,
  });
  mat.name = (custom ? 'customFaceMat:' : 'origFaceMat:') + type;
  if (cfg.lift) {
    // 어두운 사진(노크)은 씬 조명에서 묻히지 않게 텍스처 자체를 약간 발광시켜 3D 몸통 명도에 맞춘다
    mat.color.set(0xffffff);
    mat.emissive.set(cfg.lift.color || '#ffffff');
    mat.emissiveMap = tex;
    mat.emissiveIntensity = cfg.lift.intensity;
  }
  if (custom) {
    // 내 사진은 어떤 인형이든 어두운 캐비닛 조명에서 묻히지 않게 살짝 자체 발광
    mat.emissive.set(0xffffff);
    mat.emissiveMap = tex;
    mat.emissiveIntensity = 0.28;
  }
  const m = new THREE.Mesh(geo, mat);
  m.name = 'faceDecal:' + type;
  m.renderOrder = 2;
  m.userData.noShadow = true;
  return m;
}

// ─────────────────────────────────────────────────────────────────────────────
//  v4: 내 사진 인형 — 앞면 얼굴 데칼 실시간 교체 API
// ─────────────────────────────────────────────────────────────────────────────

/** 내 사진(384×512, 3:4 이미지) → 둥근/타원 알파 페더 마스크가 들어간 데칼용 CanvasTexture */
export function makeCustomFaceTexture(img, type) {
  const W = 384, H = 512;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  const cx = W / 2, cy = H / 2, rx = W * 0.46, ry = H * 0.47;
  g.clearRect(0, 0, W, H);
  // 1) 둥근(타원) 마스크로 클립해 사진을 붙이고
  g.save();
  g.beginPath(); g.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); g.closePath(); g.clip();
  g.drawImage(img, 0, 0, W, H);
  g.restore();
  // 2) 가장자리를 부드럽게 페더 — 봉제 얼굴 패치처럼 보이게
  g.globalCompositeOperation = 'destination-in';
  g.save(); g.translate(cx, cy); g.scale(1, ry / rx);
  const grd = g.createRadialGradient(0, 0, rx * 0.70, 0, 0, rx);
  grd.addColorStop(0, 'rgba(0,0,0,1)');
  grd.addColorStop(0.86, 'rgba(0,0,0,0.96)');
  grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd;
  g.beginPath(); g.arc(0, 0, rx, 0, Math.PI * 2); g.fill();
  g.restore();
  g.globalCompositeOperation = 'source-over';
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.name = 'customFace:' + type;
  t.needsUpdate = true;
  return t;
}

/** 타입별 내 사진 데칼 텍스처 등록/해제 (null → 오리지널 얼굴로 복원) */
export function setCustomFaceTexture(type, tex) {
  const prev = _customFaceTex.get(type);
  if (prev && prev !== tex) { try { prev.dispose(); } catch (e) { /* ignore */ } }
  if (tex) _customFaceTex.set(type, tex); else _customFaceTex.delete(type);
}

export function hasCustomFace(type) { return _customFaceTex.has(type); }
export function getActiveFaceTexture(type) { return _customFaceTex.get(type) || _faceTex.get(type) || null; }

function bindDecalTexture(decal, type, tex, custom) {
  const cfg = FACE_DECAL[type];
  const m = decal.material;
  m.name = (custom ? 'customFaceMat:' : 'origFaceMat:') + type;
  m.map = tex;
  if (cfg && cfg.lift) {
    m.emissiveMap = tex;
    m.emissive.set(custom ? '#ffffff' : cfg.lift.color);
    m.emissiveIntensity = custom ? 0.28 : cfg.lift.intensity;
  } else if (custom) {
    m.emissiveMap = tex;
    m.emissive.set('#ffffff');
    m.emissiveIntensity = 0.28;
  } else {
    m.emissiveMap = null;
    m.emissive.set('#000000');
    m.emissiveIntensity = 0;
  }
  m.needsUpdate = true;
}

/** 이미 만들어진 3D 인형 그룹의 앞면 데칼을 현재 활성 얼굴(내 사진 또는 오리지널)로 즉시 교체 */
export function applyFaceToDollGroup(group, type) {
  if (!group) return false;
  const custom = _customFaceTex.has(type);
  const tex = getActiveFaceTexture(type);
  const face3d = group.getObjectByName('face3d');
  let decal = group.getObjectByName('faceDecal:' + type);
  if (!tex) {
    if (decal) {
      group.remove(decal);
      try { decal.geometry.dispose(); decal.material.dispose(); } catch (e) { /* ignore */ }
    }
    if (face3d) face3d.visible = true;
    group.userData.hasPhotoFace = false;
    group.userData.customFace = false;
    return false;
  }
  if (!decal) {
    decal = buildFaceDecal(type, tex, custom);
    if (!decal) return false;
    group.add(decal);
  } else {
    bindDecalTexture(decal, type, tex, custom);
  }
  if (face3d) face3d.visible = false;
  group.userData.hasPhotoFace = true;
  group.userData.customFace = custom;
  return true;
}

let _glowTex = null;
export function getGlowTexture() {
  if (_glowTex) return _glowTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.22, 'rgba(255,255,255,0.7)');
  grd.addColorStop(0.55, 'rgba(255,255,255,0.2)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  _glowTex = t;
  return t;
}

const _mats = new Map();
function cachedMat(key, make) {
  if (!_mats.has(key)) _mats.set(key, make());
  return _mats.get(key);
}
function plush(key, color, { sheen = 0.45, sheenColor = '#ffffff', roughness = 0.86, bump = 0.008, ...rest } = {}) {
  return cachedMat('plush:' + key, () => new THREE.MeshPhysicalMaterial({
    color, roughness, metalness: 0,
    sheen, sheenRoughness: 0.72, sheenColor: new THREE.Color(sheenColor),
    bumpMap: getVelboaBump(), bumpScale: bump,
    ...rest,
  }));
}
function felt(key, color, opts = {}) {
  return cachedMat('felt:' + key, () => new THREE.MeshPhysicalMaterial({
    color, roughness: 0.96, metalness: 0, sheen: 0.25, sheenRoughness: 0.9,
    ...opts,
  }));
}
function shiny(key, color, roughness = 0.5, opts = {}) {
  return cachedMat('shiny:' + key, () => new THREE.MeshStandardMaterial({
    color, roughness, metalness: 0.0, ...opts,
  }));
}
function metal(key, color, opts = {}) {
  return cachedMat('metal:' + key, () => new THREE.MeshStandardMaterial({
    color, roughness: 0.28, metalness: 0.88, ...opts,
  }));
}
const eyeMat = () => cachedMat('eye', () => new THREE.MeshPhysicalMaterial({
  color: '#0d0d14', roughness: 0.1, metalness: 0.0, clearcoat: 1.0, clearcoatRoughness: 0.08,
}));
const glintMat = () => cachedMat('glint', () => new THREE.MeshBasicMaterial({ color: '#ffffff' }));
const cheekMat = (color = '#FF9DB5') => cachedMat('cheek:' + color, () => new THREE.MeshStandardMaterial({
  color, roughness: 0.92, metalness: 0,
}));

// ─────────────────────────────────────────────────────────────────────────────
//  지오메트리 병합 빌더
// ─────────────────────────────────────────────────────────────────────────────

class DollBuilder {
  constructor() {
    this.buckets = new Map();
    this._v = new THREE.Vector3();
    this._q = new THREE.Quaternion();
    this._e = new THREE.Euler();
    this._s = new THREE.Vector3();
    this._m = new THREE.Matrix4();
  }
  /** p: [x,y,z] · r: [rx,ry,rz] 오일러 · s: [sx,sy,sz] · q: THREE.Quaternion (r 대신) */
  add(geo, mat, p = [0, 0, 0], r = null, s = null, q = null) {
    const g = geo.clone();
    this._v.set(p[0], p[1], p[2]);
    if (q) this._q.copy(q);
    else if (r) this._q.setFromEuler(this._e.set(r[0], r[1], r[2], 'XYZ'));
    else this._q.identity();
    if (s) this._s.set(s[0], s[1], s[2]); else this._s.set(1, 1, 1);
    this._m.compose(this._v, this._q, this._s);
    g.applyMatrix4(this._m);
    let arr = this.buckets.get(mat);
    if (!arr) { arr = []; this.buckets.set(mat, arr); }
    arr.push(g);
    geo.dispose();
    return this;
  }
  build() {
    const group = new THREE.Group();
    for (const [mat, geos] of this.buckets) {
      let merged;
      if (geos.length === 1) merged = geos[0];
      else {
        merged = mergeGeometries(geos, false);
        if (!merged) { // 속성이 다른 지오메트리가 섞인 경우 안전하게 개별 메시로
          for (const g of geos) {
            const m = new THREE.Mesh(g, mat);
            m.castShadow = true; m.receiveShadow = true;
            group.add(m);
          }
          continue;
        }
        geos.forEach((g) => g.dispose());
      }
      const mesh = new THREE.Mesh(merged, mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
    }
    return group;
  }
}

/** 타원체 표면 위의 점 + 바깥 법선 */
function onEllipsoid(c, r, theta, phi) {
  const dx = Math.sin(theta) * Math.cos(phi);
  const dy = Math.cos(theta);
  const dz = Math.sin(theta) * Math.sin(phi);
  const t = 1 / Math.sqrt((dx / r[0]) ** 2 + (dy / r[1]) ** 2 + (dz / r[2]) ** 2);
  const p = new THREE.Vector3(c[0] + dx * t, c[1] + dy * t, c[2] + dz * t);
  const n = new THREE.Vector3(dx / (r[0] * r[0]), dy / (r[1] * r[1]), dz / (r[2] * r[2])).normalize();
  return { p, n };
}

function glowSprite(color, size, opacity = 0.5) {
  const sm = new THREE.SpriteMaterial({
    map: getGlowTexture(), color, transparent: true, opacity,
    blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const sp = new THREE.Sprite(sm);
  sp.scale.set(size, size, 1);
  return sp;
}

// ─────────────────────────────────────────────────────────────────────────────
//  1) 갈매기 선장 포비
// ─────────────────────────────────────────────────────────────────────────────

function buildPobi() {
  const b = new DollBuilder();
  const fb = new DollBuilder();   // v2: 3D 얼굴 부품(실사 얼굴 데칼이 있으면 숨김)
  const white = plush('pobiWhite', '#F7F9FC', { sheen: 0.45, sheenColor: '#dff1ff' });
  const wing = plush('pobiWing', '#E3EAF4', { sheen: 0.4 });
  const red = felt('pobiRed', '#E63946');
  const band = felt('pobiBand', '#F7F9FC');
  const gold = metal('gold', '#FFD166', { emissive: '#6b4a0a', emissiveIntensity: 0.35 });
  const beak = shiny('beak', '#FFB703', 0.45);
  const foot = shiny('foot', '#FF9F1C', 0.6);
  const eye = eyeMat(), glint = glintMat(), cheek = cheekMat('#FF9DB5');

  // 몸통 · 머리
  b.add(new THREE.SphereGeometry(0.23, 22, 16), white, [0, -0.03, 0], null, [1.0, 1.04, 0.95]);
  b.add(new THREE.SphereGeometry(0.165, 22, 16), white, [0, 0.145, 0.02]);
  // 꼬리깃
  b.add(new THREE.ConeGeometry(0.085, 0.17, 10), wing, [0, -0.06, -0.225], [-1.05, 0, 0], [1, 1, 0.6]);
  // 날개
  b.add(new THREE.SphereGeometry(0.115, 16, 12), wing, [0.232, -0.03, -0.01], [0, 0, -0.3], [0.5, 1.0, 0.85]);
  b.add(new THREE.SphereGeometry(0.115, 16, 12), wing, [-0.232, -0.03, -0.01], [0, 0, 0.3], [0.5, 1.0, 0.85]);
  // 노란 물갈퀴 발
  b.add(new THREE.SphereGeometry(0.06, 12, 10), foot, [0.092, -0.257, 0.075], null, [1.0, 0.42, 1.55]);
  b.add(new THREE.SphereGeometry(0.06, 12, 10), foot, [-0.092, -0.257, 0.075], null, [1.0, 0.42, 1.55]);
  // 부리 (윗부리 + 아랫부리)
  fb.add(new THREE.ConeGeometry(0.054, 0.135, 16), beak, [0, 0.142, 0.24], [Math.PI / 2, 0, 0]);
  fb.add(new THREE.ConeGeometry(0.036, 0.075, 14), foot, [0, 0.104, 0.222], [Math.PI / 2, 0, 0], [1, 1, 0.8]);
  // 눈 · 반짝이 · 볼
  for (const sx of [1, -1]) {
    fb.add(new THREE.SphereGeometry(0.034, 14, 12), eye, [0.068 * sx, 0.19, 0.167], null, [1, 1.12, 0.62]);
    fb.add(new THREE.SphereGeometry(0.012, 8, 8), glint, [0.068 * sx + 0.011, 0.205, 0.187]);
    fb.add(new THREE.SphereGeometry(0.03, 12, 8), cheek, [0.118 * sx, 0.125, 0.142], [0, 0.55 * sx, 0], [1, 0.65, 0.4]);
  }
  // 빨간 선장모자
  b.add(new THREE.CylinderGeometry(0.195, 0.2, 0.03, 28), red, [0, 0.298, 0.012], [-0.08, 0, 0]);
  b.add(new THREE.CylinderGeometry(0.142, 0.118, 0.125, 28), red, [0, 0.365, 0.012]);
  b.add(new THREE.SphereGeometry(0.146, 24, 12), red, [0, 0.42, 0.012], null, [1, 0.32, 1]);
  b.add(new THREE.TorusGeometry(0.128, 0.02, 8, 28), band, [0, 0.312, 0.012], [Math.PI / 2, 0, 0]);
  // 금빛 닻 와펜 (모자 앞면)
  const ay = 0.368, az = 0.152;
  b.add(new THREE.TorusGeometry(0.023, 0.0075, 8, 16), gold, [0, ay + 0.036, az]);
  b.add(new THREE.BoxGeometry(0.013, 0.078, 0.012), gold, [0, ay - 0.012, az]);
  b.add(new THREE.BoxGeometry(0.052, 0.012, 0.012), gold, [0, ay + 0.012, az]);
  b.add(new THREE.BoxGeometry(0.038, 0.012, 0.012), gold, [0.022, ay - 0.044, az], [0, 0, 0.85]);
  b.add(new THREE.BoxGeometry(0.038, 0.012, 0.012), gold, [-0.022, ay - 0.044, az], [0, 0, -0.85]);
  // 빨간 스카프 + 목도리 꼬리
  b.add(new THREE.TorusGeometry(0.196, 0.044, 12, 34), red, [0, 0.05, 0.006], [Math.PI / 2, 0, 0]);
  b.add(new THREE.SphereGeometry(0.06, 12, 10), red, [0.128, -0.035, 0.185], [0.25, 0, -0.35], [0.75, 1.7, 0.5]);

  return finishWithFace(b, fb);
}

// ─────────────────────────────────────────────────────────────────────────────
//  2) 어묵꼬치 뭉치
// ─────────────────────────────────────────────────────────────────────────────

function buildMungchi() {
  const b = new DollBuilder();
  const fb = new DollBuilder();
  const cream = plush('mungCream', '#E6BF82', { sheen: 0.35, sheenColor: '#ffe7bd' });
  const light = plush('mungLight', '#F2D5A2', { sheen: 0.35, sheenColor: '#ffe7bd' });
  const brown = shiny('mungBrown', '#9A5A22', 0.72);
  const wood = shiny('wood', '#B5793F', 0.68);
  const dark = shiny('smile', '#5A2E14', 0.8);
  const eye = eyeMat(), glint = glintMat(), cheek = cheekMat('#FF6B8B');

  // 꼬치봉
  b.add(new THREE.CylinderGeometry(0.021, 0.017, 0.68, 10), wood, [0, -0.005, 0]);
  // 어묵 3단 (가로로 눕힌 캡슐 → 납작한 어묵 조각)
  const slab = () => new THREE.CapsuleGeometry(0.103, 0.24, 6, 18);
  const slabs = [
    { y: -0.155, mat: cream, ry: 0.10 },
    { y: 0.0, mat: light, ry: -0.09 },
    { y: 0.155, mat: cream, ry: 0.06 },
  ];
  for (const sl of slabs) {
    b.add(slab(), sl.mat, [0, sl.y, 0], [0, sl.ry, Math.PI / 2], [1, 1, 0.56]);
    // 노릇노릇 그릴 자국
    b.add(new THREE.BoxGeometry(0.17, 0.017, 0.016), brown, [-0.05, sl.y + 0.016, 0.046], [0, sl.ry, 0.55]);
    b.add(new THREE.BoxGeometry(0.17, 0.017, 0.016), brown, [0.05, sl.y - 0.016, 0.046], [0, sl.ry, 0.55]);
  }
  // 얼굴 (맨 위 어묵 앞면)
  const fy = 0.152, fz = 0.048;
  for (const sx of [1, -1]) {
    fb.add(new THREE.SphereGeometry(0.032, 14, 12), eye, [0.06 * sx, fy + 0.012, fz], null, [1, 1.15, 0.65]);
    fb.add(new THREE.SphereGeometry(0.011, 8, 8), glint, [0.06 * sx + 0.01, fy + 0.027, fz + 0.02]);
    fb.add(new THREE.SphereGeometry(0.027, 12, 8), cheek, [0.108 * sx, fy - 0.028, fz - 0.012], [0, 0.5 * sx, 0], [1, 0.68, 0.45]);
  }
  // 웃는 입 (토러스 아래쪽 호)
  fb.add(new THREE.TorusGeometry(0.036, 0.0095, 6, 16, Math.PI), dark, [0, fy - 0.022, fz + 0.008], [0, 0, Math.PI]);

  return finishWithFace(b, fb);
}

// ─────────────────────────────────────────────────────────────────────────────
//  3) 씨앗호떡 도리
// ─────────────────────────────────────────────────────────────────────────────

function buildDori() {
  const b = new DollBuilder();
  const fb = new DollBuilder();
  const dough = plush('doriDough', '#C67D3B', { sheen: 0.5, sheenColor: '#ffd9a0' });
  const syrup = cachedMat('syrup', () => new THREE.MeshPhysicalMaterial({
    color: '#8E4A17', roughness: 0.28, metalness: 0, clearcoat: 0.7, clearcoatRoughness: 0.15,
  }));
  const seedB = shiny('seedB', '#3A2010', 0.5);
  const seedY = shiny('seedY', '#F4D35E', 0.45);
  const button = shiny('doriButton', '#2A1810', 0.3);
  const thread = shiny('doriThread', '#FFF1D6', 0.7);
  const dark = shiny('smile', '#5A2E14', 0.8);
  const cheek = cheekMat('#FF9C7A');

  // 납작하고 둥근 호떡 몸통
  const C = [0, -0.075, 0], R = [0.30, 0.162, 0.288];
  b.add(new THREE.SphereGeometry(0.30, 28, 20), dough, C, null, [1.0, 0.54, 0.96]);
  // 도톰한 가장자리
  b.add(new THREE.TorusGeometry(0.283, 0.038, 10, 40), dough, [0, -0.085, 0], [Math.PI / 2, 0, 0], [1, 0.96, 1]);
  // 꿀 시럽 글레이즈
  b.add(new THREE.SphereGeometry(0.185, 22, 12), syrup, [0.015, 0.066, -0.01], null, [1, 0.17, 0.95]);

  // 해바라기·호박씨 3D 장식 — 타원체 표면을 따라 배치
  const seedGeo = () => new THREE.SphereGeometry(0.03, 10, 8);
  const seedSpots = [
    [0.62, 0.55, seedB], [0.62, 2.2, seedY], [0.70, 1.15, seedB], [0.70, 2.75, seedB], [0.70, -0.4, seedY],
    [1.02, 0.95, seedY], [1.02, 1.85, seedB], [1.02, 2.65, seedY], [1.02, -0.75, seedB], [1.02, 0.05, seedB],
    [1.20, 1.4, seedY], [1.20, 2.35, seedY], [1.20, -1.2, seedY], [1.20, 3.0, seedB],
  ];
  for (const [theta, phi, mat] of seedSpots) {
    const { p, n } = onEllipsoid(C, R, theta, phi);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
    b.add(seedGeo(), mat, [p.x, p.y + 0.006 * n.y, p.z], null, [0.62, 0.42, 1.05], q);
  }

  // 단추 눈 (위쪽 앞면)
  for (const sx of [1, -1]) {
    const { p, n } = onEllipsoid(C, R, 1.08, sx > 0 ? 0.52 : Math.PI - 0.52);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
    fb.add(new THREE.CylinderGeometry(0.042, 0.042, 0.016, 18), button, [p.x, p.y + 0.004, p.z], null, null, q);
    fb.add(new THREE.TorusGeometry(0.042, 0.008, 6, 18), button, [p.x + n.x * 0.006, p.y + 0.006 + n.y * 0.006, p.z + n.z * 0.006], null, null, q);
    // 단추 실 4구멍
    for (const [ox, oy] of [[0.012, 0.012], [-0.012, 0.012], [0.012, -0.012], [-0.012, -0.012]]) {
      const qOff = new THREE.Vector3(ox, oy, 0.012).applyQuaternion(q);
      fb.add(new THREE.SphereGeometry(0.0055, 6, 6), thread, [p.x + n.x * 0.012 + qOff.x, p.y + 0.006 + n.y * 0.012 + qOff.y, p.z + n.z * 0.012 + qOff.z]);
    }
    // 볼
    const ck = onEllipsoid(C, R, 1.26, sx > 0 ? 0.95 : Math.PI - 0.95);
    fb.add(new THREE.SphereGeometry(0.03, 12, 8), cheek, [ck.p.x + ck.n.x * 0.004, ck.p.y + 0.004, ck.p.z + ck.n.z * 0.004], null, [1, 0.6, 0.5]);
  }
  // 웃는 입
  {
    const { p, n } = onEllipsoid(C, R, 1.36, Math.PI / 2);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
    fb.add(new THREE.TorusGeometry(0.034, 0.009, 6, 16, Math.PI), dark, [p.x + n.x * 0.004, p.y + 0.004, p.z + n.z * 0.004], null, null, q);
  }

  return finishWithFace(b, fb);
}

// ─────────────────────────────────────────────────────────────────────────────
//  4) 심해등불 해파리 노크
// ─────────────────────────────────────────────────────────────────────────────

function buildNok() {
  const b = new DollBuilder();
  const fb = new DollBuilder();
  const bell = plush('nokBell', '#1B263B', {
    sheen: 0.22, sheenColor: '#5f86ae', roughness: 0.8,
    emissive: new THREE.Color('#0c1c36'), emissiveIntensity: 0.35,
  });
  const rim = cachedMat('nokRim', () => new THREE.MeshStandardMaterial({
    color: '#23E5FF', emissive: new THREE.Color('#23E5FF'), emissiveIntensity: 1.7, roughness: 0.35, metalness: 0.2,
  }));
  const teal = cachedMat('nokTeal', () => new THREE.MeshStandardMaterial({
    color: '#23E5FF', emissive: new THREE.Color('#0d8aa8'), emissiveIntensity: 0.55, roughness: 0.85,
  }));
  const purple = cachedMat('nokPurple', () => new THREE.MeshStandardMaterial({
    color: '#5B3DF5', emissive: new THREE.Color('#2a1a8a'), emissiveIntensity: 0.55, roughness: 0.85,
  }));
  const core = cachedMat('nokCore', () => new THREE.MeshStandardMaterial({
    color: '#FFF6B0', emissive: new THREE.Color('#FFE066'), emissiveIntensity: 2.4, roughness: 0.3,
  }));
  const silver = cachedMat('nokSilver', () => new THREE.MeshStandardMaterial({
    color: '#E8ECF5', metalness: 0.9, roughness: 0.25, emissive: new THREE.Color('#9fb8ff'), emissiveIntensity: 0.3,
  }));
  const eyeW = cachedMat('nokEyeW', () => new THREE.MeshStandardMaterial({
    color: '#E8FBFF', emissive: new THREE.Color('#bff4ff'), emissiveIntensity: 0.85, roughness: 0.35,
  }));
  const pupil = eyeMat();

  // 갓 (심해남색 돔)
  b.add(new THREE.SphereGeometry(0.275, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.6), bell, [0, 0.03, 0], null, [1, 0.95, 1]);
  // 갓 테두리 (청록 발광 링)
  b.add(new THREE.TorusGeometry(0.262, 0.03, 10, 40), rim, [0, -0.052, 0], [Math.PI / 2, 0, 0]);
  // 내부 등불 코어
  b.add(new THREE.SphereGeometry(0.105, 18, 14), core, [0, -0.03, 0]);
  // 니트 촉수 6가닥
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.26;
    const ca = Math.cos(a), sa = Math.sin(a);
    const pts = [
      new THREE.Vector3(ca * 0.238, -0.035, sa * 0.238),
      new THREE.Vector3(ca * 0.275, -0.105, sa * 0.275),
      new THREE.Vector3(Math.cos(a + 0.18) * 0.225, -0.17, Math.sin(a + 0.18) * 0.225),
      new THREE.Vector3(Math.cos(a + 0.32) * 0.255, -0.225, Math.sin(a + 0.32) * 0.255),
    ];
    const curve = new THREE.CatmullRomCurve3(pts);
    b.add(new THREE.TubeGeometry(curve, 16, 0.021, 6, false), i % 2 === 0 ? teal : purple);
    // 촉수 끝 발광 구슬
    const tip = pts[3];
    b.add(new THREE.SphereGeometry(0.028, 10, 8), i % 2 === 0 ? teal : purple, [tip.x, tip.y, tip.z]);
  }
  // 주름 팔 2개 (살짝 굵게, 앞쪽)
  for (const sx of [1, -1]) {
    const a = sx > 0 ? 1.15 : Math.PI - 1.15;
    const ca = Math.cos(a), sa = Math.sin(a);
    const pts = [
      new THREE.Vector3(ca * 0.20, -0.04, sa * 0.20),
      new THREE.Vector3(ca * 0.235, -0.10, sa * 0.235),
      new THREE.Vector3(ca * 0.20, -0.16, sa * 0.20),
    ];
    b.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 12, 0.03, 6, false), purple);
  }

  // 은사 별 5개 (갓 표면에 수놓은 듯이)
  const bellC = [0, 0.03, 0], bellR = [0.275, 0.261, 0.275];
  const starSpots = [[0.28, 1.1], [0.52, 2.45], [0.42, 3.9], [0.62, 0.35], [0.78, 1.85], [0.70, 5.25]];
  for (const [theta, phi] of starSpots) {
    const { p, n } = onEllipsoid(bellC, bellR, theta, phi);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
    b.add(new THREE.OctahedronGeometry(0.026, 0), silver, [p.x + n.x * 0.006, p.y + n.y * 0.006, p.z + n.z * 0.006], null, [1, 1, 0.4], q);
  }

  // 큼직한 눈 (발광 흰자 + 검은 동공) — 갓 앞면 아래쪽
  for (const sx of [1, -1]) {
    const { p, n } = onEllipsoid(bellC, bellR, 1.5, sx > 0 ? 1.12 : Math.PI - 1.12);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
    fb.add(new THREE.SphereGeometry(0.05, 16, 12), eyeW, [p.x + n.x * 0.006, p.y + n.y * 0.006, p.z + n.z * 0.006], null, [1, 1.15, 0.5], q);
    fb.add(new THREE.SphereGeometry(0.028, 12, 10), pupil, [p.x + n.x * 0.028, p.y + n.y * 0.028 + 0.002, p.z + n.z * 0.028], null, null, q);
  }
  // 작은 미소
  {
    const { p, n } = onEllipsoid(bellC, bellR, 1.72, Math.PI / 2);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
    fb.add(new THREE.TorusGeometry(0.032, 0.009, 6, 16, Math.PI), purple, [p.x + n.x * 0.006, p.y + n.y * 0.006, p.z + n.z * 0.006], null, null, q);
  }

  const group = finishWithFace(b, fb);
  // 등불 글로우 스프라이트 (additive)
  const glow = glowSprite('#7df3ff', 0.95, 0.5);
  glow.position.set(0, -0.05, 0);
  glow.userData.noShadow = true;
  group.add(glow);
  const glowCore = glowSprite('#ffe98a', 0.55, 0.65);
  glowCore.position.set(0, -0.02, 0.05);
  group.add(glowCore);
  return group;
}

// ─────────────────────────────────────────────────────────────────────────────
//  공개 API
// ─────────────────────────────────────────────────────────────────────────────

const BUILDERS = { pobi: buildPobi, mungchi: buildMungchi, dori: buildDori, nok: buildNok };

/** 몸통 그룹 + 3D 얼굴 그룹(face3d)을 합쳐 반환 */
function finishWithFace(b, fb) {
  const group = b.build();
  const face = fb.build();
  face.name = 'face3d';
  group.add(face);
  return group;
}

/** 인형 1종의 3D 메시 그룹을 만든다. 원점 = 물리 구 중심. (v2: 실사 얼굴 데칼 부착) */
export function createDollMesh(type) {
  const make = BUILDERS[type];
  if (!make) throw new Error('unknown doll type: ' + type);
  const group = make();
  group.name = 'doll:' + type;
  group.userData.dollType = type;
  const custom = _customFaceTex.has(type);
  const tex = getActiveFaceTexture(type);
  if (tex) {
    const decal = buildFaceDecal(type, tex, custom);
    if (decal) {
      group.add(decal);
      const face3d = group.getObjectByName('face3d');
      if (face3d) face3d.visible = false;   // 실사 얼굴(또는 v4 내 사진)이 있으면 3D 눈·부리 대신 사진 얼굴을 보여준다
      group.userData.hasPhotoFace = true;
      group.userData.customFace = custom;
    }
  }
  return group;
}

/** 등급별 반짝이 파티클 (도리·노크 전용) — Points 로 가볍게 */
export function createRaritySparkles(type) {
  if (type !== 'dori' && type !== 'nok') return null;
  const isNok = type === 'nok';
  const N = 18;
  const pos = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2;
    const r = 0.22 + (i % 3) * 0.05;
    pos[i * 3] = Math.cos(a) * r;
    pos[i * 3 + 1] = -0.05 + ((i * 0.37) % 1) * 0.34;
    pos[i * 3 + 2] = Math.sin(a) * r;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({
    size: isNok ? 0.06 : 0.05,
    map: getGlowTexture(),
    color: isNok ? '#7df3ff' : '#FFD75E',
    transparent: true, opacity: 0.55, depthWrite: false,
    blending: THREE.AdditiveBlending, sizeAttenuation: true,
  });
  const pts = new THREE.Points(geo, mat);
  pts.userData.sparkle = true;
  return pts;
}
