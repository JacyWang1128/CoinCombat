/**
 * Core Game Board Simulation — Authentic QQ游戏《零用钱大作战》 Engine
 * - 7x12 ceiling-hanging grid with smooth upward collapse
 * - Multi-column same-coin grabbing & ultra-snappy projectile throwing
 * - Non-blocking merge animations (Active Chain / 主动接连击!)
 * - 1/5/10/50/100/500 denominations + ER/RU/FZ special item orbs
 * - Attack queue, counter-offsetting, danger warning & last-chance grace timer
 */

window.PMB = window.PMB || {};

let _coinUidSeq = 1;

PMB.Board = class Board {
  constructor(opts = {}) {
    this.id = opts.id || 'p1';
    this.isAI = !!opts.isAI;
    this.character = opts.character || PMB.CHARACTERS[0];
    this.difficulty = opts.difficulty || PMB.DIFFICULTIES.normal;
    this.mode = opts.mode || 'vs'; // vs | arcade | endless | practice
    // 刷新新行硬币时是否自动触发消除判断（仅无尽模式可开启，其他模式默认关闭）
    this.autoMatchOnRefresh = Boolean(opts.autoMatchOnRefresh);
    this.audio = opts.audio || null;
    this.callbacks = opts.callbacks || {};

    this.cols = [];
    this.reset();
  }

  reset() {
    this.cols = Array.from({ length: PMB.GRID_COLS }, () => []);
    this.cursorCol = 3;
    this.visualCursorX = 3;
    this.holding = []; // array of coin types currently held by character
    this.projectiles = []; // flying thrown coins [{ col, types, y, targetRow, speed }]

    this.score = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.comboWindow = 0;
    this.totalCleared = 0;
    this.level = 1;
    this.elapsed = 0;

    // Auto row drop
    this.dropTimer = 0;
    this.dropInterval = this.mode === 'practice' ? 11.5 : this.difficulty.dropInterval;
    this.rowShiftOffset = 0; // smooth visual drop offset when a new row enters

    // Attack & Defense
    this.pendingAttack = 0;
    this.attackDelayTimer = 0;
    this.freezeTimer = 0; // opponent FZ orb or self freeze in endless

    // 危险预警与死亡状态（碰到死亡线即结束，无宽限倒计时）
    this.inDanger = false;
    this.overflowTimer = 0;
    this.overflowLimit = 0;
    this.isDead = false;

    // 动效与 Combo 提示状态（弹出后 0.75s 开始淡出消失，不长期遮挡硬币）
    this.actionBounce = 0;
    this.nopeShake = 0;
    this.boardShake = 0;
    this.celebrateTimer = 0;
    this.comboBannerTimer = 0;
    this.comboBannerMax = PMB.COMBO_TOTAL_SEC || 1.05;
    this.mergeSeq = 1;
    this.particles = [];
    this.popups = [];
    this.cutin = null; // { text, sub, timer, maxTimer, holdSec, fadeSec, color }

    // Seed initial 5 rows without accidental pre-existing matches
    this._seedInitialRows(5);
  }

  _makeCell(type, row) {
    return {
      uid: _coinUidSeq++,
      type,
      state: 'normal', // 'normal' | 'merging'
      mergeTimer: 0,
      mergeGroupId: 0,
      isAnchor: false,
      nextType: null,
      visualRow: row,
      scale: 1,
      flash: 0
    };
  }

  _pickRandomType(allowOrbs = true) {
    const r = Math.random();
    if (allowOrbs) {
      const orbRate = this.mode === 'practice' ? 0.075 : 0.055;
      if (r < orbRate) {
        const sub = Math.random();
        if (sub < 0.42) return 'ER';
        if (sub < 0.84) return 'RU';
        return 'FZ';
      }
    }
    // Weighted classic coin distribution (heavy on 1, 5, 10 so chains flow naturally!)
    const w = Math.random();
    const lvBoost = Math.min(0.06, (this.level - 1) * 0.01);
    if (w < 0.37 - lvBoost * 0.5) return 1;
    if (w < 0.58) return 5;
    if (w < 0.80) return 10;
    if (w < 0.91 - lvBoost * 0.5) return 50;
    if (w < 0.985) return 100;
    return 500;
  }

  _seedInitialRows(count) {
    for (let r = 0; r < count; r++) {
      for (let c = 0; c < PMB.GRID_COLS; c++) {
        let type = this._pickRandomType(r >= 2);
        // Avoid instant 2-match for 5/50/500/orbs on initial spawn
        let guard = 0;
        while (guard < 10) {
          const def = PMB.COINS[type];
          const left = c > 0 ? this.cols[c - 1][r] : null;
          const up = r > 0 ? this.cols[c][r - 1] : null;
          const conflict = def.need === 2 && ((left && left.type === type) || (up && up.type === type));
          if (!conflict) break;
          type = [1, 10, 100][Math.floor(Math.random() * 3)];
          guard++;
        }
        this.cols[c].push(this._makeCell(type, r));
      }
    }
  }

  // --- PLAYER / AI ACTIONS ---
  moveCursor(dir) {
    if (this.isDead) return false;
    const next = Math.max(0, Math.min(PMB.GRID_COLS - 1, this.cursorCol + dir));
    if (next !== this.cursorCol) {
      this.cursorCol = next;
      if (!this.isAI && this.audio) this.audio.playMove();
      return true;
    }
    return false;
  }

  setCursor(col) {
    if (this.isDead) return;
    const c = Math.max(0, Math.min(PMB.GRID_COLS - 1, col));
    if (c !== this.cursorCol) {
      this.cursorCol = c;
      if (!this.isAI && this.audio) this.audio.playMove();
    }
  }

  grab() {
    if (this.isDead) return false;
    const col = this.cols[this.cursorCol];
    if (col.length === 0) {
      this._triggerNope();
      return false;
    }

    const bottom = col[col.length - 1];
    if (bottom.state !== 'normal') {
      this._triggerNope();
      return false;
    }

    const targetType = bottom.type;
    if (this.holding.length > 0 && this.holding[0] !== targetType) {
      this._triggerNope();
      return false;
    }

    if (this.holding.length >= 10) {
      this._triggerNope();
      return false;
    }

    // Grab bottom-most coin AND all contiguous identical normal coins directly above it!
    let grabbed = 0;
    while (col.length > 0 && this.holding.length < 10) {
      const topCheck = col[col.length - 1];
      if (topCheck.state !== 'normal' || topCheck.type !== targetType) break;
      col.pop();
      this.holding.push(targetType);
      grabbed++;
    }

    if (grabbed > 0) {
      this.actionBounce = 1.0;
      if (!this.isAI && this.audio) this.audio.playGrab(this.holding.length);
      return true;
    }
    return false;
  }

  throwCoins() {
    if (this.isDead || this.holding.length === 0) return false;
    const colIdx = this.cursorCol;
    const types = this.holding.slice();
    this.holding.length = 0;
    this.actionBounce = -0.9;

    const targetRow = this.cols[colIdx].length;
    this.projectiles.push({
      col: colIdx,
      types,
      y: PMB.GRID_ROWS + 0.4,
      targetRow,
      speed: 48 // ultra-snappy arcade velocity (cells/sec) -> ~55ms travel!
    });

    if (!this.isAI && this.audio) this.audio.playThrow();
    return true;
  }

  pullRowManual() {
    if (this.isDead) return false;
    // Don't allow manual pull if currently frozen in opponent VS? Actually manual pull is allowed unless frozen!
    if (this.freezeTimer > 0 && this.mode !== 'endless') return false;
    this._insertTopRow(false);
    this.dropTimer = 0;
    this.score += 50;
    if (!this.isAI && this.audio) this.audio.playPullRow();
    // 拉下新行后若触碰死亡线则立即结束
    this._checkDeathLine();
    return true;
  }

  receiveAttack(rows) {
    if (this.isDead || rows <= 0) return;
    this.pendingAttack += rows;
    if (this.attackDelayTimer <= 0) {
      this.attackDelayTimer = 2.35; // Fair counter-attack window
    }
  }

  applyFreeze(seconds) {
    this.freezeTimer = Math.max(this.freezeTimer, seconds);
    this._spawnPopup(3.5, 5.5, '❄️ 冰冻减速!', '#38bdf8', 20);
  }

  _triggerNope() {
    this.nopeShake = 0.22;
    if (!this.isAI && this.audio) this.audio.playNope();
  }

  // 点击目标列放币会超警戒线时，首次点击仅移动并给出轻量提示
  notifySpaceWarning(col) {
    this.nopeShake = 0.14;
    if (!this.isAI && this.audio) this.audio.playMove();
    const y = Math.min(PMB.GRID_ROWS - 1.2, Math.max(2.0, this.cols[col].length - 0.5));
    this._spawnPopup(col + 0.5, y, '再点一次释放', '#f97316', 14);
  }

  _insertTopRow(isAttack = false) {
    for (let c = 0; c < PMB.GRID_COLS; c++) {
      let type = this._pickRandomType(!isAttack);
      // 未开启「刷新自动判消」时，避免新行与原有顶行直接刷出 2 连即消组合
      if (!this.autoMatchOnRefresh) {
        const existingTop = this.cols[c][0];
        if (existingTop && PMB.COINS[type].need === 2 && existingTop.type === type) {
          type = [1, 10, 100][Math.floor(Math.random() * 3)];
        }
      }
      const cell = this._makeCell(type, -1);
      this.cols[c].unshift(cell);
    }
    this.rowShiftOffset = -1;
    if (isAttack) {
      this.boardShake = 0.25;
      if (!this.isAI && this.audio) this.audio.playAttack();
      this._spawnPopup(3.5, 2.2, '⚠️ 受到加层攻击!', '#ef4444', 18);
    }
    // 仅当开启「刷新自动判消」开关时，才在刷新新行后以新插入的顶行硬币为起点执行消除判断
    if (this.autoMatchOnRefresh) {
      const topRowSeeds = [];
      for (let c = 0; c < PMB.GRID_COLS; c++) {
        if (this.cols[c].length > 0) topRowSeeds.push([c, 0]);
      }
      this._checkMatches(null, topRowSeeds);
    }
  }

  // --- MATCH & CHAIN ENGINE ---
  // 精准消币检测：仅以 seedCells（打出去落地的硬币，或上一轮消除后受影响的硬币）为起点检测连通块，不扫描全盘无关硬币
  _checkMatches(priorityCol = null, seedCells = null) {
    if (!Array.isArray(seedCells) || seedCells.length === 0) return false;

    const visited = Array.from({ length: PMB.GRID_COLS }, (_, c) =>
      new Array(this.cols[c].length).fill(false)
    );
    const groups = [];

    for (const seed of seedCells) {
      if (!seed) continue;
      const [c, r] = seed;
      if (c < 0 || c >= PMB.GRID_COLS) continue;
      if (r < 0 || r >= this.cols[c].length) continue;
      if (visited[c][r]) continue;
      const cell = this.cols[c][r];
      if (!cell || cell.state !== 'normal') continue;

      const targetType = cell.type;
      const queue = [[c, r]];
      const comp = [];
      visited[c][r] = true;

      while (queue.length > 0) {
        const [cc, rr] = queue.shift();
        comp.push([cc, rr]);
        const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
        for (const [dc, dr] of dirs) {
          const nc = cc + dc;
          const nr = rr + dr;
          if (nc < 0 || nc >= PMB.GRID_COLS) continue;
          if (nr < 0 || nr >= this.cols[nc].length) continue;
          if (visited[nc][nr]) continue;
          const ncell = this.cols[nc][nr];
          if (ncell && ncell.state === 'normal' && ncell.type === targetType) {
            visited[nc][nr] = true;
            queue.push([nc, nr]);
          }
        }
      }

      const def = PMB.COINS[targetType];
      if (comp.length >= def.need) {
        groups.push({ type: targetType, cells: comp });
      }
    }

    if (groups.length === 0) return false;

    for (const grp of groups) {
      const gid = this.mergeSeq++;
      const def = PMB.COINS[grp.type];

      // Pick anchor cell: prefer top-most cell in priorityCol, else top-most overall
      let anchor = grp.cells[0];
      for (const pos of grp.cells) {
        const [c, r] = pos;
        const [ac, ar] = anchor;
        const posPri = priorityCol !== null && c === priorityCol ? 1 : 0;
        const ancPri = priorityCol !== null && ac === priorityCol ? 1 : 0;
        if (posPri > ancPri || (posPri === ancPri && (r < ar || (r === ar && c < ac)))) {
          anchor = pos;
        }
      }

      for (const [c, r] of grp.cells) {
        const cell = this.cols[c][r];
        cell.state = 'merging';
        cell.mergeGroupId = gid;
        cell.mergeTimer = 0.34; // Snappy 340ms shimmer window — non-blocking!
        cell.isAnchor = (c === anchor[0] && r === anchor[1]);
        cell.nextType = def.isOrb ? null : def.next;
      }
    }

    return true;
  }

  _resolveMergeGroup(gid) {
    // 消除前记录盘面每个硬币的原始行号，用于精确识别消除后发生位移或面额变化的受影响硬币
    const prevRowByUid = new Map();
    for (let c = 0; c < PMB.GRID_COLS; c++) {
      for (let r = 0; r < this.cols[c].length; r++) {
        prevRowByUid.set(this.cols[c][r].uid, r);
      }
    }
    const mutatedUids = new Set();

    // Collect all cells belonging to this group
    const members = [];
    let anchorCell = null;
    let anchorPos = null;
    let groupType = null;

    for (let c = 0; c < PMB.GRID_COLS; c++) {
      for (let r = 0; r < this.cols[c].length; r++) {
        const cell = this.cols[c][r];
        if (cell.state === 'merging' && cell.mergeGroupId === gid) {
          members.push({ c, r, cell });
          groupType = cell.type;
          if (cell.isAnchor) {
            anchorCell = cell;
            anchorPos = { c, r };
          }
        }
      }
    }

    if (members.length === 0) return;

    const def = PMB.COINS[groupType];
    this.combo += 1;
    if (this.combo > this.maxCombo) this.maxCombo = this.combo;
    this.comboWindow = 2.35; // Generous active-chain window for classic QQ combo flow!
    if (this.combo >= 2) {
      // 触发 Combo 弹出提示，弹出后 0.75s 开始淡出消失
      this.comboBannerTimer = this.comboBannerMax;
    }
    this.celebrateTimer = Math.max(this.celebrateTimer, this.combo >= 2 ? 1.1 : 0.45);

    const cx = anchorPos ? anchorPos.c + 0.5 : members[0].c + 0.5;
    const cy = anchorPos ? anchorPos.r + 0.5 : members[0].r + 0.5;

    let extraCleared = 0;
    let attackGenerated = 0;

    if (def.isOrb) {
      // SPECIAL ITEM ORB ACTIVATION!
      const targetCoinType = this._findOrbTargetType(members);

      // Remove the orb cells themselves
      const toRemove = new Set(members.map(m => m.cell.uid));
      this._removeCellsByUid(toRemove);
      this._spawnBurst(cx, cy, def.fillMid, 22);

      if (this.audio && (!this.isAI || this.combo >= 2)) {
        this.audio.playOrb(groupType);
      }

      if (groupType === 'ER') {
        // Erase ALL normal coins of targetCoinType on the board!
        const eraseUids = new Set();
        for (let c = 0; c < PMB.GRID_COLS; c++) {
          for (let r = 0; r < this.cols[c].length; r++) {
            const cl = this.cols[c][r];
            if (cl.state === 'normal' && cl.type === targetCoinType) {
              eraseUids.add(cl.uid);
              this._spawnBurst(c + 0.5, r + 0.5, '#fb7185', 10);
            }
          }
        }
        extraCleared = eraseUids.size;
        this._removeCellsByUid(eraseUids);
        attackGenerated += 1.5;
        this._spawnPopup(cx, cy, `💥 ER全消 [${targetCoinType}]!`, '#f43f5e', 20);
        this._triggerCutin('ER 消除发动!', `清除全屏 ${targetCoinType} 硬币`, '#e11d48');
      } else if (groupType === 'RU') {
        // Upgrade ALL normal coins of targetCoinType to next tier!
        const burst500 = new Set();
        let upgraded = 0;
        const nextTier = PMB.COINS[targetCoinType] ? PMB.COINS[targetCoinType].next : null;
        for (let c = 0; c < PMB.GRID_COLS; c++) {
          for (let r = 0; r < this.cols[c].length; r++) {
            const cl = this.cols[c][r];
            if (cl.state === 'normal' && cl.type === targetCoinType) {
              if (nextTier !== null) {
                cl.type = nextTier;
                cl.scale = 1.4;
                cl.flash = 1.0;
                mutatedUids.add(cl.uid);
                upgraded++;
              } else {
                burst500.add(cl.uid);
                extraCleared++;
              }
              this._spawnBurst(c + 0.5, r + 0.5, '#60a5fa', 10);
            }
          }
        }
        if (burst500.size > 0) this._removeCellsByUid(burst500);
        attackGenerated += 1.6;
        this._spawnPopup(cx, cy, `✨ RU升级 [${targetCoinType}→${nextTier || '💥'}]!`, '#2563eb', 20);
        this._triggerCutin('RU 同种变更!', `全屏 ${targetCoinType} 强力升级!`, '#2563eb');
      } else if (groupType === 'FZ') {
        // Freeze opponent (VS) or freeze own auto-drop (Endless/Practice)
        if (this.mode === 'vs' || this.mode === 'arcade') {
          if (this.callbacks.onFreezeOpponent) this.callbacks.onFreezeOpponent(this, 4.5);
          this._spawnPopup(cx, cy, '❄️ 冰冻对手 4.5s!', '#06b6d4', 20);
          this._triggerCutin('FZ 寒霜冰冻!', '冻结对手节奏 4.5秒!', '#0891b2');
        } else {
          this.freezeTimer = Math.max(this.freezeTimer, 6.0);
          this._spawnPopup(cx, cy, '❄️ 下落暂停 6s!', '#06b6d4', 20);
        }
        attackGenerated += 0.6;
      }
    } else {
      // STANDARD COIN MERGE (1->5->10->50->100->500->BOOM)
      const is500 = groupType === 500;
      const toRemove = new Set();

      for (const m of members) {
        this._spawnBurst(m.c + 0.5, m.r + 0.5, def.fillMid, is500 ? 18 : 9);
        if (!is500 && anchorCell && m.cell.uid === anchorCell.uid) {
          // Upgrade anchor coin in-place!
          anchorCell.type = def.next;
          anchorCell.state = 'normal';
          anchorCell.mergeGroupId = 0;
          anchorCell.mergeTimer = 0;
          anchorCell.scale = 1.42;
          anchorCell.flash = 1.0;
          mutatedUids.add(anchorCell.uid);
        } else {
          toRemove.add(m.cell.uid);
        }
      }
      this._removeCellsByUid(toRemove);

      if (is500) {
        attackGenerated += 2.0 + (members.length - 2) * 0.7;
        this.boardShake = 0.28;
        this._spawnPopup(cx, cy - 0.3, '👑 500大爆发!!', '#a855f7', 23);
      }
      if (members.length > def.need) {
        attackGenerated += (members.length - def.need) * 0.35;
      }

      if (this.audio && (!this.isAI || this.combo >= 2 || is500)) {
        this.audio.playMerge(this.combo, is500, this.character.voicePitch);
      }
    }

    // Score & Combo Bonus
    const clearedNow = members.length + extraCleared;
    this.totalCleared += clearedNow;
    const comboMult = 1 + (this.combo - 1) * 0.65;
    const gained = Math.round(def.score * clearedNow * comboMult);
    this.score += gained;

    if (this.combo >= 2) {
      attackGenerated += this.combo === 2 ? 1.0 : (this.combo === 3 ? 1.8 : this.combo * 0.85);
      const comboColor = this.combo >= 5 ? '#e11d48' : (this.combo >= 3 ? '#f59e0b' : '#ea580c');
      this._spawnPopup(cx, cy - 0.65, `${this.combo} 连击!! +${gained}`, comboColor, Math.min(28, 17 + this.combo * 2));
      if (this.combo >= 3) {
        this.boardShake = Math.max(this.boardShake, 0.22);
        this._triggerCutin(
          this.combo >= 5 ? `🔥 ${this.combo}连超级大连锁!!` : `⚡ ${this.combo}连击 COMBO!`,
          this.character.quotes.combo,
          comboColor
        );
      }
    } else {
      this._spawnPopup(cx, cy - 0.3, `+${gained}`, '#f59e0b', 16);
    }

    // Resolve Attack / Counter-Offset
    const finalAttack = Math.floor(attackGenerated * (this.isAI ? this.difficulty.attackMult : 1.0));
    if (finalAttack > 0) {
      this._dispatchAttack(finalAttack, cx, cy);
    }

    // 仅对本次消除中受影响的硬币（发生向上位移或面额升级）进行二次消除判断，以此类推
    const affectedSeeds = [];
    for (let c = 0; c < PMB.GRID_COLS; c++) {
      for (let r = 0; r < this.cols[c].length; r++) {
        const cell = this.cols[c][r];
        if (cell.state !== 'normal') continue;
        if (mutatedUids.has(cell.uid) || prevRowByUid.get(cell.uid) !== r) {
          affectedSeeds.push([c, r]);
        }
      }
    }
    this._checkMatches(anchorPos ? anchorPos.c : null, affectedSeeds);
  }

  _findOrbTargetType(members) {
    // Classic QQ rule: coin directly above any orb in the group; fallback to adjacent coin; fallback to most common coin
    for (const m of members) {
      if (m.r > 0) {
        const up = this.cols[m.c][m.r - 1];
        if (up && !PMB.COINS[up.type].isOrb) return up.type;
      }
    }
    for (const m of members) {
      const dirs = [[0, 1], [-1, 0], [1, 0]];
      for (const [dc, dr] of dirs) {
        const nc = m.c + dc, nr = m.r + dr;
        if (nc >= 0 && nc < PMB.GRID_COLS && nr >= 0 && nr < this.cols[nc].length) {
          const nb = this.cols[nc][nr];
          if (nb && !PMB.COINS[nb.type].isOrb) return nb.type;
        }
      }
    }
    // Count most frequent non-orb coin on board
    const counts = {};
    let best = 1, bestN = 0;
    for (let c = 0; c < PMB.GRID_COLS; c++) {
      for (const cl of this.cols[c]) {
        if (!PMB.COINS[cl.type].isOrb) {
          counts[cl.type] = (counts[cl.type] || 0) + 1;
          if (counts[cl.type] > bestN) { bestN = counts[cl.type]; best = cl.type; }
        }
      }
    }
    return best;
  }

  _removeCellsByUid(uidSet) {
    for (let c = 0; c < PMB.GRID_COLS; c++) {
      this.cols[c] = this.cols[c].filter(cell => !uidSet.has(cell.uid));
    }
  }

  _dispatchAttack(amount, cx, cy) {
    if (this.pendingAttack > 0) {
      const offset = Math.min(this.pendingAttack, amount);
      this.pendingAttack -= offset;
      amount -= offset;
      if (!this.isAI && this.audio) this.audio.playCounter();
      this._spawnPopup(cx, cy + 0.4, `🛡️ 抵消 -${offset}!`, '#10b981', 18);
    }
    if (amount > 0 && this.callbacks.onSendAttack) {
      this.callbacks.onSendAttack(this, amount);
    }
  }

  _spawnBurst(cx, cy, color, count = 10) {
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.5;
      const spd = 2.2 + Math.random() * 5.2;
      this.particles.push({
        x: cx,
        y: cy,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 1.2,
        life: 0.42 + Math.random() * 0.28,
        maxLife: 0.7,
        size: 3 + Math.random() * 4.5,
        color
      });
    }
  }

  _spawnPopup(x, y, text, color = '#f59e0b', size = 18) {
    let py = y;
    for (let guard = 0; guard < 5; guard++) {
      const clash = this.popups.some(p => Math.abs(p.y - py) < 0.72 && Math.abs(p.x - x) < 2.4);
      if (!clash) break;
      py -= 0.75;
    }
    const holdSec = PMB.COMBO_HOLD_SEC || 0.75;
    const fadeSec = PMB.COMBO_FADE_SEC || 0.30;
    const totalSec = holdSec + fadeSec;
    this.popups.push({
      x,
      y: Math.max(1.0, py),
      text,
      color,
      size,
      holdSec,
      fadeSec,
      life: totalSec,
      maxLife: totalSec
    });
  }

  _triggerCutin(text, sub, color) {
    // 弹出后保持 0.75s，随后开始平滑淡出消失，避免遮挡棋盘硬币
    const holdSec = PMB.COMBO_HOLD_SEC || 0.75;
    const fadeSec = PMB.COMBO_FADE_SEC || 0.30;
    const totalSec = holdSec + fadeSec;
    this.cutin = { text, sub, color, holdSec, fadeSec, timer: totalSec, maxTimer: totalSec };
  }

  // 死亡线判定：任意列触碰死亡线（列高 >= GRID_ROWS）即刻结束，不给宽限时间、不超出死亡线
  // 例外：刚好落在第 12 格（=== GRID_ROWS）且该列当下已触发消除动画时，允许该次消除结算；若超过 12 格或无消除则立即结束
  _checkDeathLine() {
    if (this.isDead) return true;
    for (let c = 0; c < PMB.GRID_COLS; c++) {
      const col = this.cols[c];
      if (col.length < PMB.GRID_ROWS) continue;
      const colMerging = col.some(cell => cell.state === 'merging');
      if (col.length > PMB.GRID_ROWS || !colMerging) {
        this._triggerDeath();
        return true;
      }
    }
    return false;
  }

  _triggerDeath() {
    if (this.isDead) return;
    this.isDead = true;
    this.inDanger = true;
    this.overflowTimer = 0;
    // 死亡瞬间对齐硬币视觉位置到逻辑格，防止定格画面悬空在上一行
    for (let c = 0; c < PMB.GRID_COLS; c++) {
      const col = this.cols[c];
      for (let r = 0; r < col.length; r++) {
        col[r].visualRow = r;
      }
    }
    if (this.callbacks.onGameOver) this.callbacks.onGameOver(this);
  }

  hasActiveMerges() {
    for (let c = 0; c < PMB.GRID_COLS; c++) {
      for (const cl of this.cols[c]) {
        if (cl.state === 'merging') return true;
      }
    }
    return false;
  }

  getMaxHeight() {
    let maxH = 0;
    for (let c = 0; c < PMB.GRID_COLS; c++) {
      if (this.cols[c].length > maxH) maxH = this.cols[c].length;
    }
    return maxH;
  }

  // --- FRAME UPDATE ---
  update(dt) {
    if (this.isDead) return;

    this.elapsed += dt;

    // Smooth speed escalation
    const newLevel = 1 + Math.floor(this.elapsed / 28);
    if (newLevel !== this.level) {
      this.level = newLevel;
      const base = this.mode === 'practice' ? 11.5 : this.difficulty.dropInterval;
      const minInt = this.mode === 'practice' ? 7.5 : this.difficulty.minDropInterval;
      this.dropInterval = Math.max(minInt, base * Math.pow(0.91, this.level - 1));
    }

    // Smooth visual cursor glide
    this.visualCursorX += (this.cursorCol - this.visualCursorX) * Math.min(1, dt * 26);

    // Decay juice timers
    if (this.actionBounce !== 0) {
      this.actionBounce *= Math.pow(0.001, dt);
      if (Math.abs(this.actionBounce) < 0.02) this.actionBounce = 0;
    }
    if (this.nopeShake > 0) this.nopeShake = Math.max(0, this.nopeShake - dt);
    if (this.boardShake > 0) this.boardShake = Math.max(0, this.boardShake - dt);
    if (this.celebrateTimer > 0) this.celebrateTimer = Math.max(0, this.celebrateTimer - dt);
    if (this.comboBannerTimer > 0) this.comboBannerTimer = Math.max(0, this.comboBannerTimer - dt);
    if (this.freezeTimer > 0) this.freezeTimer = Math.max(0, this.freezeTimer - dt);
    if (this.rowShiftOffset < 0) {
      this.rowShiftOffset = Math.min(0, this.rowShiftOffset + dt * 9);
    }

    // Update flying thrown projectiles
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.targetRow = this.cols[p.col].length;
      p.y -= p.speed * dt;
      if (p.y <= p.targetRow) {
        // 将打出去的硬币落位到目标列底，并仅以这批打出去的硬币作为消币检测起点
        const landedSeeds = [];
        for (let k = 0; k < p.types.length; k++) {
          const r = this.cols[p.col].length;
          const cell = this._makeCell(p.types[k], r);
          cell.scale = 1.18;
          this.cols[p.col].push(cell);
          landedSeeds.push([p.col, r]);
        }
        this.projectiles.splice(i, 1);
        if (!this.isAI && this.audio) this.audio.playLand();
        this._checkMatches(p.col, landedSeeds);
        if (this._checkDeathLine()) return;
      }
    }

    // Update coin animations & active merge timers
    const finishedGroups = new Set();
    for (let c = 0; c < PMB.GRID_COLS; c++) {
      for (let r = 0; r < this.cols[c].length; r++) {
        const cell = this.cols[c][r];
        // Smooth ceiling collapse upward / downward shift
        cell.visualRow += (r - cell.visualRow) * Math.min(1, dt * 22);
        cell.scale += (1 - cell.scale) * Math.min(1, dt * 16);
        if (cell.flash > 0) cell.flash = Math.max(0, cell.flash - dt * 3.5);

        if (cell.state === 'merging') {
          cell.mergeTimer -= dt;
          if (cell.mergeTimer <= 0) {
            finishedGroups.add(cell.mergeGroupId);
          }
        }
      }
    }

    for (const gid of finishedGroups) {
      this._resolveMergeGroup(gid);
      if (this._checkDeathLine()) return;
    }

    // Update Combo Grace Window
    const merging = this.hasActiveMerges();
    if (this.combo > 0 && !merging) {
      this.comboWindow -= dt;
      if (this.comboWindow <= 0) {
        this.combo = 0;
        this.comboWindow = 0;
        this.comboBannerTimer = 0;
      }
    }

    // Auto-drop timer (paused while merging or frozen in endless!)
    const autoDropPaused = merging || (this.freezeTimer > 0 && (this.mode === 'endless' || this.mode === 'practice'));
    if (!autoDropPaused) {
      const speedMult = this.freezeTimer > 0 ? 0.55 : 1.0;
      this.dropTimer += dt * speedMult;
      if (this.dropTimer >= this.dropInterval) {
        this.dropTimer = 0;
        this._insertTopRow(false);
        if (this._checkDeathLine()) return;
      }
    }

    // Incoming Attack Rows Queue
    if (this.pendingAttack > 0 && !merging) {
      this.attackDelayTimer -= dt;
      if (this.attackDelayTimer <= 0) {
        const dropNow = Math.min(this.pendingAttack, 2);
        for (let k = 0; k < dropNow; k++) {
          this._insertTopRow(true);
          this.pendingAttack = Math.max(0, this.pendingAttack - 1);
          if (this._checkDeathLine()) return;
        }
        this.attackDelayTimer = this.pendingAttack > 0 ? 1.1 : 0;
      }
    }

    // 危险状态预警与死亡线最终检查（碰到死亡线即结束）
    const maxH = this.getMaxHeight();
    this.inDanger = maxH >= PMB.GRID_ROWS - 2;
    if (this._checkDeathLine()) return;

    // Update Particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vy += 12 * dt;
      pt.life -= dt;
      if (pt.life <= 0) this.particles.splice(i, 1);
    }

    // Update Popups
    for (let i = this.popups.length - 1; i >= 0; i--) {
      const pp = this.popups[i];
      pp.y -= 1.3 * dt;
      pp.life -= dt;
      if (pp.life <= 0) this.popups.splice(i, 1);
    }

    // Update Cutin Banner
    if (this.cutin) {
      this.cutin.timer -= dt;
      if (this.cutin.timer <= 0) this.cutin = null;
    }
  }
};
