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

    // 云端交互与窄屏/触屏视图状态
    lbCategory: 'overall',
    lastMatchPayload: null,
    settingsSyncTimer: null,
    mobileTab: 'play',   // play | rival | info
    detectedTouch: false,

    // Persistent profile
    save: {
      bestScore: 0,
      maxCombo: 0,
      wins: 0,
      arcadeClears: 0,
      bgmVol: 0.45,
      sfxVol: 0.75,
      keyPreset: 'qq',
      aimGuide: true,
      screenShake: true,
      endlessAutoMatch: false,
      syncToken: '',
      playerId: '',
      nickname: '',
      favoriteChar: 'mikan',
      lastSyncedAt: ''
    }
  };

  // 角色小徽章映射与基础转义
  const CHAR_EMOJI = { mikan: '🍊', lilu: '✨', sota: '🛹', luna: '🍰' };
  const CHAR_NAME_MAP = { mikan: '小橘', lilu: '莉露', sota: '苍太', luna: '露娜' };

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // --- DOM REFS ---
  const $ = id => document.getElementById(id);

  function loadSave() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) Object.assign(app.save, JSON.parse(raw));
    } catch (_) {}
    if (!app.save.syncToken && PMB.Cloud) {
      app.save.syncToken = PMB.Cloud.generateSyncToken();
    }
    if (!app.save.nickname) {
      const suffix = (app.save.syncToken || '0000').slice(-4);
      app.save.nickname = `萌将${suffix}`;
    }
    if (app.save.favoriteChar && CHAR_NAME_MAP[app.save.favoriteChar]) {
      app.selectedCharId = app.save.favoriteChar;
    }
    app.keyPreset = app.save.keyPreset || 'qq';
    app.audio.setVolumes(app.save.bgmVol, app.save.sfxVol);
    persistSave();
  }

  function persistSave() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(app.save));
    } catch (_) {}
  }

  function getSettingsSnapshot() {
    return {
      bgmVol: app.save.bgmVol,
      sfxVol: app.save.sfxVol,
      keyPreset: app.save.keyPreset,
      aimGuide: app.save.aimGuide,
      screenShake: app.save.screenShake,
      endlessAutoMatch: Boolean(app.save.endlessAutoMatch)
    };
  }

  function applyCloudProfileToLocal(profile) {
    if (!profile) return;
    if (profile.id) app.save.playerId = profile.id;
    if (profile.sync_token) app.save.syncToken = profile.sync_token;
    if (profile.nickname) app.save.nickname = profile.nickname;
    if (profile.favorite_char && CHAR_NAME_MAP[profile.favorite_char]) {
      app.save.favoriteChar = profile.favorite_char;
      app.selectedCharId = profile.favorite_char;
    }
    app.save.bestScore = Math.max(app.save.bestScore || 0, Number(profile.best_score) || 0);
    app.save.maxCombo = Math.max(app.save.maxCombo || 0, Number(profile.max_combo) || 0);
    app.save.wins = Math.max(app.save.wins || 0, Number(profile.wins) || 0);
    app.save.arcadeClears = Math.max(app.save.arcadeClears || 0, Number(profile.arcade_clears) || 0);

    // 若云端包含设置项则同步回本地
    if (profile.settings && typeof profile.settings === 'object') {
      const s = profile.settings;
      if (typeof s.bgmVol === 'number') app.save.bgmVol = s.bgmVol;
      if (typeof s.sfxVol === 'number') app.save.sfxVol = s.sfxVol;
      if (s.keyPreset === 'qq' || s.keyPreset === 'wasd') {
        app.save.keyPreset = s.keyPreset;
        app.keyPreset = s.keyPreset;
      }
      if (typeof s.aimGuide === 'boolean') app.save.aimGuide = s.aimGuide;
      if (typeof s.screenShake === 'boolean') app.save.screenShake = s.screenShake;
      if (typeof s.endlessAutoMatch === 'boolean') app.save.endlessAutoMatch = s.endlessAutoMatch;
      syncSettingsControlsUI();
      updateAutoMatchUI();
      app.audio.setVolumes(app.save.bgmVol, app.save.sfxVol);
      if (app.renderer) {
        app.renderer.showAimGuide = app.save.aimGuide;
        app.renderer.enableShake = app.save.screenShake;
      }
      updateKeyHintsUI();
    }

    app.save.lastSyncedAt = new Date().toISOString();
    persistSave();
    updateLobbyStats();
    updateCloudProfileUI();
    renderCharacterGrid();
  }

  function syncSettingsControlsUI() {
    $('bgmVolume').value = Math.round(app.save.bgmVol * 100);
    $('bgmVolVal').textContent = `${Math.round(app.save.bgmVol * 100)}%`;
    $('sfxVolume').value = Math.round(app.save.sfxVol * 100);
    $('sfxVolVal').textContent = `${Math.round(app.save.sfxVol * 100)}%`;
    $('chkAimGuide').checked = Boolean(app.save.aimGuide);
    $('chkScreenShake').checked = Boolean(app.save.screenShake);
  }

  function setLobbyCloudStatus(text, type = '') {
    const el = $('lobbyCloudStatus');
    if (!el) return;
    el.textContent = text;
    el.className = 'cloud-sync-state' + (type ? ` ${type}` : '');
  }

  function updateCloudProfileUI() {
    if ($('lobbyNickname')) $('lobbyNickname').textContent = app.save.nickname || '萌将玩家';
    if ($('lobbyPlayerCharBadge')) {
      $('lobbyPlayerCharBadge').textContent = CHAR_EMOJI[app.selectedCharId] || '🍊';
    }
    if ($('displaySyncToken')) $('displaySyncToken').textContent = app.save.syncToken || '-';
    if ($('inputNickname')) $('inputNickname').value = app.save.nickname || '';
  }

  async function syncProfileToCloud(silent = true) {
    if (!PMB.Cloud || !app.save.syncToken) return false;
    if (!silent) setLobbyCloudStatus('☁️ 正在同步云端存档...', '');
    try {
      const profile = await PMB.Cloud.syncProfile({
        syncToken: app.save.syncToken,
        nickname: app.save.nickname,
        favoriteChar: app.selectedCharId,
        bestScore: app.save.bestScore,
        maxCombo: app.save.maxCombo,
        wins: app.save.wins,
        arcadeClears: app.save.arcadeClears || 0,
        settings: getSettingsSnapshot()
      });
      applyCloudProfileToLocal(profile);
      setLobbyCloudStatus(`✅ 云端已同步 · 累计 ${profile.total_matches || 0} 局`, 'ok');
      return true;
    } catch (err) {
      setLobbyCloudStatus(`⚠️ 云端离线（本地正常游玩）：${err.message}`, 'error');
      return false;
    }
  }

  function scheduleSettingsSync() {
    clearTimeout(app.settingsSyncTimer);
    app.settingsSyncTimer = setTimeout(() => {
      syncProfileToCloud(true);
    }, 1200);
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
        app.save.favoriteChar = ch.id;
        persistSave();
        updateCloudProfileUI();
        renderCharacterGrid();
        scheduleSettingsSync();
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

  function updateAutoMatchUI() {
    const enabled = Boolean(app.save.endlessAutoMatch);
    document.querySelectorAll('#autoMatchToggle .seg-btn').forEach(b => {
      b.classList.toggle('selected', (b.dataset.automatch === '1') === enabled);
    });
  }

  function updateModeVisibility() {
    const isVS = app.mode === 'vs';
    const isArcade = app.mode === 'arcade';
    const isEndless = app.mode === 'endless';
    $('difficultyBlock').classList.toggle('hidden', isArcade);
    $('matchFormatWrap').classList.toggle('hidden', !isVS);
    // 仅在无尽挑战模式显示「刷新硬币自动判消」开关，其他模式不显示且默认关闭
    if ($('endlessAutoMatchWrap')) {
      $('endlessAutoMatchWrap').classList.toggle('hidden', !isEndless);
    }
    const label = $('difficultyBlock').querySelector('.section-label');
    if (label) {
      label.textContent = isVS ? '2. 选择对手难度' : '2. 选择下落速度难度';
    }
  }

  // --- SCREEN NAVIGATION & RESPONSIVE ARENA ---
  function isTouchEnvironment() {
    if (app.detectedTouch) return true;
    const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    const hasTouch = ('ontouchstart' in window) && (navigator.maxTouchPoints > 0);
    return Boolean(coarse || hasTouch);
  }

  function isCompactViewport() {
    return window.innerWidth <= 900 || isTouchEnvironment();
  }

  function setMobileTab(tab) {
    const dual = (app.mode === 'vs' || app.mode === 'arcade');
    const nextTab = (tab === 'rival' && !dual) ? 'play' : tab;
    app.mobileTab = nextTab;
    const arena = $('arenaWrapper');
    if (arena) arena.dataset.mobileTab = nextTab;
    document.querySelectorAll('#mobileGameTabs .m-tab').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.tab === nextTab);
    });
    syncViewportLayout();
  }

  function syncViewportLayout() {
    const compact = isCompactViewport();
    const inGame = $('app') && $('app').classList.contains('in-game');
    if ($('app')) {
      $('app').classList.toggle('touch-ui', compact);
    }

    // 触屏或窄屏游玩/观战态：通过明确的 fixed 容器锁定一整屏（零滚动条、防下拉刷新）
    const lockOneScreen = Boolean(inGame && compact && app.mobileTab !== 'info');
    const screenGame = $('screenGame');
    if (screenGame) {
      screenGame.classList.toggle('touch-locked-stage', lockOneScreen);
    }

    if (!app.renderer) return;
    const focus = app.mobileTab === 'rival' ? 'p2' : 'p1';
    app.renderer.setCompactView(compact, focus);

    if (lockOneScreen) {
      // 同步并再经一帧校验，按 #canvasShell 真实剩余宽高精确等比贴合画布，确保首帧无留白无滚动条
      const fitNow = () => {
        const shell = $('canvasShell');
        if (!shell || !screenGame.classList.contains('touch-locked-stage')) return;
        const availW = Math.max(120, shell.clientWidth - 10);
        const availH = Math.max(180, shell.clientHeight - 10);
        app.renderer.fitToContainer(availW, availH);
      };
      fitNow();
      requestAnimationFrame(fitNow);
    } else {
      app.renderer.clearExplicitFit();
    }
  }

  function showScreen(name) {
    const inGame = name === 'game';
    $('screenMenu').classList.toggle('active', !inGame);
    $('screenGame').classList.toggle('active', inGame);
    $('btnPause').classList.toggle('hidden', !inGame);
    $('app').classList.toggle('in-game', inGame);
    if (inGame) {
      setMobileTab('play');
    } else {
      syncViewportLayout();
    }
  }

  function closeAllModals() {
    [
      'modalPause',
      'modalResult',
      'modalHowTo',
      'modalSettings',
      'modalLeaderboard',
      'modalCloudProfile',
      'modalFeedback'
    ].forEach(id => {
      const el = $(id);
      if (el) el.classList.add('hidden');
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

    // 上报开局埋点
    if (PMB.Cloud) {
      PMB.Cloud.trackEvent('game_start', `${app.mode}:${app.difficulty}`);
    }

    const dual = (app.mode === 'vs' || app.mode === 'arcade');
    $('arenaWrapper').classList.toggle('single-mode', !dual);
    $('p2Panel').classList.toggle('hidden', !dual);
    if ($('mTabRival')) $('mTabRival').classList.toggle('hidden', !dual);
    if ($('mRivalMini')) $('mRivalMini').classList.toggle('hidden', !dual);

    // 先切换屏幕并同步触屏 compactMode，再设置 dualMode，避免首帧 714px 双盘撑宽移动端视口
    showScreen('game');
    app.renderer.setMode(dual);
    syncViewportLayout();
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

    // 仅无尽模式允许启用刷新自动判消，其他模式一律强制关闭
    const allowAutoMatchOnRefresh = app.mode === 'endless' ? Boolean(app.save.endlessAutoMatch) : false;

    app.p1Board = new PMB.Board({
      id: 'p1',
      isAI: false,
      character: p1Char,
      difficulty: diffObj,
      mode: app.mode,
      autoMatchOnRefresh: allowAutoMatchOnRefresh,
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
    else if (app.mode === 'endless') {
      titleText = `无尽挑战 · ${diffObj.name}` + (allowAutoMatchOnRefresh ? ' · 刷新自动消' : '');
    }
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

    const isArcadeClear = app.mode === 'arcade' && p1Won && app.arcadeStage >= PMB.ARCADE_STAGES.length - 1;
    const hasNextStage = app.mode === 'arcade' && p1Won && app.arcadeStage < PMB.ARCADE_STAGES.length - 1;

    app.state = 'match_end';
    if (p1Won) {
      app.save.wins += 1;
      if (isArcadeClear) {
        app.save.arcadeClears = (app.save.arcadeClears || 0) + 1;
      }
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

    // 自动上传正式模式成绩至 Supabase 全服排行榜（自由练习仅本地保存，保证榜单公平）
    const diffKey = app.mode === 'arcade'
      ? PMB.ARCADE_STAGES[app.arcadeStage].diff
      : app.difficulty;
    if (app.mode === 'practice') {
      app.lastMatchPayload = null;
      setResultCloudBar('🎯 自由练习模式仅记录本地战绩，不计入全服正式榜单', '');
    } else {
      app.lastMatchPayload = {
        syncToken: app.save.syncToken,
        nickname: app.save.nickname,
        mode: app.mode,
        difficulty: diffKey,
        characterId: p1Char.id,
        score: app.p1Board.score,
        maxCombo: app.p1Board.maxCombo,
        totalCleared: app.p1Board.totalCleared,
        durationSec: Math.round(app.matchTime),
        won: p1Won,
        arcadeCleared: isArcadeClear,
        settings: getSettingsSnapshot()
      };
      uploadLastMatchResult();
    }
  }

  function setResultCloudBar(text, type = '', showRetry = false) {
    const bar = $('resultCloudBar');
    const txt = $('resultCloudText');
    const retry = $('btnRetryUpload');
    if (!bar || !txt) return;
    bar.className = 'result-cloud-bar' + (type ? ` ${type}` : '');
    txt.textContent = text;
    if (retry) retry.classList.toggle('hidden', !showRetry);
  }

  async function uploadLastMatchResult() {
    if (!PMB.Cloud || !app.lastMatchPayload) return;
    setResultCloudBar('☁️ 正在上传成绩至全服排行榜...', '', false);
    try {
      const res = await PMB.Cloud.submitMatchResult(app.lastMatchPayload);
      if (res && res.profile) {
        applyCloudProfileToLocal(res.profile);
      }
      const rankLabel = app.lastMatchPayload.mode === 'endless' ? '无尽榜' : '综合榜';
      const rankText = res && res.rank ? `当前${rankLabel}第 ${res.rank} 名！` : '云端存档已更新！';
      setResultCloudBar(`🏆 成绩已同步上榜 · ${rankText}`, 'ok', false);
      setLobbyCloudStatus(`✅ 云端已同步 · 刚刚刷新了战绩`, 'ok');
    } catch (err) {
      setResultCloudBar(`⚠️ 成绩上传失败（本地已保留）：${err.message}`, 'error', true);
    }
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
    // 当焦点在输入框/文本框/下拉框时，放行正常打字，不触发游戏快捷键
    const tag = document.activeElement && document.activeElement.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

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

  // 鼠标/触屏点击棋盘列规则（对外暴露便于单元测试）：
  // 1. 右键直接释放
  // 2. 空手点击 -> 移动并吸取
  // 3. 持币点击不同列且可继续吸取同面额（未满 10 枚） -> 移动并连吸
  // 4. 持币且无法继续吸取：
  //    - 空间足够（放完不超过警戒线 GRID_ROWS）：直接移动并判定释放成功
  //    - 空间不够（放完会超警戒线）：首次点击仅移动到位并预警，再次点击同一列才释放
  function handleBoardColumnClick(board, col, button = 0) {
    if (!board || board.isDead) return 'ignored';
    const wasSameCol = board.cursorCol === col;
    board.setCursor(col);

    if (button === 2) {
      return board.throwCoins() ? 'thrown' : 'moved';
    }

    const colArr = board.cols[col];
    const bottom = colArr.length > 0 ? colArr[colArr.length - 1] : null;

    if (board.holding.length === 0) {
      return board.grab() ? 'grabbed' : 'moved';
    }

    const canGrabMore = Boolean(
      bottom &&
      bottom.state === 'normal' &&
      bottom.type === board.holding[0] &&
      board.holding.length < 10
    );

    if (!wasSameCol && canGrabMore) {
      return board.grab() ? 'grabbed' : 'moved';
    }

    if (!canGrabMore) {
      const flyingToCol = board.projectiles
        .filter(p => p.col === col)
        .reduce((sum, p) => sum + p.types.length, 0);
      const hasEnoughSpace = (colArr.length + flyingToCol + board.holding.length) <= PMB.GRID_ROWS;

      if (hasEnoughSpace || wasSameCol) {
        return board.throwCoins() ? 'thrown' : 'moved';
      }
      if (typeof board.notifySpaceWarning === 'function') {
        board.notifySpaceWarning(col);
      }
      return 'moved_warn';
    }

    // 同列再次点击（即便底部刚好存在同面额）：直接释放
    return board.throwCoins() ? 'thrown' : 'moved';
  }
  PMB.handleBoardColumnClick = handleBoardColumnClick;

  // 触屏手势控制器（独立纯逻辑，便于单元测试）：
  // - 左右拖动：实时将手指 X 坐标映射到列 0..6 移动人物（不误触单点）
  // - 上滑：立即发射手里硬币（throwCoins）
  // - 下滑：立即吸收当前列同面额硬币（grab）
  // - 单点：微小位移直接抬手，完整复用 handleBoardColumnClick 规则
  function createTouchGestureController(opts) {
    const TAP_SLOP = 12;
    const DRAG_X_THRESHOLD = 12;
    const SWIPE_Y_THRESHOLD = 26;

    let active = null;

    function reset() {
      active = null;
    }

    function onStart(pointerId, clientX, clientY) {
      const board = opts.getBoard();
      if (!board || board.isDead) return false;
      active = {
        pointerId,
        startX: clientX,
        startY: clientY,
        anchorX: clientX,
        anchorY: clientY,
        lastCol: board.cursorCol,
        draggingX: false,
        usedGesture: false,
        verticalLocked: false
      };
      return true;
    }

    function onMove(pointerId, clientX, clientY) {
      if (!active || active.pointerId !== pointerId) return null;
      const board = opts.getBoard();
      if (!board || board.isDead) {
        reset();
        return null;
      }

      const totalDx = clientX - active.startX;
      const totalDy = clientY - active.startY;
      const dxFromAnchor = clientX - active.anchorX;
      const dyFromAnchor = clientY - active.anchorY;

      // 1. 先判断是否触发了明确的上下滑手势（上滑发射 / 下滑吸收）
      if (!active.verticalLocked && Math.abs(dyFromAnchor) >= SWIPE_Y_THRESHOLD && Math.abs(dyFromAnchor) > Math.abs(dxFromAnchor) * 1.1) {
        active.usedGesture = true;
        active.verticalLocked = true;
        active.anchorX = clientX;
        active.anchorY = clientY;
        if (dyFromAnchor < 0) {
          return board.throwCoins() ? 'swipe_throw' : 'swipe_throw_empty';
        }
        return board.grab() ? 'swipe_grab' : 'swipe_grab_empty';
      }

      // 2. 判断左右拖动：横向位移达阈值后进入拖动移位，人物实时跟随手指所在列
      if (!active.draggingX && Math.abs(totalDx) >= DRAG_X_THRESHOLD && Math.abs(totalDx) >= Math.abs(totalDy) * 0.9) {
        active.draggingX = true;
        active.usedGesture = true;
      }

      if (active.draggingX) {
        const col = opts.clientXToCol(clientX);
        if (col >= 0 && col !== board.cursorCol) {
          board.setCursor(col);
          active.lastCol = col;
          // 切到新列后解除竖向锁并刷新锚点，支持「拖到新列顺势下滑连吸 / 上滑发射」一指连招
          active.verticalLocked = false;
          active.anchorX = clientX;
          active.anchorY = clientY;
          return 'drag_move';
        }
      }

      return null;
    }

    function onEnd(pointerId, clientX, clientY) {
      if (!active || active.pointerId !== pointerId) return null;
      const state = active;
      reset();

      const board = opts.getBoard();
      if (!board || board.isDead) return null;

      const dist = Math.hypot(clientX - state.startX, clientY - state.startY);
      // 未触发拖动/上下滑且位移在单点容差内 -> 保留完整单点操作规则
      if (!state.usedGesture && dist < TAP_SLOP) {
        const col = opts.hitTestTapCol(clientX, clientY);
        if (col >= 0) {
          return handleBoardColumnClick(board, col, 0);
        }
      }
      return 'gesture_end';
    }

    return { onStart, onMove, onEnd, reset };
  }
  PMB.createTouchGestureController = createTouchGestureController;

  function setupPointerAndTouchControls() {
    const canvas = $('gameCanvas');
    const shell = $('canvasShell');

    const gesture = createTouchGestureController({
      getBoard: () => (app.state === 'playing' ? app.p1Board : null),
      clientXToCol: x => (app.renderer ? app.renderer.clientXToP1Column(x) : -1),
      hitTestTapCol: (x, y) => (app.renderer ? app.renderer.hitTestP1Column(x, y) : -1)
    });

    // 绑定在整个棋盘舞台壳层，触屏手指在棋盘边缘或小人下方拖动也能稳定响应
    shell.addEventListener('pointerdown', e => {
      if (app.state !== 'playing' || !app.p1Board) return;
      if (app.renderer && app.renderer.compactMode && app.renderer.focusBoard === 'p2') return;

      // 鼠标点击保持零延迟即刻响应原有单点规则
      if (e.pointerType === 'mouse') {
        const col = app.renderer.hitTestP1Column(e.clientX, e.clientY);
        if (col >= 0) handleBoardColumnClick(app.p1Board, col, e.button);
        return;
      }

      // 触屏 / 手写笔：自动标记触屏模式并交由手势状态机（单点 + 拖动移位 + 上滑发射 + 下滑吸收）
      if (!app.detectedTouch) {
        app.detectedTouch = true;
        syncViewportLayout();
      }
      e.preventDefault();
      if (shell.setPointerCapture) {
        try { shell.setPointerCapture(e.pointerId); } catch (_) {}
      }
      gesture.onStart(e.pointerId, e.clientX, e.clientY);
    });

    shell.addEventListener('pointermove', e => {
      if (e.pointerType === 'mouse') return;
      if (app.state !== 'playing') return;
      e.preventDefault();
      gesture.onMove(e.pointerId, e.clientX, e.clientY);
    });

    const finishTouch = e => {
      if (e.pointerType === 'mouse') return;
      if (shell.releasePointerCapture) {
        try { shell.releasePointerCapture(e.pointerId); } catch (_) {}
      }
      gesture.onEnd(e.pointerId, e.clientX, e.clientY);
    };
    shell.addEventListener('pointerup', finishTouch);
    shell.addEventListener('pointercancel', () => gesture.reset());

    // 额外拦截 iOS Safari 原生 touchmove 滚动与下拉刷新
    shell.addEventListener('touchmove', e => {
      if (app.state === 'playing' && app.mobileTab === 'play') {
        e.preventDefault();
      }
    }, { passive: false });

    canvas.addEventListener('contextmenu', e => e.preventDefault());

    // Bottom Touch Pad Buttons（非触屏窄屏或鼠标辅助按键）
    $('tcLeft').addEventListener('pointerdown', e => { e.preventDefault(); if (app.state === 'playing') app.p1Board.moveCursor(-1); });
    $('tcRight').addEventListener('pointerdown', e => { e.preventDefault(); if (app.state === 'playing') app.p1Board.moveCursor(1); });
    $('tcGrab').addEventListener('pointerdown', e => { e.preventDefault(); if (app.state === 'playing') app.p1Board.grab(); });
    $('tcThrow').addEventListener('pointerdown', e => { e.preventDefault(); if (app.state === 'playing') app.p1Board.throwCoins(); });
    $('tcPull').addEventListener('pointerdown', e => { e.preventDefault(); if (app.state === 'playing') app.p1Board.pullRowManual(); });

    // 触屏精简条上的手动拉行按钮
    if ($('tcGesturePull')) {
      $('tcGesturePull').addEventListener('pointerdown', e => {
        e.preventDefault();
        if (app.state === 'playing' && app.p1Board) app.p1Board.pullRowManual();
      });
    }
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
    const timeStr = formatTime(app.matchTime);
    $('matchTimer').textContent = timeStr;
    if ($('mTimer')) $('mTimer').textContent = timeStr;

    const b1 = app.p1Board;
    if (b1) {
      const s1 = b1.score.toLocaleString();
      $('p1Score').textContent = s1;
      $('p1Combo').textContent = b1.combo > 0 ? `${b1.combo} 连` : '0';
      $('p1MaxCombo').textContent = b1.maxCombo;
      $('p1Level').textContent = b1.level;
      $('p1CharCard').classList.toggle('danger', b1.inDanger);

      if ($('mP1Score')) $('mP1Score').textContent = s1;
      if ($('mP1Combo')) $('mP1Combo').textContent = b1.combo > 0 ? `${b1.combo}连` : `LV.${b1.level}`;
      if ($('mP1Incoming')) {
        $('mP1Incoming').classList.toggle('hidden', b1.pendingAttack <= 0);
        if (b1.pendingAttack > 0) $('mP1Incoming').textContent = `⚠️+${b1.pendingAttack}`;
      }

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
      const s2 = b2.score.toLocaleString();
      $('p2Score').textContent = s2;
      $('p2Combo').textContent = b2.combo > 0 ? `${b2.combo} 连` : '0';
      $('p2MaxCombo').textContent = b2.maxCombo;
      $('p2Incoming').textContent = b2.pendingAttack;
      $('p2CharCard').classList.toggle('danger', b2.inDanger);
      if (app.ai) $('aiIntentText').textContent = app.ai.intentText;

      if ($('mP2Score')) $('mP2Score').textContent = s2;
      const barsEl = $('mRivalBars');
      if (barsEl) {
        if (barsEl.childElementCount !== PMB.GRID_COLS) {
          barsEl.innerHTML = Array.from({ length: PMB.GRID_COLS }, () => '<span></span>').join('');
        }
        for (let c = 0; c < PMB.GRID_COLS; c++) {
          const span = barsEl.children[c];
          const h = b2.cols[c] ? b2.cols[c].length : 0;
          const pct = Math.min(100, Math.round((h / PMB.GRID_ROWS) * 100));
          span.style.height = `${Math.max(14, pct)}%`;
          span.classList.toggle('high', h >= PMB.GRID_ROWS - 2);
        }
      }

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

    // 无尽模式专属：刷新硬币是否自动判断消除开关
    document.querySelectorAll('#autoMatchToggle .seg-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        app.audio.playClick();
        app.save.endlessAutoMatch = btn.dataset.automatch === '1';
        persistSave();
        updateAutoMatchUI();
        scheduleSettingsSync();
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

    // 排行榜弹窗入口
    const openLeaderboardModal = () => {
      app.audio.playClick();
      if (app.state === 'playing') togglePause();
      $('modalLeaderboard').classList.remove('hidden');
      loadLeaderboard(app.lbCategory);
    };
    $('btnLeaderboard').addEventListener('click', openLeaderboardModal);
    $('btnLobbyLeaderboard').addEventListener('click', openLeaderboardModal);
    $('btnResultRank').addEventListener('click', () => {
      app.audio.playClick();
      $('modalLeaderboard').classList.remove('hidden');
      loadLeaderboard(app.mode === 'endless' ? 'endless' : 'overall');
    });

    // 排行榜分类切换与刷新
    document.querySelectorAll('#lbTabs .seg-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        app.audio.playClick();
        loadLeaderboard(btn.dataset.cat);
      });
    });
    $('btnRefreshLb').addEventListener('click', () => {
      app.audio.playClick();
      loadLeaderboard(app.lbCategory);
    });

    // 云端名片与同步码弹窗入口
    const openCloudModal = () => {
      app.audio.playClick();
      if (app.state === 'playing') togglePause();
      updateCloudProfileUI();
      setCloudModalNotice('☁️ 你的最高分、最高连击、胜场与键位设置会自动合并到云端。', '');
      $('modalCloudProfile').classList.remove('hidden');
    };
    $('btnCloudProfile').addEventListener('click', openCloudModal);
    $('btnQuickEditProfile').addEventListener('click', openCloudModal);

    // 保存昵称并立即同步云端
    $('btnSaveNickname').addEventListener('click', async () => {
      app.audio.playClick();
      const raw = ($('inputNickname').value || '').trim();
      if (raw.length < 1 || raw.length > 20) {
        setCloudModalNotice('⚠️ 昵称需为 1 到 20 个字符', 'error');
        return;
      }
      app.save.nickname = raw;
      persistSave();
      updateCloudProfileUI();
      setCloudModalNotice('☁️ 正在保存昵称并同步云端...', '');
      const ok = await syncProfileToCloud(false);
      if (ok) {
        setCloudModalNotice(`✅ 昵称「${raw}」已同步到云端与排行榜！`, 'ok');
      } else {
        setCloudModalNotice('⚠️ 云端同步失败，昵称已先保存在本地，请稍后重试。', 'error');
      }
    });

    // 一键复制同步码
    $('btnCopyToken').addEventListener('click', async () => {
      app.audio.playClick();
      const token = app.save.syncToken || '';
      try {
        await navigator.clipboard.writeText(token);
        setCloudModalNotice('✅ 同步码已复制到剪贴板！在新设备粘贴即可恢复战绩。', 'ok');
      } catch (_) {
        setCloudModalNotice(`请手动选中复制同步码：${token}`, '');
      }
    });

    // 输入同步码跨设备恢复云端存档
    $('btnRestoreToken').addEventListener('click', async () => {
      app.audio.playClick();
      const token = ($('inputRestoreToken').value || '').trim().toUpperCase();
      if (token.length < 8) {
        setCloudModalNotice('⚠️ 请输入完整的云端同步码（例如 PMB-XXXX-XXXX-XXXX）', 'error');
        return;
      }
      setCloudModalNotice('☁️ 正在检索云端存档...', '');
      try {
        const res = await PMB.Cloud.restoreByToken(token);
        if (!res || !res.found || !res.profile) {
          setCloudModalNotice('❌ 未找到该同步码对应的云端存档，请核对是否输入有误。', 'error');
          return;
        }
        // 以恢复的云端身份和记录覆盖当前设备本地身份
        app.save.syncToken = res.profile.sync_token;
        app.save.playerId = res.profile.id || '';
        app.save.bestScore = Number(res.profile.best_score) || 0;
        app.save.maxCombo = Number(res.profile.max_combo) || 0;
        app.save.wins = Number(res.profile.wins) || 0;
        app.save.arcadeClears = Number(res.profile.arcade_clears) || 0;
        applyCloudProfileToLocal(res.profile);
        $('inputRestoreToken').value = '';
        setLobbyCloudStatus(`✅ 已切换至云端存档 · ${res.profile.nickname}`, 'ok');
        setCloudModalNotice(`✅ 已成功恢复「${res.profile.nickname}」的云端战绩与键位设置！`, 'ok');
      } catch (err) {
        setCloudModalNotice(`⚠️ 恢复失败：${err.message}`, 'error');
      }
    });

    // 结算失败时手动重试上传成绩
    $('btnRetryUpload').addEventListener('click', () => {
      app.audio.playClick();
      uploadLastMatchResult();
    });

    // 玩家反馈弹窗
    $('btnFeedback').addEventListener('click', () => {
      app.audio.playClick();
      if (app.state === 'playing') togglePause();
      const notice = $('fbNotice');
      if (notice) notice.classList.add('hidden');
      $('modalFeedback').classList.remove('hidden');
    });

    $('feedbackForm').addEventListener('submit', async e => {
      e.preventDefault();
      app.audio.playClick();
      const content = ($('fbContent').value || '').trim();
      if (content.length < 2) {
        setFeedbackNotice('⚠️ 请至少输入 2 个字的反馈内容。', 'error');
        return;
      }
      const btn = $('btnSubmitFeedback');
      btn.disabled = true;
      btn.textContent = '提交中...';
      setFeedbackNotice('☁️ 正在将你的建议发送给作者...', '');
      try {
        await PMB.Cloud.submitFeedback({
          syncToken: app.save.syncToken,
          nickname: app.save.nickname,
          category: $('fbCategory').value,
          content,
          contact: ($('fbContact').value || '').trim(),
          pageContext: `coincombat:${app.mode}:${app.difficulty}`
        });
        $('fbContent').value = '';
        $('fbContact').value = '';
        setFeedbackNotice('✅ 收到啦！感谢你的反馈，作者会在后台第一时间查看！', 'ok');
      } catch (err) {
        setFeedbackNotice(`⚠️ 提交失败：${err.message}`, 'error');
      } finally {
        btn.disabled = false;
        btn.textContent = '提交反馈';
      }
    });

    const handleToggleMute = () => {
      const m = app.audio.toggleMute();
      const icon = m ? '🔇' : '🔊';
      $('btnMute').textContent = icon;
      if ($('btnMobileMute')) $('btnMobileMute').textContent = icon;
      if (!m && app.state === 'playing') app.audio.startBGM();
    };
    $('btnMute').addEventListener('click', handleToggleMute);
    if ($('btnMobileMute')) $('btnMobileMute').addEventListener('click', handleToggleMute);

    $('btnPause').addEventListener('click', () => {
      app.audio.playClick();
      togglePause();
    });

    // 窄屏对局顶部 Tab 切换与常驻暂停按钮
    if ($('btnMobilePause')) {
      $('btnMobilePause').addEventListener('click', () => {
        app.audio.playClick();
        togglePause();
      });
    }
    document.querySelectorAll('#mobileGameTabs .m-tab').forEach(btn => {
      btn.addEventListener('click', () => {
        app.audio.playClick();
        setMobileTab(btn.dataset.tab);
      });
    });
    window.addEventListener('resize', syncViewportLayout);
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', syncViewportLayout);
    }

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

    // Side Quick Actions（含单人模式信息面板里的快捷重开/返回）
    const handleQuickRestart = () => { app.audio.playClick(); startNewSession(false); };
    const handleBackMenu = () => {
      app.audio.playClick();
      app.audio.stopBGM();
      app.state = 'menu';
      closeAllModals();
      showScreen('menu');
    };
    $('btnQuickRestart').addEventListener('click', handleQuickRestart);
    $('btnBackMenu').addEventListener('click', handleBackMenu);
    if ($('btnP1QuickRestart')) $('btnP1QuickRestart').addEventListener('click', handleQuickRestart);
    if ($('btnP1BackMenu')) $('btnP1BackMenu').addEventListener('click', handleBackMenu);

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
        scheduleSettingsSync();
      });
    });

    syncSettingsControlsUI();
    $('bgmVolume').addEventListener('input', e => {
      const v = Number(e.target.value) / 100;
      app.save.bgmVol = v;
      $('bgmVolVal').textContent = `${e.target.value}%`;
      app.audio.setVolumes(v, app.save.sfxVol);
      persistSave();
      scheduleSettingsSync();
    });

    $('sfxVolume').addEventListener('input', e => {
      const v = Number(e.target.value) / 100;
      app.save.sfxVol = v;
      $('sfxVolVal').textContent = `${e.target.value}%`;
      app.audio.setVolumes(app.save.bgmVol, v);
      persistSave();
      scheduleSettingsSync();
    });

    $('chkAimGuide').addEventListener('change', e => {
      app.save.aimGuide = e.target.checked;
      if (app.renderer) app.renderer.showAimGuide = e.target.checked;
      persistSave();
      scheduleSettingsSync();
    });

    $('chkScreenShake').addEventListener('change', e => {
      app.save.screenShake = e.target.checked;
      if (app.renderer) app.renderer.enableShake = e.target.checked;
      persistSave();
      scheduleSettingsSync();
    });
  }

  function setCloudModalNotice(text, type = '') {
    const el = $('cloudModalNotice');
    if (!el) return;
    el.textContent = text;
    el.className = 'cloud-feedback-box' + (type ? ` ${type}` : '');
  }

  function setFeedbackNotice(text, type = '') {
    const el = $('fbNotice');
    if (!el) return;
    el.textContent = text;
    el.className = 'cloud-feedback-box' + (type ? ` ${type}` : '');
  }

  // 加载并渲染多维度全球排行榜
  async function loadLeaderboard(category = 'overall') {
    app.lbCategory = category;
    document.querySelectorAll('#lbTabs .seg-btn').forEach(b => {
      b.classList.toggle('selected', b.dataset.cat === category);
    });

    const primaryMap = {
      overall: ['最高分', '最高连击'],
      endless: ['无尽最高分', '当局限连'],
      combo: ['最高连击', '最高分'],
      arcade: ['街机通关数', '最高分'],
      wins: ['对战总胜场', '最高分']
    };
    const [col1, col2] = primaryMap[category] || primaryMap.overall;
    $('lbPrimaryCol').textContent = col1;
    $('lbSecondaryCol').textContent = col2;

    const statusEl = $('lbStatus');
    const tbody = $('lbTableBody');
    statusEl.className = 'lb-status';
    statusEl.textContent = '☁️ 正在拉取全服最新榜单...';
    tbody.innerHTML = '';

    try {
      const rows = await PMB.Cloud.getLeaderboard(category, 25);
      if (!rows.length) {
        statusEl.textContent = '榜单虚位以待，快去打一局抢占全服第一名！';
        tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;color:#8b7b99;padding:24px;">暂无上榜记录</td></tr>';
        return;
      }

      statusEl.textContent = `🏆 共展示前 ${rows.length} 位顶尖萌将`;
      tbody.innerHTML = rows.map(row => {
        const rank = Number(row.rank) || 0;
        const rankCls = rank === 1 ? 'r1' : rank === 2 ? 'r2' : rank === 3 ? 'r3' : '';
        const rankLabel = rank === 1 ? '🥇 1' : rank === 2 ? '🥈 2' : rank === 3 ? '🥉 3' : `${rank}`;
        const isMe = app.save.playerId && row.player_id === app.save.playerId;
        const charName = CHAR_NAME_MAP[row.character_id] || '小橘';
        const charEmoji = CHAR_EMOJI[row.character_id] || '🍊';

        let primaryVal = `${Number(row.score || 0).toLocaleString()}`;
        let secondaryVal = `${Number(row.max_combo || 0)} 连击`;
        if (category === 'combo') {
          primaryVal = `${Number(row.max_combo || 0)} 连击`;
          secondaryVal = `${Number(row.score || 0).toLocaleString()} 分`;
        } else if (category === 'arcade') {
          primaryVal = `${Number(row.arcade_clears || 0)} 次通关`;
          secondaryVal = `${Number(row.score || 0).toLocaleString()} 分`;
        } else if (category === 'wins') {
          primaryVal = `${Number(row.wins || 0)} 胜`;
          secondaryVal = `${Number(row.score || 0).toLocaleString()} 分`;
        }

        return `
          <tr class="${isMe ? 'is-me' : ''}">
            <td><span class="lb-rank-pill ${rankCls}">${rankLabel}</span></td>
            <td>${escapeHtml(row.nickname)}${isMe ? ' <small style="color:#ea580c;">(你)</small>' : ''}</td>
            <td>${charEmoji} ${charName}</td>
            <td><strong>${primaryVal}</strong></td>
            <td>${secondaryVal}</td>
          </tr>
        `;
      }).join('');
    } catch (err) {
      statusEl.className = 'lb-status error';
      statusEl.textContent = `⚠️ 排行榜加载失败：${err.message}`;
    }
  }

  // --- BOOTSTRAP ---
  function init() {
    loadSave();
    app.renderer = new PMB.Renderer($('gameCanvas'));
    app.renderer.showAimGuide = app.save.aimGuide;
    app.renderer.enableShake = app.save.screenShake;

    renderCharacterGrid();
    updateLobbyStats();
    updateCloudProfileUI();
    updateKeyHintsUI();
    updateAutoMatchUI();
    updateModeVisibility();
    syncViewportLayout();
    bindEvents();
    setupPointerAndTouchControls();

    // 启动时静默同步云端档案并上报页面访问埋点
    syncProfileToCloud(true);
    if (PMB.Cloud) {
      PMB.Cloud.trackEvent('page_view', 'coincombat_home');
    }

    requestAnimationFrame(tick);
  }

  window.addEventListener('DOMContentLoaded', init);
})();
