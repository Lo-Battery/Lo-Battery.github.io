(() => {
  const LOGICAL_W = 420;
  const LOGICAL_H = 750;
  const GAME_DURATION = 20.0;
  const DEFENSE_Y = 216;
  const LANE_X = [86, 210, 334];

  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d");

  // DOM要素
  const menuOverlay = document.getElementById("menu-overlay");
  const resultOverlay = document.getElementById("result-overlay");
  const hud = document.getElementById("hud");
  const hudTimer = document.getElementById("hud-timer");
  const hudScore = document.getElementById("hud-score");
  const hudCombo = document.getElementById("hud-combo");
  const bestDisplay = document.getElementById("best-display");
  const resultScore = document.getElementById("result-score");
  const resultNewRecord = document.getElementById("result-new-record");
  const resultStats = document.getElementById("result-stats");

  // ゲーム状態
  let state = "MENU"; // MENU, PLAYING, RESULT
  let timeLeft = GAME_DURATION;
  let lastUrgentSecond = 4;
  let score = 0;
  let combo = 0;
  let maxCombo = 0;
  let thrownCount = 0;
  let justThrowCount = 0;
  let failCount = 0;
  let destroyedCount = 0;
  let breachedCount = 0;

  // 演出用
  let shakeTime = 0;
  let shakeMag = 0;
  let hitStop = 0;
  let flashAlpha = 0;
  let flashColor = "#ffffff";
  let particles = [];
  let debris = [];
  let shockwaves = [];
  let explosions = [];
  let floatingTexts = [];
  let swipeTrail = [];
  let flyingBombs = [];

  // 迫りくる敵（3レーン）
  let enemies = [];

  // 自然な導火線データ
  let nodes = [];
  let hazards = [];
  let fireSegment = 0;
  let fireT = 0;
  let stunTimer = 0;
  let boardSlide = 0;

  // 1ストローク入力管理
  let stroke = {
    active: false,
    x: 0,
    y: 0,
    bombGrabbed: false,
    bombGrabX: 0,
    bombGrabY: 0,
    lastTapTime: 0,
  };

  function getBest() {
    return parseInt(localStorage.getItem("bomb_fuse_best_v3") || "0", 10);
  }
  function setBest(v) {
    localStorage.setItem("bomb_fuse_best_v3", String(v));
  }
  function refreshBest() {
    bestDisplay.textContent = "BEST SCORE: " + getBest();
  }
  refreshBest();

  function resizeCanvas() {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.floor(rect.width * dpr));
    canvas.height = Math.max(1, Math.floor(rect.height * dpr));
  }
  window.addEventListener("resize", resizeCanvas);
  resizeCanvas();

  function toLogical(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * LOGICAL_W,
      y: ((clientY - rect.top) / rect.height) * LOGICAL_H,
    };
  }

  // エフェクトヘルパー
  function addShake(mag, dur = 0.16) {
    shakeMag = Math.max(shakeMag, mag);
    shakeTime = Math.max(shakeTime, dur);
  }
  function addFlash(color = "#ffffff", alpha = 0.35) {
    flashColor = color;
    flashAlpha = Math.max(flashAlpha, alpha);
  }
  function spawnParticles(x, y, color, count = 16, speed = 240) {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = (0.25 + Math.random() * 0.95) * speed;
      particles.push({
        x, y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        life: 0.25 + Math.random() * 0.35,
        maxLife: 0.6,
        size: 2.5 + Math.random() * 5,
        color,
      });
    }
  }
  function spawnExplosion(x, y, big = false) {
    const scale = big ? 1.45 : 1.0;
    explosions.push({
      x, y,
      r: 14 * scale,
      maxR: 68 * scale,
      life: 0.38,
      maxLife: 0.38,
      isSmoke: false,
    });
    for (let i = 0; i < (big ? 7 : 4); i++) {
      const ang = Math.random() * Math.PI * 2;
      const dist = (10 + Math.random() * 26) * scale;
      explosions.push({
        x: x + Math.cos(ang) * dist,
        y: y + Math.sin(ang) * dist,
        r: (10 + Math.random() * 10) * scale,
        maxR: (36 + Math.random() * 22) * scale,
        life: 0.45 + Math.random() * 0.25,
        maxLife: 0.7,
        isSmoke: true,
      });
    }
    spawnShockwave(x, y, big ? "#ffd600" : "#ff6d00", big ? 135 : 95);
    spawnParticles(x, y, "#ffab00", big ? 38 : 24, big ? 360 : 260);
    spawnParticles(x, y, "#ff3d00", big ? 24 : 14, big ? 280 : 200);
  }
  function spawnDebris(x, y, colors, count = 14) {
    for (let i = 0; i < count; i++) {
      const ang = -Math.PI + Math.random() * Math.PI * 2;
      const spd = 140 + Math.random() * 300;
      debris.push({
        x, y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 100,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 16,
        w: 7 + Math.random() * 10,
        h: 7 + Math.random() * 10,
        color: colors[i % colors.length],
        life: 0.55 + Math.random() * 0.35,
        maxLife: 0.9,
      });
    }
  }
  function spawnShockwave(x, y, color = "#ffd600", maxR = 95) {
    shockwaves.push({ x, y, r: 8, maxR, color, life: 0.28, maxLife: 0.28 });
  }
  function spawnText(x, y, text, color = "#ffd600", size = 22) {
    floatingTexts.push({ x, y, vy: -58, text, color, size, life: 0.78, maxLife: 0.78 });
  }

  function updateComboUI() {
    if (combo >= 2) {
      hudCombo.textContent = combo + " CHAIN";
      hudCombo.classList.remove("hidden");
    } else {
      hudCombo.classList.add("hidden");
    }
  }

  function addScore(pts) {
    score = Math.max(0, score + Math.round(pts));
    hudScore.textContent = String(score);
  }

  // =========================================================
  // 迫りくる敵（防衛ターゲット）管理
  // =========================================================
  const ENEMY_TYPES = [
    { kind: "DRONE", hp: 1, baseSpeed: 17, colors: ["#00e5ff", "#00838f", "#ff4081"] },
    { kind: "BARREL_BOT", hp: 1, baseSpeed: 15, colors: ["#ff3d3d", "#b71c1c", "#ffab91"] },
    { kind: "CRATE_MECH", hp: 1, baseSpeed: 14, colors: ["#c68442", "#8d5524", "#ffd599"] },
    { kind: "HEAVY_TANK", hp: 2, baseSpeed: 11, colors: ["#78909c", "#37474f", "#ffd600"] },
  ];

  function createEnemy(lane, initialY = 78) {
    // 後半ほど重装甲や速い敵が出やすい
    const elapsedRatio = Math.min(1, (GAME_DURATION - timeLeft) / GAME_DURATION);
    const pool = elapsedRatio > 0.45 ? ENEMY_TYPES : ENEMY_TYPES.slice(0, 3);
    const t = pool[Math.floor(Math.random() * pool.length)];
    return {
      lane,
      x: LANE_X[lane],
      y: initialY,
      hp: t.hp,
      maxHp: t.hp,
      speed: t.baseSpeed * (0.9 + Math.random() * 0.25),
      wobble: Math.random() * Math.PI * 2,
      hitFlash: 0,
      kind: t.kind,
      colors: t.colors,
    };
  }

  function initEnemies() {
    // 初期配置：高さをズラして圧迫感を演出
    enemies = [
      createEnemy(0, 92),
      createEnemy(1, 118),
      createEnemy(2, 82),
    ];
  }

  function getMostDangerousLane() {
    let bestLane = 1;
    let maxY = -999;
    for (const e of enemies) {
      if (e.y > maxY) {
        maxY = e.y;
        bestLane = e.lane;
      }
    }
    return bestLane;
  }

  function hitEnemy(laneIdx, isJust) {
    const en = enemies[laneIdx];
    if (!en) return;

    const dmg = isJust ? 2 : 1; // JUST THROWなら重装甲も一撃！
    en.hp -= dmg;
    en.hitFlash = 0.25;

    const closeCall = en.y > DEFENSE_Y - 46;

    window.sfx.explode(isJust || en.hp <= 0);
    addShake(isJust ? 18 : 11, isJust ? 0.3 : 0.2);
    addFlash(isJust ? "#ffd600" : "#ff6d00", isJust ? 0.42 : 0.26);
    hitStop = isJust ? 0.045 : 0.025;

    if (en.hp <= 0) {
      destroyedCount++;
      spawnExplosion(en.x, en.y, isJust || closeCall);
      spawnDebris(en.x, en.y, en.colors, isJust ? 22 : 14);
      if (closeCall) {
        addScore(150);
        spawnText(en.x, en.y - 26, "CLOSE CALL! +150", "#76ff03", 18);
      }
      enemies[laneIdx] = createEnemy(laneIdx, 66);
    } else {
      // 重装甲をノックバックで大きく押し返す！
      spawnExplosion(en.x, en.y, false);
      en.y = Math.max(72, en.y - 72);
      spawnText(en.x, en.y - 20, "KNOCKBACK!", "#00e5ff", 17);
    }
  }

  // =========================================================
  // 自然な導火線コース生成
  // =========================================================
  function getFireSpeed() {
    // 時間に比例して加速（序盤は余裕のある 0.32 -> 終盤は 1.20）
    const elapsedRatio = Math.min(1, (GAME_DURATION - timeLeft) / GAME_DURATION);
    return 0.32 + elapsedRatio * 0.88;
  }

  function setupFuseCourse() {
    const pinCount = thrownCount >= 3 && Math.random() < 0.6 ? 3 : 2;
    const startNode = { x: 64, y: 605, connected: true, kind: "START" };
    const firstConnectedPin = { x: 118, y: 525, connected: true, kind: "PIN" };

    nodes = [startNode, firstConnectedPin];

    const minY = 465;
    const maxY = 340;
    for (let i = 0; i < pinCount; i++) {
      const t = (i + 1) / (pinCount + 1);
      const px = 85 + Math.random() * 250;
      const py = minY + (maxY - minY) * t + (Math.random() - 0.5) * 24;
      nodes.push({ x: px, y: py, connected: false, kind: "PIN" });
    }

    nodes.push({
      x: 165 + Math.random() * 90,
      y: 282,
      connected: false,
      kind: "BOMB",
    });

    hazards = [];
    const hazardCount = thrownCount >= 2 ? 2 : 1;
    for (let i = 0; i < hazardCount; i++) {
      for (let attempt = 0; attempt < 20; attempt++) {
        const hx = 65 + Math.random() * 290;
        const hy = 315 + Math.random() * 215;
        const tooClose =
          nodes.some((n) => Math.hypot(n.x - hx, n.y - hy) < 58) ||
          hazards.some((h) => Math.hypot(h.x - hx, h.y - hy) < 62);
        if (!tooClose) {
          hazards.push({ x: hx, y: hy, r: 19 });
          break;
        }
      }
    }

    fireSegment = 0;
    fireT = 0;
    boardSlide = 1;
    stroke.active = false;
    stroke.bombGrabbed = false;
  }

  function getConnectedCount() {
    let c = 0;
    for (const n of nodes) {
      if (n.connected) c++;
      else break;
    }
    return c;
  }

  function isBombConnected() {
    return nodes.length > 0 && nodes[nodes.length - 1].connected;
  }

  function getNextUnconnectedNode() {
    for (const n of nodes) {
      if (!n.connected) return n;
    }
    return null;
  }

  function getLastConnectedNode() {
    let last = nodes[0];
    for (const n of nodes) {
      if (n.connected) last = n;
      else break;
    }
    return last;
  }

  function getFireWorldPos() {
    const idx = Math.min(nodes.length - 2, fireSegment);
    const a = nodes[idx];
    const b = nodes[idx + 1];
    if (!a || !b) return { x: 64, y: 605 };
    return {
      x: a.x + (b.x - a.x) * fireT,
      y: a.y + (b.y - a.y) * fireT,
    };
  }

  // 爆弾を迫る敵へ投げる！
  function throwBomb(vx = 0, releaseX = LOGICAL_W / 2) {
    thrownCount++;
    combo++;
    maxCombo = Math.max(maxCombo, combo);
    updateComboUI();

    const totalSegs = nodes.length - 1;
    const progressRatio = (fireSegment + fireT) / totalSegs;
    const isJust = progressRatio > 0.72;
    if (isJust) justThrowCount++;

    const basePts = 250 + combo * 65;
    const pts = basePts * (isJust ? 2 : 1);
    addScore(pts);

    window.sfx.throwBomb();

    const bombNode = nodes[nodes.length - 1];
    // 左右へ明確に振ったらそのレーン、そうでなければ一番危険な（手前に迫っている）敵を自動狙撃！
    let laneIdx = getMostDangerousLane();
    if (vx < -220 || releaseX < 130) laneIdx = 0;
    else if (vx > 220 || releaseX > 290) laneIdx = 2;

    const targetEnemy = enemies[laneIdx];
    flyingBombs.push({
      sx: bombNode.x,
      sy: bombNode.y,
      laneIdx,
      tx: targetEnemy.x,
      ty: targetEnemy.y,
      t: 0,
      dur: 0.21,
      isJust,
    });

    spawnText(
      bombNode.x,
      bombNode.y - 25,
      isJust ? `JUST THROW! x2 +${pts}` : `THROW! +${pts}`,
      isJust ? "#ffd600" : "#00e5ff",
      isJust ? 25 : 21
    );

    setupFuseCourse();
  }

  function triggerSelfExplosion(x, y, label) {
    window.sfx.explode(true);
    addShake(18, 0.35);
    addFlash("#ff2244", 0.58);
    spawnExplosion(x, y, true);
    spawnText(LOGICAL_W / 2, y - 35, label, "#ff4466", 24);
    combo = 0;
    failCount++;
    updateComboUI();
    stunTimer = 0.7;
    stroke.active = false;
    stroke.bombGrabbed = false;
  }

  // =========================================================
  // ゲーム進行
  // =========================================================
  function startGame() {
    window.sfx.unlock();
    score = 0;
    combo = 0;
    maxCombo = 0;
    thrownCount = 0;
    justThrowCount = 0;
    failCount = 0;
    destroyedCount = 0;
    breachedCount = 0;
    timeLeft = GAME_DURATION;
    lastUrgentSecond = 4;
    stunTimer = 0;

    particles = [];
    debris = [];
    shockwaves = [];
    explosions = [];
    floatingTexts = [];
    swipeTrail = [];
    flyingBombs = [];

    hudScore.textContent = "0";
    hudTimer.textContent = "20.0";
    hudTimer.classList.remove("urgent");
    updateComboUI();

    initEnemies();
    setupFuseCourse();

    state = "PLAYING";
    menuOverlay.classList.add("hidden");
    resultOverlay.classList.add("hidden");
    hud.classList.remove("hidden");
  }

  function finishGame() {
    state = "RESULT";
    window.sfx.finish();
    hud.classList.add("hidden");
    resultOverlay.classList.remove("hidden");
    resultScore.textContent = String(score);
    resultStats.textContent =
      `撃破数: ${destroyedCount}体 / 最大${maxCombo}連鎖 ・ ギリギリ投げ(x2): ${justThrowCount}回 / 突破され: ${breachedCount}回`;

    const prevBest = getBest();
    if (score > prevBest) {
      setBest(score);
      resultNewRecord.classList.remove("hidden");
    } else {
      resultNewRecord.classList.add("hidden");
    }
    refreshBest();
  }

  // UIボタン
  document.getElementById("btn-start").addEventListener("click", startGame);
  document.getElementById("btn-retry").addEventListener("click", startGame);
  document.getElementById("btn-menu").addEventListener("click", () => {
    state = "MENU";
    resultOverlay.classList.add("hidden");
    hud.classList.add("hidden");
    menuOverlay.classList.remove("hidden");
  });
  document.getElementById("btn-back").addEventListener("click", () => {
    state = "MENU";
    hud.classList.add("hidden");
    menuOverlay.classList.remove("hidden");
  });
  window.addEventListener("keydown", (e) => {
    if (e.code === "Space" && state === "RESULT") {
      e.preventDefault();
      startGame();
    }
  });

  // =========================================================
  // 1ストローク・ポインター操作
  // =========================================================
  canvas.addEventListener("pointerdown", (e) => {
    if (state !== "PLAYING" || stunTimer > 0) return;
    canvas.setPointerCapture(e.pointerId);
    const pt = toLogical(e.clientX, e.clientY);
    stroke.active = true;
    stroke.x = pt.x;
    stroke.y = pt.y;
    stroke.lastTapTime = performance.now();
    stroke.bombGrabbed = isBombConnected();
    stroke.bombGrabX = pt.x;
    stroke.bombGrabY = pt.y;
    swipeTrail = [{ x: pt.x, y: pt.y, life: 0.22 }];

    checkStrokeInteractions(pt.x, pt.y);
  });

  function checkStrokeInteractions(x, y) {
    if (!isBombConnected()) {
      for (const h of hazards) {
        if (Math.hypot(x - h.x, y - h.y) < h.r + 9) {
          triggerSelfExplosion(h.x, h.y, "地雷で暴発!!");
          return;
        }
      }
    }

    const nextNode = getNextUnconnectedNode();
    if (nextNode) {
      const snapRadius = nextNode.kind === "BOMB" ? 44 : 38;
      if (Math.hypot(x - nextNode.x, y - nextNode.y) < snapRadius) {
        nextNode.connected = true;
        const connCount = getConnectedCount();
        window.sfx.snap(connCount);
        addShake(4, 0.08);
        spawnParticles(nextNode.x, nextNode.y, "#ffd600", 12, 170);

        if (nextNode.kind === "BOMB") {
          window.sfx.ready();
          stroke.bombGrabbed = true;
          stroke.bombGrabX = x;
          stroke.bombGrabY = y;
          stroke.lastTapTime = performance.now();
          spawnParticles(nextNode.x, nextNode.y, "#00e5ff", 16, 200);
        }
      }
    }
  }

  canvas.addEventListener("pointermove", (e) => {
    if (!stroke.active || state !== "PLAYING" || stunTimer > 0) return;
    const pt = toLogical(e.clientX, e.clientY);
    const prevX = stroke.x;
    const prevY = stroke.y;
    stroke.x = pt.x;
    stroke.y = pt.y;
    swipeTrail.push({ x: pt.x, y: pt.y, life: 0.22 });

    const steps = 3;
    for (let s = 1; s <= steps; s++) {
      const ix = prevX + ((pt.x - prevX) * s) / steps;
      const iy = prevY + ((pt.y - prevY) * s) / steps;
      checkStrokeInteractions(ix, iy);
      if (stunTimer > 0) return;
    }

    if (stroke.bombGrabbed && isBombConnected()) {
      const dy = pt.y - stroke.bombGrabY;
      if (dy < -55) {
        const dt = Math.max(0.016, (performance.now() - stroke.lastTapTime) / 1000);
        const vx = (pt.x - stroke.bombGrabX) / dt;
        throwBomb(vx, pt.x);
      }
    }
  });

  canvas.addEventListener("pointerup", (e) => {
    if (!stroke.active || state !== "PLAYING") return;
    const pt = toLogical(e.clientX, e.clientY);
    stroke.active = false;
    if (stunTimer > 0) return;

    if (isBombConnected()) {
      const dy = pt.y - stroke.bombGrabY;
      const elapsed = Math.max(0.016, (performance.now() - stroke.lastTapTime) / 1000);
      const vy = dy / elapsed;
      const vx = (pt.x - stroke.bombGrabX) / elapsed;
      if (dy < -36 && vy < -150) {
        throwBomb(vx, pt.x);
      }
    }
  });

  // =========================================================
  // 描画ヘルパー
  // =========================================================
  function drawRopeFuse(x1, y1, x2, y2, burntRatio = 0, isConnected = true) {
    const startX = x1 + (x2 - x1) * burntRatio;
    const startY = y1 + (y2 - y1) * burntRatio;

    if (burntRatio > 0.01) {
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(startX, startY);
      ctx.strokeStyle = "rgba(35, 30, 28, 0.7)";
      ctx.lineWidth = 4;
      ctx.setLineDash([3, 5]);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    if (!isConnected) {
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.strokeStyle = "rgba(255, 200, 100, 0.22)";
      ctx.lineWidth = 4;
      ctx.setLineDash([7, 7]);
      ctx.stroke();
      ctx.setLineDash([]);
      return;
    }

    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.lineTo(x2, y2);
    ctx.strokeStyle = "#8d6e63";
    ctx.lineWidth = 9;
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.lineTo(x2, y2);
    ctx.strokeStyle = "#ffcc80";
    ctx.lineWidth = 5;
    ctx.setLineDash([6, 4]);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  function drawBombIcon(x, y, r, dangerRatio = 0, ready = false) {
    ctx.save();
    ctx.translate(x, y);
    if (dangerRatio > 0.55) {
      const jitter = (dangerRatio - 0.55) * 11;
      ctx.translate((Math.random() - 0.5) * jitter, (Math.random() - 0.5) * jitter);
    }

    ctx.fillStyle = "#90a4ae";
    ctx.fillRect(-7, -r - 5, 14, 9);

    ctx.beginPath();
    ctx.moveTo(0, -r - 5);
    ctx.quadraticCurveTo(6, -r - 16, 15, -r - 14);
    ctx.strokeStyle = "#ffcc80";
    ctx.lineWidth = 4;
    ctx.stroke();

    const grad = ctx.createRadialGradient(-r * 0.3, -r * 0.3, 2, 0, 0, r);
    grad.addColorStop(0, dangerRatio > 0.7 ? "#ff5252" : "#546e7a");
    grad.addColorStop(1, dangerRatio > 0.7 ? "#4a0007" : "#101622");
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.lineWidth = ready ? 3.5 : 2.5;
    ctx.strokeStyle = ready ? "#ffd600" : "rgba(255,255,255,0.28)";
    ctx.stroke();

    if (ready && dangerRatio > 0.65) {
      ctx.beginPath();
      ctx.arc(0, 0, r + 6, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(255, 50, 70, ${0.4 + 0.5 * Math.sin(performance.now() * 0.04)})`;
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawEnemy(e, isMostDangerous) {
    const now = performance.now();
    const nearDanger = e.y > DEFENSE_Y - 58;
    const flash = e.hitFlash > 0;

    ctx.save();
    ctx.translate(e.x + Math.sin(e.wobble) * 2.0, e.y);

    // ターゲットロックオン・ブラケット（四隅のL字枠）
    if (nearDanger || isMostDangerous) {
      const pulse = 0.5 + 0.5 * Math.sin(now * (nearDanger ? 0.028 : 0.01));
      const bSize = nearDanger ? 31 + pulse * 3 : 33;
      const arm = 9;
      ctx.strokeStyle = nearDanger
        ? `rgba(255, 45, 85, ${0.55 + pulse * 0.45})`
        : `rgba(255, 214, 0, ${0.35 + pulse * 0.3})`;
      ctx.lineWidth = nearDanger ? 2.8 : 2;
      ctx.beginPath();
      // 左上
      ctx.moveTo(-bSize, -bSize + arm); ctx.lineTo(-bSize, -bSize); ctx.lineTo(-bSize + arm, -bSize);
      // 右上
      ctx.moveTo(bSize - arm, -bSize); ctx.lineTo(bSize, -bSize); ctx.lineTo(bSize, -bSize + arm);
      // 左下
      ctx.moveTo(-bSize, bSize - arm); ctx.lineTo(-bSize, bSize); ctx.lineTo(-bSize + arm, bSize);
      // 右下
      ctx.moveTo(bSize - arm, bSize); ctx.lineTo(bSize, bSize); ctx.lineTo(bSize, bSize - arm);
      ctx.stroke();
    }

    // 推進スラスター炎（上向き噴射＝下へ迫る）
    const flameH = 8 + Math.sin(now * 0.05 + e.lane) * 4;
    ctx.fillStyle = e.kind === "BARREL_BOT" ? "rgba(255, 145, 0, 0.7)" : "rgba(0, 229, 255, 0.65)";
    ctx.beginPath();
    ctx.moveTo(-7, -22);
    ctx.lineTo(7, -22);
    ctx.lineTo(0, -22 - flameH);
    ctx.closePath();
    ctx.fill();

    if (e.kind === "DRONE") {
      // 高速ステルス・ドローン
      // 両翼ローター（回転ブレード）
      const bladeW = 9 * Math.abs(Math.cos(now * 0.035));
      ctx.strokeStyle = "rgba(0, 229, 255, 0.75)";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(-24 - bladeW, -6); ctx.lineTo(-24 + bladeW, -6);
      ctx.moveTo(24 - bladeW, -6); ctx.lineTo(24 + bladeW, -6);
      ctx.stroke();

      // デルタ翼ボディ
      const grad = ctx.createLinearGradient(0, -22, 0, 24);
      grad.addColorStop(0, flash ? "#ffffff" : "#1c313a");
      grad.addColorStop(1, flash ? "#ffffff" : "#006064");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(0, 24);      // 鋭い先端（下向き）
      ctx.lineTo(28, -8);
      ctx.lineTo(12, -18);
      ctx.lineTo(-12, -18);
      ctx.lineTo(-28, -8);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "#00e5ff";
      ctx.lineWidth = 2.2;
      ctx.stroke();

      // 発光モノアイ
      ctx.fillStyle = "#ff2a6d";
      ctx.shadowColor = "#ff2a6d";
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.arc(0, 4, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(-1.5, 2.5, 2, 0, Math.PI * 2);
      ctx.fill();

    } else if (e.kind === "BARREL_BOT") {
      // 自爆型ハザード・ポッド（八角形メタリック＋警戒帯）
      const r = 23;
      const grad = ctx.createLinearGradient(-r, -r, r, r);
      grad.addColorStop(0, flash ? "#ffffff" : "#e53935");
      grad.addColorStop(1, flash ? "#ffffff" : "#7f0000");
      ctx.fillStyle = grad;
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const ang = (i * Math.PI) / 4 + Math.PI / 8;
        const px = Math.cos(ang) * r;
        const py = Math.sin(ang) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "#ff8a80";
      ctx.lineWidth = 2;
      ctx.stroke();

      // 中央の黒帯＋ハザードライン
      ctx.fillStyle = "#1a1a1f";
      ctx.fillRect(-19, -6, 38, 12);
      ctx.fillStyle = "#ffd600";
      for (let x = -15; x <= 10; x += 10) {
        ctx.beginPath();
        ctx.moveTo(x, -6);
        ctx.lineTo(x + 5, -6);
        ctx.lineTo(x + 1, 6);
        ctx.lineTo(x - 4, 6);
        ctx.closePath();
        ctx.fill();
      }

      // 脈動する危険コア
      const coreGlow = 0.6 + 0.4 * Math.sin(now * 0.02);
      ctx.fillStyle = `rgba(255, 230, 0, ${coreGlow})`;
      ctx.beginPath();
      ctx.arc(0, 13, 4.5, 0, Math.PI * 2);
      ctx.fill();

    } else if (e.kind === "CRATE_MECH") {
      // 突撃スパイダーウォーカー（4本脚＋六角装甲＋ツインバイザー）
      const legSwing = Math.sin(now * 0.022 + e.lane) * 5;
      ctx.strokeStyle = "#90a4ae";
      ctx.lineWidth = 3.5;
      ctx.lineCap = "round";
      ctx.beginPath();
      // 左脚2本
      ctx.moveTo(-14, -6); ctx.lineTo(-27, -12 + legSwing); ctx.lineTo(-29, -2);
      ctx.moveTo(-14, 6);  ctx.lineTo(-27, 10 - legSwing);  ctx.lineTo(-29, 20);
      // 右脚2本
      ctx.moveTo(14, -6);  ctx.lineTo(27, -12 - legSwing);  ctx.lineTo(29, -2);
      ctx.moveTo(14, 6);   ctx.lineTo(27, 10 + legSwing);   ctx.lineTo(29, 20);
      ctx.stroke();

      // 六角形装甲ボディ
      const grad = ctx.createLinearGradient(0, -22, 0, 22);
      grad.addColorStop(0, flash ? "#ffffff" : "#d4883b");
      grad.addColorStop(1, flash ? "#ffffff" : "#6d3e14");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(0, -22);
      ctx.lineTo(20, -11);
      ctx.lineTo(20, 12);
      ctx.lineTo(0, 23);
      ctx.lineTo(-20, 12);
      ctx.lineTo(-20, -11);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "#ffe0b2";
      ctx.lineWidth = 2.2;
      ctx.stroke();

      // 鋭いツインアイ・バイザー
      ctx.fillStyle = "#111622";
      ctx.fillRect(-13, 2, 26, 9);
      ctx.fillStyle = "#ff5252";
      ctx.shadowColor = "#ff5252";
      ctx.shadowBlur = 8;
      ctx.fillRect(-10, 4, 7, 5);
      ctx.fillRect(3, 4, 7, 5);
      ctx.shadowBlur = 0;

    } else {
      // HEAVY_TANK (HP2 重装甲ジャガーノート)
      // 左右キャタピラ
      ctx.fillStyle = "#1c252e";
      ctx.strokeStyle = "#546e7a";
      ctx.lineWidth = 2;
      ctx.fillRect(-29, -22, 11, 44);
      ctx.strokeRect(-29, -22, 11, 44);
      ctx.fillRect(18, -22, 11, 44);
      ctx.strokeRect(18, -22, 11, 44);

      // 装甲シャシー
      const grad = ctx.createLinearGradient(0, -20, 0, 22);
      grad.addColorStop(0, flash ? "#ffffff" : "#546e7a");
      grad.addColorStop(1, flash ? "#ffffff" : "#263238");
      ctx.fillStyle = grad;
      ctx.fillRect(-19, -20, 38, 42);
      ctx.strokeStyle = "#ffd600";
      ctx.lineWidth = 2.5;
      ctx.strokeRect(-19, -20, 38, 42);

      // 主砲バレル（下向き）
      ctx.fillStyle = "#90a4ae";
      ctx.fillRect(-4, 10, 8, 18);
      ctx.fillStyle = "#ffd600";
      ctx.fillRect(-5, 25, 10, 4);

      // 中央砲塔＆センサー
      ctx.fillStyle = "#37474f";
      ctx.beginPath();
      ctx.arc(0, 0, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#cfd8dc";
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = "#ffab00";
      ctx.beginPath();
      ctx.arc(0, 2, 4.5, 0, Math.PI * 2);
      ctx.fill();

      // 洗練されたHPセグメントバー
      for (let i = 0; i < e.maxHp; i++) {
        ctx.fillStyle = i < e.hp ? "#ffd600" : "rgba(255,255,255,0.12)";
        ctx.fillRect(-15 + i * 16, -31, 14, 5);
        ctx.strokeStyle = "rgba(0,0,0,0.5)";
        ctx.lineWidth = 1;
        ctx.strokeRect(-15 + i * 16, -31, 14, 5);
      }
    }

    ctx.restore();
  }

  // =========================================================
  // メインループ
  // =========================================================
  let lastTime = performance.now();
  function loop(now) {
    const rawDt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;

    let dt = rawDt;
    if (hitStop > 0) {
      hitStop -= rawDt;
      dt = 0;
    }

    if (state === "PLAYING") {
      timeLeft = Math.max(0, timeLeft - rawDt);
      hudTimer.textContent = timeLeft.toFixed(1);
      if (timeLeft <= 3.5) {
        hudTimer.classList.add("urgent");
        const sec = Math.ceil(timeLeft);
        if (sec < lastUrgentSecond && sec > 0) {
          lastUrgentSecond = sec;
          window.sfx.tick();
        }
      }

      if (timeLeft <= 0) {
        finishGame();
      } else if (dt > 0) {
        boardSlide = Math.max(0, boardSlide - dt * 6);

        // 迫りくる敵の更新（時間に比例して少し速くなる）
        const elapsedRatio = Math.min(1, (GAME_DURATION - timeLeft) / GAME_DURATION);
        const enemyMult = 1 + elapsedRatio * 0.75;
        for (let i = 0; i < enemies.length; i++) {
          const e = enemies[i];
          e.y += e.speed * enemyMult * dt;
          e.wobble += dt * 5;
          if (e.hitFlash > 0) e.hitFlash -= dt;

          // 防衛ライン突破！
          if (e.y >= DEFENSE_Y) {
            breachedCount++;
            combo = 0;
            updateComboUI();
            timeLeft = Math.max(0.1, timeLeft - 2.0);
            window.sfx.fail();
            addShake(15, 0.28);
            addFlash("#ff2244", 0.5);
            spawnExplosion(e.x, DEFENSE_Y, false);
            spawnText(e.x, DEFENSE_Y - 12, "BREACHED! -2.0s", "#ff4466", 19);
            enemies[i] = createEnemy(i, 66);
          }
        }

        // 飛んでいく爆弾の更新
        flyingBombs = flyingBombs.filter((b) => {
          b.t += dt / b.dur;
          const target = enemies[b.laneIdx];
          if (target) {
            b.tx = target.x;
            b.ty = target.y;
          }
          if (Math.random() < 0.75) {
            const u = b.t;
            const bx = b.sx + (b.tx - b.sx) * u;
            const by = b.sy + (b.ty - b.sy) * u - Math.sin(u * Math.PI) * 75;
            spawnParticles(bx, by, "#ffab00", 1, 70);
          }
          if (b.t >= 1) {
            hitEnemy(b.laneIdx, b.isJust);
            return false;
          }
          return true;
        });

        if (stunTimer > 0) {
          stunTimer -= dt;
          if (stunTimer <= 0) setupFuseCourse();
        } else {
          // 導火線の火が時間に比例して加速！
          fireT += getFireSpeed() * dt;
          while (fireT >= 1) {
            const nextIdx = fireSegment + 1;
            const nextNode = nodes[nextIdx];
            const afterNode = nodes[nextIdx + 1];

            if (!nextNode || !nextNode.connected) {
              const endPos = nodes[fireSegment + 1] || nodes[fireSegment];
              window.sfx.fail();
              addShake(9, 0.2);
              addFlash("#ff4466", 0.3);
              spawnParticles(endPos.x, endPos.y, "#888888", 16, 140);
              spawnText(endPos.x, endPos.y - 25, "FIZZLE!", "#ff4466", 22);
              combo = 0;
              failCount++;
              updateComboUI();
              stunTimer = 0.5;
              stroke.active = false;
              break;
            }

            if (nextNode.kind === "BOMB") {
              triggerSelfExplosion(nextNode.x, nextNode.y, "手元で大爆発!!");
              break;
            }

            if (afterNode && afterNode.connected) {
              fireSegment++;
              fireT -= 1;
            } else {
              window.sfx.fail();
              addShake(9, 0.2);
              addFlash("#ff4466", 0.3);
              spawnParticles(nextNode.x, nextNode.y, "#888888", 16, 140);
              spawnText(nextNode.x, nextNode.y - 25, "FIZZLE!", "#ff4466", 22);
              combo = 0;
              failCount++;
              updateComboUI();
              stunTimer = 0.5;
              stroke.active = false;
              break;
            }
          }
        }
      }
    }

    // 共通エフェクト更新
    if (shakeTime > 0) shakeTime = Math.max(0, shakeTime - rawDt);
    else shakeMag = 0;
    if (flashAlpha > 0) flashAlpha = Math.max(0, flashAlpha - rawDt * 2.4);

    particles = particles.filter((p) => {
      p.x += p.vx * rawDt;
      p.y += p.vy * rawDt;
      p.vx *= 0.93;
      p.vy *= 0.93;
      p.life -= rawDt;
      return p.life > 0;
    });

    debris = debris.filter((d) => {
      d.x += d.vx * rawDt;
      d.y += d.vy * rawDt;
      d.vy += 540 * rawDt;
      d.rot += d.vrot * rawDt;
      d.life -= rawDt;
      return d.life > 0;
    });

    shockwaves = shockwaves.filter((s) => {
      s.life -= rawDt;
      return s.life > 0;
    });

    explosions = explosions.filter((ex) => {
      ex.life -= rawDt;
      return ex.life > 0;
    });

    floatingTexts = floatingTexts.filter((t) => {
      t.y += t.vy * rawDt;
      t.life -= rawDt;
      return t.life > 0;
    });

    swipeTrail = swipeTrail.filter((s) => {
      s.life -= rawDt;
      return s.life > 0;
    });

    // =========================================================
    // 描画
    // =========================================================
    ctx.save();
    ctx.scale(canvas.width / LOGICAL_W, canvas.height / LOGICAL_H);

    ctx.fillStyle = "#0c101b";
    ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

    if (shakeTime > 0) {
      ctx.translate((Math.random() - 0.5) * shakeMag, (Math.random() - 0.5) * shakeMag);
    }

    if (state === "PLAYING") {
      // 1. 上部 迫りくる敵ゾーン＆防衛ライン
      ctx.fillStyle = "rgba(255, 50, 70, 0.05)";
      ctx.fillRect(14, 58, LOGICAL_W - 28, DEFENSE_Y - 58);

      // レーンガイド
      ctx.strokeStyle = "rgba(255, 255, 255, 0.05)";
      ctx.lineWidth = 1;
      for (const lx of LANE_X) {
        ctx.beginPath();
        ctx.moveTo(lx, 62);
        ctx.lineTo(lx, DEFENSE_Y);
        ctx.stroke();
      }

      // 防衛ライン（破られると-2.0s）
      ctx.strokeStyle = "#ff3d55";
      ctx.lineWidth = 2.5;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.moveTo(14, DEFENSE_Y);
      ctx.lineTo(LOGICAL_W - 14, DEFENSE_Y);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = "rgba(255, 80, 100, 0.75)";
      ctx.font = "800 10px sans-serif";
      ctx.textAlign = "left";
      ctx.fillText("DEFENSE LINE (-2.0s)", 20, DEFENSE_Y - 6);

      const spd = getFireSpeed();
      ctx.textAlign = "right";
      ctx.fillStyle = spd > 0.85 ? "#ff4466" : "#ffab40";
      ctx.fillText(`FIRE SPEED x${(spd / 0.32).toFixed(1)}`, LOGICAL_W - 20, DEFENSE_Y - 6);

      const dangerLane = getMostDangerousLane();
      for (const e of enemies) {
        drawEnemy(e, e.lane === dangerLane);
      }

      // 2. 操作ガイド
      const bombConnected = isBombConnected();
      ctx.textAlign = "center";
      if (stunTimer > 0) {
        ctx.fillStyle = "#ff4466";
        ctx.font = "900 15px sans-serif";
        ctx.fillText("RELOADING BOMB...", LOGICAL_W / 2, 240);
      } else if (bombConnected) {
        const pulse = 0.55 + 0.45 * Math.sin(now * 0.022);
        ctx.fillStyle = `rgba(255, 214, 0, ${pulse})`;
        ctx.font = "900 16px sans-serif";
        ctx.fillText("▲ SWIPE UP AT ENEMY! ▲", LOGICAL_W / 2, 240);
      } else {
        ctx.fillStyle = "#9fb3df";
        ctx.font = "700 13px sans-serif";
        ctx.fillText("導火線を繋いで迫る敵に投げつけろ！", LOGICAL_W / 2, 240);
      }

      // 3. 導火線コース描画
      ctx.save();
      ctx.translate(boardSlide * 40, 0);

      for (let i = 0; i < nodes.length - 1; i++) {
        const a = nodes[i];
        const b = nodes[i + 1];
        const segConnected = a.connected && b.connected;
        let burnt = 0;
        if (i < fireSegment) burnt = 1;
        else if (i === fireSegment) burnt = fireT;
        drawRopeFuse(a.x, a.y, b.x, b.y, burnt, segConnected);
      }

      if (stroke.active && !bombConnected && stunTimer <= 0) {
        const last = getLastConnectedNode();
        ctx.beginPath();
        ctx.moveTo(last.x, last.y);
        ctx.lineTo(stroke.x, stroke.y);
        ctx.strokeStyle = "rgba(255, 214, 0, 0.7)";
        ctx.lineWidth = 5;
        ctx.lineCap = "round";
        ctx.stroke();
      }

      for (const h of hazards) {
        ctx.save();
        ctx.translate(h.x, h.y);
        ctx.beginPath();
        ctx.arc(0, 0, h.r, 0, Math.PI * 2);
        ctx.fillStyle = "#3a0e18";
        ctx.fill();
        ctx.strokeStyle = "#ff2244";
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(-7, -7); ctx.lineTo(7, 7);
        ctx.moveTo(7, -7); ctx.lineTo(-7, 7);
        ctx.strokeStyle = "#ff5577";
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.restore();
      }

      const nextTarget = getNextUnconnectedNode();
      for (const n of nodes) {
        if (n.kind === "START") {
          ctx.beginPath();
          ctx.arc(n.x, n.y, 10, 0, Math.PI * 2);
          ctx.fillStyle = "#ff6d00";
          ctx.fill();
        } else if (n.kind === "PIN") {
          const isNext = nextTarget === n;
          ctx.beginPath();
          ctx.arc(n.x, n.y, isNext ? 17 : 14, 0, Math.PI * 2);
          ctx.fillStyle = n.connected ? "#ffd600" : "#1b2438";
          ctx.fill();
          ctx.lineWidth = 3;
          ctx.strokeStyle = n.connected ? "#ffffff" : isNext ? "#00e5ff" : "#647499";
          ctx.stroke();
        } else if (n.kind === "BOMB") {
          const totalSegs = Math.max(1, nodes.length - 1);
          const danger = (fireSegment + fireT) / totalSegs;
          drawBombIcon(n.x, n.y, 24, bombConnected ? danger : 0, bombConnected);
        }
      }

      if (stunTimer <= 0) {
        const f = getFireWorldPos();
        ctx.beginPath();
        ctx.arc(f.x, f.y, 14, 0, Math.PI * 2);
        ctx.fillStyle = "#ff6d00";
        ctx.shadowColor = "#ffab00";
        ctx.shadowBlur = 18;
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.beginPath();
        ctx.arc(f.x, f.y, 6, 0, Math.PI * 2);
        ctx.fillStyle = "#ffffff";
        ctx.fill();
      }
      ctx.restore();

      for (const b of flyingBombs) {
        const u = b.t;
        const bx = b.sx + (b.tx - b.sx) * u;
        const by = b.sy + (b.ty - b.sy) * u - Math.sin(u * Math.PI) * 85;
        const scale = 1.2 - u * 0.38;
        ctx.save();
        ctx.translate(bx, by);
        ctx.scale(scale, scale);
        ctx.rotate(u * 11);
        drawBombIcon(0, 0, 20, 0.9, true);
        ctx.restore();
      }
    }

    if (swipeTrail.length > 1) {
      for (let i = 1; i < swipeTrail.length; i++) {
        const a = swipeTrail[i - 1];
        const b = swipeTrail[i];
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.strokeStyle = `rgba(255, 214, 0, ${b.life * 3.5})`;
        ctx.lineWidth = 6 * (b.life / 0.22);
        ctx.lineCap = "round";
        ctx.stroke();
      }
    }

    for (const ex of explosions) {
      const prog = 1 - ex.life / ex.maxLife;
      const curR = ex.r + (ex.maxR - ex.r) * Math.pow(prog, 0.45);
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - prog);
      ctx.beginPath();
      ctx.arc(ex.x, ex.y, curR, 0, Math.PI * 2);
      if (ex.isSmoke) {
        ctx.fillStyle = prog < 0.35 ? "#ff6d00" : "#424242";
      } else {
        const g = ctx.createRadialGradient(ex.x, ex.y, 2, ex.x, ex.y, curR);
        g.addColorStop(0, "#ffffff");
        g.addColorStop(0.45, "#ffd600");
        g.addColorStop(1, "#ff3d00");
        ctx.fillStyle = g;
      }
      ctx.fill();
      ctx.restore();
    }

    for (const s of shockwaves) {
      const prog = 1 - s.life / s.maxLife;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r + (s.maxR - s.r) * prog, 0, Math.PI * 2);
      ctx.strokeStyle = s.color;
      ctx.globalAlpha = Math.max(0, 1 - prog);
      ctx.lineWidth = 5 * (1 - prog);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    for (const d of debris) {
      ctx.save();
      ctx.translate(d.x, d.y);
      ctx.rotate(d.rot);
      ctx.globalAlpha = Math.max(0, d.life / d.maxLife);
      ctx.fillStyle = d.color;
      ctx.fillRect(-d.w / 2, -d.h / 2, d.w, d.h);
      ctx.restore();
    }
    ctx.globalAlpha = 1;

    for (const p of particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    for (const t of floatingTexts) {
      ctx.globalAlpha = Math.max(0, t.life / t.maxLife);
      ctx.fillStyle = t.color;
      ctx.font = `900 ${t.size}px sans-serif`;
      ctx.textAlign = "center";
      ctx.fillText(t.text, t.x, t.y);
    }
    ctx.globalAlpha = 1;

    if (flashAlpha > 0) {
      ctx.fillStyle = flashColor;
      ctx.globalAlpha = flashAlpha;
      ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);
      ctx.globalAlpha = 1;
    }

    ctx.restore();
    requestAnimationFrame(loop);
  }

  requestAnimationFrame(loop);
})();
