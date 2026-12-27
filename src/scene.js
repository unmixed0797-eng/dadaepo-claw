// T-010 「다대포 인형가게」 — 네온 아케이드 캐비닛 · 조명 · 집게 비주얼 · 카메라 3종
// 제미나이 설계(네온 #FF2E93 링 / 좌·우 #00F0FF·#FFB800 LED 바 / SpotLight 그림자 /
// 투명 유리 / 1인칭·탑다운·집게 추적 3종 카메라 + OrbitControls lerp 전환) 반영.

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CONFIG } from './config.js';
import { getGlowTexture } from './dolls.js';

const CH = CONFIG.chute;
const UP = new THREE.Vector3(0, 1, 0);

// ─────────────────────────────────────────────────────────────────────────────
//  절차적 캔버스 텍스처
// ─────────────────────────────────────────────────────────────────────────────

function makeBackdropTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d');
  const grd = g.createLinearGradient(0, 0, 0, 512);
  grd.addColorStop(0, '#33277a');
  grd.addColorStop(0.45, '#1c1654');
  grd.addColorStop(1, '#0c0a24');
  g.fillStyle = grd;
  g.fillRect(0, 0, 512, 512);
  // 별 / 심해 플랑크톤 점
  for (let i = 0; i < 260; i++) {
    const x = Math.random() * 512, y = Math.random() * 512;
    const r = Math.random() * 1.7 + 0.3;
    const a = Math.random() * 0.75 + 0.15;
    g.fillStyle = Math.random() > 0.7 ? `rgba(124,246,255,${a})` : `rgba(255,255,255,${a})`;
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  }
  // 아래쪽 보랏빛 안개
  const fog = g.createRadialGradient(256, 470, 20, 256, 470, 330);
  fog.addColorStop(0, 'rgba(255,46,147,0.22)');
  fog.addColorStop(1, 'rgba(255,46,147,0)');
  g.fillStyle = fog; g.fillRect(0, 0, 512, 512);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeFloorTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#241d63';
  g.fillRect(0, 0, 256, 256);
  // 은은한 체크 + 네온 그리드
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
    if ((i + j) % 2 === 0) {
      g.fillStyle = 'rgba(255,255,255,0.045)';
      g.fillRect(i * 64, j * 64, 64, 64);
    }
  }
  g.strokeStyle = 'rgba(0,240,255,0.22)';
  g.lineWidth = 2;
  for (let i = 0; i <= 4; i++) {
    g.beginPath(); g.moveTo(i * 64, 0); g.lineTo(i * 64, 256); g.stroke();
    g.beginPath(); g.moveTo(0, i * 64); g.lineTo(256, i * 64); g.stroke();
  }
  g.fillStyle = 'rgba(255,255,255,0.25)';
  for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) {
    g.beginPath(); g.arc(i * 64, j * 64, 2.4, 0, Math.PI * 2); g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(2.2, 2.0);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function makeSignTexture(text) {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 192;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 1024, 192);
  const font = '900 112px "Noto Sans KR", "Noto Sans CJK KR", "Malgun Gothic", sans-serif';
  g.font = font;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  // 핑크 네온 글로우
  g.shadowColor = '#FF2E93';
  g.shadowBlur = 42;
  g.fillStyle = '#FF2E93';
  g.fillText(text, 512, 102);
  g.shadowBlur = 24;
  g.fillText(text, 512, 102);
  g.shadowBlur = 10;
  g.fillStyle = '#FFB3D9';
  g.fillText(text, 512, 102);
  // 흰 코어
  g.shadowBlur = 0;
  g.fillStyle = '#FFF4FA';
  g.font = font.replace('900 112px', '900 106px');
  g.fillText(text, 512, 102);
  // 아래 시안 밑줄
  g.strokeStyle = 'rgba(0,240,255,0.9)';
  g.lineWidth = 5;
  g.shadowColor = '#00F0FF'; g.shadowBlur = 16;
  g.beginPath(); g.moveTo(210, 172); g.lineTo(814, 172); g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function makeGlareTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 64;
  const g = c.getContext('2d');
  const grd = g.createLinearGradient(0, 0, 256, 0);
  grd.addColorStop(0, 'rgba(255,255,255,0)');
  grd.addColorStop(0.42, 'rgba(190,235,255,0.55)');
  grd.addColorStop(0.5, 'rgba(255,255,255,0.95)');
  grd.addColorStop(0.58, 'rgba(190,235,255,0.55)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 256, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// v4.3: 배출구 통로 안쪽 벽 — 위(맑은 유리) → 아래(깊고 어두운 구멍) 그라데이션 RGBA 텍스처
function makeChuteGlassTexture() {
  const c = document.createElement('canvas');
  c.width = 32; c.height = 256;
  const g = c.getContext('2d');
  const grd = g.createLinearGradient(0, 0, 0, 256);
  grd.addColorStop(0.00, 'rgba(215, 248, 255, 0.42)');
  grd.addColorStop(0.10, 'rgba(130, 226, 255, 0.36)');
  grd.addColorStop(0.32, 'rgba(40, 108, 160, 0.62)');
  grd.addColorStop(0.62, 'rgba(10, 20, 48, 0.86)');
  grd.addColorStop(0.88, 'rgba(3, 4, 14, 0.96)');
  grd.addColorStop(1.00, 'rgba(1, 1, 6, 0.99)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 32, 256);
  // 유리 세로 하이라이트 2줄
  g.fillStyle = 'rgba(220, 250, 255, 0.16)';
  g.fillRect(4, 0, 2, 150);
  g.fillRect(25, 0, 1.5, 120);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// v4.3: 배출구 테두리 링 글로우 (가운데는 완전 투명 → 구멍이 그대로 뚫려 보인다)
function makeChuteRimGlowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 256, 256);
  const inset = 26;
  const rect = () => { g.strokeRect(inset, inset, 256 - inset * 2, 256 - inset * 2); };
  g.save();
  g.shadowColor = 'rgba(0, 240, 255, 0.95)';
  g.shadowBlur = 26;
  g.strokeStyle = 'rgba(90, 240, 255, 0.85)';
  g.lineWidth = 10;
  rect(); rect();
  g.restore();
  g.strokeStyle = 'rgba(235, 253, 255, 0.95)';
  g.lineWidth = 4;
  rect();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ─────────────────────────────────────────────────────────────────────────────
//  집게 비주얼 (허브 + 3발 관절 + 케이블 + 골든 모드)
// ─────────────────────────────────────────────────────────────────────────────

function buildClawVisual() {
  const group = new THREE.Group();
  group.name = 'claw';
  // v3: 허브·3발 팔·패드·글로우·펄스링을 통째로 확대 (기본 2.0×)
  const S = CONFIG.claw.scale || 1;
  group.scale.setScalar(S);

  const metalMat = new THREE.MeshStandardMaterial({
    color: 0xc9d4e8, metalness: 0.92, roughness: 0.26,
    emissive: new THREE.Color(0x000000), emissiveIntensity: 0,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: 0xff2e93, metalness: 0.45, roughness: 0.35,
    emissive: new THREE.Color(0xff2e93), emissiveIntensity: 0.45,
  });
  const padMat = new THREE.MeshStandardMaterial({
    color: 0x2b2740, metalness: 0.1, roughness: 0.85,
  });

  const addMesh = (geo, mat, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    group.add(m);
    return m;
  };

  // 허브
  addMesh(new THREE.CylinderGeometry(0.105, 0.085, 0.14, 22), metalMat, 0, 0.03, 0);
  addMesh(new THREE.SphereGeometry(0.068, 16, 12), accentMat, 0, 0.115, 0);
  const ring = addMesh(new THREE.TorusGeometry(0.112, 0.02, 10, 26), accentMat, 0, -0.045, 0);
  ring.rotation.x = Math.PI / 2;
  addMesh(new THREE.CylinderGeometry(0.04, 0.04, 0.05, 12), accentMat, 0, -0.075, 0);

  // 집게 다리 3발 (120° 간격)
  // v4.5: 실제 오락실 '얇은 스테인리스 3발 집게'처럼 발 굵기·두께를 약 50% 축소
  //  (반지름  0.026→0.0125 · 0.024→0.0115 · 패드 0.036→0.019 · 길이는 그대로/약간 길게)
  //  → 벌림 각도·관절 위치·끝단 높이는 v4.4와 같아 열렸을 때 전체 폭·인형 감싸는 크기(파지력)는 유지
  const fingers = [];
  for (let i = 0; i < 3; i++) {
    const pivot = new THREE.Group();
    pivot.rotation.y = (i * Math.PI * 2) / 3;
    pivot.position.y = -0.03;
    group.add(pivot);

    const upper = new THREE.Group();
    pivot.add(upper);
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.0125, 0.198, 4, 10), metalMat);
    arm.name = 'clawArm' + i;
    arm.position.y = -0.103; arm.castShadow = true; arm.scale.set(1.15, 1, 0.72); upper.add(arm); // 얇은 납짝 스틸 날

    const lower = new THREE.Group();
    lower.position.y = -0.206;   // v4.5: 얇아진 만큼 관절을 0.016 더 내려 열림 폭·감싸는 크기 유지
    upper.add(lower);
    const tip = new THREE.Mesh(new THREE.CapsuleGeometry(0.0115, 0.136, 4, 10), metalMat);
    tip.name = 'clawTip' + i;
    tip.position.y = -0.070; tip.castShadow = true; tip.scale.set(1.15, 1, 0.72); lower.add(tip);
    // 실리콘 패드 — 작고 날렵하게 (r 0.036 → 0.019, 끝단 높이는 v4.4와 동일)
    const pad = new THREE.Mesh(new THREE.SphereGeometry(0.019, 12, 10), accentMat);
    pad.name = 'clawPad' + i;
    pad.position.set(0, -0.146, -0.003); pad.scale.set(1, 1.3, 1.0); pad.castShadow = true; lower.add(pad);
    lower.rotation.x = CONFIG.claw.curl;

    fingers.push({ pivot, upper, lower, tip });
  }

  // 골든 글로우 (평소 숨김)
  const glow1 = new THREE.Sprite(new THREE.SpriteMaterial({
    map: getGlowTexture(), color: 0xffc43a, transparent: true, opacity: 0.20,
    blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false,
  }));
  glow1.scale.set(1.7, 1.7, 1); glow1.position.y = -0.12; glow1.visible = false;
  group.add(glow1);
  const glow2 = new THREE.Sprite(new THREE.SpriteMaterial({
    map: getGlowTexture(), color: 0xffe07a, transparent: true, opacity: 0.20,
    blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false,
  }));
  glow2.scale.set(0.7, 0.7, 1); glow2.position.y = 0.02; glow2.visible = false;
  group.add(glow2);
  const goldenLight = new THREE.PointLight(0xffc94a, 0, 3.2, 2);
  goldenLight.position.set(0, -0.1, 0.15);
  group.add(goldenLight);

  // 낙하 트레일용 링 (파지 순간 펄스)
  const pulseRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.3, 0.016, 8, 36),
    new THREE.MeshBasicMaterial({ color: 0x7cf6ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  pulseRing.rotation.x = Math.PI / 2;
  pulseRing.position.y = -0.28;
  group.add(pulseRing);

  return { group, fingers, metalMat, accentMat, glow1, glow2, goldenLight, pulseRing };
}

// ─────────────────────────────────────────────────────────────────────────────
//  카메라 리그 (3종 프리셋 + OrbitControls + 부드러운 lerp 전환)
// ─────────────────────────────────────────────────────────────────────────────

class CameraRig {
  constructor(camera, dom) {
    this.camera = camera;
    this.controls = new OrbitControls(camera, dom);
    this.controls.enablePan = false;
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.09;
    this.controls.rotateSpeed = 0.55;
    this.controls.zoomSpeed = 0.75;
    this.controls.minDistance = 1.3;
    this.controls.maxDistance = 9.5;
    this.controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_ROTATE };

    this.mode = 'first';
    this.aspect = 1;
    this.transition = false;
    this.lastTrack = new THREE.Vector3();
    this.free = null;                 // { pos, target, fov } — 자유 시점(검수/오버뷰)
    this.shake = 0; this.shakeT = 0; this.shakeVec = new THREE.Vector3();
    this._tmp = new THREE.Vector3();
    this._tmp2 = new THREE.Vector3();

    // ── v2: 시선 연동 lean-in + 조이스틱 패럴랙스 상태 ─────────────
    this.lean = 0; this.leanTarget = 0;
    this.par = new THREE.Vector2(); this.parTarget = new THREE.Vector2();
    this.userOrbit = false;           // 사용자가 유리창을 드래그해 시점을 돌리면 우선권을 넘긴다
    this._applied = { pos: new THREE.Vector3(), tgt: new THREE.Vector3(), fov: 0 };
    this._off = { pos: new THREE.Vector3(), tgt: new THREE.Vector3(), fov: 0 };
    this._wantPos = new THREE.Vector3(); this._wantTgt = new THREE.Vector3();
    this._d1 = new THREE.Vector3(); this._d2 = new THREE.Vector3();
    this.controls.addEventListener('start', () => { this.userOrbit = true; });

    this._applyLimits(this.mode);
  }

  setAspect(a) { this.aspect = a; }

  /** 첫 로드(리사이즈 직후)에 현재 화면 비율에 맞는 프리셋으로 바로 앉힌다 (v2: 세로 첫 화면 프레이밍) */
  snapToPreset(claw) {
    const p = this._preset(claw);
    const off = this._leanOffset(claw, this._off);
    this.camera.position.copy(p.pos).add(off.pos);
    this.controls.target.copy(p.target).add(off.tgt);
    this.camera.fov = p.fov + off.fov;
    this.camera.updateProjectionMatrix();
    this._applied.pos.copy(off.pos); this._applied.tgt.copy(off.tgt); this._applied.fov = off.fov;
    this.transition = false;
    const tp = this._trackPoint(claw);
    if (tp) this.lastTrack.copy(tp);
    this.controls.update();
  }

  /** main.js가 매 프레임 알려주는 시선 정보 — amount 0~1, px/pz = 조이스틱 방향(-1~1) */
  setLean(amount, px = 0, pz = 0) {
    this.leanTarget = Math.max(0, Math.min(1, amount || 0));
    this.parTarget.set(Math.max(-1, Math.min(1, px || 0)), Math.max(-1, Math.min(1, pz || 0)));
  }

  _applyLimits(mode) {
    const c = this.controls;
    if (mode === 'free') {
      c.minPolarAngle = 0.2; c.maxPolarAngle = 1.48;
      c.minAzimuthAngle = -Infinity; c.maxAzimuthAngle = Infinity;
      c.minDistance = 2.0; c.maxDistance = 14;
    } else {
      const m = CONFIG.camera.modes[mode];
      c.minPolarAngle = m.polar[0]; c.maxPolarAngle = m.polar[1];
      c.minAzimuthAngle = m.azim[0]; c.maxAzimuthAngle = m.azim[1];
      c.minDistance = m.dist[0]; c.maxDistance = m.dist[1];
    }
  }

  setMode(mode, force = false) {
    if (mode !== 'free') { this.free = null; }
    if (mode === this.mode && !this.free && !force) return;
    this.mode = mode;
    this.userOrbit = false;           // 모드를 새로 고르면 프리셋 + 시선 연동을 다시 쓴다
    this._applyLimits(mode);
    this.transition = true;
  }

  /** 자유 시점(히어로 샷 등) */
  setFree(pos, target, fov = 44) {
    this.free = { pos: new THREE.Vector3(...pos), target: new THREE.Vector3(...target), fov };
    this.mode = 'free';
    this.userOrbit = false;
    this._applyLimits('free');
    this.transition = true;
  }

  shakeCamera(amp = 0.03, dur = 0.22) {
    this.shake = Math.max(this.shake, amp);
    this.shakeT = Math.max(this.shakeT, dur);
  }

  _preset(claw) {
    const portrait = this.aspect < 0.8;
    if (this.mode === 'free' && this.free) {
      return { pos: this.free.pos.clone(), target: this.free.target.clone(), fov: this.free.fov };
    }
    const m = CONFIG.camera.modes[this.mode];
    const pos = new THREE.Vector3(), target = new THREE.Vector3();
    let fov;
    if (this.mode === 'follow') {
      const off = portrait ? m.pOff : m.off;
      const look = portrait ? m.pLook : m.look;
      // 항상 유리 앞쪽(+Z)에서 안을 들여다보므로 벽에 가리지 않는다 (v3: 유리 z=1.048 + 0.26)
      pos.set(claw.x * 0.5 + off[0], claw.y + off[1], Math.max(claw.z + off[2], CONFIG.camera.glassZ + 0.26));
      target.set(claw.x + look[0], claw.y + look[1], claw.z + look[2]);
      fov = portrait ? m.pFov : m.fov;
    } else if (this.mode === 'top') {
      // v3: fixedX/fixedZ 가 있으면 캐비닛 중앙 고정(미니 캐비닛 전체가 한눈에), 없으면 집게 추적
      const fx = (m.fixedX != null) ? m.fixedX : claw.x;
      const fz = (m.fixedZ != null) ? m.fixedZ : claw.z;
      if (portrait) {
        pos.set(fx, m.pPos[1], fz + m.pPos[2]);
        target.set(fx, m.pTarget[1], fz);
        fov = m.pFov;
      } else {
        pos.set(fx, m.pos[1], fz + m.pos[2]);
        target.set(fx, m.target[1], fz);
        fov = m.fov;
      }
    } else {
      const p = portrait ? m.pPos : m.pos, tg = portrait ? m.pTarget : m.target;
      pos.set(p[0], p[1], p[2]); target.set(tg[0], tg[1], tg[2]);
      fov = portrait ? m.pFov : m.fov;
    }
    return { pos, target, fov };
  }

  _trackPoint(claw) {
    if (this.mode === 'top') {
      const tm = CONFIG.camera.modes.top;
      if (tm.fixedX != null) return null;      // v3: 중앙 고정 탑다운 — 추적하지 않는다
      return this._tmp.set(claw.x, tm.pTrackY || 0.35, claw.z);
    }
    if (this.mode === 'follow') return this._tmp.set(claw.x, claw.y, claw.z);
    return null;
  }

  /**
   * v2 시선 연동 오프셋 — 프리셋 위에 더하는 pos/target/fov 변화량.
   *  1인칭: 고개를 쭉 빼서 유리 가까이(z 전진) + 숙여 내려다보기(y↓, target↓, FOV↓) + 집게 쪽으로 시선 따라가기
   *  추적줌: 유리쪽으로 바짝(z↓) 올라가 위에서 내려다보기(y↑, FOV↓)
   *  조이스틱 방향(par)만큼 시선이 살짝 따라 기울어진다(패럴랙스).
   */
  _leanOffset(claw, out) {
    out.pos.set(0, 0, 0); out.tgt.set(0, 0, 0); out.fov = 0;
    if (this.mode === 'free' || this.free || this.mode === 'top') return out;
    const portrait = this.aspect < 0.8;
    const LC = CONFIG.camera.lean;
    const P = LC.parallax;
    const amount = this.lean, par = this.par;
    if (this.mode === 'first') {
      const L = LC.first[portrait ? 'portrait' : 'landscape'];
      const b = CONFIG.camera.modes.first;
      const bt = portrait ? b.pTarget : b.target;
      const parK = 0.35 + 0.65 * amount;
      out.pos.set(
        claw.x * L.clawX * amount + par.x * P.camX * parK,
        L.pos[1] * amount - par.y * P.camY * parK,
        L.pos[2] * amount + par.y * P.camZ * parK,
      );
      out.tgt.set(
        (claw.x - bt[0]) * L.follow * amount + par.x * P.tgtX * parK,
        L.target[1] * amount,
        (claw.z - bt[2]) * L.follow * amount + par.y * P.tgtZ * parK,
      );
      out.fov = L.fov * amount;
    } else if (this.mode === 'follow') {
      const F = LC.follow[portrait ? 'portrait' : 'landscape'];
      const parK = 0.30 + 0.70 * amount;
      out.pos.set(
        par.x * P.camX * 0.8 * parK,
        F.pos[1] * amount - par.y * P.camY * parK,
        F.pos[2] * amount + par.y * P.camZ * parK,
      );
      out.tgt.set(0, F.target[1] * amount, par.y * P.tgtZ * 0.6 * parK);
      out.fov = F.fov * amount;
    }
    return out;
  }

  update(dt, claw) {
    const cam = this.camera, ctl = this.controls;
    // 이전 프레임 셰이크 오프셋 되돌리기
    cam.position.sub(this.shakeVec);
    this.shakeVec.set(0, 0, 0);

    // 시선 연동(lean-in) · 패럴랙스 보간
    const LC = CONFIG.camera.lean;
    this.lean += (this.leanTarget - this.lean) * (1 - Math.exp(-LC.rate * dt));
    const kP = 1 - Math.exp(-LC.parRate * dt);
    this.par.x += (this.parTarget.x - this.par.x) * kP;
    this.par.y += (this.parTarget.y - this.par.y) * kP;
    if (dt <= 0) { this.lean = this.leanTarget; this.par.copy(this.parTarget); }

    const p = this._preset(claw);
    const off = this._leanOffset(claw, this._off);
    const wantPos = this._wantPos.copy(p.pos).add(off.pos);
    const wantTgt = this._wantTgt.copy(p.target).add(off.tgt);
    const wantFov = p.fov + off.fov;
    if (this.transition) {
      const k = 1 - Math.exp(-CONFIG.camera.damping * dt);
      cam.position.lerp(wantPos, k);
      ctl.target.lerp(wantTgt, k);
      cam.fov += (wantFov - cam.fov) * k;
      cam.updateProjectionMatrix();
      const tp = this._trackPoint(claw);
      if (tp) this.lastTrack.copy(tp);
      const done = cam.position.distanceTo(wantPos) < 0.02 && ctl.target.distanceTo(wantTgt) < 0.02;
      if (done) {
        cam.position.copy(wantPos); ctl.target.copy(wantTgt); cam.fov = wantFov; cam.updateProjectionMatrix();
        this._applied.pos.copy(off.pos); this._applied.tgt.copy(off.tgt); this._applied.fov = off.fov;
        this.transition = false;
      }
    } else {
      const tp = this._trackPoint(claw);
      if (tp) {
        this._tmp2.copy(tp).sub(this.lastTrack);
        cam.position.add(this._tmp2);
        ctl.target.add(this._tmp2);
        this.lastTrack.copy(tp);
      }
      // 시선 연동 오프셋은 '변화량'만 더한다 — 유리 드래그로 사용자가 돌린 시점은 그대로 지킨다
      if (!this.userOrbit && (this.mode === 'first' || this.mode === 'follow')) {
        this._d1.copy(off.pos).sub(this._applied.pos);
        this._d2.copy(off.tgt).sub(this._applied.tgt);
        cam.position.add(this._d1);
        ctl.target.add(this._d2);
        this._applied.pos.copy(off.pos); this._applied.tgt.copy(off.tgt);
      }
      if (Math.abs(cam.fov - wantFov) > 0.03) {
        cam.fov += (wantFov - cam.fov) * (1 - Math.exp(-6 * dt));
        cam.updateProjectionMatrix();
      }
    }
    ctl.update();

    // 카메라 셰이크
    if (this.shakeT > 0) {
      this.shakeT -= dt;
      const a = this.shake * Math.max(0, Math.min(1, this.shakeT / 0.22));
      this.shakeVec.set((Math.random() - 0.5) * 2 * a, (Math.random() - 0.5) * 2 * a, (Math.random() - 0.5) * a);
      cam.position.add(this.shakeVec);
      if (this.shakeT <= 0) this.shake = 0;
    }
  }
}

// ─────────────────────────────────────────────────────────────────────────────
//  스테이지 생성
// ─────────────────────────────────────────────────────────────────────────────

export function createStage(canvas) {
  const C = CONFIG.cabinet;
  const W = C.halfW, D = C.halfD, H = C.height;
  const L = CONFIG.lights;

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); console.warn('[t010] WebGL context lost'); }, false);
  canvas.addEventListener('webglcontextrestored', () => { console.warn('[t010] WebGL context restored'); }, false);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(CONFIG.colors.bg);
  scene.fog = new THREE.FogExp2(CONFIG.colors.bg, 0.03);

  const camera = new THREE.PerspectiveCamera(52, 1, 0.1, 60);
  camera.position.set(...CONFIG.camera.modes.first.pos);

  const rig = new CameraRig(camera, canvas);
  rig.controls.target.set(...CONFIG.camera.modes.first.target);

  // ── 조명 ──────────────────────────────────────────────────
  scene.add(new THREE.HemisphereLight(L.hemiSky, L.hemiGround, L.hemiIntensity));

  const spot = new THREE.SpotLight(L.spotColor, L.spotIntensity, 0, L.spotAngle, L.spotPenumbra, L.spotDecay);
  spot.position.set(...L.spotPos);
  spot.target.position.set(...L.spotTarget);
  spot.castShadow = true;
  spot.shadow.mapSize.set(L.shadowSize, L.shadowSize);
  spot.shadow.camera.near = 0.4;
  spot.shadow.camera.far = 9;
  spot.shadow.bias = -0.0006;
  spot.shadow.normalBias = 0.025;
  scene.add(spot, spot.target);

  const rim = new THREE.PointLight(L.rimColor, L.rimIntensity, L.rimDistance, 2);
  rim.position.set(...L.rimPos);
  scene.add(rim);
  const signLight = new THREE.PointLight(L.signColor, L.signIntensity, L.signDistance, 2);
  signLight.position.set(...L.signPos);
  scene.add(signLight);
  const leftLight = new THREE.PointLight(L.leftColor, L.leftIntensity, 4, 2);
  leftLight.position.set(...L.leftPos);
  scene.add(leftLight);
  const rightLight = new THREE.PointLight(L.rightColor, L.rightIntensity, 4, 2);
  rightLight.position.set(...L.rightPos);
  scene.add(rightLight);
  const fill = new THREE.PointLight(L.fillColor, L.fillIntensity, L.fillDistance, 2);
  fill.position.set(...L.fillPos);
  scene.add(fill);

  // ── 재질 ──────────────────────────────────────────────────
  const M = (o) => new THREE.MeshStandardMaterial(o);
  const neonMats = [];
  const neon = (color, emissiveIntensity = 2.2, amp = 0.25, speed = 1.7, phase = 0) => {
    const mat = M({ color, emissive: new THREE.Color(color), emissiveIntensity, roughness: 0.4, metalness: 0.1 });
    neonMats.push({ mat, base: emissiveIntensity, amp, speed, phase });
    return mat;
  };

  const cab = new THREE.Group();
  cab.name = 'cabinet';
  scene.add(cab);
  const box = (mat, w, h, d, x, y, z, cast = false, recv = true) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.castShadow = cast; m.receiveShadow = recv;
    cab.add(m);
    return m;
  };

  // ── 오락실 방(배경) ───────────────────────────────────────
  const roomFloor = new THREE.Mesh(new THREE.PlaneGeometry(44, 44), M({ color: 0x0b0918, roughness: 0.82, metalness: 0.15 }));
  roomFloor.rotation.x = -Math.PI / 2;
  roomFloor.position.y = -1.0;
  roomFloor.receiveShadow = true;
  scene.add(roomFloor);
  const roomBack = new THREE.Mesh(new THREE.PlaneGeometry(26, 11), M({ color: 0x090716, roughness: 0.92 }));
  roomBack.position.set(0, 3.4, -7.2);
  scene.add(roomBack);
  const backStrips = ['#FF2E93', '#00F0FF', '#5B3DF5', '#FFB800'];
  backStrips.forEach((col, i) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.1, 6.2, 0.05), neon(col, 1.5, 0.5, 1.1 + i * 0.3, i));
    m.position.set(-7.5 + i * 5, 3.3, -7.0);
    scene.add(m);
  });

  // ── 캐비닛 아래 몸체 ──────────────────────────────────────
  const bodyMat = M({ color: 0x2a2270, roughness: 0.5, metalness: 0.4 });
  const trimMat = M({ color: 0x3a3290, roughness: 0.38, metalness: 0.5 });
  // v4.3: 몸체를 배출구 통로(구멍) 주위 4조각으로 분할 — 바닥(y=0)부터 y=−1.0 까지 실제로 뚫린 수직 통로
  const BX0 = -(W + 0.35), BX1 = W + 0.35;
  const BZ0 = -(D + 0.35) + 0.02, BZ1 = (D + 0.35) + 0.02;
  const BY0 = -1.0, BY1 = -0.06;
  const bHoleX0 = CH.x - CH.halfX, bHoleX1 = CH.x + CH.halfX;
  const bHoleZ0 = CH.z - CH.halfZ, bHoleZ1 = CH.z + CH.halfZ;
  const bH = BY1 - BY0, bCY = (BY0 + BY1) / 2;
  const baseL = box(bodyMat, bHoleX0 - BX0, bH, BZ1 - BZ0, (BX0 + bHoleX0) / 2, bCY, (BZ0 + BZ1) / 2);
  const baseR = box(bodyMat, BX1 - bHoleX1, bH, BZ1 - BZ0, (BX1 + bHoleX1) / 2, bCY, (BZ0 + BZ1) / 2);
  const baseB = box(bodyMat, CH.halfX * 2, bH, bHoleZ0 - BZ0, CH.x, bCY, (BZ0 + bHoleZ0) / 2);
  const baseF = box(bodyMat, CH.halfX * 2, bH, BZ1 - bHoleZ1, CH.x, bCY, (BZ1 + bHoleZ1) / 2);
  baseL.castShadow = true; baseR.castShadow = true; baseB.castShadow = true; baseF.castShadow = true;
  for (const m of [baseL, baseR, baseB, baseF]) { m.name = 'baseSegment'; m.receiveShadow = false; }
  // 몸체 하단 네온 라인 (핑크 · 시안)
  box(neon(CONFIG.colors.neonPink, 2.4, 0.3, 1.8, 0.3), W * 2 + 0.7, 0.035, 0.035, 0, -0.975, D + 0.37, false, false);
  box(neon(CONFIG.colors.neonCyan, 2.2, 0.3, 2.3, 1.1), 1.55, 0.03, 0.035, 0.62, -0.17, D + 0.37, false, false);
  // 정면 장식 패널
  box(trimMat, W * 2 + 0.56, 0.08, 0.04, 0, -0.1, D + 0.38);
  box(trimMat, W * 2 + 0.56, 0.08, 0.04, 0, -0.96, D + 0.38);
  // 출구 수령구 (정면 왼쪽 = 슈트 아래)
  box(M({ color: 0x07060f, roughness: 0.9 }), 0.74, 0.4, 0.05, CH.x - 0.05, -0.55, D + 0.365);
  const doorRimMat = neon(CONFIG.colors.neonCyan, 2.0, 0.35, 2.1, 0.5);
  box(doorRimMat, 0.78, 0.035, 0.06, CH.x - 0.05, -0.335, D + 0.375);
  box(doorRimMat, 0.78, 0.035, 0.06, CH.x - 0.05, -0.765, D + 0.375);
  box(doorRimMat, 0.035, 0.43, 0.06, CH.x - 0.425, -0.55, D + 0.375);
  box(doorRimMat, 0.035, 0.43, 0.06, CH.x + 0.325, -0.55, D + 0.375);
  // "PRIZE" 네온 글자
  const prizeTex = makeSignTexture('PRIZE');
  const prizeMat = new THREE.MeshBasicMaterial({ map: prizeTex, transparent: true, depthWrite: false });
  const prizePlane = new THREE.Mesh(new THREE.PlaneGeometry(0.86, 0.16), prizeMat);
  prizePlane.position.set(CH.x - 0.05, -0.22, D + 0.385);
  cab.add(prizePlane);
  // v4.5: PICKUP_WAIT 때 PRIZE 네모 배출구 문 둘레에 켜지는 은은한 발광 링 (기본 숨김)
  const PD = CH.prizeDoor || { xo: -0.05, y: -0.55, zo: 0.365, w: 0.74, h: 0.40, frameW: 0.78, frameH: 0.43 };
  const prizeDoorCenter = new THREE.Vector3(CH.x + PD.xo, PD.y, D + PD.zo);
  const prizeGlowMat = new THREE.MeshBasicMaterial({
    color: 0x8ff6ff, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false,
  });
  prizeGlowMat.name = 'prizeDoorGlowMat';
  const prizeDoorGlow = new THREE.Mesh(new THREE.TorusGeometry(1, 0.05, 8, 64), prizeGlowMat);
  prizeDoorGlow.name = 'prizeDoorGlow';
  prizeDoorGlow.position.set(prizeDoorCenter.x, prizeDoorCenter.y, D + PD.zo + 0.035);
  prizeDoorGlow.scale.set(PD.frameW / 2, PD.frameH / 2, 1);
  prizeDoorGlow.visible = false;
  prizeDoorGlow.renderOrder = 3;
  cab.add(prizeDoorGlow);
  // 정면 오른쪽 장식 LED 점 3개
  for (let i = 0; i < 3; i++) {
    const dot = new THREE.Mesh(new THREE.CircleGeometry(0.045, 16), neon(i % 2 ? CONFIG.colors.neonAmber : CONFIG.colors.neonPink, 2.2, 0.6, 3 + i, i));
    dot.position.set(0.55 + i * 0.24, -0.55, D + 0.37);
    cab.add(dot);
  }

  // ── 내부 바닥 (출구 슈트 구멍 비움) ───────────────────────
  const floorTex = makeFloorTexture();
  const floorMat = M({ map: floorTex, color: 0xffffff, roughness: 0.52, metalness: 0.25 });
  const FH = 0.06, FY = -0.03;
  const hx0 = CH.x - CH.halfX, hx1 = CH.x + CH.halfX;
  const hz0 = CH.z - CH.halfZ, hz1 = CH.z + CH.halfZ;
  box(floorMat, W - hx1, FH, D * 2, (W + hx1) / 2, FY, 0);
  box(floorMat, hx0 + W, FH, D * 2, (-W + hx0) / 2, FY, 0);
  box(floorMat, CH.halfX * 2, FH, hz0 + D, CH.x, FY, (-D + hz0) / 2);
  box(floorMat, CH.halfX * 2, FH, D - hz1, CH.x, FY, (D + hz1) / 2);

  // ── v4.3: 배출구 슈트 — 실제로 뚫린 깊은 통로 (반투명 유리 벽 + 네온 모서리 + 어두운 바닥) ──
  const SH = CH.shaftDepth || 1.0;              // 통로 깊이 (바닥 0 → −1.0)
  const shaftH = SH - 0.02;
  const chuteGlassMat = new THREE.MeshPhysicalMaterial({
    map: makeChuteGlassTexture(), color: 0xbff0ff, transparent: true, opacity: 0.88,
    roughness: 0.08, metalness: 0.1, clearcoat: 1.0, clearcoatRoughness: 0.06, reflectivity: 0.8,
    emissive: new THREE.Color(0x1d6b8a), emissiveIntensity: 0.35,
    side: THREE.DoubleSide, depthWrite: false,
  });
  const mkShaftWall = (name, w, x, z, rotY) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, shaftH), chuteGlassMat);
    m.position.set(x, -shaftH / 2, z);
    m.rotation.y = rotY;
    m.name = name; m.renderOrder = 1;
    cab.add(m);
    return m;
  };
  // 통로 안쪽 4면 유리 (각각 통로 중심을 향함) — 바닥(y=0)에서 y=−0.98 까지
  mkShaftWall('chuteShaftWallBack', CH.halfX * 2, CH.x, hz0 + 0.006, 0);
  mkShaftWall('chuteShaftWallFront', CH.halfX * 2, CH.x, hz1 - 0.006, Math.PI);
  mkShaftWall('chuteShaftWallLeft', CH.halfZ * 2, hx0 + 0.006, CH.z, Math.PI / 2);
  mkShaftWall('chuteShaftWallRight', CH.halfZ * 2, hx1 - 0.006, CH.z, -Math.PI / 2);
  // 통로 네 모서리 네온 스트립 (구멍 깊이를 시안 빛으로 보여 준다)
  const shaftNeonMat = neon(CONFIG.colors.neonCyan, 2.2, 0.25, 2.6, 0.3);
  for (const [cx, cz] of [[hx0 + 0.02, hz0 + 0.02], [hx1 - 0.02, hz0 + 0.02], [hx0 + 0.02, hz1 - 0.02], [hx1 - 0.02, hz1 - 0.02]]) {
    box(shaftNeonMat, 0.018, shaftH, 0.018, cx, -shaftH / 2, cz, false, false);
  }
  // 통로 바닥: 깊고 어두운 구덩이 (y = −1.0) — 여기까지 뚫려 있다
  // (무조명 MeshBasic — 빛을 받지 않아 바닥이 깊고 어둡게 보인다)
  const shaftBottom = box(new THREE.MeshBasicMaterial({ color: 0x02020a }), CH.halfX * 2, 0.04, CH.halfZ * 2, CH.x, -SH - 0.02, CH.z, false, false);
  shaftBottom.name = 'chuteShaftBottom';
  // 슈트 입구 네온 테두리
  const chuteRimMat = neon(CONFIG.colors.neonCyan, 2.6, 0.3, 2.4, 0);
  box(chuteRimMat, CH.halfX * 2 + 0.09, 0.022, 0.03, CH.x, 0.011, hz0 - 0.015, false, false);
  box(chuteRimMat, CH.halfX * 2 + 0.09, 0.022, 0.03, CH.x, 0.011, hz1 + 0.015, false, false);
  box(chuteRimMat, 0.03, 0.022, CH.halfZ * 2 + 0.06, hx0 - 0.015, 0.011, CH.z, false, false);
  box(chuteRimMat, 0.03, 0.022, CH.halfZ * 2 + 0.06, hx1 + 0.015, 0.011, CH.z, false, false);
  // v4.3: 슈트 위 시안 글로우 — 가운데가 뚫린 '테두리 링'만 (v4.2의 판 전체를 덮던 평면은 구멍을 막아 보이게 했다)
  const rimGlowW = (CH.halfX * 2 + 0.08) * 256 / 204;
  const rimGlowH = (CH.halfZ * 2 + 0.08) * 256 / 204;
  const chuteGlow = new THREE.Mesh(
    new THREE.PlaneGeometry(rimGlowW, rimGlowH),
    new THREE.MeshBasicMaterial({ map: makeChuteRimGlowTexture(), color: 0x35e6ff, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  chuteGlow.rotation.x = -Math.PI / 2;
  chuteGlow.position.set(CH.x, 0.007, CH.z);
  chuteGlow.name = 'chuteRimGlow';
  chuteGlow.renderOrder = 2;
  cab.add(chuteGlow);

  // ── v4.4: 배출구 투명 아크릴 가드 벽 4면 (높이 0.27 m) + 상단 시안/화이트 광택 테두리 ──
  //  인형이 더미 쪽(안쪽·오른쪽·뒷면)에서 굴러 구멍으로 그냥 미끄러져 들어가지 못하고 부딪히게.
  //  위는 열려 있어 집게가 인형을 들어 올렸다가(hoverY 2.51) 구멍 중앙 위에서 떨어뜨리면 그대로 통로로 들어간다.
  const GH = CH.guardH || 0.27, GT = CH.guardT || 0.03;
  const guardMat = new THREE.MeshPhysicalMaterial({
    color: 0xcff4ff, transparent: true, opacity: CH.guardOpacity || 0.22,
    roughness: 0.04, metalness: 0.0, clearcoat: 1.0, clearcoatRoughness: 0.03,
    reflectivity: 0.95, side: THREE.DoubleSide, depthWrite: false,
  });
  guardMat.name = 'chuteGuardMat';
  const guardEdgeMat = new THREE.MeshPhysicalMaterial({
    color: 0xe8fdff, emissive: new THREE.Color(0x7fe9ff), emissiveIntensity: 1.7,
    roughness: 0.12, metalness: 0.15, clearcoat: 1.0, clearcoatRoughness: 0.04,
  });
  guardEdgeMat.name = 'chuteGuardEdgeMat';
  const mkGuard = (name, w, x, z, rotY) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, GH), guardMat);
    m.position.set(x, GH / 2 + 0.002, z);
    m.rotation.y = rotY;
    m.name = name; m.renderOrder = 2;
    cab.add(m);
    return m;
  };
  const gW = CH.halfX * 2 + GT * 2, gD = CH.halfZ * 2 + GT * 2;
  mkGuard('chuteGuardBack', gW, CH.x, hz0 - GT / 2, 0);
  mkGuard('chuteGuardFront', gW, CH.x, hz1 + GT / 2, 0);
  mkGuard('chuteGuardLeft', gD, hx0 - GT / 2, CH.z, Math.PI / 2);
  mkGuard('chuteGuardRight', gD, hx1 + GT / 2, CH.z, Math.PI / 2);
  // 상단 광택 테두리 (시안/화이트) + 모서리 기둥
  const gEdgeY = GH + 0.004;
  const mkGuardEdge = (name, w, d, x, z) => {
    const m = box(guardEdgeMat, w, 0.022, d, x, gEdgeY, z, false, false);
    m.name = name;
    return m;
  };
  mkGuardEdge('chuteGuardEdgeBack', gW + 0.02, GT + 0.02, CH.x, hz0 - GT / 2);
  mkGuardEdge('chuteGuardEdgeFront', gW + 0.02, GT + 0.02, CH.x, hz1 + GT / 2);
  mkGuardEdge('chuteGuardEdgeLeft', GT + 0.02, gD + 0.02, hx0 - GT / 2, CH.z);
  mkGuardEdge('chuteGuardEdgeRight', GT + 0.02, gD + 0.02, hx1 + GT / 2, CH.z);

  // ── 내부 벽 · 밤하늘/심해 배경 ─────────────────────────────
  const wallMat = M({ color: 0x17134a, roughness: 0.72, metalness: 0.15 });
  box(wallMat, W * 2 + 0.24, H + 0.2, 0.08, 0, H / 2, -D - 0.05);     // 뒷면 벽(셀카 거울 화면이 비치는 패널)
  // v4.3: 좌·우 옆면 완전 투명 유리 (opacity 0.10 · 얇은 모서리 프레임만 남긴다)
  const sideGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0x9fd8ff, transparent: true, opacity: 0.10, roughness: 0.06, metalness: 0.1,
    clearcoat: 1.0, clearcoatRoughness: 0.05, reflectivity: 0.9, side: THREE.DoubleSide, depthWrite: false,
  });
  const sideGlassL = new THREE.Mesh(new THREE.PlaneGeometry(D * 2 + 0.24, H + 0.2), sideGlassMat);
  sideGlassL.rotation.y = Math.PI / 2; sideGlassL.position.set(-W - 0.05, H / 2, 0);
  sideGlassL.name = 'sideGlassL'; sideGlassL.renderOrder = 1;
  cab.add(sideGlassL);
  const sideGlassR = new THREE.Mesh(new THREE.PlaneGeometry(D * 2 + 0.24, H + 0.2), sideGlassMat);
  sideGlassR.rotation.y = -Math.PI / 2; sideGlassR.position.set(W + 0.05, H / 2, 0);
  sideGlassR.name = 'sideGlassR'; sideGlassR.renderOrder = 1;
  cab.add(sideGlassR);
  // v3: 낮아진 천장(내부 상판) — 절반 높이 캐비닛의 '천장이 코앞' 느낌. 탑다운 시야에서는 숨긴다
  const ceiling = new THREE.Mesh(
    new THREE.PlaneGeometry(W * 2, D * 2),
    M({ color: 0x130f3c, roughness: 0.86, metalness: 0.12, side: THREE.DoubleSide })
  );
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.set(0, H - 0.004, 0);
  cab.add(ceiling);
  // 천장 안쪽 네온 띠 2줄 (은은한 보랏빛)
  box(neon('#5B3DF5', 1.1, 0.25, 1.4, 0.4), W * 2 - 0.24, 0.014, 0.03, 0, H - 0.012, -D + 0.28, false, false);
  box(neon('#5B3DF5', 1.1, 0.25, 1.7, 1.2), W * 2 - 0.24, 0.014, 0.03, 0, H - 0.012, D - 0.24, false, false);
  const backdropTex = makeBackdropTexture();
  const backdrop = new THREE.Mesh(
    new THREE.PlaneGeometry(W * 2, H),
    M({ map: backdropTex, roughness: 0.8, metalness: 0.08, emissive: 0xffffff, emissiveMap: backdropTex, emissiveIntensity: 0.5 })
  );
  backdrop.position.set(0, H / 2, -D + 0.01);
  backdrop.receiveShadow = true;
  cab.add(backdrop);
  // 옆벽 별빛 포인트 (벽면 네온 라인)
  const leftNeon = neon(CONFIG.colors.neonCyan, 2.2, 0.25, 1.9, 0.8);
  const rightNeon = neon(CONFIG.colors.neonAmber, 2.2, 0.25, 2.2, 1.9);
  const backNeon = neon(CONFIG.colors.neonPink, 2.2, 0.3, 1.6, 0);
  box(backNeon, W * 2 - 0.1, 0.03, 0.03, 0, H - 0.07, -D + 0.035, false, false);
  box(leftNeon, 0.03, H - 0.3, 0.03, -W + 0.035, H / 2, -D + 0.035, false, false);
  box(rightNeon, 0.03, H - 0.3, 0.03, W - 0.035, H / 2, -D + 0.035, false, false);
  box(leftNeon, 0.035, 0.03, D * 2 - 0.12, -W + 0.04, 0.035, 0, false, false);
  box(rightNeon, 0.035, 0.03, D * 2 - 0.12, W - 0.04, 0.035, 0, false, false);

  // ── 프런트 프레임 · 유리 · 네온 ────────────────────────────
  const frameMat = M({ color: 0x1e1a55, roughness: 0.42, metalness: 0.5 });
  box(frameMat, 0.14, H + 0.12, 0.16, -W - 0.03, H / 2, D + 0.02, true);
  box(frameMat, 0.14, H + 0.12, 0.16, W + 0.03, H / 2, D + 0.02, true);
  box(frameMat, W * 2 + 0.4, 0.16, 0.18, 0, H + 0.02, D + 0.02, true);
  box(frameMat, W * 2 + 0.4, 0.12, 0.18, 0, 0.03, D + 0.02);
  // v4.3: 투명 옆벽의 얇은 프레임 — 뒤 모서리 기둥 + 위·아래 옆 레일 (안이 시원하게 보이도록 얇게)
  box(frameMat, 0.12, H + 0.12, 0.12, -W - 0.05, H / 2, -D - 0.05, true);
  box(frameMat, 0.12, H + 0.12, 0.12, W + 0.05, H / 2, -D - 0.05, true);
  box(frameMat, 0.09, 0.07, D * 2 + 0.16, -W - 0.05, 0.015, 0);
  box(frameMat, 0.09, 0.07, D * 2 + 0.16, W + 0.05, 0.015, 0);
  box(frameMat, 0.07, 0.06, D * 2 + 0.16, -W - 0.05, H - 0.01, 0);
  box(frameMat, 0.07, 0.06, D * 2 + 0.16, W + 0.05, H - 0.01, 0);
  // 좌·우 LED 바 (청록 / 앰버)
  const ledL = neon(CONFIG.colors.neonCyan, 2.8, 0.3, 2.0, 0);
  const ledR = neon(CONFIG.colors.neonAmber, 2.8, 0.3, 2.0, Math.PI / 2);
  box(ledL, 0.055, H - 0.45, 0.05, -W - 0.115, H / 2 + 0.05, D + 0.06, false, false);
  box(ledR, 0.055, H - 0.45, 0.05, W + 0.115, H / 2 + 0.05, D + 0.06, false, false);
  // 상단 핑크 네온 링 (둥근 사각 프레임)
  const ringMat = neon(CONFIG.colors.neonPink, 3.0, 0.4, 1.5, 0);
  const RY = H + 0.14;
  box(ringMat, W * 2 + 0.5, 0.05, 0.05, 0, RY, D + 0.12, false, false);
  box(ringMat, W * 2 + 0.5, 0.05, 0.05, 0, RY, -D - 0.1, false, false);
  box(ringMat, 0.05, 0.05, D * 2 + 0.22, -W - 0.22, RY, 0.01, false, false);
  box(ringMat, 0.05, 0.05, D * 2 + 0.22, W + 0.22, RY, 0.01, false, false);

  // 유리 패널 (투명 + 반사)
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x9fd8ff, transparent: true, opacity: 0.10, roughness: 0.06, metalness: 0.1,
    clearcoat: 1.0, clearcoatRoughness: 0.05, reflectivity: 0.9,
    side: THREE.DoubleSide, depthWrite: false,
  });
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(W * 2, H + 0.04), glassMat);
  glass.position.set(0, H / 2 + 0.02, D + 0.068);
  scene.add(glass);
  // 유리 반사 글레어 스트릭 2줄
  const glareMat = new THREE.MeshBasicMaterial({ map: makeGlareTexture(), transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  for (const [gx, gy, gw, gh, rot] of [[-0.40, 0.98, 0.76, 0.43, 0], [0.50, 0.70, 0.52, 0.28, 0]]) {
    const streak = new THREE.Mesh(new THREE.PlaneGeometry(gw, gh), glareMat);
    streak.position.set(gx, gy, D + 0.072);
    streak.rotation.z = -0.5;
    scene.add(streak);
  }
  // 유리 테두리 얇은 시안 라인
  box(neon(CONFIG.colors.neonCyan, 1.4, 0.15, 1.2, 0.4), W * 2 - 0.06, 0.018, 0.02, 0, H - 0.04, D + 0.074, false, false);

  // ── v4.3: 셀카 거울 레이어 (전면 카메라 VideoTexture) ─────────
  //  · 뒷면 패널: 뒤 벽 바로 앞 → 선명하게 비친다 (배경 별하늘을 덮는다)
  //  · 정면 유리: 앞 유리 바로 뒤(앞) → opacity 0.14 반투명 거울 틴트만 (인형·조준 방해 X)
  const SELFIE_BACK_OPACITY = 0.96;
  const SELFIE_FRONT_OPACITY = 0.14;
  const selfieBackMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: SELFIE_BACK_OPACITY, depthWrite: false, side: THREE.DoubleSide });
  const selfieBack = new THREE.Mesh(new THREE.PlaneGeometry(W * 2 - 0.06, H - 0.06), selfieBackMat);
  selfieBack.position.set(0, H / 2, -D + 0.035);
  selfieBack.name = 'selfieBack'; selfieBack.renderOrder = 1; selfieBack.visible = false;
  cab.add(selfieBack);
  const selfieFrontMat = new THREE.MeshBasicMaterial({ color: 0xd6ecff, transparent: true, opacity: SELFIE_FRONT_OPACITY, depthWrite: false, side: THREE.DoubleSide });
  const selfieFront = new THREE.Mesh(new THREE.PlaneGeometry(W * 2 - 0.06, H - 0.02), selfieFrontMat);
  selfieFront.position.set(0, H / 2 + 0.02, D + 0.069);
  selfieFront.name = 'selfieFront'; selfieFront.renderOrder = 2; selfieFront.visible = false;
  scene.add(selfieFront);

  let selfieTex = null;
  /** v4.3: 영상 비율을 캐비닛 패널에 'cover'로 맞추고 좌우 반전(거울) — repeat.x = −rx, offset.x = ox + rx (rx=1이면 −1, 1) */
  function fitSelfieTexture(tex, vw, vh) {
    const planeAR = (W * 2 - 0.06) / (H - 0.06);
    const videoAR = (vw > 0 && vh > 0) ? (vw / vh) : planeAR;
    let rx = 1, ry = 1;
    if (videoAR < planeAR) ry = videoAR / planeAR;    // 세로 영상 → 위아래 크롭
    else rx = planeAR / videoAR;                      // 가로 영상 → 좌우 크롭
    const ox = (1 - rx) / 2, oy = (1 - ry) / 2;
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.repeat.set(-rx, ry);
    tex.offset.set(ox + rx, oy);
    tex.center.set(0, 0);
  }
  function createSelfieTexture(video) {
    const t = new THREE.VideoTexture(video);
    t.colorSpace = THREE.SRGBColorSpace;
    t.generateMipmaps = false;
    t.minFilter = THREE.LinearFilter;
    t.magFilter = THREE.LinearFilter;
    return t;
  }
  function setSelfieTexture(tex, vw = 0, vh = 0) {
    selfieTex = tex || null;
    if (selfieTex) {
      fitSelfieTexture(selfieTex, vw, vh);
      selfieBackMat.map = selfieTex; selfieBackMat.needsUpdate = true;
      selfieFrontMat.map = selfieTex; selfieFrontMat.needsUpdate = true;
      selfieBack.visible = true; selfieFront.visible = true;
    } else {
      selfieBackMat.map = null; selfieBackMat.needsUpdate = true;
      selfieFrontMat.map = null; selfieFrontMat.needsUpdate = true;
      selfieBack.visible = false; selfieFront.visible = false;
    }
  }
  function selfieInfo() {
    return {
      backVisible: selfieBack.visible, frontVisible: selfieFront.visible,
      backOpacity: selfieBackMat.opacity, frontOpacity: selfieFrontMat.opacity,
      hasMap: !!(selfieBackMat.map && selfieFrontMat.map),
      mirrorX: selfieTex ? +selfieTex.repeat.x.toFixed(3) : null,
      offsetX: selfieTex ? +selfieTex.offset.x.toFixed(3) : null,
      repeat: selfieTex ? [+selfieTex.repeat.x.toFixed(3), +selfieTex.repeat.y.toFixed(3)] : null,
      offset: selfieTex ? [+selfieTex.offset.x.toFixed(3), +selfieTex.offset.y.toFixed(3)] : null,
      planeAR: +((W * 2 - 0.06) / (H - 0.06)).toFixed(3),
      sideGlassOpacity: sideGlassMat.opacity,
      sideGlassNames: [sideGlassL.name, sideGlassR.name],
      shaftDepth: CH.shaftDepth || 1.0,
      chuteGlass: { opacity: chuteGlassMat.opacity, transparent: chuteGlassMat.transparent },
    };
  }

  // 헤더 네온 간판 (v3: 좁아진 캐비닛 폭에 맞춰 2.86×0.52 → 2.36×0.44 · 높이 H+0.42)
  box(M({ color: 0x120d34, roughness: 0.6, metalness: 0.3 }), W * 2 + 0.12, 0.44, 0.05, 0, H + 0.40, D + 0.2);
  const signMat = new THREE.MeshBasicMaterial({ map: makeSignTexture('다대포 인형가게'), transparent: true, depthWrite: false });
  const signPlane = new THREE.Mesh(new THREE.PlaneGeometry(W * 2, 0.42), signMat);
  signPlane.position.set(0, H + 0.40, D + 0.23);
  scene.add(signPlane);

  // ── 상단 레일 · 브리지 · 캐리지 · 케이블 ───────────────────
  const railMat = M({ color: 0x3a4170, roughness: 0.35, metalness: 0.8 });
  box(railMat, 0.06, 0.05, D * 2 - 0.12, -W + 0.1, C.railY, 0, false, false);
  box(railMat, 0.06, 0.05, D * 2 - 0.12, W - 0.1, C.railY, 0, false, false);
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(W * 2 - 0.12, 0.06, 0.1), M({ color: 0x7d8bb5, roughness: 0.3, metalness: 0.85 }));
  bridge.position.set(0, C.railY - 0.01, 0);
  bridge.castShadow = true;
  scene.add(bridge);

  const carriage = new THREE.Group();
  // v3: 좁아진 캐비닛에 맞춘 슬림 캐리지(0.26×0.15×0.22 → 0.20×0.12×0.17) · 눈부신 흰색 → 스틸 톤
  const cBody = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.12, 0.17), M({ color: 0x8f9cc0, roughness: 0.34, metalness: 0.7 }));
  cBody.castShadow = true;
  carriage.add(cBody);
  const cLed = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.03, 0.012), neon(CONFIG.colors.neonCyan, 2.4, 0.5, 4, 0));
  cLed.position.set(0, 0.01, 0.09);
  carriage.add(cLed);
  const cWheel = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.05, 14), railMat);
  cWheel.rotation.x = Math.PI / 2; cWheel.position.y = 0.062;
  carriage.add(cWheel);
  scene.add(carriage);

  const cableMat = M({ color: 0x343b63, roughness: 0.45, metalness: 0.7 });
  const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 1, 8), cableMat);
  cable.castShadow = true;
  scene.add(cable);

  const clawVis = buildClawVisual();
  scene.add(clawVis.group);

  // ── 상태 반영 함수 ─────────────────────────────────────────
  let goldenOn = false;
  let pulseT = 0;

  function setGolden(on) {
    if (goldenOn === on) return;
    goldenOn = on;
    const { metalMat, accentMat, glow1, glow2, goldenLight } = clawVis;
    if (on) {
      metalMat.color.set(0xf5b21a); metalMat.metalness = 0.85; metalMat.roughness = 0.24;
      metalMat.emissive.set(0xff8a00); metalMat.emissiveIntensity = 0.30;
      accentMat.color.set(0xffe27a); accentMat.emissive.set(0xffc83d); accentMat.emissiveIntensity = 1.0;
      glow1.visible = true; glow2.visible = true; goldenLight.intensity = 1.1;
    } else {
      metalMat.color.set(0xc9d4e8); metalMat.metalness = 0.92; metalMat.roughness = 0.26;
      metalMat.emissive.set(0x000000); metalMat.emissiveIntensity = 0;
      accentMat.color.set(0xff2e93); accentMat.emissive.set(0xff2e93); accentMat.emissiveIntensity = 0.45;
      glow1.visible = false; glow2.visible = false; goldenLight.intensity = 0;
    }
  }

  function pulseRing(color = 0x7cf6ff) {
    clawVis.pulseRing.material.color.set(color);
    clawVis.pulseRing.material.opacity = 0.9;
    clawVis.pulseRing.scale.setScalar(0.45);
    pulseT = 0.36;
  }

  const _cT = new THREE.Vector3(), _cB = new THREE.Vector3(), _cDir = new THREE.Vector3();
  const _q = new THREE.Quaternion();

  /**
   * 집게·캐리지·케이블 비주얼 동기화. claw = {x,y,z,open}
   * v4.2: claw.bounceY(접촉 반동, 위+) · claw.sagY(무게 처짐, 아래+) · claw.squeeze(감쌈 0~1) 반영
   */
  function syncClaw(claw, time = 0) {
    const pivotY = C.pivotY;                                  // v3: 2.845 하드코딩 → config (1.50)
    const S = CONFIG.claw.scale || 1;                         // v3: 케이블 하단 앵커도 허브 확대 배율만큼 내려온다
    const bounce = claw.bounceY || 0, sag = claw.sagY || 0;
    const ey = claw.y + bounce - sag;                         // v4.2: 반동(위) · 처짐(아래)
    bridge.position.z = claw.z;
    carriage.position.set(claw.x, C.railY - 0.085, claw.z);
    clawVis.group.position.set(claw.x, ey, claw.z);

    _cT.set(claw.x, pivotY, claw.z);
    _cB.set(claw.x, ey + 0.105 * S, claw.z);
    _cDir.copy(_cT).sub(_cB);
    const len = Math.max(0.08, _cDir.length());
    cable.position.copy(_cB).addScaledVector(_cDir, 0.5);
    _cDir.divideScalar(len);
    _q.setFromUnitVectors(UP, _cDir);
    cable.quaternion.copy(_q);
    cable.scale.set(1, len, 1);

    // 집게 다리 각도
    const K = CONFIG.claw;
    const ang = K.closeAngle + (K.openAngle - K.closeAngle) * claw.open;
    const sq = Math.max(0, Math.min(1, claw.squeeze || 0));
    for (let i = 0; i < clawVis.fingers.length; i++) {
      const f = clawVis.fingers[i];
      f.upper.rotation.x = -ang;
      // v4.2: 인형을 감쌀수록 끝 마디가 안쪽으로 파고들고, 덜컹·긴장으로 미세하게 떨린다
      const tremor = sq > 0.01 ? Math.sin(time * 46 + i * 2.1) * 0.022 * sq : 0;
      f.lower.rotation.x = K.curl + sq * (K.digCurl || 0) + tremor;
    }
  }

  /** 골든 모드일 때 글로우 숨쉬기 */
  function animateGolden(t, dt) {
    if (goldenOn) {
      const s = 1.18 + Math.sin(t * 5.2) * 0.12;
      clawVis.glow1.scale.set(s, s, 1);
      clawVis.goldenLight.intensity = 1.1 + Math.sin(t * 5.2) * 0.35;
    }
    if (pulseT > 0) {
      pulseT -= dt;
      const k = 1 - Math.max(0, pulseT) / 0.36;
      clawVis.pulseRing.scale.setScalar(0.45 + k * 1.5);
      clawVis.pulseRing.material.opacity = 0.9 * (1 - k);
    }
  }

  function resize(w, h) {
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    rig.setAspect(w / h);
  }

  /** v4.4: 월드 좌표 → 화면 CSS 픽셀 (PICKUP_WAIT 배출구 핫스팟·손 모션 위치용) */
  const _pv = new THREE.Vector3();
  function projectWorld(x, y, z) {
    camera.updateMatrixWorld(true);
    _pv.set(x, y, z).project(camera);
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    return {
      x: (_pv.x * 0.5 + 0.5) * w, y: (-_pv.y * 0.5 + 0.5) * h,
      ndcX: +_pv.x.toFixed(3), ndcY: +_pv.y.toFixed(3), w, h,
    };
  }

  /** v4.4: 아크릴 가드 검수용 상태 */
  function guardInfo() {
    const names = [];
    let panels = 0, edges = 0, opacity = null, height = null, matType = null, transparent = null;
    for (const n of ['chuteGuardBack', 'chuteGuardFront', 'chuteGuardLeft', 'chuteGuardRight']) {
      const m = scene.getObjectByName(n);
      if (!m) continue;
      names.push(n);
      if (m.material && m.material.type === 'MeshPhysicalMaterial') {
        panels++;
        opacity = +m.material.opacity.toFixed(2);
        matType = m.material.type;
        transparent = !!m.material.transparent;
        height = +(m.geometry.parameters ? m.geometry.parameters.height : GH).toFixed(3);
      }
    }
    for (const n of ['chuteGuardEdgeBack', 'chuteGuardEdgeFront', 'chuteGuardEdgeLeft', 'chuteGuardEdgeRight']) {
      if (scene.getObjectByName(n)) edges++;
    }
    const eb = scene.getObjectByName('chuteGuardEdgeBack');
    return {
      names, panels, edges, opacity, height, matType, transparent,
      edgeMaterial: eb && eb.material ? { type: eb.material.type, color: '#' + eb.material.color.getHexString(), emissive: '#' + eb.material.emissive.getHexString(), emissiveIntensity: eb.material.emissiveIntensity } : null,
      guardH: GH, guardT: GT,
      topY: +(GH + 0.015).toFixed(3),
    };
  }

  /** v4.5: PICKUP_WAIT 때 PRIZE 배출구 문 발광 링 켜기/끄기 */
  function setPrizeGlow(on) { prizeDoorGlow.visible = !!on; }

  /** v4.5: PRIZE 배출구 문(검은 네모 창) 실제 좌표·발광 링 상태 (검수용) */
  function prizeDoorInfo() {
    const PD = CH.prizeDoor || { xo: -0.05, y: -0.55, zo: 0.365, w: 0.74, h: 0.40, frameW: 0.78, frameH: 0.43 };
    return {
      center: [CH.x + PD.xo, PD.y, D + PD.zo],
      w: PD.w, h: PD.h, frameW: PD.frameW, frameH: PD.frameH,
      glowVisible: !!prizeDoorGlow.visible,
      glowOpacity: +prizeDoorGlow.material.opacity.toFixed(3),
      glowName: prizeDoorGlow.name,
      glowMat: prizeDoorGlow.material.type, blending: prizeDoorGlow.material.blending,
      glowScale: [+prizeDoorGlow.scale.x.toFixed(3), +prizeDoorGlow.scale.y.toFixed(3)],
      glowZ: +prizeDoorGlow.position.z.toFixed(3),
    };
  }

  /** v4.5: 얇아진 집게발 치수 실측 (열림·파지·닫힘 폭 + 각 부품 반지름) */
  function clawInfo() {
    const g = clawVis.group, fps = clawVis.fingers, K = CONFIG.claw;
    const saved = fps.map((f) => [f.upper.rotation.x, f.lower.rotation.x]);
    const measure = (open) => {
      const ang = K.closeAngle + (K.openAngle - K.closeAngle) * open;
      for (const f of fps) { f.upper.rotation.x = -ang; f.lower.rotation.x = K.curl; f.pivot.updateWorldMatrix(true, true); }
      const b = new THREE.Box3();
      for (const f of fps) b.expandByObject(f.pivot);
      return {
        width: +(b.max.x - b.min.x).toFixed(3), depth: +(b.max.z - b.min.z).toFixed(3),
        bottom: +(b.min.y - g.position.y).toFixed(3), top: +(b.max.y - g.position.y).toFixed(3),
      };
    };
    const open = measure(1), grip = measure(K.gripOpen), closed = measure(0);
    fps.forEach((f, i) => { f.upper.rotation.x = saved[i][0]; f.lower.rotation.x = saved[i][1]; f.pivot.updateWorldMatrix(true, true); });
    const radii = { arm: [], tip: [], pad: [] };
    for (const f of fps) {
      f.pivot.traverse((o) => {
        if (!o.isMesh || !o.geometry || !o.geometry.parameters) return;
        const p = o.geometry.parameters;
        if (o.name.startsWith('clawArm')) radii.arm.push(+p.radius.toFixed(4));
        else if (o.name.startsWith('clawTip')) radii.tip.push(+p.radius.toFixed(4));
        else if (o.name.startsWith('clawPad')) radii.pad.push(+p.radius.toFixed(4));
      });
    }
    return { scale: K.scale, openAngle: +(K.openAngle * 180 / Math.PI).toFixed(1), gripOpen: K.gripOpen, open, grip, closed, radii };
  }

  function update(dt, claw, time) {
    // 네온 미세 펄스
    for (const n of neonMats) {
      n.mat.emissiveIntensity = n.base * (1 + Math.sin(time * n.speed + n.phase) * n.amp * 0.35);
    }
    animateGolden(time, dt);
    if (prizeDoorGlow.visible) prizeDoorGlow.material.opacity = 0.44 + Math.sin(time * 4.4) * 0.22;
    // 탑다운 조준 시 상단 레일(브리지·캐리지·천장)이 시야를 가리지 않게 숨긴다
    const topView = rig.mode === 'top';
    bridge.visible = !topView;
    carriage.visible = !topView;
    ceiling.visible = !topView;
    rig.update(dt, claw);
  }

  function render() { renderer.render(scene, camera); }

  return {
    renderer, scene, camera, rig, canvas,
    setGolden, pulseRing, syncClaw, update, render, resize,
    glassMat, signMat,
    // v4.3: 셀카 거울 레이어
    createSelfieTexture, setSelfieTexture, selfieInfo,
    // v4.4: 아크릴 가드 · 화면 투영
    guardInfo, projectWorld,
    // v4.5: PRIZE 문 발광 링 · 얇아진 집게 치수
    setPrizeGlow, prizeDoorInfo, clawInfo,
  };
}

export default createStage;
