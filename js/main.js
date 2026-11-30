/**
 * Main Application Controller for 《零用钱大作战 · 萌趣重置版》
 * Manages UI screens, Arcade/VS/Endless/Practice loops, crisp DAS/ARR input,
 * live chibi portrait reactions, audio preferences, and localStorage stats.
 */

window.PMB = window.PMB || {};

(function () {
  const STORAGE_KEY = 'pmb_save_v1';

  const app = {
    mode: 'vs',          // vs | arcade | endless | practice
    difficulty: 'normal',// easy | normal | hard | master | hell
    roundsToWin: 1,      // 1 (BO1) or 2 (BO3)
    selectedCharId: 'mikan',
    keyPreset: 'qq',

    // Match runtime
    state: 'menu',       // menu | countdown | playing | paused | round_end | match_end
    arcadeStage: 0,
    p1Wins: 0,
    p2Wins: 0,
    matchTime: 0,
    countdownTimer: 0,
    lastFrameTs: 0,

    // Instances
    audio: new PMB.AudioEngine(),
    renderer: null,
    p1Board: null,
    p2Board: null,
    ai: null,

    // Portrait expression cache so we don't thrash DOM innerHTML every frame
    p1Expr: '',
    p2Expr: '',

    // DAS / ARR keyboard responsiveness (secret to authentic QQ feel!)
    heldDir: 0,          // -1 | 0 | 1
    dasTimer: 0,
    arrTimer: 0,
    DAS_DELAY: 0.135,    // 135ms before auto-slide
    ARR_RATE: 0.052,     // 52ms per column slide

    // Persistent profile
    save: {
      bestScore: 0,
      maxCombo: 0,
      wins: 0,
      bgmVol: 0.45,
      sfxVol: 0.75,
      keyPreset: 'qq',
      aimGuide: true,
      screenShake: true
    }
  };

  // --- DOM REFS ---
  const $ = id => document.getElementById(id);

  function loadSave() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) Object.assign(app.save, JSON.parse(raw));
    } catch (_) {}
    app.keyPreset = app.save.keyPreset || 'qq';
    app.audio.setVolumes(app.save.bgmVol, app.save.sfxVol);
  }

  function persistSave() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(app.save));
    } catch (_) {}
  }

  function updateLobbyStats() {
    $('statBestScore').textContent = app.save.bestScore.toLocaleString();
    $('statMaxCombo').textContent = app.save.maxCombo;
    $('statWins').textContent = app.save.wins;
  }

  function renderCharacterGrid() {
    const grid = $('charGrid');
    grid.innerHTML = '';
    for (const ch of PMB.CHARACTERS) {
      const btn = document.createElement('button');
      btn.className = 'char-pick' + (ch.id === app.selectedCharId ? ' selected' : '');
      btn.style.setProperty('--char-accent', ch.accent);
      btn.style.setProperty('--char-tint', ch.tint);
      btn.innerHTML = `
        <div class="char-pick-avatar">${PMB.Characters.renderPortraitSVG(ch, 'normal')}</div>
        <div class="char-pick-name">${ch.name}</div>
        <div class="char-pick-role">${ch.role}</div>
        <div class="char-pick-quote">${ch.quotes.idle}</div>
      `;
      btn.addEventListener('click', () => {
        app.audio.playClick();
        app.audio.playChirp(ch.voicePitch, 'happy');
        app.selectedCharId = ch.id;
        renderCharacterGrid();
      });
      grid.appendChild(btn);
    }
  }

  function updateKeyHintsUI() {
    const preset = PMB.KEY_PRESETS[app.keyPreset] || PMB.KEY_PRESETS.qq;
    $('keyHintsPanel').innerHTML = `
      <div class="mini-guide-title">⌨️ ${preset.name}</div>
      ${preset.hintHTML}
    `;
    document.querySelectorAll('#keyPresetGroup .seg-btn').forEach(b => {
      b.classList.toggle('selected', b.dataset.preset === app.keyPreset);
    });
  }

  function updateModeVisibility() {
    const isVS = app.mode === 'vs';
    const isArcade = app.mode === 'arcade';
    $('difficultyBlock').classList.toggle('hidden', isArcade);
    $('matchFormatWrap').classList.toggle('hidden', !isVS);
    const label = $('difficultyBlock').querySelector('.section-label');
    if (label) {
      label.textContent = isVS ? '2. 选择对手难度' : '2. 选择下落速度难度';
    }
  }

  // --- SCREEN NAVIGATION ---
  function showScreen(name) {
    $('screenMenu').classList.toggle('active', name === 'menu');
    $('screenGame').classList.toggle('active', name === 'game');
    $('btnPause').classList.toggle('hidden', name !== 'game');
  }

  function closeAllModals() {
    ['modalPause', 'modalResult', 'modalHowTo', 'modalSettings'].forEach(id => {
      $(id).classList.add('hidden');
    });
  }

  // --- MATCH SETUP ---
  function startNewSession(fromArcadeNext = false) {
    closeAllModals();
    app.audio.init();
    if (!fromArcadeNext) {
      app.arcadeStage = 0;
    }
    app.p1Wins = 0;
    app.p2Wins = 0;

    const dual = (app.mode === 'vs' || app.mode === 'arcade');
    app.renderer.setMode(dual);
    $('arenaWrapper').classList.toggle('single-mode', !dual);
    $('p2Panel').classList.toggle('hidden', !dual);

    showScreen('game');
    startRound();
  }

  function startRound() {
    const dual = (app.mode === 'vs' || app.mode === 'arcade');
    const diffKey = app.mode === 'arcade'
      ? PMB.ARCADE_STAGES[app.arcadeStage].diff
      : app.difficulty;
    const diffObj = PMB.DIFFICULTIES[diffKey] || PMB.DIFFICULTIES.normal;

    const p1Char = PMB.Characters.getById(app.selectedCharId);
    // Pick distinct opponent character
    const others = PMB.CHARACTERS.filter(c => c.id !== p1Char.id);
    const p2Char = app.mode === 'arcade'
      ? others[app.arcadeStage % others.length]
      : others[Math.floor(Math.random() * others.length)];

    app.p1Board = new PMB.Board({
      id: 'p1',
      isAI: false,
      character: p1Char,
      difficulty: diffObj,
      mode: app.mode,
      audio: app.audio,
      callbacks: {
        onSendAttack: (src, amt) => {
          if (app.p2Board && !app.p2Board.isDead) {
            app.p2Board.receiveAttack(amt);
            app.renderer.spawnAttackArc(0, 1, amt);
          }
        },
        onFreezeOpponent: (src, sec) => {
          if (app.p2Board && !app.p2Board.isDead) app.p2Board.applyFreeze(sec);
        },
        onGameOver: () => handleRoundFinished('p2')
      }
    });

    if (dual) {
      app.p2Board = new PMB.Board({
        id: 'p2',
        isAI: true,
        character: p2Char,
        difficulty: diffObj,
        mode: app.mode,
        audio: app.audio,
        callbacks: {
          onSendAttack: (src, amt) => {
            if (app.p1Board && !app.p1Board.isDead) {
              app.p1Board.receiveAttack(amt);
              app.renderer.spawnAttackArc(1, 0, amt);
            }
          },
          onFreezeOpponent: (src, sec) => {
            if (app.p1Board && !app.p1Board.isDead) app.p1Board.applyFreeze(sec);
          },
          onGameOver: () => handleRoundFinished('p1')
        }
      });
      app.ai = new PMB.AIPlayer(app.p2Board, diffObj);
    } else {
      app.p2Board = null;
      app.ai = null;
    }

    // Update Side Panel Headers
    $('p1CharName').textContent = p1Char.name;
    $('p1Quote').textContent = p1Char.quotes.idle;
    app.p1Expr = '';
    setPortrait('p1', p1Char, 'normal');

    if (dual) {
      $('p2CharName').textContent = p2Char.name;
      $('p2Tag').textContent = `AI ${diffObj.name}`;
      $('p2Quote').textContent = p2Char.quotes.idle;
      app.p2Expr = '';
      setPortrait('p2', p2Char, 'normal');
    }

    // Banner Title & Round Dots
    let titleText = '';
    if (app.mode === 'vs') titleText = `经典对战 · ${diffObj.name} ${diffObj.stars}`;
    else if (app.mode === 'arcade') titleText = `街机闯关 · ${PMB.ARCADE_STAGES[app.arcadeStage].title}`;
    else if (app.mode === 'endless') titleText = `无尽挑战 · ${diffObj.name}`;
    else titleText = `自由练习 · 慢速模式`;
    $('matchModeLabel').textContent = titleText;

    renderRoundDots();
    app.matchTime = 0;
    app.heldDir = 0;
    app.state = 'countdown';
    app.countdownTimer = 1.65;
    app.audio.setDanger(false);
    syncHUD();
    showStageToast('READY!');
    app.audio.playCountdown(false);
  }

  function renderRoundDots() {
    const p1El = $('p1Rounds');
    const p2El = $('p2Rounds');
    p1El.innerHTML = '';
    p2El.innerHTML = '';
    if (app.mode !== 'vs' || app.roundsToWin <= 1) return;

    for (let i = 0; i < app.roundsToWin; i++) {
      const d1 = document.createElement('span');
      d1.className = 'round-dot' + (i < app.p1Wins ? ' won' : '');
      p1El.appendChild(d1);

      const d2 = document.createElement('span');
      d2.className = 'round-dot' + (i < app.p2Wins ? ' won' : '');
      p2El.appendChild(d2);
    }
  }

  function showStageToast(text, durationMs = 750) {
    const toast = $('stageToast');
    const label = $('stageToastText');
    label.textContent = text;
    toast.classList.remove('hidden');
    // Restart animation
    label.style.animation = 'none';
    void label.offsetWidth;
    label.style.animation = '';
    if (durationMs > 0) {
      setTimeout(() => {
        if (label.textContent === text) toast.classList.add('hidden');
      }, durationMs);
    }
  }

  function setPortrait(side, ch, expr) {
    if (side === 'p1') {
      if (app.p1Expr === expr) return;
      app.p1Expr = expr;
      $('p1Portrait').innerHTML = PMB.Characters.renderPortraitSVG(ch, expr);
    } else {
      if (app.p2Expr === expr) return;
      app.p2Expr = expr;
      $('p2Portrait').innerHTML = PMB.Characters.renderPortraitSVG(ch, expr);
    }
  }

  function handleRoundFinished(winner) {
    if (app.state !== 'playing') return;
    app.audio.stopBGM();
    app.audio.setDanger(false);

    const dual = (app.mode === 'vs' || app.mode === 'arcade');
    const p1Won = dual ? (winner === 'p1') : false;

    // Update persistent high score & max combo
    if (app.p1Board.score > app.save.bestScore) app.save.bestScore = app.p1Board.score;
    if (app.p1Board.maxCombo > app.save.maxCombo) app.save.maxCombo = app.p1Board.maxCombo;

    if (dual && app.mode === 'vs' && app.roundsToWin > 1) {
      if (p1Won) app.p1Wins++; else app.p2Wins++;
      renderRoundDots();
      if (app.p1Wins < app.roundsToWin && app.p2Wins < app.roundsToWin) {
        app.state = 'round_end';
        showStageToast(p1Won ? '本局胜出!' : '对手拿下本局!', 1500);
        if (p1Won) app.audio.playVictory(); else app.audio.playDefeat();
        setTimeout(() => {
          if (app.state === 'round_end') startRound();
        }, 1800);
        return;
      }
    }

    app.state = 'match_end';
    if (p1Won) {
      app.save.wins += 1;
      app.audio.playVictory();
    } else if (dual) {
      app.audio.playDefeat();
    } else {
      app.audio.playVictory(); // Endless finished cleanly with high score!
    }
    persistSave();
    updateLobbyStats();

    // Populate Result Modal
    const p1Char = app.p1Board.character;
    const isArcadeClear = app.mode === 'arcade' && p1Won && app.arcadeStage >= PMB.ARCADE_STAGES.length - 1;
    const hasNextStage = app.mode === 'arcade' && p1Won && app.arcadeStage < PMB.ARCADE_STAGES.length - 1;

    if (!dual) {
      $('resultBadge').textContent = 'FINISH!';
      $('resultTitle').textContent = app.mode === 'endless' ? '无尽挑战结束！' : '练习结算';
      $('resultPortrait').innerHTML = PMB.Characters.renderPortraitSVG(p1Char, 'happy');
      $('resultQuote').textContent = p1Char.quotes.win;
    } else if (isArcadeClear) {
      $('resultBadge').textContent = 'ALL CLEAR!!';
      $('resultTitle').textContent = '👑 恭喜通关街机全部关卡！';
      $('resultPortrait').innerHTML = PMB.Characters.renderPortraitSVG(p1Char, 'happy');
      $('resultQuote').textContent = p1Char.quotes.win;
    } else if (p1Won) {
      $('resultBadge').textContent = 'VICTORY!';
      $('resultTitle').textContent = '🎉 大获全胜！';
      $('resultPortrait').innerHTML = PMB.Characters.renderPortraitSVG(p1Char, 'happy');
      $('resultQuote').textContent = p1Char.quotes.win;
    } else {
      $('resultBadge').textContent = 'DEFEAT';
      $('resultTitle').textContent = '😵 惜败对手！';
      $('resultPortrait').innerHTML = PMB.Characters.renderPortraitSVG(p1Char, 'dizzy');
      $('resultQuote').textContent = p1Char.quotes.lose;
    }

    $('resScore').textContent = app.p1Board.score.toLocaleString();
    $('resCombo').textContent = `${app.p1Board.maxCombo} 连击`;
    $('resCleared').textContent = `${app.p1Board.totalCleared} 枚`;
    $('resTime').textContent = formatTime(app.matchTime);

    $('btnNextStage').classList.toggle('hidden', !hasNextStage);
    $('modalResult').classList.remove('hidden');
  }

  function formatTime(sec) {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  // --- PAUSE ---
  function togglePause() {
    if (app.state === 'playing') {
      app.state = 'paused';
      app.heldDir = 0;
      app.audio.stopBGM();
      $('modalPause').classList.remove('hidden');
    } else if (app.state === 'paused') {
      closeAllModals();
      app.state = 'playing';
      app.audio.startBGM();
    }
  }

  // --- INPUT SYSTEM (ZERO-LAG DAS/ARR + MOUSE/TOUCH) ---
  function matchKey(code, action) {
    const preset = PMB.KEY_PRESETS[app.keyPreset] || PMB.KEY_PRESETS.qq;
    return preset[action] && preset[action].includes(code);
  }

  window.addEventListener('keydown', e => {
    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (app.state === 'playing' || app.state === 'paused') {
        e.preventDefault();
        togglePause();
      }
      return;
    }

    if (app.state !== 'playing' || !app.p1Board) return;

    const isGameKey =
      matchKey(e.code, 'left') ||
      matchKey(e.code, 'right') ||
      matchKey(e.code, 'grab') ||
      matchKey(e.code, 'throw') ||
      matchKey(e.code, 'pull');

    if (isGameKey) e.preventDefault();

    if (e.repeat) return; // Custom DAS/ARR handles smooth repeat without OS stutter!

    if (matchKey(e.code, 'left')) {
      app.heldDir = -1;
      app.dasTimer = 0;
      app.arrTimer = 0;
      app.p1Board.moveCursor(-1);
    } else if (matchKey(e.code, 'right')) {
      app.heldDir = 1;
      app.dasTimer = 0;
      app.arrTimer = 0;
      app.p1Board.moveCursor(1);
    } else if (matchKey(e.code, 'grab')) {
      app.p1Board.grab();
    } else if (matchKey(e.code, 'throw')) {
      app.p1Board.throwCoins();
    } else if (matchKey(e.code, 'pull')) {
      app.p1Board.pullRowManual();
    }
  });

  window.addEventListener('keyup', e => {
    if (matchKey(e.code, 'left') && app.heldDir === -1) app.heldDir = 0;
    if (matchKey(e.code, 'right') && app.heldDir === 1) app.heldDir = 0;
  });

  function setupPointerAndTouchControls() {
    const canvas = $('gameCanvas');

    // Mouse / Tap directly on playfield columns:
    // Move to column -> if holding same coin or empty, grab; click same column while holding -> throw!
    canvas.addEventListener('pointerdown', e => {
      if (app.state !== 'playing' || !app.p1Board) return;
      const col = app.renderer.hitTestP1Column(e.clientX, e.clientY);
      if (col < 0) return;

      const b = app.p1Board;
      const wasSameCol = b.cursorCol === col;
      b.setCursor(col);

      // Right-click always throws; left-click smartly grabs or throws!
      if (e.button === 2) {
        b.throwCoins();
        return;
      }

      const colArr = b.cols[col];
      const bottom = colArr.length > 0 ? colArr[colArr.length - 1] : null;
      if (b.holding.length === 0) {
        b.grab();
      } else if (bottom && bottom.state === 'normal' && bottom.type === b.holding[0] && !wasSameCol) {
        b.grab();
      } else {
        b.throwCoins();
      }
    });

    canvas.addEventListener('contextmenu', e => e.preventDefault());

    // Bottom Touch Pad Buttons
    $('tcLeft').addEventListener('pointerdown', e => { e.preventDefault(); if (app.state === 'playing') app.p1Board.moveCursor(-1); });
    $('tcRight').addEventListener('pointerdown', e => { e.preventDefault(); if (app.state === 'playing') app.p1Board.moveCursor(1); });
    $('tcGrab').addEventListener('pointerdown', e => { e.preventDefault(); if (app.state === 'playing') app.p1Board.grab(); });
    $('tcThrow').addEventListener('pointerdown', e => { e.preventDefault(); if (app.state === 'playing') app.p1Board.throwCoins(); });
    $('tcPull').addEventListener('pointerdown', e => { e.preventDefault(); if (app.state === 'playing') app.p1Board.pullRowManual(); });
  }

  // --- MAIN 60FPS GAME LOOP ---
  function tick(ts) {
    if (!app.lastFrameTs) app.lastFrameTs = ts;
    const dt = Math.min(0.05, (ts - app.lastFrameTs) / 1000);
    app.lastFrameTs = ts;

    if (app.state === 'countdown') {
      const prev = app.countdownTimer;
      app.countdownTimer -= dt;
      if (prev > 0.65 && app.countdownTimer <= 0.65) {
        showStageToast('GO!!', 650);
        app.audio.playCountdown(true);
      }
      if (app.countdownTimer <= 0) {
        app.state = 'playing';
        app.audio.startBGM();
      }
    } else if (app.state === 'playing') {
      app.matchTime += dt;

      // Smooth DAS/ARR lateral movement
      if (app.heldDir !== 0 && app.p1Board) {
        app.dasTimer += dt;
        if (app.dasTimer >= app.DAS_DELAY) {
          app.arrTimer += dt;
          while (app.arrTimer >= app.ARR_RATE) {
            app.arrTimer -= app.ARR_RATE;
            app.p1Board.moveCursor(app.heldDir);
          }
        }
      }

      if (app.p1Board) app.p1Board.update(dt);
      if (app.p2Board) app.p2Board.update(dt);
      if (app.ai) app.ai.update(dt);

      // Update danger BGM tempo
      const anyDanger = (app.p1Board && app.p1Board.inDanger) || (app.p2Board && app.p2Board.inDanger);
      app.audio.setDanger(anyDanger);

      syncHUD();
    }

    if (app.renderer && app.state !== 'menu') {
      app.renderer.update(dt);
      app.renderer.render(app.p1Board, app.p2Board);
    }

    requestAnimationFrame(tick);
  }

  function syncHUD() {
    $('matchTimer').textContent = formatTime(app.matchTime);

    const b1 = app.p1Board;
    if (b1) {
      $('p1Score').textContent = b1.score.toLocaleString();
      $('p1Combo').textContent = b1.combo > 0 ? `${b1.combo} 连` : '0';
      $('p1MaxCombo').textContent = b1.maxCombo;
      $('p1Level').textContent = b1.level;
      $('p1CharCard').classList.toggle('danger', b1.inDanger);

      let expr = 'normal';
      let quote = b1.character.quotes.idle;
      if (b1.isDead) { expr = 'dizzy'; quote = b1.character.quotes.lose; }
      else if (b1.inDanger) { expr = 'danger'; quote = b1.character.quotes.danger; }
      else if (b1.combo >= 3) { expr = 'cast'; quote = b1.character.quotes.combo; }
      else if (b1.celebrateTimer > 0) { expr = 'happy'; quote = b1.character.quotes.combo; }

      setPortrait('p1', b1.character, expr);
      if ($('p1Quote').textContent !== quote) $('p1Quote').textContent = quote;
    }

    const b2 = app.p2Board;
    if (b2) {
      $('p2Score').textContent = b2.score.toLocaleString();
      $('p2Combo').textContent = b2.combo > 0 ? `${b2.combo} 连` : '0';
      $('p2MaxCombo').textContent = b2.maxCombo;
      $('p2Incoming').textContent = b2.pendingAttack;
      $('p2CharCard').classList.toggle('danger', b2.inDanger);
      if (app.ai) $('aiIntentText').textContent = app.ai.intentText;

      let expr2 = 'normal';
      let quote2 = b2.character.quotes.idle;
      if (b2.isDead) { expr2 = 'dizzy'; quote2 = b2.character.quotes.lose; }
      else if (b2.inDanger) { expr2 = 'danger'; quote2 = b2.character.quotes.danger; }
      else if (b2.combo >= 3) { expr2 = 'cast'; quote2 = b2.character.quotes.combo; }
      else if (b2.celebrateTimer > 0) { expr2 = 'happy'; quote2 = b2.character.quotes.combo; }

      setPortrait('p2', b2.character, expr2);
      if ($('p2Quote').textContent !== quote2) $('p2Quote').textContent = quote2;
    }
  }

  // --- BIND UI EVENTS ---
  function bindEvents() {
    // Mode Selection
    document.querySelectorAll('#modeGrid .mode-card').forEach(btn => {
      btn.addEventListener('click', () => {
        app.audio.playClick();
        app.mode = btn.dataset.mode;
        document.querySelectorAll('#modeGrid .mode-card').forEach(b => b.classList.remove('selected'));
        btn.classList.add('selected');
        updateModeVisibility();
      });
    });

    // Difficulty Selection
    document.querySelectorAll('#diffGrid .diff-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        app.audio.playClick();
        app.difficulty = btn.dataset.diff;
        document.querySelectorAll('#diffGrid .diff-btn').forEach(b => b.classList.remove('selected'));
        btn.classList.add('selected');
      });
    });

    // Match Format (BO1 / BO3)
    document.querySelectorAll('#matchFormatWrap .seg-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        app.audio.playClick();
        const r = Number(btn.dataset.rounds);
        app.roundsToWin = r === 3 ? 2 : 1;
        document.querySelectorAll('#matchFormatWrap .seg-btn').forEach(b => b.classList.remove('selected'));
        btn.classList.add('selected');
      });
    });

    // Start Game
    $('btnStartGame').addEventListener('click', () => {
      app.audio.playClick();
      startNewSession(false);
    });

    // Topbar buttons
    $('btnHomeLogo').addEventListener('click', () => {
      if (app.state === 'playing' || app.state === 'paused') {
        app.audio.stopBGM();
        app.state = 'menu';
        closeAllModals();
        showScreen('menu');
      }
    });

    $('btnHowTo').addEventListener('click', () => {
      app.audio.playClick();
      if (app.state === 'playing') togglePause();
      $('modalHowTo').classList.remove('hidden');
    });

    $('btnSettings').addEventListener('click', () => {
      app.audio.playClick();
      if (app.state === 'playing') togglePause();
      $('modalSettings').classList.remove('hidden');
    });

    $('btnMute').addEventListener('click', () => {
      const m = app.audio.toggleMute();
      $('btnMute').textContent = m ? '🔇' : '🔊';
      if (!m && app.state === 'playing') app.audio.startBGM();
    });

    $('btnPause').addEventListener('click', () => {
      app.audio.playClick();
      togglePause();
    });

    // Pause Modal
    $('btnResume').addEventListener('click', () => { app.audio.playClick(); togglePause(); });
    $('btnPauseRestart').addEventListener('click', () => { app.audio.playClick(); startNewSession(false); });
    $('btnPauseSettings').addEventListener('click', () => {
      app.audio.playClick();
      $('modalPause').classList.add('hidden');
      $('modalSettings').classList.remove('hidden');
    });
    $('btnPauseQuit').addEventListener('click', () => {
      app.audio.playClick();
      app.audio.stopBGM();
      app.state = 'menu';
      closeAllModals();
      showScreen('menu');
    });

    // Side Quick Actions
    $('btnQuickRestart').addEventListener('click', () => { app.audio.playClick(); startNewSession(false); });
    $('btnBackMenu').addEventListener('click', () => {
      app.audio.playClick();
      app.audio.stopBGM();
      app.state = 'menu';
      closeAllModals();
      showScreen('menu');
    });

    // Result Modal
    $('btnPlayAgain').addEventListener('click', () => { app.audio.playClick(); startNewSession(false); });
    $('btnNextStage').addEventListener('click', () => {
      app.audio.playClick();
      app.arcadeStage = Math.min(PMB.ARCADE_STAGES.length - 1, app.arcadeStage + 1);
      startNewSession(true);
    });
    $('btnResultMenu').addEventListener('click', () => {
      app.audio.playClick();
      app.state = 'menu';
      closeAllModals();
      showScreen('menu');
    });

    // Generic Modal Close buttons
    document.querySelectorAll('[data-close]').forEach(btn => {
      btn.addEventListener('click', () => {
        app.audio.playClick();
        $(btn.dataset.close).classList.add('hidden');
        if (app.state === 'paused') {
          $('modalPause').classList.remove('hidden');
        }
      });
    });

    // Settings controls
    document.querySelectorAll('#keyPresetGroup .seg-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        app.audio.playClick();
        app.keyPreset = btn.dataset.preset;
        app.save.keyPreset = app.keyPreset;
        persistSave();
        updateKeyHintsUI();
      });
    });

    $('bgmVolume').value = Math.round(app.save.bgmVol * 100);
    $('bgmVolVal').textContent = `${Math.round(app.save.bgmVol * 100)}%`;
    $('bgmVolume').addEventListener('input', e => {
      const v = Number(e.target.value) / 100;
      app.save.bgmVol = v;
      $('bgmVolVal').textContent = `${e.target.value}%`;
      app.audio.setVolumes(v, app.save.sfxVol);
      persistSave();
    });

    $('sfxVolume').value = Math.round(app.save.sfxVol * 100);
    $('sfxVolVal').textContent = `${Math.round(app.save.sfxVol * 100)}%`;
    $('sfxVolume').addEventListener('input', e => {
      const v = Number(e.target.value) / 100;
      app.save.sfxVol = v;
      $('sfxVolVal').textContent = `${e.target.value}%`;
      app.audio.setVolumes(app.save.bgmVol, v);
      persistSave();
    });

    $('chkAimGuide').checked = app.save.aimGuide;
    $('chkAimGuide').addEventListener('change', e => {
      app.save.aimGuide = e.target.checked;
      if (app.renderer) app.renderer.showAimGuide = e.target.checked;
      persistSave();
    });

    $('chkScreenShake').checked = app.save.screenShake;
    $('chkScreenShake').addEventListener('change', e => {
      app.save.screenShake = e.target.checked;
      if (app.renderer) app.renderer.enableShake = e.target.checked;
      persistSave();
    });
  }

  // --- BOOTSTRAP ---
  function init() {
    loadSave();
    app.renderer = new PMB.Renderer($('gameCanvas'));
    app.renderer.showAimGuide = app.save.aimGuide;
    app.renderer.enableShake = app.save.screenShake;

    renderCharacterGrid();
    updateLobbyStats();
    updateKeyHintsUI();
    updateModeVisibility();
    bindEvents();
    setupPointerAndTouchControls();

    requestAnimationFrame(tick);
  }

  window.addEventListener('DOMContentLoaded', init);
})();
