/**
 * Real-Time Smart AI Controller for 《零用钱大作战》
 * Operates the AI Board using the exact same legal actions (move, grab, throw, pull)!
 * Supports 5 distinct difficulty levels: Easy, Normal, Hard, Master, Hell.
 */

window.PMB = window.PMB || {};

PMB.AIPlayer = class AIPlayer {
  constructor(board, difficulty) {
    this.board = board;
    this.diff = difficulty || PMB.DIFFICULTIES.normal;
    this.thinkTimer = 0.6;
    this.moveTimer = 0;
    this.plan = null; // { steps: [{ type: 'move'|'grab'|'throw'|'pull', col? }], intentText }
    this.intentText = '观察局面中...';
  }

  reset(difficulty) {
    if (difficulty) this.diff = difficulty;
    this.thinkTimer = 0.55;
    this.moveTimer = 0;
    this.plan = null;
    this.intentText = '观察局面中...';
  }

  update(dt) {
    const b = this.board;
    if (b.isDead) return;

    // Freeze slows AI reaction speed significantly
    const freezeFactor = b.freezeTimer > 0 ? 0.35 : 1.0;

    if (this.plan && this.plan.steps.length > 0) {
      this.moveTimer -= dt * freezeFactor;
      if (this.moveTimer > 0) return;

      const step = this.plan.steps[0];
      if (step.type === 'move') {
        if (b.cursorCol < step.col) {
          b.moveCursor(1);
          this.moveTimer = this.diff.aiMoveDelay;
          return;
        } else if (b.cursorCol > step.col) {
          b.moveCursor(-1);
          this.moveTimer = this.diff.aiMoveDelay;
          return;
        } else {
          this.plan.steps.shift();
          this.moveTimer = this.diff.aiMoveDelay * 0.4;
          return;
        }
      } else if (step.type === 'grab') {
        const ok = b.grab();
        this.plan.steps.shift();
        if (!ok) {
          // Board shifted mid-plan -> re-plan cleanly!
          this.plan = null;
          this.thinkTimer = this.diff.aiActionDelay * 0.5;
          return;
        }
        this.moveTimer = this.diff.aiMoveDelay * 1.1;
        return;
      } else if (step.type === 'throw') {
        b.throwCoins();
        this.plan.steps.shift();
        this.thinkTimer = this.diff.aiActionDelay * (b.inDanger ? 0.65 : 1.0);
        return;
      } else if (step.type === 'pull') {
        b.pullRowManual();
        this.plan.steps.shift();
        this.thinkTimer = this.diff.aiActionDelay * 0.7;
        return;
      }
    }

    // Need a new plan
    this.thinkTimer -= dt * freezeFactor;
    if (this.thinkTimer <= 0) {
      this.plan = this._buildPlan();
      this.intentText = this.plan ? this.plan.intentText : '伺机而动...';
      this.moveTimer = this.diff.aiMoveDelay * 0.6;
      if (!this.plan || this.plan.steps.length === 0) {
        this.thinkTimer = this.diff.aiActionDelay * 0.7;
      }
    }
  }

  _getBottomRun(colIdx) {
    const col = this.board.cols[colIdx];
    if (!col || col.length === 0) return null;
    const last = col[col.length - 1];
    if (last.state !== 'normal') return null;
    let count = 0;
    for (let r = col.length - 1; r >= 0; r--) {
      if (col[r].state === 'normal' && col[r].type === last.type) count++;
      else break;
    }
    return { col: colIdx, type: last.type, count, height: col.length };
  }

  _buildPlan() {
    const b = this.board;

    // 1. If already holding coins, throw them to the best matching column immediately!
    if (b.holding.length > 0) {
      const heldType = b.holding[0];
      const bestCol = this._findBestThrowColumn(heldType, b.holding.length);
      return {
        intentText: `发射 ${b.holding.length}×[${heldType}] 合成!`,
        steps: [
          { type: 'move', col: bestCol },
          { type: 'throw' }
        ]
      };
    }

    // Gather all bottom runs across the 7 columns
    const runs = [];
    for (let c = 0; c < PMB.GRID_COLS; c++) {
      const run = this._getBottomRun(c);
      if (run) runs.push(run);
    }

    if (runs.length === 0) {
      return { intentText: '拉下新行寻找机会', steps: [{ type: 'pull' }] };
    }

    // Group runs by coin type
    const byType = new Map();
    for (const run of runs) {
      if (!byType.has(run.type)) byType.set(run.type, []);
      byType.get(run.type).push(run);
    }

    // Evaluate candidate moves!
    const candidates = [];

    for (const [type, list] of byType.entries()) {
      const def = PMB.COINS[type];
      const totalAvail = list.reduce((s, x) => s + x.count, 0);

      // Case A: We have enough total bottom coins of `type` to trigger an immediate merge!
      if (totalAvail >= def.need && list.length >= 2) {
        // Sort by distance / prefer grabbing from taller columns to reduce danger!
        const sorted = list.slice().sort((a, b2) => b2.height - a.height);
        const dest = sorted[sorted.length - 1]; // throw onto a shorter/matching column
        const grabCols = [];
        let gathered = dest.count;

        for (let i = 0; i < sorted.length - 1; i++) {
          grabCols.push(sorted[i]);
          gathered += sorted[i].count;
          if (gathered >= def.need) break;
        }

        const addedCount = gathered - dest.count;
        if (gathered >= def.need && dest.height + addedCount <= PMB.GRID_ROWS) {
          let score = 50;
          if (def.isOrb) score += 85;
          if (type === 500) score += 130;
          else if (type === 100) score += 75;
          else if (type === 50) score += 60;
          else if (type === 10) score += 45;
          else if (type === 5) score += 38;
          else score += 28;

          // Bonus if grabbing reduces a dangerous tall column!
          const maxH = Math.max(...grabCols.map(g => g.height));
          if (maxH >= 9) score += 70;
          if (b.pendingAttack > 0) score += 35;

          // Chain bonus: does the destination column sit next to the NEXT tier coin?
          if (def.next && Math.random() < this.diff.aiChainBias) {
            if (this._isNearType(dest.col, dest.height - 1, def.next)) {
              score += 55;
            }
          }

          // Shorter travel = faster execution
          const travel = Math.abs(b.cursorCol - grabCols[0].col) + Math.abs(grabCols[0].col - dest.col);
          score -= travel * 2.5;

          const steps = [];
          for (const gc of grabCols) {
            steps.push({ type: 'move', col: gc.col });
            steps.push({ type: 'grab' });
          }
          steps.push({ type: 'move', col: dest.col });
          steps.push({ type: 'throw' });

          candidates.push({
            score,
            steps,
            intentText: def.isOrb
              ? `发动道具 [${type}]!`
              : (type === 500 ? '准备 500 大爆发!!' : `连消合成 [${type}] → [${def.next}]`)
          });
        }
      }

      // Case B: Consolidate 2+ columns of a 5-need coin (1, 10, 100) to build up a stack!
      if (def.need === 5 && list.length >= 2 && totalAvail < 5) {
        const sorted = list.slice().sort((a, b2) => b2.height - a.height);
        const src = sorted[0];
        const dst = sorted[sorted.length - 1];
        if (src.col !== dst.col && dst.height + src.count <= PMB.GRID_ROWS - 1) {
          let score = 20 + totalAvail * 5 + (src.height >= 9 ? 40 : 0);
          candidates.push({
            score,
            steps: [
              { type: 'move', col: src.col },
              { type: 'grab' },
              { type: 'move', col: dst.col },
              { type: 'throw' }
            ],
            intentText: `整理叠放 [${type}] 蓄力`
          });
        }
      }
    }

    // Case C: Emergency column digging if a column is dangerously tall (>= 10)
    let tallest = null;
    for (const run of runs) {
      if (!tallest || run.height > tallest.height) tallest = run;
    }
    if (tallest && tallest.height >= 10) {
      let shortestCol = 0;
      for (let c = 1; c < PMB.GRID_COLS; c++) {
        if (b.cols[c].length < b.cols[shortestCol].length) shortestCol = c;
      }
      if (shortestCol !== tallest.col && b.cols[shortestCol].length + tallest.count < PMB.GRID_ROWS) {
        candidates.push({
          score: 78,
          steps: [
            { type: 'move', col: tallest.col },
            { type: 'grab' },
            { type: 'move', col: shortestCol },
            { type: 'throw' }
          ],
          intentText: '紧急转移高危硬币!'
        });
      }
    }

    // Sort candidates best-first
    candidates.sort((a, b2) => b2.score - a.score);

    if (candidates.length > 0) {
      // Easy/Normal AI sometimes picks 2nd-best move for natural human-like play
      if (candidates.length > 1 && Math.random() > this.diff.aiSmartness) {
        return candidates[Math.min(candidates.length - 1, 1 + Math.floor(Math.random() * 2))];
      }
      return candidates[0];
    }

    // If board is low and no merges exist, pull a fresh row!
    if (b.getMaxHeight() <= 7 && Math.random() < Math.max(0.35, this.diff.aiPullChance * 2.5)) {
      return { intentText: '主动拉行加快节奏!', steps: [{ type: 'pull' }] };
    }

    // Otherwise shift a coin from tallest to shortest to expose hidden matches underneath
    if (tallest) {
      let shortestCol = 0;
      for (let c = 1; c < PMB.GRID_COLS; c++) {
        if (b.cols[c].length < b.cols[shortestCol].length) shortestCol = c;
      }
      if (shortestCol !== tallest.col && b.cols[shortestCol].length + tallest.count < PMB.GRID_ROWS) {
        return {
          intentText: '翻找上层隐藏硬币...',
          steps: [
            { type: 'move', col: tallest.col },
            { type: 'grab' },
            { type: 'move', col: shortestCol },
            { type: 'throw' }
          ]
        };
      }
    }

    return { intentText: '等待时机...', steps: [] };
  }

  _findBestThrowColumn(type, count) {
    const b = this.board;
    let bestCol = 0;
    let bestScore = -999;

    for (let c = 0; c < PMB.GRID_COLS; c++) {
      const col = b.cols[c];
      let sc = -col.length * 3;
      let canMergeNow = false;
      if (col.length > 0 && col[col.length - 1].type === type) {
        sc += 60;
        const run = this._getBottomRun(c);
        if (run && run.count + count >= PMB.COINS[type].need) {
          sc += 90;
          canMergeNow = true;
        }
      }
      // 碰到死亡线即结束：超过 12 格或达到 12 格但不能立刻消除时严厉避让
      const nextHeight = col.length + count;
      if (nextHeight > PMB.GRID_ROWS || (nextHeight === PMB.GRID_ROWS && !canMergeNow)) {
        sc -= 220;
      }
      if (sc > bestScore) {
        bestScore = sc;
        bestCol = c;
      }
    }
    return bestCol;
  }

  _isNearType(col, row, targetType) {
    const dirs = [[0, -1], [-1, 0], [1, 0], [0, -2]];
    for (const [dc, dr] of dirs) {
      const nc = col + dc;
      const nr = row + dr;
      if (nc >= 0 && nc < PMB.GRID_COLS && nr >= 0 && nr < this.board.cols[nc].length) {
        if (this.board.cols[nc][nr].type === targetType) return true;
      }
    }
    return false;
  }
};
