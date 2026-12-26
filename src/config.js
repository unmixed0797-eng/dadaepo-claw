// T-010 「다대포 인형가게」 — 3D 인형뽑기 프로토타입 공통 상수
// 4개 AI(제미나이 · ChatGPT · 클로드 · 그록) 통합 설계값을 한 곳에 모은 파일.
//
// v3.0 (황준석 님 직접 플레이 피드백 2종)
//  ① 거대 집게: 허브·3발 팔·벌림 반경·끝 고무 패드를 통째로 claw.scale(2.0×) 확대
//  ② 미니 캐비닛: 내부 X·Z −30%, 높이 Y 55%(3.2 → 1.76 m) — 레일·케이블·카메라·조명 전부 재조정

export const CONFIG = {
  appName: '다대포 인형가게',
  version: '4.1.0',   // v4.1: 게임 소개·개인정보처리방침·이용약관·문의 페이지 + 사진 삭제 안전장치
  storageKey: 't010_dadepo_claw_v1',

  // ── v4: 내 사진으로 인형 만들기 (100% 브라우저 로컬 · 서버 전송 0) ─────────
  custom: {
    photoW: 384,          // 3:4 세로 크롭, 긴 변 512px
    photoH: 512,
    quality: 0.85,        // toDataURL('image/jpeg', 0.85) — 아이폰 Safari WebP 인코딩 미지원 대비 JPEG
    nameMax: 14,          // 이름 최대 글자 수
    dbName: 't010_dadepo_custom',
    lsKey: 't010_dadepo_custom_v1',
    shareFirst: true,     // navigator.share({ files }) 우선 → <a download> → 길게 눌러 저장 폴백
    inAppRe: 'KAKAOTALK|Instagram|FBAN|FBAV',
  },

  // ── 캐비닛 치수 (내부 바닥 중앙 = 원점, 정면 유리 = +Z) ──────────────
  // v2: halfW 1.6 · halfD 1.4 · height 3.2 · railY 2.98 · pivotY 2.84
  cabinet: {
    halfW: 1.12,     // 내부 X 반폭  (1.6 → 1.12 : −30%)
    halfD: 0.98,     // 내부 Z 반깊이 (1.4 → 0.98 : −30%)
    height: 1.76,    // 내부 높이    (3.2 → 1.76 : 55% · 절반 수준)
    railY: 1.64,     // 상단 레일 높이 (2.98 → 1.64)
    pivotY: 1.50,    // 케이블 상단 고정점 높이 (2.84 → 1.50)
  },

  // ── 출구 슈트(구멍) : 앞쪽 왼편 ──────────────────────────────────
  // v2: { x:-0.98, z:0.93, halfX:0.32, halfZ:0.31 } → 좁아진 캐비닛 안에 맞춰 이동.
  //  크기(halfX/halfZ)는 인형 지름(0.54)보다 넉넉하게 유지해 출구에 자연스럽게 쏙 빠지도록.
  chute: { x: -0.56, z: 0.40, halfX: 0.32, halfZ: 0.31, collectY: 0.30 },

  // ── 집게 · 캐리지 ───────────────────────────────────────────────
  // v3: 집게 전체(허브+3발+패드)를 claw.scale 배로. 벌림각 66°→72°로 넓혀
  //     열렸을 때 지름 ≈1.06 m(인형 2마리 폭), 닫히면 인형을 푹 감싸 쥔다.
  claw: {
    scale: 2.0,          // v3: 집게 비주얼·충돌 반경 확대 배율 (1.0 → 2.0)
    xMin: -0.58, xMax: 0.58, zMin: -0.44, zMax: 0.44,   // v2: ±1.05 / −0.92~1.02
    wallMargin: 0.52,    // 진자 흔들림 시 집게 중심이 벽에서 떨어질 최소 거리(벌림 반경 0.53 − 여유)
    hoverY: 1.04,        // v2: 2.26 → 1.58 → v3 1.04 (낮아진 천장에 맞춘 대기 높이)
    dropY: 0.80,         // 하강 최저 허브 높이 (닫힌 패드가 인형 중심 0.23~0.27을 감싼다)
    start: { x: 0.16, z: -0.14 },
    maxSpeed: 0.62,      // m/s (좁아진 레일 폭에 맞춘 속도)
    accel: 1.5,
    inertia: 1.6,        // 조이스틱을 놓았을 때 속도 감쇠
    dropSpeed: 0.42,      // v3: 하강 거리 0.24 m (1.04→0.80)를 약 0.57초에 — v2(0.94 m/1.6 = 0.59초)와 같은 호흡
    liftSpeed: 0.40,
    swingSpeed: 0.62,
    openAngle: 72 * Math.PI / 180,   // v2: 66°
    closeAngle: 14 * Math.PI / 180,
    gripOpen: 0.58,      // 인형을 만났을 때 멈추는 open 값(패드가 인형 표면 r≈0.27에 닿는 각도 48°)
    curl: 0.85,          // 집게 발 끝 굽힘
    closeTime: 0.42,
    openTime: 0.22,
    grabReach: 0.62,     // 이 수평 거리 안의 인형을 집게 후보로 본다
  },

  // ── 케이블 진자 스윙 ────────────────────────────────────────────
  pendulum: {
    g: 9.81,
    dampingAim: 1.5,
    dampingCarry: 0.7,
    dampingSeek: 2.8,
    dampingRelease: 8.0, // 출구 위에서 낙하 직전 빠르게 멎도록
    maxAngle: 24 * Math.PI / 180,   // v2: 28° → 짧아진 케이블(L 0.46~0.70)에 맞춰 흔들림 폭 조정
    swirlBoost: 0.55,    // 조이스틱 빙빙 회전 → 스윙 가속 보너스
  },

  // ── cannon-es 물리 ──────────────────────────────────────────────
  physics: {
    gravity: -9.81,
    fixedStep: 1 / 60,
    iterations: 12,
    dollLinearDamping: 0.22,
    dollAngularDamping: 0.5,
  },

  // ── 원한 풀이 확률 밸런스 ───────────────────────────────────────
  // v3: 집게 벌림 반경이 0.24 → 0.53으로 커진 만큼 판정 반경도 넓힘
  aim: {
    perfectDist: 0.20,   // 수평 오차 ≤ 0.20 → 정조준 (v2: 0.14)
    slightDist: 0.40,    // ≤ 0.40 → 살짝 어긋남 (v2: 0.32)
    farDist: 0.62,       // ≤ 0.62 → 크게 어긋남 (v2: 0.54)
    luckyRange: 0.82,    // 여기까지 '행운의 걸림' 후보 (v2: 0.74)
    aimMaxY: 1.10,       // 이 높이 위의 인형은 조준 대상에서 제외 (v2: 1.15)
    chances: { perfect: 0.80, slight: 0.50, far: 0.20, miss: 0.04 },
  },
  pity: {
    failsForGolden: 3,   // 3연속 실패 → 원한 게이지 100% → 다음 시도 100%
  },
  doubleCatch: {
    window: 0.40,        // 잡는 순간부터 0.40초 안에 재입력
    gripBonus: 1.4,
  },

  // ── 인형 4종 ───────────────────────────────────────────────────
  dollRadius: { pobi: 0.27, mungchi: 0.27, dori: 0.275, nok: 0.26 },
  dollMass: { pobi: 0.24, mungchi: 0.19, dori: 0.28, nok: 0.16 },
  dollSpawnWeights: { pobi: 0.34, mungchi: 0.30, dori: 0.22, nok: 0.14 },

  // 초기 인형 9개 배치 [type, x, z, y?] — v3: 아담해진 바닥(2.24×1.96)에 서로 맞닿게
  //  · 뒷줄 4 · 가운데줄 3(주로 오른쪽) · 앞줄 2 + 맨 위에 얹힌 1 = 9
  //  · 출구 슈트(앞 왼쪽) 주변은 인형 반지름만큼 비워 둔다
  initialDolls: [
    ['pobi', -0.84, -0.66],
    ['mungchi', -0.27, -0.65],
    ['dori', 0.29, -0.66],
    ['nok', 0.855, -0.64],
    ['pobi', 0.10, -0.08],
    ['mungchi', 0.66, -0.10],
    ['dori', 0.28, 0.48],
    ['nok', 0.84, 0.52],
    ['mungchi', -0.02, -0.36, 0.74],
  ],

  // ── 시작 자원 ──────────────────────────────────────────────────
  economy: {
    startCoins: 10,
    refillAmount: 10,   // 무료 코인 무제한 리필 버튼
  },

  // ── 조명 (v3: 낮아진 캐비닛에 맞춰 높이·세기 재조정) ───────────
  lights: {
    hemiSky: '#3A2B6B', hemiGround: '#12101A', hemiIntensity: 0.75,
    spotColor: '#FFF6E5', spotIntensity: 16, spotPos: [0, 1.95, 0.25], spotTarget: [0, 0.2, 0],
    spotAngle: 0.86, spotPenumbra: 0.7, spotDecay: 1.55, shadowSize: 1024,
    rimColor: '#7CF6FF', rimIntensity: 4, rimPos: [0, 0.95, -0.62], rimDistance: 4.2,
    signColor: '#FF2E93', signIntensity: 3.5, signPos: [0, 1.85, 1.0], signDistance: 3.6,
    leftColor: '#00F0FF', leftIntensity: 2.6, leftPos: [-1.0, 1.05, 0.45],
    rightColor: '#FFB800', rightIntensity: 2.6, rightPos: [1.0, 1.05, 0.45],
    fillColor: '#FFFFFF', fillIntensity: 3.4, fillPos: [0, 1.35, 2.0], fillDistance: 6,
  },

  colors: {
    bg: '#090814',
    neonPink: '#FF2E93',
    neonCyan: '#00F0FF',
    neonAmber: '#FFB800',
    golden: '#FFD23F',
  },

  // ── 카메라 3종 (landscape 기준, portrait는 scene.js에서 보정) ─────
  camera: {
    fovMin: 38, fovMax: 62,
    damping: 8.5,
    glassZ: 1.048,       // 정면 유리면 z (= halfD + 0.068)
    modes: {
      first: {
        // v2: pos [0,2.35,3.35] target [0,1.35,-0.2] fov 52 · pPos [0,2.95,5.12] pTarget [0,0.62,0] pFov 62
        label: '1인칭', fov: 48, pos: [0, 1.60, 5.50], target: [0, 0.85, 0.0],
        pFov: 60, pPos: [0, 1.15, 3.40], pTarget: [0, 0.62, 0.0],
        polar: [0.58, 1.46], azim: [-0.75, 0.75], dist: [1.6, 6.2],
      },
      top: {
        // v2: pos [0,4.55,0.55] · pPos [0,5.55,0.5] pTarget [0,0.3,0]
        // v3: 좁아진 미니 캐비닛(2.24×1.96) 전체가 한 화면에 들어오도록 카비닛 중앙(fixedX/fixedZ) 고정
        label: '탑다운', fov: 44, pos: [0, 2.95, 0.26], target: [0, 0.20, 0],
        pFov: 60, pPos: [0, 4.75, 0.34], pTarget: [0, 0.20, 0], pTrackY: 0.20, fixedX: 0, fixedZ: 0,
        polar: [0.04, 0.72], azim: [-1.57, 1.57], dist: [1.6, 7.5], track: 'claw',
      },
      // 유리 앞(+Z)에서 집게를 3/4 각도로 따라가는 카메라 — 벽에 가려지지 않게 항상 유리 밖에 둔다
      follow: {
        // v2: off [0.95,0.9,2.55] look [0,-0.32,0] · pOff [0.7,1.05,2.95] pLook [0,-0.3,0]
        label: '추적줌', fov: 48, off: [0.55, 0.36, 1.95], look: [0, -0.18, 0],
        pFov: 56, pOff: [0.50, 0.40, 2.80], pLook: [0, -0.16, 0],
        polar: [0.42, 1.34], azim: [-1.2, 1.2], dist: [1.0, 4.2], track: 'claw',
      },
    },

    // ── v2: '고개 쭉 빼서 들여다보는' 시선 연동(lean-in) + 조이스틱 시선 패럴랙스 ──
    // v3: 카메라가 가까워진(3.4 m) 만큼 전진 폭·시선 이동·FOV 변화를 비례 축소
    //  amount 0~1(인형 근접·DROP·GRAB), parX/parZ = 조이스틱 방향(-1~1)
    lean: {
      rate: 4.6,           // lean 0→1 보간 속도 (1 − e^(−rate·dt))
      parRate: 8.0,        // 패럴랙스 보간 속도
      nearDist: 0.86,      // 이 거리 밖이면 lean 0 (v2: 1.02)
      farDist: 0.28,       // 이 거리 안이면 lean 1 (v2: 0.24)
      first: {
        // 1인칭(유리 앞)에서 고개를 쭉 빼서 유리에 얼굴을 대고 숙여 들여다보는 오프셋
        portrait: { pos: [0, -0.24, -0.58], target: [0, -0.20, 0.06], follow: 0.38, clawX: 0.22, fov: -6.5 },
        landscape: { pos: [0, -0.18, -0.50], target: [0, -0.18, 0.05], follow: 0.34, clawX: 0.18, fov: -5.5 },
      },
      follow: {
        // 추적줌(유리 밖)에서도 인형에 가까워지면 유리 쪽으로 바짝 다가가 위에서 내려다본다
        portrait: { pos: [0, 0.12, -0.42], target: [0, -0.08, 0.0], fov: -3.0 },
        landscape: { pos: [0, 0.10, -0.36], target: [0, -0.08, 0.0], fov: -2.5 },
      },
      parallax: { camX: 0.20, camY: 0.04, camZ: 0.13, tgtX: 0.12, tgtZ: 0.09 },
    },
  },
};

export default CONFIG;
