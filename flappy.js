document.addEventListener('DOMContentLoaded', function () {
    const canvas = document.getElementById('flappy-canvas');
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    const GAME_SIZE = 750;
    const BASE_WORLD_WIDTH = GAME_SIZE;
    const WORLD_HEIGHT = GAME_SIZE;
    const PLAYER_X = BASE_WORLD_WIDTH * 0.25;

    let width = BASE_WORLD_WIDTH;
    let height = WORLD_HEIGHT;
    let scale = 1;
    let viewportWidth = GAME_SIZE;
    let viewportHeight = GAME_SIZE;
    let renderScale = 1;
    let renderOffsetX = 0;
    let renderOffsetY = 0;
    let deviceScale = window.devicePixelRatio || 1;
    let lastScore = 0;

    const bgImg = new Image();
    bgImg.src = '/wp-content/themes/lm/assets/img/flappy/bg.png';

    const pipeTopImg = new Image();
    pipeTopImg.src = '/wp-content/themes/lm/assets/img/flappy/pipe-top.png';

    const pipeBottomImg = new Image();
    pipeBottomImg.src = '/wp-content/themes/lm/assets/img/flappy/pipe-bottom.png';

    const playerImg = new Image();
    playerImg.src = '/wp-content/themes/lm/assets/img/flappy/player.png';

    const trailImg = new Image();
    trailImg.src = '/wp-content/themes/lm/assets/img/flappy/trail.svg';

    const pipeTopBodyImg = new Image();
    pipeTopBodyImg.src = '/wp-content/themes/lm/assets/img/flappy/pipe-top-body.png';

    const pipeTopCapImg = new Image();
    pipeTopCapImg.src = '/wp-content/themes/lm/assets/img/flappy/pipe-bottom-body.png';

    const pipeBottomBodyImg = new Image();
    pipeBottomBodyImg.src = '/wp-content/themes/lm/assets/img/flappy/pipe-top-cap.png';

    const pipeBottomCapImg = new Image();
    pipeBottomCapImg.src = '/wp-content/themes/lm/assets/img/flappy/pipe-bottom-cap.png';

    const bgBlendCanvas = document.createElement('canvas');
    const bgBlendCtx = bgBlendCanvas.getContext('2d');

    const bestScoreEl = document.querySelector('.flappy-best-score');
    const claimScoreInput = document.getElementById('flappy_score');
    const claimForm = document.querySelector('#form-popup-flappy .form');

    const overlay = document.querySelector('.flappy-overlay');

    const FIXED_TIMESTEP_MS = 1000 / 60;
    const MAX_FRAME_DELTA_MS = 1000 / 20;
    const MAX_UPDATE_STEPS = 3;
    const BIRD_SPEED_MULTIPLIER = 1.16875;
    const PIPE_SPEED_MULTIPLIER = 1.25;
    const LEVEL_THRESHOLDS = [0, 15, 30, 40, 50];
    const LEVEL_SETTINGS = {
        desktop: {
            1: { gravity: 0.158, jumpVelocity: -5.9, pipeSpeed: 1.12, pipeGap: 246, pipeInterval: 474, pipeWidth: 92, hitInset: 16, hitPadding: 24, birdSize: 92, birdHitScale: 0.32 },
            2: { gravity: 0.188, jumpVelocity: -6.18, pipeSpeed: 1.32, pipeGap: 220, pipeInterval: 430, pipeWidth: 102, hitInset: 18, hitPadding: 32, birdSize: 96, birdHitScale: 0.325 },
            3: { gravity: 0.214, jumpVelocity: -6.42, pipeSpeed: 1.54, pipeGap: 188, pipeInterval: 392, pipeWidth: 114, hitInset: 20, hitPadding: 40, birdSize: 98, birdHitScale: 0.33 },
            4: { gravity: 0.242, jumpVelocity: -6.7, pipeSpeed: 1.78, pipeGap: 160, pipeInterval: 356, pipeWidth: 126, hitInset: 22, hitPadding: 48, birdSize: 100, birdHitScale: 0.335 },
            5: { gravity: 0.268, jumpVelocity: -6.92, pipeSpeed: 1.98, pipeGap: 142, pipeInterval: 324, pipeWidth: 136, hitInset: 24, hitPadding: 56, birdSize: 102, birdHitScale: 0.34 },
        },
    };

    let gravity = 0;
    let jumpVelocity = 0;
    let pipeSpeed = 0;
    let pipeGap = 0;
    let pipeInterval = 0;
    let currentLevel = 1;
    let currentDifficulty = null;

    const player = {
        x: PLAYER_X,
        y: WORLD_HEIGHT / 2,
        radius: 32,
        vy: 0,
    };

    let pipes = [];
    let score = 0;
    let bestScore = Number(localStorage.getItem('flappy_best_score') || 0);
    updateBestScoreUI();

    let globalBestScore = bestScore;

    fetch('/wp-json/flappy/v1/best-score')
        .then(res => res.json())
        .then(data => {
            if (typeof data.best_score === 'number') {
                globalBestScore = data.best_score;
            }
        })
        .catch(() => {});

    let isLastGameTop1 = false;
    let isResultPopupOpen = false;
    let isWaitingForResultPopup = false;
    let resultPopupWatchTimer = null;

    let isRunning = false;
    let isPaused = false;
    let lastFrameTime = 0;
    let frameAccumulator = 0;
    let bgOffset = 0;

    const gameWrap = document.querySelector('.flappy-game-wrap');
    const startBtn = gameWrap?.querySelector('.flappy-start-btn');
    const pauseBtn = gameWrap?.querySelector('.flappy-btn-pause');
    const fullscreenBtn = gameWrap?.querySelector('.flappy-btn-fullscreen');
    const scoreEl = document.querySelector('.flappy-score-value');

    function getLastScore() {
        return Math.max(lastScore, bestScore);
    }

    function getFlappyWebhookUrl() {
        return 'https://hooks.tglk.ru/in/KXk6gDEn5RJ86BHZbruexX2BWMm93R';
    }

    function getSubmitButton(form) {
        return form?.querySelector('.form-btn, .btn');
    }

    function setClaimFormLoading(form, isLoading) {
        if (!form) return;

        const submitBtn = getSubmitButton(form);
        const loading = form.querySelector('.form-loading');
        const checkboxes = form.querySelector('.form__checkboxes');

        if (submitBtn) {
            submitBtn.disabled = isLoading;
        }

        if (checkboxes) {
            checkboxes.style.display = isLoading ? 'none' : '';
        }

        if (loading) {
            loading.style.display = isLoading ? 'block' : 'none';
        }
    }

    function appendYandexClientId(formData) {
        return new Promise(resolve => {
            if (typeof ym !== 'function') {
                resolve(formData);
                return;
            }

            let resolved = false;
            const finish = () => {
                if (resolved) return;
                resolved = true;
                resolve(formData);
            };

            try {
                ym(99122524, 'getClientID', function (clientID) {
                    if (clientID) {
                        formData.append('ym_uid', clientID);
                        formData.append('ym_counter', 99122524);
                    }
                    finish();
                });
                window.setTimeout(finish, 600);
            } catch (error) {
                finish();
            }
        });
    }

    async function submitClaimFormToWebhook(form) {
        if (!form) return;

        if (claimScoreInput) {
            claimScoreInput.value = String(getLastScore());
        }

        const formData = new FormData(form);
        await appendYandexClientId(formData);

        await fetch(getFlappyWebhookUrl(), {
            method: 'POST',
            mode: 'no-cors',
            credentials: 'omit',
            body: formData,
        });
    }

    function showFlappySuccess() {
        if (typeof Fancybox !== 'undefined') {
            Fancybox.close();
        }

        const successBtn = document.querySelector('#success-flappy-btn');
        if (successBtn) {
            successBtn.click();
        }

        try {
            localStorage.setItem('allReadySubmitted', '1');
        } catch (error) {
            // Ignore storage errors in private/incognito contexts.
        }
    }

    function initClaimFormWebhookOverride() {
        if (!claimForm) {
            return;
        }

        claimForm.addEventListener('submit', async function (event) {
            event.preventDefault();
            event.stopPropagation();
            event.stopImmediatePropagation();

            const isValid = typeof window.$ === 'function'
                ? window.$(claimForm).validationEngine('validate')
                : claimForm.checkValidity();

            if (!isValid) {
                return;
            }

            setClaimFormLoading(claimForm, true);

            try {
                await submitClaimFormToWebhook(claimForm);
                showFlappySuccess();
            } catch (error) {
                console.error('Flappy webhook submit failed', error);
            } finally {
                setClaimFormLoading(claimForm, false);
            }
        }, true);
    }

    function resizeGameToWrap() {
        const wrap = document.querySelector('.flappy-game-wrap');
        if (!wrap || !canvas) return;
        const rect = wrap.getBoundingClientRect();
        viewportWidth = Math.max(1, rect.width);
        viewportHeight = Math.max(1, rect.height);
        deviceScale = window.devicePixelRatio || 1;

        canvas.width = Math.max(1, Math.round(viewportWidth * deviceScale));
        canvas.height = Math.max(1, Math.round(viewportHeight * deviceScale));
        canvas.style.width = `${viewportWidth}px`;
        canvas.style.height = `${viewportHeight}px`;

        height = WORLD_HEIGHT;
        const isDesktopFullscreen = !!document.fullscreenElement && viewportWidth > viewportHeight && viewportWidth >= 1024;
        if (isDesktopFullscreen) {
            renderScale = Math.max(0.001, viewportHeight / WORLD_HEIGHT);
            width = Math.max(BASE_WORLD_WIDTH, viewportWidth / renderScale);
            renderOffsetX = (viewportWidth - width * renderScale) / 2;
            renderOffsetY = (viewportHeight - height * renderScale) / 2;
        } else {
            width = BASE_WORLD_WIDTH;
            renderScale = Math.max(0.001, Math.min(1, viewportWidth / width, viewportHeight / height));
            renderOffsetX = (viewportWidth - width * renderScale) / 2;
            renderOffsetY = (viewportHeight - height * renderScale) / 2;
        }
        scale = 1;

        if (!currentDifficulty) {
            applyDifficulty(score, true);
        } else {
            ensurePipeCoverage();
        }
    }

    function updateBestScoreUI() {
        if (bestScoreEl) {
            bestScoreEl.textContent = bestScore + ' балла';
        }
    }

    function resetGame() {
        player.x = PLAYER_X;
        player.y = height / 2;
        player.vy = 0;
        pipes = [];
        score = 0;
        bgOffset = 0;
        frameAccumulator = 0;
        isPaused = false;
        applyDifficulty(score, true);
        updateScoreUI();
        generateInitialPipes();
    }

    function updateScoreUI() {
        if (scoreEl) {
            scoreEl.textContent = score + ' балла';
        }
    }

    function generateInitialPipes() {
        let x = width + 100;
        const pipeCount = Math.max(4, Math.ceil((width + pipeInterval * 2) / pipeInterval));
        for (let i = 0; i < pipeCount; i++) {
            const gapY = getRandomGapY(pipeGap);
            pipes.push(createPipe(x, gapY));
            x += pipeInterval;
        }
    }

    function ensurePipeCoverage() {
        if (!currentDifficulty || !pipes.length) {
            return;
        }

        let lastPipeX = pipes[pipes.length - 1].x;
        const targetX = width + pipeInterval * 2;

        while (lastPipeX < targetX) {
            const gapY = getRandomGapY(pipeGap);
            lastPipeX += pipeInterval;
            pipes.push(createPipe(lastPipeX, gapY));
        }
    }

    function getRandomGapY(gapSize) {
        const margin = Math.max(110 * scale, 92);
        const minY = margin;
        const maxY = Math.max(minY + 10, height - margin - gapSize);
        return Math.floor(Math.random() * (maxY - minY + 1)) + minY;
    }

    function createPipe(x, gapY) {
        const pipeWidth = currentDifficulty.pipeWidth * scale;
        return {
            x,
            width: pipeWidth,
            gapY,
            gapSize: pipeGap,
            hitInset: currentDifficulty.hitInset * scale,
            hitPadding: currentDifficulty.hitPadding * scale,
            passed: false,
        };
    }

    function getLevelByScore(value) {
        let level = 1;

        LEVEL_THRESHOLDS.forEach((threshold, index) => {
            if (value >= threshold) {
                level = index + 1;
            }
        });

        return level;
    }

    function getLevelSettings(level) {
        const bucket = LEVEL_SETTINGS.desktop;
        return bucket[level] || bucket[1];
    }

    function applyDifficulty(nextScore, force) {
        const nextLevel = getLevelByScore(nextScore);
        const levelChanged = nextLevel !== currentLevel;
        if (!force && !levelChanged && currentDifficulty) {
            return;
        }

        currentLevel = nextLevel;
        currentDifficulty = getLevelSettings(currentLevel);
        gravity = currentDifficulty.gravity * BIRD_SPEED_MULTIPLIER;
        jumpVelocity = currentDifficulty.jumpVelocity * BIRD_SPEED_MULTIPLIER;
        pipeSpeed = currentDifficulty.pipeSpeed * PIPE_SPEED_MULTIPLIER;
        pipeGap = currentDifficulty.pipeGap * scale;
        pipeInterval = currentDifficulty.pipeInterval * scale;
        player.radius = currentDifficulty.birdSize * scale * currentDifficulty.birdHitScale;

        if (pipes.length) {
            retuneUpcomingPipes();
        }
    }

    function retuneUpcomingPipes() {
        const minY = Math.max(110 * scale, 92);
        const maxY = Math.max(minY + 10, height - minY - pipeGap);

        pipes.forEach(pipe => {
            if (pipe.x < width) {
                return;
            }

            const gapCenter = pipe.gapY + pipe.gapSize / 2;
            pipe.width = currentDifficulty.pipeWidth * scale;
            pipe.gapSize = pipeGap;
            pipe.hitInset = currentDifficulty.hitInset * scale;
            pipe.hitPadding = currentDifficulty.hitPadding * scale;
            pipe.gapY = Math.max(minY, Math.min(maxY, gapCenter - pipe.gapSize / 2));
        });
    }

    function startGame() {
        resizeGameToWrap();
        if (isRunning) return;
        resetGame();
        isRunning = true;
        isWaitingForResultPopup = false;
        stopResultPopupWatcher();
        lastFrameTime = performance.now();
        frameAccumulator = 0;
        requestAnimationFrame(loop);
        hideRestartOverlay();
        if (pauseBtn) {
            pauseBtn.hidden = false;
            pauseBtn.title = 'Пауза';
            pauseBtn.innerHTML = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M8.64 21.75H5.01C3.15 21.75 2.25 20.89 2.25 19.11V4.89C2.25 3.11 3.15 2.25 5.01 2.25H8.64C10.5 2.25 11.4 3.11 11.4 4.89V19.11C11.4 20.89 10.5 21.75 8.64 21.75ZM5.01 3.75C3.93 3.75 3.75 4.02 3.75 4.89V19.11C3.75 19.98 3.92 20.25 5.01 20.25H8.64C9.72 20.25 9.9 19.98 9.9 19.11V4.89C9.9 4.02 9.73 3.75 8.64 3.75H5.01Z" fill="#7740F3" stroke="#7740F3" stroke-width="0.5"/><path d="M18.99 21.75H15.36C13.5 21.75 12.6 20.89 12.6 19.11V4.89C12.6 3.11 13.5 2.25 15.36 2.25H18.99C20.85 2.25 21.75 3.11 21.75 4.89V19.11C21.75 20.89 20.85 21.75 18.99 21.75ZM15.36 3.75C14.28 3.75 14.1 4.02 14.1 4.89V19.11C14.1 19.98 14.27 20.25 15.36 20.25H18.99C20.07 20.25 20.25 19.98 20.25 19.11V4.89C20.25 4.02 20.08 3.75 18.99 3.75H15.36Z" fill="#7740F3" stroke="#7740F3" stroke-width="0.5"/></svg>';
        }
    }

    function hideRestartOverlay() {
        if (startBtn) {
            startBtn.style.display = 'none';
        }
        if (overlay) {
            overlay.style.display = 'none';
        }
    }

    function showRestartOverlay() {
        if (isRunning || isResultPopupOpen || isWaitingForResultPopup) {
            return;
        }

        if (startBtn) {
            startBtn.style.display = 'block';
            startBtn.textContent = 'Играть снова';
        }
        if (overlay) {
            overlay.style.display = 'flex';
        }
    }

    function scheduleRestartOverlay() {
        window.setTimeout(() => {
            handleResultPopupClosed();
        }, 60);
    }

    function stopResultPopupWatcher() {
        if (resultPopupWatchTimer) {
            window.clearInterval(resultPopupWatchTimer);
            resultPopupWatchTimer = null;
        }
    }

    function hasOpenFancybox() {
        return !!document.querySelector('.fancybox__container');
    }

    function handleResultPopupClosed() {
        if (hasOpenFancybox()) {
            return;
        }

        stopResultPopupWatcher();
        isResultPopupOpen = false;
        isWaitingForResultPopup = false;

        if (!isRunning) {
            showRestartOverlay();
        }
    }

    function watchResultPopupClose() {
        stopResultPopupWatcher();
        resultPopupWatchTimer = window.setInterval(() => {
            handleResultPopupClosed();
        }, 150);
    }

    function gameOver() {
        if (!isRunning) return;
        isRunning = false;
        lastScore = score;
        isWaitingForResultPopup = true;

        if (pauseBtn) pauseBtn.hidden = true;
        hideRestartOverlay();

        if (score > bestScore) {
            bestScore = score;
            localStorage.setItem('flappy_best_score', String(bestScore));
            updateBestScoreUI();
        }

        isLastGameTop1 = false;

        fetch('/wp-json/flappy/v1/save-score', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ score }),
        })
            .then(res => res.json())
            .then(data => {
                if (typeof data.best_score === 'number') {
                    globalBestScore = data.best_score;
                }
                if (data.is_top1) {
                    isLastGameTop1 = true;
                }

                openResultPopup(score, bestScore, globalBestScore, isLastGameTop1);
            })
            .catch(() => {
                openResultPopup(score, bestScore, globalBestScore, false);
            });
    }

    function openResultPopup(score, bestScore, globalBestScore, isTop1ForThisUser) {
        const popup = document.getElementById('flappy-result');
        if (!popup) return;

        const scoreEl    = popup.querySelector('.flappy-popup__score');
        const bonusesEl  = popup.querySelector('.js-flappy-popup-bonuses');
        const top1El     = popup.querySelector('.js-flappy-top1');
        const fixBtn     = popup.querySelector('.js-flappy-fix-bonus');
        const retryBtn   = popup.querySelector('.js-flappy-retry');
        const telegramEl = popup.querySelector('.js-flappy-telegram');

        const isTop1 = !!isTop1ForThisUser;
        const eligibleScore = Math.max(score, bestScore);
        const canClaimPrize = eligibleScore >= 30 || isTop1;

        if (claimScoreInput) {
            claimScoreInput.value = String(eligibleScore);
        }

        if (scoreEl) {
            scoreEl.textContent = score + ' баллов';
        }

        if (bonusesEl) {
            bonusesEl.innerHTML = '';

            const bonusDot = `
        <span class="flappy-bonus-dot" aria-hidden="true">
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none"
                 xmlns="http://www.w3.org/2000/svg">
                <circle cx="8" cy="8" r="8" fill="#7740F3"/>
            </svg>
        </span>
    `;

            const bonusGrant = `
        <div class="flappy-bonus-item l-flex l-gap-2">
            ${bonusDot}
            <div  class="l-flex l-flex-wrap">
            <span class="text-2 l-text-neon-purple">Бонус к покупке:</span>
            <span class="text-2">грант до 15 000 ₽</span>
            <span class="text-2">(скидка на оплату курса)</span>
            </div>
        </div>
    `;

            const bonusCourses = `
        <div class="flappy-bonus-item l-flex l-gap-2">
            ${bonusDot}
            <div class="l-flex l-flex-wrap">
            <span class="text-2 l-text-neon-purple">Бонус к покупке:</span>
            <span class="text-2">2 курса в подарок</span>
            <span class="text-2">— Английский + Нейросети</span>
            </div>
        </div>
    `;

            // меньше 30 баллов (score < 1, не ТОП‑1)
            if (eligibleScore < 30 && !isTop1) {
                bonusesEl.innerHTML =
                    'Бонусы пока не открыты. Набери 30+ для<br>гранта или 50+ для 2 курсов.';
            }

            if (eligibleScore >= 30 && eligibleScore < 50 && !isTop1) {
                bonusesEl.innerHTML = bonusGrant;
            }

            if (eligibleScore >= 50 && !isTop1) {
                bonusesEl.innerHTML = bonusGrant + bonusCourses;
            }

            if (isTop1) {
                bonusesEl.innerHTML = bonusGrant + bonusCourses;
            }
        }

        if (fixBtn && retryBtn) {
            retryBtn.disabled = false;
            retryBtn.classList.remove('btn-send');
            retryBtn.classList.add('btn-outline');
            fixBtn.disabled = !canClaimPrize;

            if (canClaimPrize) {
                fixBtn.classList.remove('btn-outline');
                fixBtn.classList.add('btn-send');
            } else {
                retryBtn.classList.remove('btn-outline');
                retryBtn.classList.add('btn-send');
                fixBtn.classList.remove('btn-send');
                fixBtn.classList.add('btn-outline');
            }
        }

        if (top1El) {
            top1El.style.display = isTop1 ? '' : 'none';
        }
        if (telegramEl) {
            telegramEl.style.display = isTop1 ? '' : 'none';
        }

        if (typeof Fancybox !== 'undefined') {
            isResultPopupOpen = true;
            isWaitingForResultPopup = false;
            watchResultPopupClose();
            Fancybox.show([
                {
                    src: '#flappy-result',
                    type: 'inline',
                },
            ]);
        } else {
            isResultPopupOpen = false;
            isWaitingForResultPopup = false;
            showRestartOverlay();
        }
    }

    function togglePause() {
        if (!isRunning) return;
        isPaused = !isPaused;

        if (pauseBtn) {
            if (isPaused) {
                pauseBtn.innerHTML = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M4 12V8.44002C4 4.02002 7.13 2.21002 10.96 4.42002L14.05 6.20002L17.14 7.98002C20.97 10.19 20.97 13.81 17.14 16.02L14.05 17.8L10.96 19.58C7.13 21.79 4 19.98 4 15.56V12Z" stroke="#7740F3" stroke-width="2" stroke-miterlimit="10" stroke-linecap="round" stroke-linejoin="round"/></svg>';
                pauseBtn.title = 'Продолжить';
            } else {
                pauseBtn.innerHTML = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M8.64 21.75H5.01C3.15 21.75 2.25 20.89 2.25 19.11V4.89C2.25 3.11 3.15 2.25 5.01 2.25H8.64C10.5 2.25 11.4 3.11 11.4 4.89V19.11C11.4 20.89 10.5 21.75 8.64 21.75ZM5.01 3.75C3.93 3.75 3.75 4.02 3.75 4.89V19.11C3.75 19.98 3.92 20.25 5.01 20.25H8.64C9.72 20.25 9.9 19.98 9.9 19.11V4.89C9.9 4.02 9.73 3.75 8.64 3.75H5.01Z" fill="#7740F3" stroke="#7740F3" stroke-width="0.5"/><path d="M18.99 21.75H15.36C13.5 21.75 12.6 20.89 12.6 19.11V4.89C12.6 3.11 13.5 2.25 15.36 2.25H18.99C20.85 2.25 21.75 3.11 21.75 4.89V19.11C21.75 20.89 20.85 21.75 18.99 21.75ZM15.36 3.75C14.28 3.75 14.1 4.02 14.1 4.89V19.11C14.1 19.98 14.27 20.25 15.36 20.25H18.99C20.07 20.25 20.25 19.98 20.25 19.11V4.89C20.25 4.02 20.08 3.75 18.99 3.75H15.36Z" fill="#7740F3" stroke="#7740F3" stroke-width="0.5"/></svg>';
                pauseBtn.title = 'Пауза';
            }
        }

        if (!isPaused) {
            lastFrameTime = performance.now();
            requestAnimationFrame(loop);
        }
    }

    function drawViewportBackdrop() {
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        const backdrop = ctx.createLinearGradient(0, 0, 0, canvas.height);
        backdrop.addColorStop(0, '#56bdd5');
        backdrop.addColorStop(0.58, '#4aa7ba');
        backdrop.addColorStop(1, '#2f7f89');
        ctx.fillStyle = backdrop;
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        if (bgImg.complete && bgImg.naturalWidth) {
            const sourceW = bgImg.naturalWidth || bgImg.width;
            const sourceH = bgImg.naturalHeight || bgImg.height;
            const scaleToCover = Math.max(canvas.width / sourceW, canvas.height / sourceH);
            const drawW = sourceW * scaleToCover;
            const drawH = sourceH * scaleToCover;
            const drawX = (canvas.width - drawW) / 2;
            const drawY = (canvas.height - drawH) / 2;
            ctx.globalAlpha = 0.9;
            ctx.drawImage(bgImg, drawX, drawY, drawW, drawH);
            ctx.globalAlpha = 1;
        }

        ctx.restore();
    }

    function drawBackground() {
        ctx.save();
        const gradient = ctx.createLinearGradient(0, 0, 0, height);
        gradient.addColorStop(0, '#56bdd5');
        gradient.addColorStop(0.58, '#4aa7ba');
        gradient.addColorStop(1, '#2f7f89');
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, width, height);
        ctx.restore();

        if (bgImg.complete && bgImg.naturalWidth) {
            const sourceW = bgImg.naturalWidth || bgImg.width;
            const sourceH = bgImg.naturalHeight || bgImg.height;
            const scaleToCover = Math.max(width / sourceW, height / sourceH);
            const drawW = sourceW * scaleToCover;
            const drawH = sourceH * scaleToCover;
            const drawY = (height - drawH) / 2;
            const maxShift = Math.max(0, drawW - width);

            if (maxShift <= 1) {
                ctx.drawImage(bgImg, (width - drawW) / 2, drawY, drawW, drawH);
                return;
            }

            const overlap = Math.min(
                maxShift * 0.55,
                Math.max(width * 0.28, 220 * scale)
            );
            const loopDistance = Math.max(1, drawW - overlap);
            const offset = bgOffset % loopDistance;
            const firstX = -offset;
            const secondX = firstX + loopDistance;

            ctx.drawImage(bgImg, firstX, drawY, drawW, drawH);

            const overlapStart = Math.max(0, secondX);
            const overlapWidth = Math.min(overlap, width - overlapStart);
            const nonOverlapStart = secondX + overlap;

            if (nonOverlapStart < width) {
                ctx.save();
                ctx.beginPath();
                ctx.rect(nonOverlapStart, 0, width - nonOverlapStart, height);
                ctx.clip();
                ctx.drawImage(bgImg, secondX, drawY, drawW, drawH);
                ctx.restore();
            }

            if (overlapWidth > 1 && bgBlendCtx) {
                const blendWidth = Math.ceil(overlapWidth);
                const blendHeight = Math.ceil(drawH);

                if (bgBlendCanvas.width !== blendWidth || bgBlendCanvas.height !== blendHeight) {
                    bgBlendCanvas.width = blendWidth;
                    bgBlendCanvas.height = blendHeight;
                } else {
                    bgBlendCtx.clearRect(0, 0, blendWidth, blendHeight);
                }

                // Draw the beginning of the next loop, then softly reveal it
                // across the overlap from fully transparent to fully opaque.
                bgBlendCtx.drawImage(bgImg, 0, 0, drawW, drawH);
                bgBlendCtx.globalCompositeOperation = 'destination-in';
                const fade = bgBlendCtx.createLinearGradient(0, 0, blendWidth, 0);
                fade.addColorStop(0, 'rgba(255,255,255,0)');
                fade.addColorStop(0.22, 'rgba(255,255,255,0.18)');
                fade.addColorStop(0.58, 'rgba(255,255,255,0.62)');
                fade.addColorStop(1, 'rgba(255,255,255,1)');
                bgBlendCtx.fillStyle = fade;
                bgBlendCtx.fillRect(0, 0, blendWidth, blendHeight);
                bgBlendCtx.globalCompositeOperation = 'source-over';

                ctx.drawImage(bgBlendCanvas, overlapStart, drawY, overlapWidth, drawH);
            }
        }
    }

    function drawPlayer() {
        ctx.save();
        ctx.translate(player.x, player.y);

        let angle = Math.max(-0.5, Math.min(0.5, player.vy / 8));
        ctx.rotate(angle);

        if (playerImg.complete && playerImg.naturalWidth) {
            const baseSize = currentDifficulty ? currentDifficulty.birdSize : 92;
            const size = baseSize * scale;
            ctx.drawImage(playerImg, -size / 2, -size / 2, size, size);
        } else {
            ctx.fillStyle = '#ff0';
            ctx.beginPath();
            ctx.arc(0, 0, player.radius, 0, Math.PI * 2);
            ctx.fill();
        }

        ctx.restore();
    }

    function drawPipes() {
        const overlap = 1;

        pipes.forEach(pipe => {
            const gapTop = pipe.gapY;
            const gapBottom = pipe.gapY + pipe.gapSize;

            if (
                pipeTopBodyImg.complete && pipeTopBodyImg.naturalWidth &&
                pipeTopCapImg.complete && pipeTopCapImg.naturalWidth
            ) {
                const bodyScale = pipe.width / pipeTopBodyImg.width;
                const capScale  = pipe.width / pipeTopCapImg.width;

                const bodyH = Math.round(pipeTopBodyImg.height * bodyScale);
                const capH  = Math.round(pipeTopCapImg.height * capScale);

                const capY = gapTop - capH;
                ctx.drawImage(
                    pipeTopCapImg,
                    0, 0,
                    pipeTopCapImg.width, pipeTopCapImg.height,
                    pipe.x,
                    capY,
                    pipe.width,
                    capH
                );

                let y = capY;
                while (y > 0) {
                    const h = Math.min(bodyH, y + overlap);
                    ctx.drawImage(
                        pipeTopBodyImg,
                        0, 0,
                        pipeTopBodyImg.width, pipeTopBodyImg.height,
                        pipe.x,
                        y - h,
                        pipe.width,
                        h
                    );
                    y -= (h - overlap);
                }
            } else {
                ctx.fillStyle = '#2ecc71';
                ctx.fillRect(pipe.x, 0, pipe.width, gapTop);
            }

            if (
                pipeBottomBodyImg.complete && pipeBottomBodyImg.naturalWidth &&
                pipeBottomCapImg.complete && pipeBottomCapImg.naturalWidth
            ) {
                const bodyScale = pipe.width / pipeBottomBodyImg.width;
                const capScale  = pipe.width / pipeBottomCapImg.width;

                const bodyH = Math.round(pipeBottomBodyImg.height * bodyScale);
                const capH  = Math.round(pipeBottomCapImg.height * capScale);

                const capY = gapBottom;
                ctx.drawImage(
                    pipeBottomCapImg,
                    0, 0,
                    pipeBottomCapImg.width, pipeBottomCapImg.height,
                    pipe.x,
                    capY,
                    pipe.width,
                    capH
                );

                let y = capY + capH;
                while (y < height) {
                    const h = Math.min(bodyH, height - y + overlap);
                    ctx.drawImage(
                        pipeBottomBodyImg,
                        0, 0,
                        pipeBottomBodyImg.width, pipeBottomBodyImg.height,
                        pipe.x,
                        y,
                        pipe.width,
                        h
                    );
                    y += (h - overlap);
                }
            } else {
                ctx.fillStyle = '#2ecc71';
                ctx.fillRect(pipe.x, gapBottom, pipe.width, height - gapBottom);
            }
        });
    }

    function drawScore() {
        ctx.save();
        const text = String(score);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        const badgeHeight = Math.max(44, 56 * scale);
        const horizontalPadding = Math.max(24, 28 * scale);
        const fontSize = Math.max(22, 30 * scale);
        ctx.font = `700 ${fontSize}px Georgia, "Times New Roman", serif`;
        const textWidth = ctx.measureText(text).width;
        const badgeWidth = Math.max(74, textWidth + horizontalPadding * 2);
        const x = width / 2;
        const y = Math.max(38, 50 * scale);
        const left = x - badgeWidth / 2;
        const top = y - badgeHeight / 2;
        const radius = badgeHeight / 2;

        ctx.shadowColor = 'rgba(32, 18, 74, 0.18)';
        ctx.shadowBlur = 18 * scale;
        ctx.shadowOffsetY = 6 * scale;
        ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
        roundRect(ctx, left, top, badgeWidth, badgeHeight, radius);
        ctx.fill();

        ctx.shadowColor = 'transparent';
        ctx.lineWidth = Math.max(2, 3 * scale);
        ctx.strokeStyle = 'rgba(130, 85, 255, 0.18)';
        roundRect(ctx, left, top, badgeWidth, badgeHeight, radius);
        ctx.stroke();

        ctx.fillStyle = '#7b45f7';
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.82)';
        ctx.lineWidth = Math.max(3, 4 * scale);
        ctx.strokeText(text, x, y + 1 * scale);
        ctx.fillText(text, x, y + 1 * scale);
        ctx.restore();
    }

    function roundRect(context, x, y, w, h, r) {
        const radius = Math.min(r, w / 2, h / 2);
        context.beginPath();
        context.moveTo(x + radius, y);
        context.arcTo(x + w, y, x + w, y + h, radius);
        context.arcTo(x + w, y + h, x, y + h, radius);
        context.arcTo(x, y + h, x, y, radius);
        context.arcTo(x, y, x + w, y, radius);
        context.closePath();
    }

    function update(frameScale) {
        bgOffset += pipeSpeed * frameScale * 0.22;
        player.vy += gravity * frameScale;
        player.y += player.vy * frameScale;

        if (player.y + player.radius > height) {
            player.y = height - player.radius;
            gameOver();
            return;
        }
        if (player.y - player.radius < 0) {
            player.y = player.radius;
            gameOver();
            return;
        }

        pipes.forEach(pipe => {
            pipe.x -= pipeSpeed * frameScale;
        });

        if (pipes.length && pipes[0].x + pipes[0].width < -50) {
            pipes.shift();
            const lastPipeX = pipes[pipes.length - 1].x;
            const gapY = getRandomGapY(pipeGap);
            pipes.push(createPipe(lastPipeX + pipeInterval, gapY));
        }

        pipes.forEach(pipe => {
            const playerRight = player.x + player.radius;
            const playerLeft  = player.x - player.radius;

            if (!pipe.passed && playerRight > pipe.x + pipe.width) {
                pipe.passed = true;
                score += 1;
                applyDifficulty(score, false);
                updateScoreUI();
            }

            const insetX = pipe.hitInset;
            const pipeLeft  = pipe.x + insetX;
            const pipeRight = pipe.x + pipe.width - insetX;

            if (playerRight < pipeLeft || playerLeft > pipeRight) {
                return;
            }

            const topKillEnd = pipe.gapY - pipe.hitPadding;
            const bottomKillStart = pipe.gapY + pipe.gapSize + pipe.hitPadding;

            const playerTop    = player.y - player.radius;
            const playerBottom = player.y + player.radius;

            const hitTopPipe    = playerTop < topKillEnd;
            const hitBottomPipe = playerBottom > bottomKillStart;

            if (hitTopPipe || hitBottomPipe) {
                gameOver();
            }
        });
    }

    function loop(timestamp) {
        if (!isRunning || isPaused) return;

        if (!lastFrameTime) {
            lastFrameTime = timestamp;
        }

        const frameDelta = Math.min(timestamp - lastFrameTime, MAX_FRAME_DELTA_MS);
        lastFrameTime = timestamp;
        frameAccumulator += frameDelta;

        let steps = 0;
        while (frameAccumulator >= FIXED_TIMESTEP_MS && steps < MAX_UPDATE_STEPS && isRunning) {
            update(1);
            frameAccumulator -= FIXED_TIMESTEP_MS;
            steps += 1;
        }

        if (steps === MAX_UPDATE_STEPS) {
            frameAccumulator = 0;
        }

        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        drawViewportBackdrop();
        ctx.setTransform(
            renderScale * deviceScale,
            0,
            0,
            renderScale * deviceScale,
            renderOffsetX * deviceScale,
            renderOffsetY * deviceScale
        );
        drawBackground();
        drawPipes();
        drawPlayer();
        drawScore();

        if (isRunning) {
            requestAnimationFrame(loop);
        }
    }

    function flap() {
        if (!isRunning) return;
        player.vy = jumpVelocity;
    }

    if (startBtn) {
        startBtn.addEventListener('click', () => {
            if (!isRunning) {
                startGame();
            } else {
                resetGame();
                startGame();
            }
        });
    }

    if (pauseBtn) {
        pauseBtn.addEventListener('click', togglePause);
    }

    function updateFullscreenIcon() {
        if (!fullscreenBtn) return;
        if (document.fullscreenElement) {
            fullscreenBtn.innerHTML = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M3 21L21 3" stroke="#7740F3" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M21 21L3 3" stroke="#7740F3" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
            fullscreenBtn.title = 'Выйти из полного экрана';
        } else {
            fullscreenBtn.innerHTML = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M13 11L21.2 2.8" stroke="#7740F3" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M22 6.8V2H17.2" stroke="#7740F3" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M11 2H9C4 2 2 4 2 9V15C2 20 4 22 9 22H15C20 22 22 20 22 15V13" stroke="#7740F3" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
            fullscreenBtn.title = 'Открыть на весь экран';
        }
    }

    if (fullscreenBtn && gameWrap) {
        fullscreenBtn.addEventListener('click', () => {
            if (!document.fullscreenElement) {
                gameWrap.requestFullscreen?.();
            } else {
                document.exitFullscreen?.();
            }
        });
    }

    function onFullscreenChange() {
        updateFullscreenIcon();
        window.requestAnimationFrame(() => {
            resizeGameToWrap();
        });
    }

    document.addEventListener('fullscreenchange', onFullscreenChange);
    window.addEventListener('resize', resizeGameToWrap);
    updateFullscreenIcon();

    function handleCanvasPress(e) {
        if (e.cancelable) {
            e.preventDefault();
        }
        flap();
    }

    canvas.style.touchAction = 'manipulation';
    canvas.addEventListener('pointerdown', handleCanvasPress);
    window.addEventListener('keydown', e => {
        if (e.code === 'Space' || e.code === 'ArrowUp') {
            e.preventDefault();
            flap();
        }
    });

    document.addEventListener('click', function (e) {
        if (e.target.closest('.js-flappy-retry')) {
            isResultPopupOpen = false;
            isWaitingForResultPopup = false;
            stopResultPopupWatcher();
            if (typeof resetGame === 'function' && typeof startGame === 'function') {
                resetGame();
                startGame();
            }
            if (typeof Fancybox !== 'undefined') {
                Fancybox.close();
            }
        }

        /*if (e.target.closest('.js-flappy-fix-bonus')) {
            if (typeof Fancybox !== 'undefined') {
                Fancybox.close();
            }
        }*/

        if (e.target.closest('[data-fancybox-close]')) {
            scheduleRestartOverlay();
        }
    });

    document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && isResultPopupOpen) {
            scheduleRestartOverlay();
        }
    });
    initClaimFormWebhookOverride();
    resizeGameToWrap();
    updateScoreUI();
});
