// T-010 「다대포 인형가게」 — cannon-es 물리 + 캐리지/케이블 진자/집게 파지
//
// 하이브리드 구조(ChatGPT 설계):
//  · 실제 충돌·회전·낙하·구르기  → cannon-es 월드 (인형 12개 + 바닥/벽/슈트)
//  · 캐리지 가감속·관성           → 직접 계산 (X·Z 레일)
//  · 케이블 진자 스윙             → 직접 계산 (θ̈ = -g/L·sinθ - γθ̇ - a/L·cosθ)
//  · 집게 3발 개폐                → 관절 각도(열림 66° ↔ 닫힘 14°) 애니메이션
//  · 파지(그립)                   → PointToPointConstraint + maxForce(악력)
//  · 성공/실패 판정·확률          → main.js (게임 규칙 계층)

import * as CANNON from 'cannon-es';
import { CONFIG } from './config.js';

const CH = CONFIG.chute;

export class ClawSim {
  constructor() {
    const P = CONFIG.physics;
    this.world = new CANNON.World({ gravity: new CANNON.Vec3(0, P.gravity, 0) });
    this.world.broadphase = new CANNON.SAPBroadphase(this.world);
    this.world.allowSleep = true;
    this.world.solver.iterations = P.iterations;
    this.world.defaultContactMaterial.friction = 0.5;
    this.world.defaultContactMaterial.restitution = 0.12;
    this.world.defaultContactMaterial.contactEquationStiffness = 1e7;
    this.world.defaultContactMaterial.contactEquationRelaxation = 4;

    this.matFloor = new CANNON.Material('floor');
    this.matDoll = new CANNON.Material('doll');
    this.matWall = new CANNON.Material('wall');
    this.world.addContactMaterial(new CANNON.ContactMaterial(this.matFloor, this.matDoll, { friction: 0.62, restitution: 0.10 }));
    this.world.addContactMaterial(new CANNON.ContactMaterial(this.matDoll, this.matDoll, { friction: 0.45, restitution: 0.14 }));
    this.world.addContactMaterial(new CANNON.ContactMaterial(this.matWall, this.matDoll, { friction: 0.35, restitution: 0.30 }));

    this.dollSeq = 0;
    this.dolls = [];

    // 키네마틱 집게 본체 (충돌 없음 — 파지 판정은 게임 로직 + 구속으로)
    // ※ allowSleep=false 필수: 잠들면 integrate()가 건너뛰어 피벗이 클러에 따라오지 않는다
    this.clawBody = new CANNON.Body({ type: CANNON.Body.KINEMATIC, mass: 0, allowSleep: false });
    this.clawBody.collisionFilterGroup = 0;
    this.clawBody.collisionFilterMask = 0;
    this.clawBody.addShape(new CANNON.Sphere(0.14 * CONFIG.claw.scale));   // v3: 집게 확대 배율만큼 파지 기준 구도 확대
    this.clawBody.position.set(CONFIG.claw.start.x, CONFIG.claw.hoverY, CONFIG.claw.start.z);
    this.world.addBody(this.clawBody);
    this._prevClawBodyPos = new CANNON.Vec3().copy(this.clawBody.position);

    // 캐리지(X·Z 레일)
    this.carriage = {
      x: CONFIG.claw.start.x, z: CONFIG.claw.start.z,
      vx: 0, vz: 0, ax: 0, az: 0,
    };
    // 케이블 진자 (v3: 낮아진 캐비닛 → 케이블 길이 L = pivotY − hub 높이 ≈ 0.46~0.70 m)
    this.cable = { len: CONFIG.cabinet.pivotY - CONFIG.claw.hoverY, thetaX: 0, thetaZ: 0, omegaX: 0, omegaZ: 0 };
    // 집게 상태
    this.claw = {
      x: CONFIG.claw.start.x, y: CONFIG.claw.hoverY, z: CONFIG.claw.start.z,
      open: 1,              // 1 = 활짝, 0 = 오므림
      targetOpen: 1,
      openSpeed: 1 / CONFIG.claw.openTime,
    };
    this.grip = null;       // { constraint, doll, maxForce }
    this.contactTick = 0;

    this.buildStatics();
  }

  // ── 정적 충돌체 ──────────────────────────────────────────────
  _box(hx, hy, hz, x, y, z, material = this.matFloor) {
    const body = new CANNON.Body({ mass: 0, material });
    body.addShape(new CANNON.Box(new CANNON.Vec3(hx, hy, hz)));
    body.position.set(x, y, z);
    this.world.addBody(body);
    return body;
  }

  buildStatics() {
    const W = CONFIG.cabinet.halfW, D = CONFIG.cabinet.halfD, H = CONFIG.cabinet.height;
    const T = 0.5;                          // 바닥/벽 두께
    // 바닥 (출구 슈트 구멍은 비워 둔다): 구멍 x[-1.30,-0.66] z[0.62,1.24]
    const hx0 = CH.x - CH.halfX, hx1 = CH.x + CH.halfX;
    const hz0 = CH.z - CH.halfZ, hz1 = CH.z + CH.halfZ;
    // 1) 구멍 오른쪽 (x: hx1 → W)
    this._box((W - hx1) / 2, T, D, (W + hx1) / 2, -T, 0);
    // 2) 구멍 왼쪽 얇은 조각 (x: -W → hx0)
    this._box((hx0 + W) / 2, T, D, (-W + hx0) / 2, -T, 0);
    // 3) 구멍 뒤쪽 (x: hx0→hx1, z: -D→hz0)
    this._box(CH.halfX, T, (hz0 + D) / 2, CH.x, -T, (-D + hz0) / 2);
    // 4) 구멍 앞쪽 얇은 턱 (z: hz1→D)
    this._box(CH.halfX, T, (D - hz1) / 2, CH.x, -T, (D + hz1) / 2);
    // 5) 슈트 바닥(받이)
    this._box(CH.halfX, 0.05, CH.halfZ, CH.x, -0.78, CH.z, this.matFloor);
    // 6) 슈트 안쪽 벽 4면 (인형이 구멍으로 굴러 들어오도록 깔때기 느낌)
    this._box(0.04, 0.4, CH.halfZ, hx0 - 0.04, -0.40, CH.z, this.matWall);
    this._box(0.04, 0.4, CH.halfZ, hx1 + 0.04, -0.40, CH.z, this.matWall);
    this._box(CH.halfX, 0.4, 0.04, CH.x, -0.40, hz0 - 0.04, this.matWall);
    this._box(CH.halfX, 0.4, 0.04, CH.x, -0.40, hz1 + 0.04, this.matWall);

    // 벽 4면
    const wy = H / 2;
    this._box(W + 0.2, wy + 0.2, 0.08, 0, wy, -D - 0.08, this.matWall);
    this._box(0.08, wy + 0.2, D + 0.2, -W - 0.08, wy, 0, this.matWall);
    this._box(0.08, wy + 0.2, D + 0.2, W + 0.08, wy, 0, this.matWall);
    this._box(W + 0.2, wy + 0.2, 0.08, 0, wy, D + 0.08, this.matWall);
    // 천장
    this._box(W + 0.2, 0.05, D + 0.2, 0, H + 0.1, 0, this.matWall);
  }

  // ── 인형 추가/제거 ───────────────────────────────────────────
  addDoll(type, x, z, y = null, rotY = Math.random() * Math.PI * 2) {
    const r = CONFIG.dollRadius[type];
    const body = new CANNON.Body({
      mass: CONFIG.dollMass[type],
      material: this.matDoll,
      linearDamping: CONFIG.physics.dollLinearDamping,
      angularDamping: CONFIG.physics.dollAngularDamping,
      allowSleep: true,
      sleepSpeedLimit: 0.15,
      sleepTimeLimit: 0.8,
    });
    body.addShape(new CANNON.Sphere(r));
    body.position.set(x, y == null ? r + 0.02 : y, z);
    body.quaternion.setFromEuler(0, rotY, 0);
    this.world.addBody(body);
    const doll = { id: ++this.dollSeq, type, body, radius: r, collected: false, mesh: null, held: false };
    this.dolls.push(doll);
    return doll;
  }

  removeDoll(doll) {
    if (!doll) return;
    if (this.grip && this.grip.doll === doll) this.releaseGrip();
    try { this.world.removeBody(doll.body); } catch (e) { /* 이미 제거됨 */ }
    const i = this.dolls.indexOf(doll);
    if (i >= 0) this.dolls.splice(i, 1);
  }

  /** 인형이 출구 슈트(구멍) 안으로 들어갔는지 */
  isInChute(doll) {
    const p = doll.body.position;
    return Math.abs(p.x - CH.x) <= CH.halfX + 0.02 && Math.abs(p.z - CH.z) <= CH.halfZ + 0.02 && p.y < CH.collectY;
  }

  // ── 캐리지 이동 ──────────────────────────────────────────────
  clampCarriage() {
    const c = this.carriage, K = CONFIG.claw;
    if (c.x < K.xMin) { c.x = K.xMin; c.vx = Math.max(0, c.vx) * 0.2; }
    if (c.x > K.xMax) { c.x = K.xMax; c.vx = Math.min(0, c.vx) * 0.2; }
    if (c.z < K.zMin) { c.z = K.zMin; c.vz = Math.max(0, c.vz) * 0.2; }
    if (c.z > K.zMax) { c.z = K.zMax; c.vz = Math.min(0, c.vz) * 0.2; }
  }

  /**
   * cmd:
   *  {type:'input', x, z}               플레이어 조이스틱 (관성·가속 제한)
   *  {type:'lock'}                      입력 잠금 (남은 관성은 감쇠)
   *  {type:'seek', x, z, speed}         출구로 자동 이동
   *  {type:'stop'}                      즉시 정지
   */
  updateCarriage(dt, cmd) {
    const c = this.carriage, K = CONFIG.claw;
    const prevVx = c.vx, prevVz = c.vz;
    if (cmd.type === 'input') {
      const tvx = cmd.x * K.maxSpeed, tvz = cmd.z * K.maxSpeed;
      c.vx += Math.max(-K.accel * dt, Math.min(K.accel * dt, tvx - c.vx));
      c.vz += Math.max(-K.accel * dt, Math.min(K.accel * dt, tvz - c.vz));
      if (Math.abs(cmd.x) < 0.02) c.vx *= Math.exp(-K.inertia * dt);
      if (Math.abs(cmd.z) < 0.02) c.vz *= Math.exp(-K.inertia * dt);
    } else if (cmd.type === 'lock') {
      c.vx *= Math.exp(-6 * dt);
      c.vz *= Math.exp(-6 * dt);
    } else if (cmd.type === 'stop') {
      c.vx = c.vz = 0;
    } else if (cmd.type === 'seek') {
      const dx = cmd.x - c.x, dz = cmd.z - c.z;
      const dist = Math.hypot(dx, dz);
      const sp = cmd.speed;
      let tvx = 0, tvz = 0;
      if (dist > 0.004) {
        const want = Math.min(sp, dist * 2.4 + 0.06);
        tvx = (dx / dist) * want;
        tvz = (dz / dist) * want;
      }
      const lim = K.accel * 1.15 * dt;
      c.vx += Math.max(-lim, Math.min(lim, tvx - c.vx));
      c.vz += Math.max(-lim, Math.min(lim, tvz - c.vz));
    }
    c.x += c.vx * dt;
    c.z += c.vz * dt;
    this.clampCarriage();
    c.ax = (c.vx - prevVx) / dt;
    c.az = (c.vz - prevVz) / dt;
    return cmd.type === 'seek' ? Math.hypot(cmd.x - c.x, cmd.z - c.z) : 0;
  }

  // ── 집게 높이 (하강·상승) ────────────────────────────────────
  /** targetY 까지 speed 로 이동. 도착하면 true */
  moveClawY(dt, targetY, speed) {
    const k = this.claw;
    const dy = targetY - k.y;
    const step = speed * dt;
    if (Math.abs(dy) <= step) { k.y = targetY; return true; }
    k.y += Math.sign(dy) * step;
    return false;
  }

  /** 이동 완료 후 진자 위치 재반영 */
  syncClaw() { this._applyClawPosition(); }

  // ── 케이블 진자 스윙 ─────────────────────────────────────────
  /** swirl: 조이스틱을 빙빙 돌릴 때의 각속도(0~1) → 스윙 가속 보너스 */
  updatePendulum(dt, damping = CONFIG.pendulum.dampingAim, swirl = 0, swirlDir = { x: 0, z: 0 }) {
    const P = CONFIG.pendulum, cb = this.cable, c = this.carriage;
    const L = Math.max(0.2, cb.len);            // v3: 짧아진 케이블(0.46~0.70) 대응
    
    const k = P.g / L;
    // θ̈ = -(g/L) sinθ - γθ̇ - (a/L) cosθ
    let ax = Math.max(-8, Math.min(8, c.ax)), az = Math.max(-8, Math.min(8, c.az));
    if (swirl > 0.01 && swirlDir) {
      ax += (swirlDir.x || 0) * swirl * P.swirlBoost * 14;
      az += (swirlDir.z || 0) * swirl * P.swirlBoost * 14;
    }
    const accX = -k * Math.sin(cb.thetaX) - damping * cb.omegaX - (ax / L) * Math.cos(cb.thetaX);
    const accZ = -k * Math.sin(cb.thetaZ) - damping * cb.omegaZ - (az / L) * Math.cos(cb.thetaZ);
    cb.omegaX += accX * dt;
    cb.omegaZ += accZ * dt;
    cb.thetaX += cb.omegaX * dt;
    cb.thetaZ += cb.omegaZ * dt;
    const m = P.maxAngle;
    if (cb.thetaX > m) { cb.thetaX = m; cb.omegaX *= -0.25; }
    if (cb.thetaX < -m) { cb.thetaX = -m; cb.omegaX *= -0.25; }
    if (cb.thetaZ > m) { cb.thetaZ = m; cb.omegaZ *= -0.25; }
    if (cb.thetaZ < -m) { cb.thetaZ = -m; cb.omegaZ *= -0.25; }
    // 케이블 길이는 상단 고정점 ~ 허브까지
    cb.len = Math.max(0.2, CONFIG.cabinet.pivotY - this.claw.y);
    this._applyClawPosition();
  }

  _applyClawPosition() {
    const cb = this.cable, c = this.carriage, k = this.claw;
    const L = Math.max(0.2, CONFIG.cabinet.pivotY - k.y);
    k.x = c.x + L * Math.sin(cb.thetaX);
    k.z = c.z + L * Math.sin(cb.thetaZ);
    // 벽을 뚫지 않도록 제한 — v3: 커진 집게(벌림 반경 ≈0.53)가 벽·유리에 닿지 않게 wallMargin 만큼 안쪽
    const M = CONFIG.claw.wallMargin;
    const W = CONFIG.cabinet.halfW - M, D = CONFIG.cabinet.halfD - M;
    k.x = Math.max(-W, Math.min(W, k.x));
    k.z = Math.max(-D, Math.min(D, k.z));
  }

  // ── 집게 개폐 ────────────────────────────────────────────────
  setClawOpen(target) { this.claw.targetOpen = target; }

  updateClawOpen(dt) {
    const k = this.claw;
    const rate = 1 / CONFIG.claw.closeTime;
    if (k.open < k.targetOpen) k.open = Math.min(k.targetOpen, k.open + rate * dt);
    else if (k.open > k.targetOpen) k.open = Math.max(k.targetOpen, k.open - (1 / CONFIG.claw.openTime) * dt);
  }

  // ── 파지(그립) ───────────────────────────────────────────────
  /**
   * 인형을 집게에 건다.
   * @param doll 대상 인형
   * @param maxForce 악력(뉴턴) — 실패 시에도 약하게 걸어 두었다가 slip 시점에 놓는다
   */
  attachGrip(doll, maxForce) {
    this.releaseGrip();
    const r = doll.radius;
    const body = doll.body;
    body.wakeUp();
    // 인형 '머리 위쪽'을 잡는 것처럼 → 진자처럼 흔들리는 연출
    const localAnchor = new CANNON.Vec3(0, r * 0.55, 0);
    const worldAnchor = body.pointToWorldFrame(localAnchor);
    const pivotB = localAnchor;
    const clawPos = this.clawBody.position;
    // 수평 오차와 무관하게 집게 축 바로 아래로 살짝 낚아채듯 끌어모은다
    const pivotA = new CANNON.Vec3(0, worldAnchor.y - clawPos.y, 0);
    const constraint = new CANNON.PointToPointConstraint(this.clawBody, pivotA, body, pivotB, maxForce);
    this.world.addConstraint(constraint);
    this.grip = { constraint, doll, maxForce };
    doll.held = true;
    return this.grip;
  }

  setGripForce(maxForce) {
    if (!this.grip) return;
    this.grip.maxForce = maxForce;
    this.grip.constraint.maxForce = maxForce;
  }

  releaseGrip() {
    if (!this.grip) return null;
    const g = this.grip;
    this.world.removeConstraint(g.constraint);
    g.doll.held = false;
    this.grip = null;
    return g.doll;
  }

  // ── 고정 스텝 ────────────────────────────────────────────────
  step(dt) {
    // 키네마틱 집게 본체: 속도를 주어 목표 위치로 이동시킨다
    const cb = this.clawBody, k = this.claw;
    if (cb.sleepState !== 0) cb.wakeUp();
    cb.velocity.set((k.x - cb.position.x) / dt, (k.y - cb.position.y) / dt, (k.z - cb.position.z) / dt);
    this.world.step(dt);
    this.contactTick++;
  }

  /** 모든 인형의 현재 위치(디버그/테스트용) */
  snapshotDolls() {
    return this.dolls.map((d) => ({
      id: d.id, type: d.type, held: d.held, collected: d.collected,
      x: +d.body.position.x.toFixed(3), y: +d.body.position.y.toFixed(3), z: +d.body.position.z.toFixed(3),
    }));
  }
}

export default ClawSim;
