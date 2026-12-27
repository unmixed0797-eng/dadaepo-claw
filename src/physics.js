// T-010 「다대포 인형가게」 — cannon-es 물리 + 캐리지/케이블 진자/집게 파지
//
// 하이브리드 구조(ChatGPT 설계):
//  · 실제 충돌·회전·낙하·구르기  → cannon-es 월드 (인형 12개 + 바닥/벽/슈트)
//  · 캐리지 가감속·관성           → 직접 계산 (X·Z 레일)
//  · 케이블 진자 스윙             → 직접 계산 (θ̈ = -g/L·sinθ - γθ̇ - a/L·cosθ)
//  · 집게 3발 개폐                → 관절 각도(열림 66° ↔ 닫힘 14°) 애니메이션
//  · 파지(그립)                   → PointToPointConstraint + maxForce(악력)
//  · 성공/실패 판정·확률          → main.js (게임 규칙 계층)
//
// v4.2 물리 손맛(인간이 잡는 손맛):
//  · 조이스틱 가속·제동·관성 + 놓는 순간 케이블 '출렁' kick
//  · 인형 접촉 순간 반동(bounceY, 0.26s에 정확히 0) + 집게발 파고듦(squeeze)
//  · 들기 시작 무게 처짐 스프링(sagY, 0.15~0.25s) + 긴장 흔들림
//  · 캐리 중 인형이 이동 가속 반대쪽으로 기울며 좌우로 출렁(sway)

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
    // v4.3: 배출구 통로 전용 재질 — 아주 매끄럽고 반발 0 (인형이 통로 벽에 끼이거나 튕기지 않고 쓱 미끄러져 떨어진다)
    this.matChute = new CANNON.Material('chute');
    // v4.4: 배출구 아크릴 가드 전용 재질 — 매끄러운 플라스틱, 살짝 튕기지만 낮은 반발
    this.matGuard = new CANNON.Material('acrylic');
    this.world.addContactMaterial(new CANNON.ContactMaterial(this.matFloor, this.matDoll, { friction: 0.62, restitution: 0.10 }));
    this.world.addContactMaterial(new CANNON.ContactMaterial(this.matDoll, this.matDoll, { friction: 0.45, restitution: 0.14 }));
    this.world.addContactMaterial(new CANNON.ContactMaterial(this.matWall, this.matDoll, { friction: 0.35, restitution: 0.30 }));
    this.world.addContactMaterial(new CANNON.ContactMaterial(this.matChute, this.matDoll, { friction: 0.01, restitution: 0.01 }));
    this.world.addContactMaterial(new CANNON.ContactMaterial(this.matGuard, this.matDoll, { friction: 0.10, restitution: 0.16 }));
    this.guardBodies = [];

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
    // 케이블 진자 (v3: 낮아진 캐비닛 → 케이블 길이 L = pivotY − hub 높이 ≈ 0.46~0.70 m · v4.3: 대기 0.46 그대로, 하강 최저 1.19 m)
    this.cable = { len: CONFIG.cabinet.pivotY - CONFIG.claw.hoverY, thetaX: 0, thetaZ: 0, omegaX: 0, omegaZ: 0 };
    // 집게 상태
    this.claw = {
      x: CONFIG.claw.start.x, y: CONFIG.claw.hoverY, z: CONFIG.claw.start.z,
      open: 1,              // 1 = 활짝, 0 = 오므림
      targetOpen: 1,
      openSpeed: 1 / CONFIG.claw.openTime,
      // v4.2 물리 손맛 상태
      bounceY: 0, bounceT: -1, bounceAmp: 0,   // 접촉 반동(위쪽 +)
      sagY: 0, sagV: 0, liftT: -1,             // 무게 처짐 스프링(아래쪽 +) · LIFT 경과
      squeeze: 0, swayPhase: 0,                // 인형 감쌈 정도 0~1 · 캐리 출렁임 위상
    };
    this.grip = null;       // { constraint, doll, maxForce }
    this.contactTick = 0;
    // v4.2 검수용 통계
    this.feel = { bounces: 0, lifts: 0, bounceMax: 0, sagMax: 0, ax: 0, az: 0 };
    this._prevClawVel = new CANNON.Vec3();
    this._prevInput = { x: 0, z: 0 };   // 조이스틱을 놓는 순간을 감지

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
    // 5) 슈트 바닥(받이) — v4.3: 통로는 1.0 m 깊이까지 뚫려 있고, 인형은 y<collectY(−0.30)에서 수거된다
    const LIP = 0.012;   // v4.3: 통로 안쪽으로 12 mm 덧대어, 떨어지는 인형이 바닥 절단면(matFloor)이 아니라 매끄러운 matChute 와만 닿게 한다
    this._box(CH.halfX + LIP, 0.05, CH.halfZ + LIP, CH.x, -0.78, CH.z, this.matChute);
    // 6) 슈트 안쪽 벽 4면 (v4.3: matChute — 끼임·튕김 없이 미끄러져 떨어짐)
    this._box(0.04, 0.4, CH.halfZ + LIP * 2, hx0 - 0.04 + LIP, -0.40, CH.z, this.matChute);
    this._box(0.04, 0.4, CH.halfZ + LIP * 2, hx1 + 0.04 - LIP, -0.40, CH.z, this.matChute);
    this._box(CH.halfX + LIP * 2, 0.4, 0.04, CH.x, -0.40, hz0 - 0.04 + LIP, this.matChute);
    this._box(CH.halfX + LIP * 2, 0.4, 0.04, CH.x, -0.40, hz1 + 0.04 - LIP, this.matChute);

    // 7) v4.4: 배출구 아크릴 가드 충돌 벽 4면 — 구멍 테두리 둘레에 높이 guardH(0.27 m)로 서 있다.
    //    안쪽(뒤)·오른쪽·앞·왼쪽 모두 막아, 굴러오는 인형이 그냥 빠지지 않고 가드에 부딪힌다.
    //    위는 열려 있어, 집게가 인형을 높이 들어 구멍 중앙 위에서 떨어뜨리면 그대로 통로로 들어간다.
    const GH = CH.guardH || 0.27, GT = CH.guardT || 0.03;
    this.guardBodies = [
      this._box(GT / 2, GH / 2, CH.halfZ + GT, hx0 - GT / 2, GH / 2, CH.z, this.matGuard),      // 왼쪽
      this._box(GT / 2, GH / 2, CH.halfZ + GT, hx1 + GT / 2, GH / 2, CH.z, this.matGuard),      // 오른쪽 (더미 쪽)
      this._box(CH.halfX + GT, GH / 2, GT / 2, CH.x, GH / 2, hz0 - GT / 2, this.matGuard),      // 뒤쪽 — 안쪽(더미 쪽)
      this._box(CH.halfX + GT, GH / 2, GT / 2, CH.x, GH / 2, hz1 + GT / 2, this.matGuard),      // 앞쪽 (유리 쪽)
    ];
    this.guardBodies.forEach((b, i) => { b.userData = { guard: true, side: ['left', 'right', 'back', 'front'][i] }; });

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
      const ix = cmd.x || 0, iz = cmd.z || 0;
      const tvx = ix * K.maxSpeed, tvz = iz * K.maxSpeed;
      // v4.2: 같은 방향은 부드러운 가속, 방향 전환은 더 강한 제동, 손을 놓으면 관성으로 미끄러지며 정지
      const axis = (v, tv, inp) => {
        if (Math.abs(inp) < 0.02) {
          let nv = v * Math.exp(-K.inertia * dt);
          const br = (K.releaseBrake || 0) * dt;
          nv = nv > 0 ? Math.max(0, nv - br) : Math.min(0, nv + br);
          return Math.abs(nv) < (K.coastStop || 0.015) ? 0 : nv;
        }
        const dv = tv - v;
        const acc = (v * tv < 0) ? (K.brakeAccel || K.accel) : K.accel;
        const lim = acc * dt;
        return v + Math.max(-lim, Math.min(lim, dv));
      };
      c.vx = axis(c.vx, tvx, ix);
      c.vz = axis(c.vz, tvz, iz);
      // v4.2: 달리다 조이스틱을 놓는 순간 케이블이 '출렁' 하고 진행 방향으로 쏠린다
      const wasMoving = Math.hypot(this._prevInput.x, this._prevInput.z) > 0.35;
      const nowIdle = Math.abs(ix) < 0.02 && Math.abs(iz) < 0.02;
      if (wasMoving && nowIdle) {
        const sp = Math.hypot(c.vx, c.vz);
        if (sp > 0.10) {
          const kick = CONFIG.pendulum.sloshKick || 0;
          this.cable.omegaX += (c.vx / sp) * kick;
          this.cable.omegaZ += (c.vz / sp) * kick;
        }
      }
      this._prevInput.x = ix; this._prevInput.z = iz;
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

  /** v4.2: 화면에 보이는 집게 허브 높이 = 논리 높이 + 접촉 반동(위) − 무게 처짐(아래) */
  get clawEffY() { const k = this.claw; return k.y + k.bounceY - k.sagY; }

  // ── v4.2: 접촉 반동 · 무게 처짐 · 감쌈(파고듦) ───────────────────
  /** 인형에 닿는 순간 집게가 살짝 튀는 반동 — bounceTime(0.26s) 뒤 정확히 0 */
  startBounce(onContact = true) {
    const k = this.claw, K = CONFIG.claw;
    if (!onContact) { k.bounceT = -1; k.bounceY = 0; return; }
    k.bounceT = 0; k.bounceY = 0; k.bounceAmp = K.bounceAmp || 0.034;
    this.feel.bounces++; this.feel.bounceMax = 0;
  }

  /** 들어 올리기 시작 — 무게 처짐 스프링(초기 하강 속도)과 출렁임 위상을 리셋 */
  startLiftWeight() {
    const k = this.claw, K = CONFIG.claw;
    const w = K.liftSagFreq || 13, c = K.liftSagDamp || 10;
    const wd = Math.sqrt(Math.max(1, w * w - (c * c) / 4));
    k.liftT = 0;
    k.sagY = 0; k.sagV = (K.liftSag || 0.02) * wd;
    k.swayPhase = 0;    // sin(0)=0 — 출렁임이 제로에서 자연스럽게 시작
    this.feel.lifts++; this.feel.sagMax = 0;
  }

  /** 매 고정 스텝마다 — 반동·처짐 스프링·감쌈을 갱신 */
  updateFeel(dt) {
    const k = this.claw, K = CONFIG.claw;
    // 1) 접촉 반동 (위로 솟았다가 정확히 0으로 복귀)
    if (k.bounceT >= 0) {
      k.bounceT += dt;
      const u = k.bounceT / (K.bounceTime || 0.26);
      if (u >= 1) { k.bounceT = -1; k.bounceY = 0; }
      else {
        const s = Math.max(0, Math.sin(Math.PI * u));
        k.bounceY = k.bounceAmp * Math.pow(s, 0.85) * (1 - 0.25 * u);
      }
      if (k.bounceY > this.feel.bounceMax) this.feel.bounceMax = +k.bounceY.toFixed(4);
    }
    // 2) 무게 처짐 스프링 (LIFT 시작 후 약 0.6s 동안, 처짐은 0.15~0.25s 사이 최대)
    if (k.liftT >= 0) {
      if (k.liftT < 0.6) {
        k.liftT += dt;
        const w = K.liftSagFreq || 13, c = K.liftSagDamp || 10;
        const acc = -w * w * k.sagY - c * k.sagV;
        k.sagV += acc * dt;
        k.sagY += k.sagV * dt;
        if (k.sagY > this.feel.sagMax) this.feel.sagMax = +k.sagY.toFixed(4);
        if (k.liftT >= 0.6) { k.sagY = 0; k.sagV = 0; }
      } else { k.liftT = -1; k.sagY = 0; k.sagV = 0; }
    }
    // 3) 감쌈(집게발이 인형 양옆을 파고드는 정도) 0~1 — 그립이 있으면 1, 열면 0
    const want = this.grip ? 1 : (k.targetOpen < 0.8 ? 0.8 : 0);
    const rate = want > k.squeeze ? dt / (K.digTime || 0.16) : dt / 0.14;
    k.squeeze = want > k.squeeze ? Math.min(want, k.squeeze + rate) : Math.max(want, k.squeeze - rate);
  }

  /** v4.2: 캐리 중 인형의 기울기·출렁임 — 잡은 인형에 이동 가속 반대쪽 힘 + 주기적 미세 힘 */
  _applyCarryFeel(dt) {
    const cb = this.clawBody, k = this.claw, K = CONFIG.claw;
    const ax = Math.max(-6, Math.min(6, (cb.velocity.x - this._prevClawVel.x) / dt));
    const az = Math.max(-6, Math.min(6, (cb.velocity.z - this._prevClawVel.z) / dt));
    this._prevClawVel.set(cb.velocity.x, 0, cb.velocity.z);
    this.feel.ax = +ax.toFixed(3); this.feel.az = +az.toFixed(3);
    const g = this.grip;
    if (!g || !g.doll || !g.doll.body) return;
    const b = g.doll.body, m = b.mass;
    if (k.targetOpen >= 0.95) {
      // 출구 위에서 집게를 열면 흔들림이 빠르게 잠잠해지도록 감쇠 (수거 안정성)
      b.velocity.x *= Math.exp(-9 * dt);
      b.velocity.z *= Math.exp(-9 * dt);
      return;
    }
    const ramp = k.liftT >= 0 ? Math.max(0, Math.min(1, k.liftT / 0.16)) : 1;   // 들기 시작하며 서서히
    k.swayPhase += dt * Math.PI * 2 * (K.swayFreq || 1.7);
    const sa = (K.swayAccel || 1.05) * ramp;
    // 가속도 반대쪽 기울기 — 가속도는 ±2.4 m/s² 로 제한 (급정지 때만 살짝 더 기운다)
    const lim = (K.swayAccelMax || 2.4);
    const axc = Math.max(-lim, Math.min(lim, ax)), azc = Math.max(-lim, Math.min(lim, az));
    const fx = -m * axc * (K.swayGain || 1.5) + Math.sin(k.swayPhase) * m * sa;
    const fz = -m * azc * (K.swayGain || 1.5) + Math.cos(k.swayPhase * 0.85 + 0.6) * m * sa * 0.8;
    b.applyForce(new CANNON.Vec3(fx, 0, fz));
    // v4.2: 캐리 중 인형의 기울기 흔들림을 감쇠 — 공진으로 갈수록 커지지 않게 (살짝 기울며 흔들리는 정도)
    const kd = K.carrySpinDamp || 0;
    if (kd > 0) {
      const I = 0.4 * m * g.doll.radius * g.doll.radius;
      b.torque.x -= b.angularVelocity.x * I * kd;
      b.torque.z -= b.angularVelocity.z * I * kd;
    }
  }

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
    // v4.3: 케이블이 최대 1.19 m(pivot 1.99 − drop 0.80)까지 길어져도 수평 진폭은 v4.2와 동일하게 제한
    //       (v4.2 최대 수평 흔들림 = sin(24°) × 0.70 m ≈ 0.285 m · 대기 높이 L=0.46에서는 상한 미적용)
    let dx = L * Math.sin(cb.thetaX), dz = L * Math.sin(cb.thetaZ);
    const maxH = CONFIG.pendulum.maxHoriz || 0;
    const h = Math.hypot(dx, dz);
    if (maxH > 0 && h > maxH) { const sc = maxH / h; dx *= sc; dz *= sc; }
    k.x = c.x + dx;
    k.z = c.z + dz;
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
    body.allowSleep = false;   // v4.2: 쥐고 있는 동안은 잠들지 않게 (기울기·출렁임 힘이 계속 먹도록)
    this._prevClawVel.set(this.clawBody.velocity.x, 0, this.clawBody.velocity.z);
    this.claw.swayPhase = 0;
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
    try { g.doll.body.allowSleep = true; g.doll.body.wakeUp(); } catch (e) { /* ignore */ }
    this.grip = null;
    return g.doll;
  }

  // ── 고정 스텝 ────────────────────────────────────────────────
  step(dt) {
    // 키네마틱 집게 본체: 속도를 주어 목표 위치로 이동시킨다
    // (v4.2: 보이는 높이 = 논리 높이 + 반동 − 처짐 → 인형도 처짐·반동을 함께 탄다)
    const cb = this.clawBody, k = this.claw;
    if (cb.sleepState !== 0) cb.wakeUp();
    const effY = k.y + k.bounceY - k.sagY;
    cb.velocity.set((k.x - cb.position.x) / dt, (effY - cb.position.y) / dt, (k.z - cb.position.z) / dt);
    this._applyCarryFeel(dt);
    this.world.step(dt);
    this.contactTick++;
  }

  /** v4.2: 검수·디버그용 손맛 상태 */
  feelSnapshot() {
    const k = this.claw;
    let heldTilt = 0, tiltX = 0, tiltZ = 0;
    if (this.grip && this.grip.doll) {
      const q = this.grip.doll.body.quaternion;
      const up = q.vmult(new CANNON.Vec3(0, 1, 0));
      heldTilt = +(Math.acos(Math.max(-1, Math.min(1, up.y))) * 180 / Math.PI).toFixed(1);
      tiltX = +up.x.toFixed(3); tiltZ = +up.z.toFixed(3);
    }
    return {
      bounceY: +k.bounceY.toFixed(4), sagY: +k.sagY.toFixed(4), liftT: +k.liftT.toFixed(3),
      squeeze: +k.squeeze.toFixed(3), swayPhase: +k.swayPhase.toFixed(2),
      bounces: this.feel.bounces, lifts: this.feel.lifts, bounceMax: this.feel.bounceMax, sagMax: this.feel.sagMax,
      heldTilt, tiltX, tiltZ,
    };
  }

  /** v4.4: 아크릴 가드 물리 상태 (검수용) */
  guardPhysicsInfo() {
    const CH2 = CONFIG.chute;
    return {
      count: this.guardBodies.length,
      guards: this.guardBodies.map((b) => {
        const s = b.shapes[0];
        return {
          side: b.userData ? b.userData.side : null,
          material: b.material && b.material.name,
          half: s && s.halfExtents ? [+s.halfExtents.x.toFixed(3), +s.halfExtents.y.toFixed(3), +s.halfExtents.z.toFixed(3)] : null,
          pos: [+b.position.x.toFixed(3), +b.position.y.toFixed(3), +b.position.z.toFixed(3)],
          topY: s && s.halfExtents ? +(b.position.y + s.halfExtents.y).toFixed(3) : null,
        };
      }),
      chute: { ...CH2 },
    };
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
