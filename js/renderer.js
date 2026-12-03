/**
 * High-DPI Canvas Renderer for 《零用钱大作战 · 萌趣重置版》
 * Draws glossy 3D metallic coins, glowing special orbs, chibi avatars,
 * aim guides, combo grace meters, flying VS attack energy arcs, and particles!
 */

window.PMB = window.PMB || {};

PMB.Renderer = class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.dualMode = true;
    // 窄屏焦点模式：在移动设备上仅全宽渲染当前视角棋盘（'p1' 或 'p2'），避免 1v1 双盘并排挤成蚂蚁
    this.compactMode = false;
    this.focusBoard = 'p1';
    this.showAimGuide = true;
    this.enableShake = true;
    this.time = 0;

    // Layout metrics (logical px)
    this.cellSize = 44;
    this.boardW = PMB.GRID_COLS * this.cellSize; // 308
    this.boardH = PMB.GRID_ROWS * this.cellSize; // 528
    this.topPad = 40;
    this.bottomPad = 76; // space for chibi character & held coins
    this.sidePad = 18;
    this.centerGap = 62; // VS divider gap

    // Flying attack orbs arcing between P1 and P2 boards
    this.attackArcs = [];

    this._resizeCanvas();
  }

  setMode(dualMode) {
    this.dualMode = !!dualMode;
    this._resizeCanvas();
  }

  setCompactView(isCompact, focusBoard = 'p1') {
    const nextCompact = !!isCompact;
    const nextFocus = focusBoard === 'p2' ? 'p2' : 'p1';
    if (this.compactMode !== nextCompact || this.focusBoard !== nextFocus) {
      this.compactMode = nextCompact;
      this.focusBoard = nextFocus;
      this._resizeCanvas();
    }
  }

  isSideBySide() {
    return this.dualMode && !this.compactMode;
  }

  _resizeCanvas() {
    const sideBySide = this.isSideBySide();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.logicalW = sideBySide
      ? this.sidePad * 2 + this.boardW * 2 + this.centerGap
      : this.sidePad * 2 + this.boardW;
    this.logicalH = this.topPad + this.boardH + this.bottomPad;

    this.canvas.width = Math.round(this.logicalW * dpr);
    this.canvas.height = Math.round(this.logicalH * dpr);
    // 不硬写像素 style.width/height 锁死尺寸，配合 CSS aspect-ratio 实现多端自适应满屏缩放
    this.canvas.style.aspectRatio = `${this.logicalW} / ${this.logicalH}`;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  getBoardOrigin(index) {
    if (!this.isSideBySide()) {
      return { x: this.sidePad, y: this.topPad };
    }
    const x = index === 0
      ? this.sidePad
      : this.sidePad + this.boardW + this.centerGap;
    return { x, y: this.topPad };
  }

  /**
   * 仅按水平坐标 clientX 映射到 P1 列索引（0..6），供触屏左右拖动在棋盘下方也能顺滑移位
   */
  clientXToP1Column(clientX) {
    if (this.compactMode && this.focusBoard === 'p2') return -1;
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width) return -1;
    const scaleX = this.logicalW / rect.width;
    const lx = (clientX - rect.left) * scaleX;
    const o = this.getBoardOrigin(0);
    const col = Math.floor((lx - o.x) / this.cellSize);
    return Math.max(0, Math.min(PMB.GRID_COLS - 1, col));
  }

  /**
   * 按外层容器实际可用宽高，等比设置 Canvas 精确展示尺寸，确保触屏一屏内最大化铺满且不溢出产生滚动条
   */
  fitToContainer(maxW, maxH) {
    if (!maxW || !maxH || !this.logicalW || !this.logicalH) return;
    const ratio = this.logicalW / this.logicalH;
    let w = maxW;
    let h = w / ratio;
    if (h > maxH) {
      h = maxH;
      w = h * ratio;
    }
    this.canvas.style.width = `${Math.floor(w)}px`;
    this.canvas.style.height = `${Math.floor(h)}px`;
  }

  clearExplicitFit() {
    this.canvas.style.width = '';
    this.canvas.style.height = '';
  }

  /**
   * Maps a mouse/touch client coordinate to P1 column index (0..6) or -1
   */
  hitTestP1Column(clientX, clientY) {
    // 窄屏查看对手棋盘时不响应 P1 点击操作
    if (this.compactMode && this.focusBoard === 'p2') return -1;
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return -1;
    const scaleX = this.logicalW / rect.width;
    const scaleY = this.logicalH / rect.height;
    const lx = (clientX - rect.left) * scaleX;
    const ly = (clientY - rect.top) * scaleY;
    const o = this.getBoardOrigin(0);
    if (lx >= o.x && lx <= o.x + this.boardW && ly >= o.y && ly <= o.y + this.boardH + this.bottomPad) {
      const col = Math.floor((lx - o.x) / this.cellSize);
      return Math.max(0, Math.min(PMB.GRID_COLS - 1, col));
    }
    return -1;
  }

  spawnAttackArc(fromIndex, toIndex, amount) {
    if (!this.isSideBySide()) return;
    const o1 = this.getBoardOrigin(fromIndex);
    const o2 = this.getBoardOrigin(toIndex);
    const count = Math.min(6, Math.max(1, amount));
    for (let i = 0; i < count; i++) {
      this.attackArcs.push({
        sx: o1.x + this.boardW * 0.5 + (Math.random() - 0.5) * 60,
        sy: o1.y + this.boardH * 0.42 + (Math.random() - 0.5) * 40,
        tx: o2.x + this.boardW * 0.5 + (Math.random() - 0.5) * 50,
        ty: o2.y + 18,
        t: -i * 0.08,
        dur: 0.48,
        color: fromIndex === 0 ? '#ff6b35' : '#a855f7'
      });
    }
  }

  update(dt) {
    this.time += dt;
    for (let i = this.attackArcs.length - 1; i >= 0; i--) {
      this.attackArcs[i].t += dt;
      if (this.attackArcs[i].t >= this.attackArcs[i].dur) {
        this.attackArcs.splice(i, 1);
      }
    }
  }

  render(p1Board, p2Board) {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.logicalW, this.logicalH);

    // Stage background
    const bgGrad = ctx.createLinearGradient(0, 0, 0, this.logicalH);
    bgGrad.addColorStop(0, '#fff7ed');
    bgGrad.addColorStop(1, '#fdf2f8');
    ctx.fillStyle = bgGrad;
    ctx.beginPath();
    ctx.roundRect(0, 0, this.logicalW, this.logicalH, 16);
    ctx.fill();

    if (this.isSideBySide()) {
      if (p1Board) {
        const o1 = this.getBoardOrigin(0);
        this._drawBoard(p1Board, o1.x, o1.y, 'P1');
      }
      if (p2Board) {
        this._drawVSDivider();
        const o2 = this.getBoardOrigin(1);
        this._drawBoard(p2Board, o2.x, o2.y, 'AI');
      }
      this._drawAttackArcs();
    } else if (this.compactMode && this.dualMode && this.focusBoard === 'p2' && p2Board) {
      const o = this.getBoardOrigin(0);
      this._drawBoard(p2Board, o.x, o.y, 'AI');
    } else if (p1Board) {
      const o1 = this.getBoardOrigin(0);
      this._drawBoard(p1Board, o1.x, o1.y, 'P1');
    }
  }

  _drawVSDivider() {
    const ctx = this.ctx;
    const midX = this.logicalW / 2;
    const midY = this.topPad + this.boardH * 0.46;

    // Vertical soft energy line
    ctx.save();
    ctx.strokeStyle = 'rgba(249, 115, 22, 0.28)';
    ctx.lineWidth = 3;
    ctx.setLineDash([7, 7]);
    ctx.beginPath();
    ctx.moveTo(midX, this.topPad + 12);
    ctx.lineTo(midX, this.topPad + this.boardH - 12);
    ctx.stroke();
    ctx.setLineDash([]);

    // VS Emblem
    const pulse = 1 + Math.sin(this.time * 5) * 0.05;
    ctx.translate(midX, midY);
    ctx.scale(pulse, pulse);

    const g = ctx.createRadialGradient(0, -6, 4, 0, 0, 26);
    g.addColorStop(0, '#fef08a');
    g.addColorStop(0.55, '#ff6b35');
    g.addColorStop(1, '#dc2626');
    ctx.fillStyle = g;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = '900 18px "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('VS', 0, 1);
    ctx.restore();
  }

  _drawBoard(board, ox, oy, tag) {
    const ctx = this.ctx;
    const cs = this.cellSize;
    const bw = this.boardW;
    const bh = this.boardH;

    // Optional screen shake on big combos / attacks
    let sx = 0, sy = 0;
    if (this.enableShake && board.boardShake > 0) {
      const mag = board.boardShake * 18;
      sx = (Math.random() - 0.5) * mag;
      sy = (Math.random() - 0.5) * mag;
    }

    ctx.save();
    ctx.translate(ox + sx, oy + sy);

    // 1. Top Drop Progress Bar & Incoming Attack Gauge
    this._drawTopStatusBar(board, bw);

    // 2. Playfield Backboard
    const fieldGrad = ctx.createLinearGradient(0, 0, 0, bh);
    if (board.freezeTimer > 0) {
      fieldGrad.addColorStop(0, '#ecfeff');
      fieldGrad.addColorStop(1, '#cffafe');
    } else if (board.inDanger) {
      fieldGrad.addColorStop(0, '#fff5f5');
      fieldGrad.addColorStop(1, '#ffe4e6');
    } else {
      fieldGrad.addColorStop(0, '#fffdf9');
      fieldGrad.addColorStop(1, '#f7f2ff');
    }

    ctx.fillStyle = fieldGrad;
    ctx.beginPath();
    ctx.roundRect(0, 0, bw, bh, 12);
    ctx.fill();

    // Subtle alternating column stripes
    for (let c = 0; c < PMB.GRID_COLS; c++) {
      if (c % 2 === 1) {
        ctx.fillStyle = 'rgba(139, 92, 246, 0.045)';
        ctx.fillRect(c * cs, 0, cs, bh);
      }
    }

    // Active Column Aim Guide Beam（持币且空间不足时高亮警戒红，提示再点一次确认释放）
    if (this.showAimGuide && !board.isDead) {
      const cx = board.visualCursorX * cs;
      const colHeight = board.cols[board.cursorCol].length;
      const flyingToCol = board.projectiles
        .filter(p => p.col === board.cursorCol)
        .reduce((sum, p) => sum + p.types.length, 0);
      const tightSpace = board.holding.length > 0 && (colHeight + flyingToCol + board.holding.length > PMB.GRID_ROWS);

      const beamGrad = ctx.createLinearGradient(0, 0, 0, bh);
      beamGrad.addColorStop(0, tightSpace ? 'rgba(239, 68, 68, 0.08)' : 'rgba(255, 107, 53, 0.05)');
      beamGrad.addColorStop(1, tightSpace ? 'rgba(239, 68, 68, 0.24)' : 'rgba(255, 107, 53, 0.17)');
      ctx.fillStyle = beamGrad;
      ctx.fillRect(cx + 2, 0, cs - 4, bh);

      // Subtle dashed aim line from held coin to landing spot
      const landY = Math.min(bh - 6, colHeight * cs + cs * 0.5);
      ctx.strokeStyle = tightSpace ? 'rgba(220, 38, 38, 0.68)' : 'rgba(255, 107, 53, 0.42)';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(cx + cs * 0.5, bh + 4);
      ctx.lineTo(cx + cs * 0.5, landY);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Danger Zone / Bottom Death Line (Row 11 / 12 boundary)
    const dangerY = (PMB.GRID_ROWS - 1) * cs;
    ctx.strokeStyle = board.inDanger
      ? `rgba(239, 68, 68, ${0.55 + Math.sin(this.time * 12) * 0.35})`
      : 'rgba(239, 68, 68, 0.28)';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    ctx.moveTo(4, dangerY);
    ctx.lineTo(bw - 4, dangerY);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = 'rgba(220, 38, 38, 0.45)';
    ctx.font = '800 10px "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('警戒线', bw - 6, dangerY - 4);

    // Clip inside playfield for coins
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(0, 0, bw, bh + 18, 12);
    ctx.clip();

    // 3. Draw Grid Coins
    for (let c = 0; c < PMB.GRID_COLS; c++) {
      const col = board.cols[c];
      for (let r = 0; r < col.length; r++) {
        const cell = col[r];
        const x = c * cs + cs * 0.5;
        const y = cell.visualRow * cs + cs * 0.5;
        let sc = cell.scale;
        let mergingPulse = 0;

        if (cell.state === 'merging') {
          mergingPulse = 0.5 + 0.5 * Math.sin(this.time * 42);
          sc = 1 + mergingPulse * 0.14;
        }

        this._drawCoin(ctx, cell.type, x, y, cs * 0.44 * sc, mergingPulse, cell.flash);
      }
    }

    // 4. Draw Flying Thrown Projectiles
    for (const proj of board.projectiles) {
      const x = proj.col * cs + cs * 0.5;
      for (let k = 0; k < Math.min(proj.types.length, 4); k++) {
        const py = (proj.y + k * 0.45) * cs + cs * 0.5;
        this._drawCoin(ctx, proj.types[k], x, py, cs * 0.43, 0.2, 0.3);
      }
    }

    // 5. Particles
    for (const pt of board.particles) {
      const alpha = Math.max(0, pt.life / pt.maxLife);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x * cs, pt.y * cs, pt.size * alpha, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    ctx.restore(); // end clip

    // 6. Board Frame Border (pulses red in danger, cyan when frozen)
    ctx.lineWidth = 3.5;
    if (board.freezeTimer > 0) {
      ctx.strokeStyle = '#06b6d4';
    } else if (board.inDanger) {
      const a = 0.55 + 0.45 * Math.sin(this.time * 12);
      ctx.strokeStyle = `rgba(239, 68, 68, ${a})`;
    } else {
      ctx.strokeStyle = tag === 'P1' ? '#fb923c' : '#a78bfa';
    }
    ctx.beginPath();
    ctx.roundRect(0, 0, bw, bh, 12);
    ctx.stroke();

    // 7. Combo Grace Bar (Floating at bottom-right of playfield when combo > 0)
    if (board.combo > 0) {
      const ratio = Math.max(0, Math.min(1, board.comboWindow / 2.35));
      const boxW = 104, boxH = 28;
      const bx = bw - boxW - 8, by = 8;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
      ctx.strokeStyle = '#f97316';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(bx, by, boxW, boxH, 9);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#ea580c';
      ctx.font = '900 13px "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`🔥 ${board.combo} COMBO`, bx + boxW / 2, by + 13);

      // Remaining combo window bar
      ctx.fillStyle = '#fed7aa';
      ctx.fillRect(bx + 8, by + 20, boxW - 16, 4);
      ctx.fillStyle = '#f97316';
      ctx.fillRect(bx + 8, by + 20, (boxW - 16) * ratio, 4);
    }

    // 8. Overflow Last-Chance Grace Countdown Ring
    if (board.overflowTimer > 0 && !board.isDead) {
      const leftSec = Math.max(0, board.overflowLimit - board.overflowTimer);
      ctx.save();
      ctx.fillStyle = 'rgba(220, 38, 38, 0.88)';
      ctx.beginPath();
      ctx.roundRect(bw / 2 - 64, bh / 2 - 24, 128, 48, 14);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 15px "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`⚠️ 濒危 ${leftSec.toFixed(1)}s`, bw / 2, bh / 2);
      ctx.restore();
    }

    // 9. Floating Score & Combo Popups
    for (const pp of board.popups) {
      const alpha = Math.min(1, pp.life / (pp.maxLife * 0.45));
      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.font = `900 ${pp.size}px "Microsoft YaHei", sans-serif`;
      ctx.textAlign = 'center';
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#ffffff';
      ctx.strokeText(pp.text, pp.x * cs, pp.y * cs);
      ctx.fillStyle = pp.color;
      ctx.fillText(pp.text, pp.x * cs, pp.y * cs);
      ctx.restore();
    }

    // 10. Big Combo / Orb Cut-in Banner
    if (board.cutin) {
      const c = board.cutin;
      const t = 1 - c.timer / c.maxTimer;
      const alpha = t < 0.15 ? t / 0.15 : (t > 0.78 ? (1 - t) / 0.22 : 1);
      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.fillStyle = c.color;
      ctx.beginPath();
      ctx.roundRect(10, bh * 0.38, bw - 20, 52, 14);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.5;
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.font = '900 18px "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(c.text, bw / 2, bh * 0.38 + 22);
      ctx.font = '700 11.5px "Microsoft YaHei", sans-serif';
      ctx.fillStyle = '#fef3c7';
      ctx.fillText(c.sub, bw / 2, bh * 0.38 + 41);
      ctx.restore();
    }

    // 11. Chibi Character Rail + Held Coins below the Playfield
    const nopeOffset = board.nopeShake > 0 ? Math.sin(this.time * 65) * 5 : 0;
    const charX = board.visualCursorX * cs + cs * 0.5 + nopeOffset;
    const charY = bh + 44;

    // Rail track bar
    ctx.fillStyle = 'rgba(203, 182, 224, 0.32)';
    ctx.beginPath();
    ctx.roundRect(6, bh + 58, bw - 12, 8, 4);
    ctx.fill();

    // Draw Animated Chibi Sprite
    PMB.Characters.drawCanvasChibi(ctx, board.character, charX, charY, 0.96, {
      time: this.time,
      holdingCount: board.holding.length,
      actionBounce: board.actionBounce,
      danger: board.inDanger,
      celebrating: board.celebrateTimer > 0,
      frozen: board.freezeTimer > 0
    });

    // Draw Held Coin Stack right above the character's hands!
    if (board.holding.length > 0) {
      const heldType = board.holding[0];
      const showN = Math.min(board.holding.length, 3);
      for (let k = 0; k < showN; k++) {
        this._drawCoin(ctx, heldType, charX, bh + 16 - k * 6, 15.5, 0.15, 0.2);
      }
      // Crisp Count Badge (e.g., "×4")
      ctx.fillStyle = '#ff5722';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(charX + 11, bh + 1, 28, 18, 9);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 11px "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`×${board.holding.length}`, charX + 25, bh + 10.5);
    }

    // KO Overlay if dead
    if (board.isDead) {
      ctx.fillStyle = 'rgba(30, 15, 45, 0.58)';
      ctx.beginPath();
      ctx.roundRect(0, 0, bw, bh, 12);
      ctx.fill();
      ctx.fillStyle = '#fecaca';
      ctx.font = '900 36px "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('K.O.!', bw / 2, bh / 2);
    }

    ctx.restore();
  }

  _drawTopStatusBar(board, bw) {
    const ctx = this.ctx;
    const y = -28;

    // Auto-drop countdown progress bar
    const progress = Math.max(0, Math.min(1, board.dropTimer / board.dropInterval));
    ctx.fillStyle = '#efe5f8';
    ctx.beginPath();
    ctx.roundRect(0, y + 12, bw, 10, 5);
    ctx.fill();

    const barGrad = ctx.createLinearGradient(0, 0, bw, 0);
    if (board.freezeTimer > 0) {
      barGrad.addColorStop(0, '#38bdf8');
      barGrad.addColorStop(1, '#06b6d4');
    } else {
      barGrad.addColorStop(0, '#fbbf24');
      barGrad.addColorStop(1, '#f97316');
    }
    ctx.fillStyle = barGrad;
    ctx.beginPath();
    ctx.roundRect(0, y + 12, Math.max(8, bw * progress), 10, 5);
    ctx.fill();

    // Label left
    ctx.fillStyle = '#5b337a';
    ctx.font = '800 11px "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(
      board.freezeTimer > 0
        ? `❄️ 冰冻 ${board.freezeTimer.toFixed(1)}s`
        : `下一行下落 (LV.${board.level})`,
      2,
      y + 7
    );

    // Incoming Attack Alert right
    if (board.pendingAttack > 0) {
      ctx.fillStyle = '#e11d48';
      ctx.font = '900 12px "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(`⚠️ 攻击行 +${board.pendingAttack}`, bw - 2, y + 7);
    }
  }

  /**
   * Draws a single glossy 3D metallic coin OR glowing magic item orb
   */
  _drawCoin(ctx, type, x, y, r, pulse = 0, flash = 0) {
    const def = PMB.COINS[type];
    if (!def) return;

    ctx.save();
    ctx.translate(x, y);

    // Drop shadow
    ctx.fillStyle = 'rgba(40, 20, 60, 0.2)';
    ctx.beginPath();
    ctx.arc(0, 2.5, r, 0, Math.PI * 2);
    ctx.fill();

    // Metallic / Crystal Radial Gradient
    const grad = ctx.createRadialGradient(-r * 0.32, -r * 0.35, r * 0.1, 0, 0, r);
    grad.addColorStop(0, def.fillTop);
    grad.addColorStop(0.55, def.fillMid);
    grad.addColorStop(1, def.fillBot);

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();

    // Outer Coin Rim
    ctx.lineWidth = type === 500 ? 3 : 2.2;
    ctx.strokeStyle = def.rim;
    ctx.stroke();

    if (def.isOrb) {
      // Glowing Magic Orb Ring & Sparkle
      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.72, 0, Math.PI * 2);
      ctx.stroke();

      // Glossy reflection highlight
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.beginPath();
      ctx.ellipse(-r * 0.28, -r * 0.35, r * 0.34, r * 0.18, -0.5, 0, Math.PI * 2);
      ctx.fill();

      // Orb Symbol
      ctx.fillStyle = '#ffffff';
      ctx.font = `900 ${Math.round(r * 0.85)}px "Microsoft YaHei", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(def.label, 0, 1);
    } else {
      // Inner Engraved Dashed Coin Ring
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.58)';
      ctx.lineWidth = 1.4;
      ctx.setLineDash([3, 2.5]);
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.76, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Top Specular Highlight
      ctx.fillStyle = 'rgba(255, 255, 255, 0.42)';
      ctx.beginPath();
      ctx.ellipse(-r * 0.22, -r * 0.36, r * 0.38, r * 0.16, -0.35, 0, Math.PI * 2);
      ctx.fill();

      // Engraved Denomination Number
      const fontSize = def.label.length >= 3
        ? Math.round(r * 0.74)
        : (def.label.length === 2 ? Math.round(r * 0.92) : Math.round(r * 1.1));
      ctx.font = `900 ${fontSize}px "Arial Black", "Microsoft YaHei", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      // Embossed shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
      ctx.fillText(def.label, 0.8, 1.8);

      ctx.fillStyle = def.text;
      ctx.fillText(def.label, 0, 0.8);

      // Tiny golden crown shimmer on 500 coin!
      if (type === 500) {
        ctx.fillStyle = '#fef08a';
        ctx.font = 'bold 9px sans-serif';
        ctx.fillText('★', 0, -r * 0.56);
      }
    }

    // Merging shimmer / upgrade white flash
    const glowAmt = Math.max(pulse * 0.55, flash * 0.75);
    if (glowAmt > 0.02) {
      ctx.fillStyle = `rgba(255, 255, 255, ${glowAmt})`;
      ctx.beginPath();
      ctx.arc(0, 0, r + 1, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  _drawAttackArcs() {
    const ctx = this.ctx;
    for (const arc of this.attackArcs) {
      if (arc.t < 0) continue;
      const p = Math.min(1, arc.t / arc.dur);
      const x = arc.sx + (arc.tx - arc.sx) * p;
      const linearY = arc.sy + (arc.ty - arc.sy) * p;
      const y = linearY - Math.sin(p * Math.PI) * 95;

      ctx.save();
      ctx.fillStyle = arc.color;
      ctx.shadowColor = arc.color;
      ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.arc(x, y, 8.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(x - 2, y - 2, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
};
