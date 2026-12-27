// T-010 「다대포 인형가게」 — 3D 인형뽑기 프로토타입 공통 상수
// 4개 AI(제미나이 · ChatGPT · 클로드 · 그록) 통합 설계값을 한 곳에 모은 파일.
//
// v3.0 (황준석 님 직접 플레이 피드백 2종)
//  ① 거대 집게: 허브·3발 팔·벌림 반경·끝 고무 패드를 통째로 claw.scale(2.0×) 확대
//  ② 미니 캐비닛: 내부 X·Z −30%, 높이 Y 55%(3.2 → 1.76 m) — 레일·케이블·카메라·조명 전부 재조정

export const CONFIG = {
  appName: '다대포 인형가게',
  version: '4.5.0',   // v4.5: PRIZE 네모 문에서 손이 꺼내는 모션·얇은 스테인리스 3발 집게·포토 쿠션 인형 팔·다리·귀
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
    // v4.2: 내 사진 봉제 얼굴 — 확대·위치 미세 조정 슬라이더 · 틴트 블렌드
    zoomMin: 1.0, zoomMax: 2.2, zoomStep: 0.05,   // 확대 (1.0× ~ 2.2×)
    offYMin: -1, offYMax: 1, offYStep: 0.02,      // 위·아래 위치 (−1 위 ~ +1 아래)
    offYShift: 0.32,     // offY ±1 → 사진 세로 높이의 ±32% 이동
    tintMix: 0.20,       // 몸통 천(벨보아) 색을 사진 가장자리 평균색으로 섞는 비율
    portraitMix: 0.72,   // 포트레이트 배경 = 인형 원래 색 28% + 가장자리 색 72%
    feather: { rx: 0.46, ry: 0.47, solid: 0.60 }, // 타원 페더 마스크 (가로·세로 반지름, 100% 불투명 구간)
    // v4.4: 내 사진 → 사진 통째로 '포토 쿠션 봉제인형' (buildPhotoPlushMesh) — 원래 몸통 대신 교체
    plush: {
      w: 0.44, h: 0.58, d: 0.15,       // 쿠션 가로·세로·두께(m) — 두께 0.15m (0.14~0.18 범위)
      corner: 0.075,                    // 모서리 둥글기(반지름 m)
      centerY: 0.02,                    // 물리 구 중심(0) 기준 쿠션 중심 높이
      texW: 512, texH: 683,             // 앞면 사진 텍스처 (3:4)
      ring: { r: 0.042, tube: 0.009 },  // 윗부분 금속 키링 고리
    },
  },

  // ── v4.4: 인형 꺼내기(PICKUP_WAIT → 손 모션 → RESULT) ──────────────
  pickup: {
    animMs: 1000,          // 손이 배출구에서 인형을 들어 올리는 모션 길이 (0.9~1.1초)
    dipEnd: 0.20,          // v4.5: 0~20%: PRIZE 네모 문 안으로 쑥 들어감
    riseEnd: 0.46,         // v4.5: 20~46%: 인형을 쥐고 문 밖으로 쏙 나옴
    moveEnd: 0.82,         // v4.5: 46~82%: 화면 중앙 앞으로 들어 올림 (82~100%: 반짝 팝)
    handOffsetY: 58,       // v4.5: 손바닥이 문 중앙에 오도록 손 스테이지 중심을 문 위(-y)로 미리 올려 둔 px
  },

  // ── 캐비닛 치수 (내부 바닥 중앙 = 원점, 정면 유리 = +Z) ──────────────
  // v2: halfW 1.6 · halfD 1.4 · height 3.2 · railY 2.98 · pivotY 2.84
  cabinet: {
    // v4.3: hoverY 1.04 → 1.53 (Δ+0.49, 허브~바닥 인형 상단 0.98 m)
    // v4.4: 집게와 인형 사이 높이 v4.3의 2배 (hoverY 1.53 → 2.51, Δ+0.98) — 허브~인형 상단 1.96 m
    halfW: 1.12,     // 내부 X 반폭  (1.6 → 1.12 : −30%)
    halfD: 0.98,     // 내부 Z 반깊이 (1.4 → 0.98 : −30%)
    height: 3.23,    // 내부 높이    (v4.3 2.25 → v4.4 3.23 · +0.98)
    railY: 3.11,     // 상단 레일 높이 (v4.3 2.13 → v4.4 3.11 · hoverY + 0.60 유지)
    pivotY: 2.97,    // 케이블 상단 고정점 높이 (v4.3 1.99 → v4.4 2.97 · hoverY + 0.46 유지 → 대기 케이블 길이 0.46 그대로)
  },

  // ── 출구 슈트(구멍) : 앞쪽 왼편 ──────────────────────────────────
  // v2: { x:-0.98, z:0.93, halfX:0.32, halfZ:0.31 } → 좁아진 캐비닛 안에 맞춰 이동.
  //  크기(halfX/halfZ)는 인형 지름(0.54)보다 넉넉하게 유지해 출구에 자연스럽게 쏙 빠지도록.
  // v4.3: collectY 0.30 → −0.30 — 인형이 구멍 속으로 실제로 떨어져 바닥 아래로 빠지는 게 보인 뒤 수거한다
  // v4.4: 구멍 둘레에 투명 아크릴 가드 벽 4면 (높이 guardH 0.24~0.30 m · 두께 guardT) — 인형이 굴러 들어가지 못하고 부딪힌다
  chute: {
    x: -0.56, z: 0.40, halfX: 0.32, halfZ: 0.31, collectY: -0.30, shaftDepth: 1.0, guardH: 0.27, guardT: 0.03, guardOpacity: 0.22,
    // v4.5: 캐비닛 정면 'PRIZE' 흰 테두리 검은 네모 배출구 문 (수령구) — 문 중심 = (chute.x + xo, y, halfD + zo)
    prizeDoor: { xo: -0.05, y: -0.55, zo: 0.365, w: 0.74, h: 0.40, frameW: 0.78, frameH: 0.43 },
  },

  // ── 집게 · 캐리지 ───────────────────────────────────────────────
  // v3: 집게 전체(허브+3발+패드)를 claw.scale 배로. 벌림각 66°→72°로 넓혀
  //     열렸을 때 지름 ≈1.06 m(인형 2마리 폭), 닫히면 인형을 푹 감싸 쥔다.
  claw: {
    scale: 2.0,          // v3: 집게 비주얼·충돌 반경 확대 배율 (1.0 → 2.0)
    xMin: -0.58, xMax: 0.58, zMin: -0.44, zMax: 0.44,   // v2: ±1.05 / −0.92~1.02
    wallMargin: 0.52,    // 진자 흔들림 시 집게 중심이 벽에서 떨어질 최소 거리(벌림 반경 0.53 − 여유)
    hoverY: 2.51,        // v2: 2.26 → v3 1.04 → v4.3 1.53 → v4.4 2.51 (집게 허브~바닥 인형 상단 0.98 → 1.96 m · v4.3의 2.0배)
    dropY: 0.80,         // 하강 최저 허브 높이 (닫힌 패드가 인형 중심 0.23~0.27을 감싼다 · v4.3 그대로)
    start: { x: 0.16, z: -0.14 },
    maxSpeed: 0.62,      // m/s (좁아진 레일 폭에 맞춘 속도)
    accel: 1.5,
    inertia: 1.25,       // v4.2: 1.6 → 1.25 — 조이스틱을 놓으면 관성으로 더 부드럽게 미끄러진다
    brakeAccel: 2.3,     // v4.2: 반대 방향 입력(방향 전환)에는 더 강하게 제동
    releaseBrake: 0.9,   // v4.2: 놓은 뒤 저속에서 서서히 멎는 정지 감속 (m/s²)
    coastStop: 0.015,    // v4.2: 이 속도 아래면 완전 정지
    dropSpeed: 1.55,      // v4.4: 하강 거리 1.71 m (2.51→0.80)를 약 1.10초에
    liftSpeed: 1.50,      // v4.4: 상승 거리 1.71 m (무게감 이즈 포함) 약 1.23초에
    // ── v4.2: 집게 물리·파지 손맛 (인간이 잡는 손맛) ──────────────
    bounceAmp: 0.034,    // 인형에 닿는 순간 집게 반동(위로 튀는 최대 높이 m)
    bounceTime: 0.26,    // 반동 지속(초) — GRAB resolve(0.277s) 전에 정확히 0으로 끝난다
    digCurl: 0.34,       // 인형을 감쌀 때 집게발 끝 마디가 안쪽으로 더 파고드는 각도(rad)
    digTime: 0.16,       // 감쌈(파고듦) 0→1 속도(초)
    liftEaseTime: 0.22,  // 들어 올리기 무게감: 0.22초에 걸쳐 서서히 가속(처짐)
    liftSag: 0.030,      // 무게 처짐 스프링 최대 처짐(m · 약 1.7 cm, 0.15~0.25s 구간)
    liftSagFreq: 9.0,    // 처짐 스프링 각주파수(rad/s)
    liftSagDamp: 6.0,    // 처짐 스프링 감쇠
    swayGain: 0.55,      // 캐리 중 인형이 이동 가속도 반대쪽으로 기우는 계수
    swayAccel: 1.3,      // 캐리 중 좌우로 살짝 출렁이는 가속(m/s²)
    swayAccelMax: 2.4,   // 가속도 반대쪽 기울기에 쓰는 가속도 상한(m/s²)
    swayFreq: 0.85,      // 출렁임 주기(Hz) — 인형 진자 고유진동(≈1.3Hz)보다 낮게 두어 공진 방지
    carrySpinDamp: 5.0,  // 캐리 중 인형 기울기 흔들림 감쇠(1/s) — 살짝 기울며 흔들리는 정도로 제한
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
    dampingAim: 1.15,    // v4.2: 1.5 → 1.15 — 멈출 때 케이블·집게 진자가 미세하게 더 오래 출렁인다
    dampingCarry: 0.62,  // v4.2: 0.7 → 0.62 — 캐리 중 출렁임 유지
    dampingSeek: 2.8,
    dampingRelease: 8.0, // 출구 위에서 낙하 직전 빠르게 멎도록
    maxAngle: 24 * Math.PI / 180,   // v2: 28° → 짧아진 케이블(L 0.46~0.70)에 맞춰 흔들림 폭 조정
    // v4.3: 케이블이 최대 1.19 m(pivot 1.99 − drop 0.80)까지 길어져도 수평 진폭은 v4.2와 동일하게 유지
    //       (v4.2 최대 수평 흔들림 = sin(24°) × 0.70 m = 0.285 m)
    maxHoriz: 0.285,
    swirlBoost: 0.62,    // v4.2: 0.55 → 0.62 — 조이스틱 빙빙 회전 → 스윙 가속 보너스
    sloshKick: 0.13,     // v4.2: 달리다 손을 놓는 순간 진자에 주는 미세 출렁임(rad/s)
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
    spotColor: '#FFF6E5', spotIntensity: 25, spotPos: [0, 3.40, 0.25], spotTarget: [0, 0.2, 0],   // v4.4: 천장 3.23 위 · 높아진 거리만큼 세기 보정
    spotAngle: 0.86, spotPenumbra: 0.7, spotDecay: 1.55, shadowSize: 1024,
    rimColor: '#7CF6FF', rimIntensity: 4, rimPos: [0, 0.95, -0.62], rimDistance: 4.2,
    signColor: '#FF2E93', signIntensity: 3.5, signPos: [0, 3.32, 1.0], signDistance: 4.4,   // v4.4: 천장 3.23 + 0.09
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
        // v4.3: 캐비닛 2.25 m — 뒤로 1.28배 물러남
        // v4.4: 캐비닛 3.23 m · 집게 2.51 · 아크릴 가드 · PRIZE 배출구가 HUD/조작부 사이에 다 들어오게 재프레이밍
        label: '1인칭', fov: 48, pos: [0, 2.30, 6.95], target: [0, 1.55, 0.0],
        pFov: 63, pPos: [0, 1.98, 4.95], pTarget: [0, 1.44, 0.0],
        polar: [0.58, 1.46], azim: [-0.75, 0.75], dist: [1.6, 8.8],
      },
      top: {
        // v2: pos [0,4.55,0.55] · pPos [0,5.55,0.5] pTarget [0,0.3,0]
        // v3: 좁아진 미니 캐비닛(2.24×1.96) 전체가 한 화면에 들어오도록 카비닛 중앙(fixedX/fixedZ) 고정
        // v4.4: 집게 대기 2.51 m 위로 올려 탑다운 시야 확보
        label: '탑다운', fov: 44, pos: [0, 3.95, 0.26], target: [0, 0.20, 0],
        pFov: 60, pPos: [0, 5.75, 0.34], pTarget: [0, 0.20, 0], pTrackY: 0.20, fixedX: 0, fixedZ: 0,
        polar: [0.04, 0.72], azim: [-1.57, 1.57], dist: [1.6, 8.6], track: 'claw',
      },
      // v4.5: PICKUP_WAIT 전용 — 정면 'PRIZE' 네모 문이 HUD·조작부 사이 보이는 자리에 오도록 내려다보는 프레임
      pickup: {
        label: '꺼내기', fov: 40, pos: [-0.61, 0.95, 4.85], target: [-0.61, -0.32, 1.36],
        pFov: 54, pPos: [-0.61, 0.72, 4.30], pTarget: [-0.61, -0.33, 1.36],
        polar: [0.9, 1.5], azim: [-0.7, 0.7], dist: [1.6, 8.0],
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
