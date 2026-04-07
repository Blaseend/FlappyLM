(() => {
  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');
  const app = document.getElementById('app');

  const overlay = document.getElementById('overlay');
  const overlayTitle = document.getElementById('overlayTitle');
  const overlaySubtitle = document.getElementById('overlaySubtitle');
  const gameOverContent = document.getElementById('gameOverContent');
  const bestScoreEl = document.getElementById('bestScore');
  const bonusListEl = document.getElementById('bonusList');
  const bonusEmptyEl = document.getElementById('bonusEmpty');
  const top1BadgeEl = document.getElementById('top1Badge');
  const telegramBtn = document.getElementById('telegramBtn');
  const overlayActions = document.getElementById('overlayActions');
  const restartBtn = document.getElementById('restartBtn');
  const claimBtn = document.getElementById('claimBtn');
  const claimBonusLandingBtn = document.getElementById('claimBonusLandingBtn');
  const todayTopScoreValue = document.getElementById('todayTopScoreValue');
  const bonusDaysText = document.getElementById('bonusDaysText');

  const claimModal = document.getElementById('claimModal');
  const claimModalClose = document.getElementById('claimModalClose');
  const claimDoneClose = document.getElementById('claimDoneClose');
  const claimFormView = document.getElementById('claimFormView');
  const claimDoneView = document.getElementById('claimDoneView');
  const claimForm = document.getElementById('claimForm');
  const claimScoreHint = document.getElementById('claimScoreHint');
  const claimNameInput = document.getElementById('claimName');
  const claimPhoneInput = document.getElementById('claimPhone');
  const claimEmailInput = document.getElementById('claimEmail');

  const query = new URLSearchParams(window.location.search);
  const DEBUG_ENABLED = query.get('debug') === '1';

  const staticBaseURL = new URL('./static/', window.location.href);
  const assetsBaseURL = new URL('./assets/', staticBaseURL);

  const DEFAULT_LEVEL_THRESHOLDS = [0, 5, 10, 15, 20];

  const rawConfig = window.GAME_CONFIG || {};

  const SETTINGS = {
    refHeight: 640,
    world: {
      groundRatio: 0.86,
      birdXRatio: 0.28,
      birdWidth: 48,
      birdHeight: 36,
    },
    hitbox: {
      birdWidthScale: 0.86,
      birdHeightScale: 0.82,
    },
    obstacle: {
      baseWidth: 76,
      minTop: 72,
      minBottom: 98,
    },
    mobile: {
      breakpoint: 760,
      widthFactor: 0.88,
      gapFactor: 1.06,
      speedFactor: 0.9,
    },
    physics: {
      maxFall: 980,
    },
    pipeGeometry: {
      capHeightRatio: 32 / 300,
      bodyInsetRatio: 28 / 120,
      bodyWidthRatio: 64 / 120,
    },
    spriteTrim: {
      bird: {
        left: 0.172,
        right: 0.094,
        top: 0.266,
        bottom: 0.188,
      },
    },
    colors: {
      skyTop: '#b2deff',
      skyBottom: '#e1f2ff',
      ground: '#cfbd8d',
      groundLine: '#b19054',
      pipe: '#2eb664',
      pipeShade: '#178f4b',
      bird: '#ffd24d',
      birdWing: '#f7a92f',
      score: '#ffffff',
      scoreOutline: 'rgba(10, 20, 38, 0.42)',
      debugBird: '#ef4444',
      debugPipe: '#06b6d4',
      debugPanel: 'rgba(8, 14, 24, 0.74)',
      debugText: '#e5f3ff',
    },
  };

  const assets = {
    bird: null,
    pipeTop: null,
    pipeBottom: null,
    cloud: null,
    hillBack: null,
    hillFront: null,
  };

  const state = {
    mode: 'start',
    score: 0,
    bestSession: 0,
    topScoreToday: normalizeNonNegative(rawConfig.topScoreToday, 0),
    topScoreAllTime: normalizeNonNegative(rawConfig.topScoreAllTime, 0),
    top1AllTime: false,
    levelThresholds: normalizeThresholds(rawConfig.levelThresholds, DEFAULT_LEVEL_THRESHOLDS),
    level: 1,
    settings: getLevelSettings(1),
    obstacles: [],
    spawnTimer: 0,
    bird: {
      x: 0,
      y: 0,
      vy: 0,
      width: 0,
      height: 0,
      hitWidth: 0,
      hitHeight: 0,
    },
    metrics: null,
    lastFrame: 0,
    claimSource: 'landing',
  };

  state.topScoreAllTime = Math.max(state.topScoreAllTime, state.topScoreToday);

  const bonusDays = normalizeNonNegative(rawConfig.bonusDays, 7) || 7;
  const telegramBotURL = typeof rawConfig.telegramBotURL === 'string' ? rawConfig.telegramBotURL.trim() : '';

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function normalizeNonNegative(value, fallback) {
    const normalized = Number(value);
    if (!Number.isFinite(normalized) || normalized < 0) {
      return fallback;
    }
    return Math.round(normalized);
  }

  function normalizeThresholds(raw, fallback) {
    if (!Array.isArray(raw) || raw.length !== 5) {
      return fallback.slice();
    }

    const values = raw.map((item) => Number(item));
    if (values.some((item) => !Number.isFinite(item))) {
      return fallback.slice();
    }

    const rounded = values.map((item) => Math.round(item));
    if (rounded[0] !== 0) {
      return fallback.slice();
    }

    for (let i = 1; i < rounded.length; i += 1) {
      if (rounded[i] <= rounded[i - 1]) {
        return fallback.slice();
      }
    }

    return rounded;
  }

  function getLevelByScore(score, thresholds) {
    let level = 1;
    for (let i = 0; i < thresholds.length; i += 1) {
      if (score >= thresholds[i]) {
        level = i + 1;
      }
    }
    return clamp(level, 1, 5);
  }

  function getLevelSettings(level) {
    const normalizedLevel = clamp(Math.round(level), 1, 5);
    const map = {
      1: {
        obstacleSpeed: 194,
        spawnInterval: 1.26,
        obstacleGap: 184,
        gravity: 1680,
        jumpForce: 476,
      },
      2: {
        obstacleSpeed: 208,
        spawnInterval: 1.17,
        obstacleGap: 172,
        gravity: 1750,
        jumpForce: 469,
      },
      3: {
        obstacleSpeed: 222,
        spawnInterval: 1.08,
        obstacleGap: 160,
        gravity: 1820,
        jumpForce: 462,
      },
      4: {
        obstacleSpeed: 236,
        spawnInterval: 0.99,
        obstacleGap: 148,
        gravity: 1890,
        jumpForce: 456,
      },
      5: {
        obstacleSpeed: 252,
        spawnInterval: 0.9,
        obstacleGap: 136,
        gravity: 1980,
        jumpForce: 451,
      },
    };
    return map[normalizedLevel];
  }

  function evaluateBonuses(score) {
    const hasGrant = score >= 30;
    const hasCourses = score >= 50;

    return {
      hasGrant,
      hasCourses,
      claimEnabled: hasGrant || hasCourses,
      lines: [
        hasGrant ? '✅ Бонус к покупке: грант до 15 000 ₽ (скидка на оплату курса)' : null,
        hasCourses
          ? '✅ Бонус к покупке: 2 курса в подарок — Английский + Нейросети'
          : null,
      ].filter(Boolean),
    };
  }

  function buildClaimHint(score) {
    const rewards = evaluateBonuses(score);
    if (!rewards.claimEnabled) {
      return `Текущий результат: ${score}. Нужны 30+ баллов для открытия бонусов.`;
    }

    if (rewards.hasCourses) {
      return `Текущий результат: ${score}. Открыто 2 бонуса: грант и 2 курса.`;
    }

    return `Текущий результат: ${score}. Открыт бонус: грант до 15 000 ₽.`;
  }

  function postToParent(type, payload) {
    const message = {
      type,
      source: 'flappy-mvp',
      ...payload,
    };

    try {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage(message, '*');
      } else {
        console.log('postMessage fallback', message);
      }
    } catch (error) {
      console.log('postMessage failed', error, message);
    }
  }

  function assetURL(name) {
    const url = new URL(name, assetsBaseURL);
    const version = query.get('assetv') || query.get('v');
    if (version) {
      url.searchParams.set('v', version);
    }
    return url.toString();
  }

  function loadSVG(name) {
    return new Promise((resolve) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = assetURL(name);
    });
  }

  function isDrawable(image) {
    if (!image) {
      return false;
    }
    const w = image.naturalWidth || image.width;
    const h = image.naturalHeight || image.height;
    return w > 0 && h > 0;
  }

  function drawTrimmedImage(image, trim, dx, dy, dw, dh) {
    if (!isDrawable(image) || dw <= 0 || dh <= 0) {
      return false;
    }

    const sourceW = image.naturalWidth || image.width;
    const sourceH = image.naturalHeight || image.height;

    const sx = sourceW * trim.left;
    const sy = sourceH * trim.top;
    const sw = sourceW * (1 - trim.left - trim.right);
    const sh = sourceH * (1 - trim.top - trim.bottom);

    if (sw <= 0 || sh <= 0) {
      return false;
    }

    ctx.drawImage(image, sx, sy, sw, sh, dx, dy, dw, dh);
    return true;
  }

  function updateTopScoreText() {
    todayTopScoreValue.textContent = String(state.topScoreToday);
  }

  function getBirdRect() {
    return {
      x: state.bird.x - state.bird.hitWidth / 2,
      y: state.bird.y - state.bird.hitHeight / 2,
      w: state.bird.hitWidth,
      h: state.bird.hitHeight,
    };
  }

  function rectIntersects(a, b) {
    return (
      a.x < b.x + b.w &&
      a.x + a.w > b.x &&
      a.y < b.y + b.h &&
      a.y + a.h > b.y
    );
  }

  function getPipeRects(obstacle) {
    const m = state.metrics;
    const g = SETTINGS.pipeGeometry;
    const rects = [];

    const topCapH = Math.min(obstacle.top, obstacle.top * g.capHeightRatio);
    const topBodyH = Math.max(0, obstacle.top - topCapH);

    if (topBodyH > 0.5) {
      rects.push({
        x: obstacle.x + obstacle.width * g.bodyInsetRatio,
        y: 0,
        w: obstacle.width * g.bodyWidthRatio,
        h: topBodyH,
      });
    }

    if (topCapH > 0.5) {
      rects.push({
        x: obstacle.x,
        y: obstacle.top - topCapH,
        w: obstacle.width,
        h: topCapH,
      });
    }

    const bottomHeight = m.groundY - obstacle.bottomY;
    const bottomCapH = Math.min(bottomHeight, bottomHeight * g.capHeightRatio);
    const bottomBodyY = obstacle.bottomY + bottomCapH;
    const bottomBodyH = Math.max(0, m.groundY - bottomBodyY);

    if (bottomCapH > 0.5) {
      rects.push({
        x: obstacle.x,
        y: obstacle.bottomY,
        w: obstacle.width,
        h: bottomCapH,
      });
    }

    if (bottomBodyH > 0.5) {
      rects.push({
        x: obstacle.x + obstacle.width * g.bodyInsetRatio,
        y: bottomBodyY,
        w: obstacle.width * g.bodyWidthRatio,
        h: bottomBodyH,
      });
    }

    return rects;
  }

  function updateGameOverRewards() {
    const rewards = evaluateBonuses(state.score);

    bonusListEl.innerHTML = '';

    if (rewards.lines.length === 0) {
      bonusEmptyEl.classList.remove('hidden');
    } else {
      bonusEmptyEl.classList.add('hidden');
      for (const line of rewards.lines) {
        const item = document.createElement('li');
        item.textContent = line;
        bonusListEl.appendChild(item);
      }
    }

    claimBtn.disabled = !rewards.claimEnabled;

    if (state.top1AllTime) {
      top1BadgeEl.classList.remove('hidden');
      if (telegramBotURL) {
        telegramBtn.classList.remove('hidden');
        telegramBtn.href = telegramBotURL;
      } else {
        telegramBtn.classList.add('hidden');
      }
    } else {
      top1BadgeEl.classList.add('hidden');
      telegramBtn.classList.add('hidden');
    }
  }

  function setMode(mode) {
    state.mode = mode;

    if (mode === 'start') {
      overlay.classList.remove('hidden');
      overlay.className = 'overlay start';
      overlayTitle.textContent = 'Flappy Логомашина';
      overlaySubtitle.textContent = 'Нажми или тапни, чтобы начать';
      gameOverContent.classList.add('hidden');
      overlayActions.classList.add('hidden');
      return;
    }

    if (mode === 'playing') {
      overlay.classList.add('hidden');
      return;
    }

    overlay.classList.remove('hidden');
    overlay.className = 'overlay gameover';
    overlayTitle.textContent = `Результат: ${state.score} баллов`;
    overlaySubtitle.textContent = 'Закрепи бонус за заявкой — он действует при покупке курса.';
    bestScoreEl.textContent = String(state.bestSession);
    gameOverContent.classList.remove('hidden');
    overlayActions.classList.remove('hidden');
    updateGameOverRewards();
  }

  function applyLevelSettings(level, force = false) {
    const normalizedLevel = clamp(Math.round(level), 1, 5);
    if (!force && normalizedLevel === state.level) {
      return;
    }
    state.level = normalizedLevel;
    state.settings = getLevelSettings(normalizedLevel);

    if (state.metrics) {
      applyMetricsSettings(state.metrics);
    }
  }

  function applyMetricsSettings(metrics) {
    const scale = metrics.height / SETTINGS.refHeight;
    const mobile = metrics.width < SETTINGS.mobile.breakpoint;

    metrics.groundY = metrics.height * SETTINGS.world.groundRatio;
    metrics.birdX = metrics.width * SETTINGS.world.birdXRatio;
    metrics.birdWidth = Math.max(34, SETTINGS.world.birdWidth * scale);
    metrics.birdHeight = Math.max(26, SETTINGS.world.birdHeight * scale);
    metrics.birdHitWidth = metrics.birdWidth * SETTINGS.hitbox.birdWidthScale;
    metrics.birdHitHeight = metrics.birdHeight * SETTINGS.hitbox.birdHeightScale;

    metrics.pipeWidth = Math.max(
      56,
      SETTINGS.obstacle.baseWidth * scale * (mobile ? SETTINGS.mobile.widthFactor : 1)
    );
    metrics.obstacleGap = Math.max(
      114,
      state.settings.obstacleGap * scale * (mobile ? SETTINGS.mobile.gapFactor : 1)
    );
    metrics.obstacleSpeed = state.settings.obstacleSpeed * scale * (mobile ? SETTINGS.mobile.speedFactor : 1);
    metrics.gravity = state.settings.gravity * scale;
    metrics.jumpForce = state.settings.jumpForce * scale;
    metrics.spawnInterval = state.settings.spawnInterval;
    metrics.maxFall = SETTINGS.physics.maxFall * scale;

    metrics.minTop = SETTINGS.obstacle.minTop * scale;
    metrics.minBottom = SETTINGS.obstacle.minBottom * scale;
  }

  function recalcMetrics() {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !height) {
      return;
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const nextMetrics = { width, height, dpr };
    applyMetricsSettings(nextMetrics);

    if (state.metrics) {
      const prev = state.metrics;
      const sx = width / prev.width;
      const sy = height / prev.height;

      state.bird.y *= sy;
      state.bird.y = clamp(
        state.bird.y,
        nextMetrics.birdHitHeight / 2,
        nextMetrics.groundY - nextMetrics.birdHitHeight / 2
      );

      state.obstacles = state.obstacles.map((obstacle) => {
        const oldGap = obstacle.bottomY - obstacle.top;
        const scaledTop = obstacle.top * sy;
        const scaledGap = oldGap * sy;
        return {
          ...obstacle,
          x: obstacle.x * sx,
          width: nextMetrics.pipeWidth,
          top: scaledTop,
          bottomY: scaledTop + scaledGap,
        };
      });
    } else {
      state.bird.y = height * 0.42;
    }

    state.metrics = nextMetrics;

    state.bird.x = nextMetrics.birdX;
    state.bird.width = nextMetrics.birdWidth;
    state.bird.height = nextMetrics.birdHeight;
    state.bird.hitWidth = nextMetrics.birdHitWidth;
    state.bird.hitHeight = nextMetrics.birdHitHeight;

    if (state.mode === 'start') {
      state.bird.y = nextMetrics.height * 0.42;
    }
  }

  function resetRound() {
    state.score = 0;
    state.top1AllTime = false;
    state.obstacles = [];
    state.spawnTimer = 0;
    state.bird.vy = 0;

    applyLevelSettings(getLevelByScore(0, state.levelThresholds), true);

    if (state.metrics) {
      state.bird.x = state.metrics.birdX;
      state.bird.y = state.metrics.height * 0.42;
    }
  }

  function spawnObstacle() {
    const m = state.metrics;
    const maxTop = m.groundY - m.minBottom - m.obstacleGap;
    const minTop = m.minTop;
    const top = minTop + Math.random() * Math.max(1, maxTop - minTop);

    state.obstacles.push({
      x: m.width + m.pipeWidth,
      width: m.pipeWidth,
      top,
      bottomY: top + m.obstacleGap,
      passed: false,
    });
  }

  function updateLevelByScore() {
    const level = getLevelByScore(state.score, state.levelThresholds);
    if (level !== state.level) {
      applyLevelSettings(level);
    }
  }

  function endRound() {
    if (state.mode !== 'playing') {
      return;
    }

    state.bestSession = Math.max(state.bestSession, state.score);
    if (state.score > state.topScoreToday) {
      state.topScoreToday = state.score;
      updateTopScoreText();
    }

    if (state.score > state.topScoreAllTime) {
      state.topScoreAllTime = state.score;
      state.top1AllTime = true;
      postToParent('GAME_TOP1_ALLTIME', {
        score: state.score,
      });
    }

    postToParent('GAME_ROUND_END', {
      score: state.score,
      level: state.level,
      top1_alltime: state.top1AllTime,
    });

    setMode('gameover');
  }

  function flap() {
    if (state.mode !== 'playing') {
      return;
    }
    state.bird.vy = -state.metrics.jumpForce;
  }

  function startRound() {
    resetRound();
    setMode('playing');
    flap();
  }

  function primaryAction() {
    if (state.mode === 'start') {
      startRound();
      return;
    }

    if (state.mode === 'playing') {
      flap();
    }
  }

  function update(dt) {
    const m = state.metrics;

    state.bird.vy = Math.min(state.bird.vy + m.gravity * dt, m.maxFall);
    state.bird.y += state.bird.vy * dt;

    const birdRect = getBirdRect();
    if (birdRect.y < 0) {
      state.bird.y = state.bird.hitHeight / 2;
      state.bird.vy = 0;
    }

    const groundedRect = getBirdRect();
    if (groundedRect.y + groundedRect.h >= m.groundY) {
      state.bird.y = m.groundY - state.bird.hitHeight / 2;
      endRound();
      return;
    }

    state.spawnTimer += dt;
    while (state.spawnTimer >= m.spawnInterval) {
      state.spawnTimer -= m.spawnInterval;
      spawnObstacle();
    }

    const currentBirdRect = getBirdRect();

    for (const obstacle of state.obstacles) {
      obstacle.x -= m.obstacleSpeed * dt;

      if (!obstacle.passed && obstacle.x + obstacle.width < currentBirdRect.x) {
        obstacle.passed = true;
        state.score += 1;
        updateLevelByScore();
      }

      const hitRects = getPipeRects(obstacle);
      for (const rect of hitRects) {
        if (rectIntersects(currentBirdRect, rect)) {
          endRound();
          return;
        }
      }
    }

    state.obstacles = state.obstacles.filter((obstacle) => obstacle.x + obstacle.width > -4);
  }

  function drawCloudFallback(x, y, width, alpha) {
    const h = width * 0.45;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = 'rgba(255,255,255,0.78)';
    ctx.beginPath();
    ctx.ellipse(x + width * 0.28, y + h * 0.62, width * 0.24, h * 0.46, 0, 0, Math.PI * 2);
    ctx.ellipse(x + width * 0.52, y + h * 0.42, width * 0.3, h * 0.55, 0, 0, Math.PI * 2);
    ctx.ellipse(x + width * 0.76, y + h * 0.62, width * 0.22, h * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawCloudAsset(x, y, width, alpha) {
    if (!isDrawable(assets.cloud)) {
      drawCloudFallback(x, y, width, alpha);
      return;
    }

    const sourceW = assets.cloud.naturalWidth || assets.cloud.width;
    const sourceH = assets.cloud.naturalHeight || assets.cloud.height;
    const h = width * (sourceH / sourceW);

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.drawImage(assets.cloud, x, y, width, h);
    ctx.restore();
  }

  function drawTiled(image, y, height, offset) {
    if (!isDrawable(image) || height <= 0) {
      return;
    }

    const sourceW = image.naturalWidth || image.width;
    const sourceH = image.naturalHeight || image.height;
    const tileW = Math.max(1, height * (sourceW / sourceH));
    const shift = ((offset % tileW) + tileW) % tileW;

    for (let x = -shift - tileW; x < state.metrics.width + tileW; x += tileW) {
      ctx.drawImage(image, x, y, tileW, height);
    }
  }

  function drawBackground() {
    const m = state.metrics;
    const gradient = ctx.createLinearGradient(0, 0, 0, m.height);
    gradient.addColorStop(0, SETTINGS.colors.skyTop);
    gradient.addColorStop(1, SETTINGS.colors.skyBottom);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, m.width, m.height);

    const t = performance.now() * 0.001;

    const cloudWidth = m.width * (m.width < SETTINGS.mobile.breakpoint ? 0.2 : 0.13);
    const cloudRows = [
      { x: 0.06, y: 0.1, speed: 7.5, alpha: 0.9 },
      { x: 0.34, y: 0.17, speed: 9.1, alpha: 0.8 },
      { x: 0.69, y: 0.12, speed: 8.4, alpha: 0.74 },
    ];
    for (const row of cloudRows) {
      const wrap = m.width + cloudWidth * 2;
      const drift = (t * row.speed * 14) % wrap;
      const x = row.x * m.width - drift;
      const y = row.y * m.height;
      drawCloudAsset(x, y, cloudWidth, row.alpha);
      drawCloudAsset(x + wrap, y, cloudWidth, row.alpha);
    }

    const backH = m.height * (m.width < SETTINGS.mobile.breakpoint ? 0.19 : 0.22);
    const frontH = m.height * (m.width < SETTINGS.mobile.breakpoint ? 0.23 : 0.26);
    drawTiled(assets.hillBack, m.groundY - backH, backH, t * 18);
    drawTiled(assets.hillFront, m.groundY - frontH, frontH, t * 28);

    if (!isDrawable(assets.hillBack) || !isDrawable(assets.hillFront)) {
      ctx.fillStyle = '#7dc896';
      ctx.fillRect(0, m.groundY - frontH + 20, m.width, frontH - 20);
    }

    ctx.fillStyle = SETTINGS.colors.ground;
    ctx.fillRect(0, m.groundY, m.width, m.height - m.groundY);
    ctx.fillStyle = SETTINGS.colors.groundLine;
    ctx.fillRect(0, m.groundY, m.width, 6);
  }

  function drawObstacles() {
    const m = state.metrics;

    for (const obstacle of state.obstacles) {
      const topH = obstacle.top;
      const bottomH = m.groundY - obstacle.bottomY;

      if (isDrawable(assets.pipeTop)) {
        ctx.drawImage(assets.pipeTop, obstacle.x, 0, obstacle.width, topH);
      } else {
        ctx.fillStyle = SETTINGS.colors.pipe;
        ctx.fillRect(obstacle.x, 0, obstacle.width, topH);
        ctx.fillStyle = SETTINGS.colors.pipeShade;
        ctx.fillRect(obstacle.x + obstacle.width * 0.78, 0, obstacle.width * 0.22, topH);
      }

      if (isDrawable(assets.pipeBottom)) {
        ctx.drawImage(assets.pipeBottom, obstacle.x, obstacle.bottomY, obstacle.width, bottomH);
      } else {
        ctx.fillStyle = SETTINGS.colors.pipe;
        ctx.fillRect(obstacle.x, obstacle.bottomY, obstacle.width, bottomH);
        ctx.fillStyle = SETTINGS.colors.pipeShade;
        ctx.fillRect(obstacle.x + obstacle.width * 0.78, obstacle.bottomY, obstacle.width * 0.22, bottomH);
      }
    }
  }

  function drawBird() {
    const tilt = clamp(state.bird.vy / (state.metrics.maxFall || 1), -0.45, 0.65);

    ctx.save();
    ctx.translate(state.bird.x, state.bird.y);
    ctx.rotate(tilt);

    const drawn = drawTrimmedImage(
      assets.bird,
      SETTINGS.spriteTrim.bird,
      -state.bird.width / 2,
      -state.bird.height / 2,
      state.bird.width,
      state.bird.height
    );

    if (!drawn) {
      ctx.fillStyle = SETTINGS.colors.bird;
      ctx.beginPath();
      ctx.ellipse(0, 0, state.bird.width * 0.46, state.bird.height * 0.46, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = SETTINGS.colors.birdWing;
      ctx.beginPath();
      ctx.ellipse(
        -state.bird.width * 0.12,
        state.bird.height * 0.14,
        state.bird.width * 0.24,
        state.bird.height * 0.17,
        -0.4,
        0,
        Math.PI * 2
      );
      ctx.fill();
    }

    ctx.restore();
  }

  function drawScore() {
    if (state.mode !== 'playing') {
      return;
    }

    const m = state.metrics;
    const text = String(state.score);

    ctx.save();
    ctx.textAlign = 'center';
    ctx.font = '700 42px Segoe UI, Arial, sans-serif';
    ctx.fillStyle = SETTINGS.colors.score;
    ctx.strokeStyle = SETTINGS.colors.scoreOutline;
    ctx.lineWidth = 4;
    ctx.strokeText(text, m.width * 0.5, 58);
    ctx.fillText(text, m.width * 0.5, 58);
    ctx.restore();
  }

  function drawDebug() {
    if (!DEBUG_ENABLED || !state.metrics) {
      return;
    }

    const birdRect = getBirdRect();

    ctx.save();
    ctx.lineWidth = 1.4;

    ctx.strokeStyle = SETTINGS.colors.debugBird;
    ctx.strokeRect(birdRect.x, birdRect.y, birdRect.w, birdRect.h);

    ctx.strokeStyle = SETTINGS.colors.debugPipe;
    for (const obstacle of state.obstacles) {
      const rects = getPipeRects(obstacle);
      for (const rect of rects) {
        ctx.strokeRect(rect.x, rect.y, rect.w, rect.h);
      }
    }

    const m = state.metrics;
    const info = [
      'debug=1',
      `score=${state.score} level=${state.level}`,
      `thresholds=${state.levelThresholds.join(',')}`,
      `speed=${m.obstacleSpeed.toFixed(1)} gap=${m.obstacleGap.toFixed(1)}`,
      `spawn=${m.spawnInterval.toFixed(2)} gravity=${m.gravity.toFixed(1)} jump=${m.jumpForce.toFixed(1)}`,
      `canvas=${m.width}x${m.height} dpr=${m.dpr.toFixed(2)} scale=${(m.height / SETTINGS.refHeight).toFixed(2)}`,
      `assets bird=${isDrawable(assets.bird)} top=${isDrawable(assets.pipeTop)} bottom=${isDrawable(assets.pipeBottom)}`,
    ];

    ctx.font = '12px Consolas, Menlo, monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';

    let maxW = 0;
    for (const line of info) {
      maxW = Math.max(maxW, ctx.measureText(line).width);
    }

    const pad = 8;
    const lh = 15;
    const boxW = maxW + pad * 2;
    const boxH = info.length * lh + pad * 2;
    const x = m.width - boxW - 12;
    const y = 12;

    ctx.fillStyle = SETTINGS.colors.debugPanel;
    ctx.fillRect(x, y, boxW, boxH);

    ctx.fillStyle = SETTINGS.colors.debugText;
    for (let i = 0; i < info.length; i += 1) {
      ctx.fillText(info[i], x + pad, y + pad + i * lh);
    }

    ctx.restore();
  }

  function render() {
    if (!state.metrics) {
      return;
    }

    drawBackground();
    drawObstacles();
    drawBird();
    drawScore();
    drawDebug();
  }

  function loop(timestamp) {
    if (!state.metrics) {
      requestAnimationFrame(loop);
      return;
    }

    if (!state.lastFrame) {
      state.lastFrame = timestamp;
    }

    const dt = Math.min(0.034, (timestamp - state.lastFrame) / 1000);
    state.lastFrame = timestamp;

    if (state.mode === 'playing') {
      update(dt);
    }

    render();
    requestAnimationFrame(loop);
  }

  function openClaimModal(source) {
    state.claimSource = source;
    claimModal.classList.remove('hidden');
    claimFormView.classList.remove('hidden');
    claimDoneView.classList.add('hidden');
    claimScoreHint.textContent = buildClaimHint(state.score);
    claimNameInput.focus();
  }

  function closeClaimModal() {
    claimModal.classList.add('hidden');
  }

  function onClaimSubmit(event) {
    event.preventDefault();

    if (!claimForm.checkValidity()) {
      claimForm.reportValidity();
      return;
    }

    const payload = {
      score: state.score,
      best_session: state.bestSession,
      level: state.level,
      top1_alltime: state.top1AllTime,
      source_button: state.claimSource,
      bonuses: evaluateBonuses(state.score),
      lead: {
        name: claimNameInput.value.trim(),
        phone: claimPhoneInput.value.trim(),
        email: claimEmailInput.value.trim(),
      },
    };

    postToParent('GAME_CLAIM_REWARD', payload);

    claimFormView.classList.add('hidden');
    claimDoneView.classList.remove('hidden');
    claimForm.reset();
  }

  function onPrimaryPointer(event) {
    if (event.target.closest('button, a, input, label')) {
      return;
    }

    event.preventDefault();
    primaryAction();
  }

  function setupEvents() {
    canvas.addEventListener('pointerdown', onPrimaryPointer, { passive: false });
    overlay.addEventListener('pointerdown', onPrimaryPointer, { passive: false });

    app.addEventListener('touchmove', (event) => {
      event.preventDefault();
    }, { passive: false });

    document.addEventListener('keydown', (event) => {
      if (event.code !== 'Space' && event.code !== 'ArrowUp') {
        return;
      }
      event.preventDefault();
      primaryAction();
    });

    restartBtn.addEventListener('click', () => {
      startRound();
    });

    claimBtn.addEventListener('click', () => {
      if (claimBtn.disabled) {
        return;
      }
      openClaimModal('gameover');
    });

    claimBonusLandingBtn.addEventListener('click', () => {
      openClaimModal('landing');
    });

    claimModalClose.addEventListener('click', closeClaimModal);
    claimDoneClose.addEventListener('click', closeClaimModal);

    claimModal.addEventListener('pointerdown', (event) => {
      if (event.target === claimModal) {
        closeClaimModal();
      }
    });

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && !claimModal.classList.contains('hidden')) {
        closeClaimModal();
      }
    });

    claimForm.addEventListener('submit', onClaimSubmit);

    if (telegramBtn) {
      telegramBtn.addEventListener('click', () => {
        postToParent('GAME_TOP1_TELEGRAM_CLICK', {
          score: state.score,
        });
      });
    }

    window.addEventListener('resize', recalcMetrics);
  }

  async function preloadAssets() {
    const [bird, pipeTop, pipeBottom, cloud, hillBack, hillFront] = await Promise.all([
      loadSVG('bird.svg'),
      loadSVG('pipe-top.svg'),
      loadSVG('pipe-bottom.svg'),
      loadSVG('cloud.svg'),
      loadSVG('hill-back.svg'),
      loadSVG('hill-front.svg'),
    ]);

    assets.bird = bird;
    assets.pipeTop = pipeTop;
    assets.pipeBottom = pipeBottom;
    assets.cloud = cloud;
    assets.hillBack = hillBack;
    assets.hillFront = hillFront;
  }

  function init() {
    bonusDaysText.textContent = String(bonusDays);
    updateTopScoreText();

    applyLevelSettings(getLevelByScore(0, state.levelThresholds), true);
    recalcMetrics();
    resetRound();
    setMode('start');
    setupEvents();

    preloadAssets().catch(() => {
      console.log('Asset preload failed, fallback rendering will be used.');
    });

    requestAnimationFrame(loop);
  }

  init();
})();