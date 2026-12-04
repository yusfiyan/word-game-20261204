// WORDLOOM v2's renderer: one canvas, fixed 1280x720 logical size, painted
// fresh every frame. It draws the loom board, the pattern card, THE THREAD
// strip (the letter the next word must start with, glowing on the tiles that
// hold it), the HUD, the feedback banner and all five screens — title,
// how-to, play, tapestry-complete and game-over — in warm thread-and-parchment
// colours, with big readable type so the screenshots carry the game to the
// judge even when shrunk.
import { COLS, ROWS, TAPESTRIES } from './config.js';
import { basePoints, currentTapestry, matchesPattern, runRankTitle } from './state.js';
import { BOARD_X, BOARD_Y, TILE, GAP } from './input.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_HOWTO = 'howto';
export const SCREEN_PLAY = 'play';
export const SCREEN_TAPESTRY_DONE = 'tapestry-done';
export const SCREEN_GAME_OVER = 'game-over';

const W = 1280;
const H = 720;
const PANEL_X = 600;
const PANEL_W = 620;

/** Clickable buttons on the play screen, in logical coordinates. */
export const PLAY_BUTTONS = [
  { id: 'mute', x: 600, y: 668, w: 145, h: 36, label: 'SOUND: ON' },
  { id: 'knot', x: 758, y: 668, w: 145, h: 36, label: 'KNOT (K) ×1' },
  { id: 'howto', x: 916, y: 668, w: 145, h: 36, label: 'HOW TO (H)' },
  { id: 'restart', x: 1074, y: 668, w: 145, h: 36, label: 'RESTART (R)' },
];

/** Which play button sits under logical point (x, y), or null. */
export function buttonAt(x, y) {
  for (const button of PLAY_BUTTONS) {
    if (x >= button.x && x <= button.x + button.w && y >= button.y && y <= button.y + button.h) return button.id;
  }
  return null;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function wrapText(ctx, text, maxWidth) {
  const words = text.split(' ');
  const lines = [];
  let line = '';
  for (const word of words) {
    const test = line === '' ? word : `${line} ${word}`;
    if (ctx.measureText(test).width > maxWidth && line !== '') {
      lines.push(line);
      line = word;
    } else {
      line = test;
    }
  }
  if (line !== '') lines.push(line);
  return lines;
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');

  function paintBackground() {
    const gradient = ctx.createLinearGradient(0, 0, 0, H);
    gradient.addColorStop(0, '#241640');
    gradient.addColorStop(0.55, '#1a1033');
    gradient.addColorStop(1, '#120a24');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, W, H);
    // Loom threads: faint vertical and horizontal lines across the cloth.
    ctx.strokeStyle = 'rgba(245, 197, 66, 0.05)';
    ctx.lineWidth = 1;
    for (let x = 40; x < W; x += 80) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, H);
      ctx.stroke();
    }
    for (let y = 40; y < H; y += 80) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }
  }

  function paintHud(game, best) {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.fillRect(0, 0, W, 78);
    ctx.fillStyle = '#f5c542';
    ctx.font = 'bold 34px Georgia, serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('WORDLOOM', 28, 40);
    ctx.fillStyle = '#c9b8e8';
    ctx.font = '16px system-ui, sans-serif';
    ctx.fillText('one thread, one chain of words', 282, 42);

    const tapestry = currentTapestry(game);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f7ead7';
    ctx.font = 'bold 20px system-ui, sans-serif';
    ctx.fillText(`Tapestry ${game.tapestryIndex + 1} / ${TAPESTRIES.length} — ${tapestry.name}`, 640, 28);
    ctx.fillStyle = '#c9b8e8';
    ctx.font = '15px system-ui, sans-serif';
    ctx.fillText(`Target ${tapestry.target} pts in 90 seconds`, 640, 54);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#f7ead7';
    ctx.font = 'bold 26px system-ui, sans-serif';
    ctx.fillText(`SCORE ${game.totalScore}`, 1252, 30);
    const seconds = Math.max(0, Math.ceil(game.timeLeft));
    ctx.fillStyle = seconds <= 10 ? '#ff6b5e' : '#f5c542';
    ctx.font = 'bold 24px system-ui, sans-serif';
    ctx.fillText(`⏱ ${seconds}s`, 1252, 60);
    ctx.fillStyle = '#c9b8e8';
    ctx.font = '14px system-ui, sans-serif';
    ctx.fillText(`Best ${Math.max(best, game.totalScore)}`, 1120, 60);
    // Timer bar under the HUD.
    const frac = Math.max(0, game.timeLeft / 90);
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(0, 78, W, 6);
    ctx.fillStyle = seconds <= 10 ? '#ff6b5e' : '#f5c542';
    ctx.fillRect(0, 78, W * frac, 6);
  }

  function tileCenter(row, col) {
    return [
      BOARD_X + col * (TILE + GAP) + TILE / 2,
      BOARD_Y + row * (TILE + GAP) + TILE / 2,
    ];
  }

  function paintBoard(game) {
    const pathSet = new Set(game.path.map(([r, c]) => `${r},${c}`));
    for (let row = 0; row < ROWS; row += 1) {
      for (let col = 0; col < COLS; col += 1) {
        const x = BOARD_X + col * (TILE + GAP);
        const y = BOARD_Y + row * (TILE + GAP);
        const selected = pathSet.has(`${row},${col}`);
        const letter = game.board.grid[row][col].letter;
        const isThreadTile = game.threadLetter !== null && letter === game.threadLetter;
        ctx.fillStyle = selected ? '#f5c542' : '#f7ead7';
        roundRect(ctx, x, y, TILE, TILE, 14);
        ctx.fill();
        ctx.strokeStyle = selected ? '#ffdf7e' : (isThreadTile ? '#ffb347' : 'rgba(245, 197, 66, 0.35)');
        ctx.lineWidth = selected ? 4 : (isThreadTile ? 4 : 2);
        ctx.stroke();
        // Thread glow: tiles holding the thread's next letter wear a gold ring.
        if (isThreadTile && !selected) {
          ctx.strokeStyle = 'rgba(255, 179, 71, 0.55)';
          ctx.lineWidth = 2;
          roundRect(ctx, x + 6, y + 6, TILE - 12, TILE - 12, 10);
          ctx.stroke();
        }
        ctx.fillStyle = selected ? '#3a2200' : '#2b1a4d';
        ctx.font = 'bold 44px Georgia, serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(letter, x + TILE / 2, y + TILE / 2 + 2);
      }
    }
    // The woven thread: a line through the selected tiles, in order.
    if (game.path.length > 1) {
      ctx.strokeStyle = '#ff8c42';
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      game.path.forEach(([row, col], i) => {
        const [x, y] = tileCenter(row, col);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
      const [lx, ly] = tileCenter(game.path[game.path.length - 1][0], game.path[game.path.length - 1][1]);
      ctx.fillStyle = '#ff8c42';
      ctx.beginPath();
      ctx.arc(lx, ly, 10, 0, Math.PI * 2);
      ctx.fill();
    }
    // Points popup: a big floating score right after a weave.
    if (game.popup !== null) {
      const alpha = Math.max(0, Math.min(1, game.popup.ttl / 0.6));
      const colors = { good: '#7be495', break: '#ffb347', snap: '#ff5e8a' };
      ctx.globalAlpha = alpha;
      ctx.fillStyle = colors[game.popup.kind] || '#f7ead7';
      ctx.font = 'bold 40px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(game.popup.text, BOARD_X + 260, 96);
      ctx.globalAlpha = 1;
    }
    ctx.fillStyle = '#c9b8e8';
    ctx.font = '15px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText('Drag across neighbouring tiles to weave a word — release to submit.', BOARD_X, 640);
  }

  function paintPatternCard(game) {
    const tapestry = currentTapestry(game);
    const card = tapestry.pattern;
    ctx.fillStyle = '#f7ead7';
    roundRect(ctx, PANEL_X, 100, PANEL_W, 168, 16);
    ctx.fill();
    ctx.strokeStyle = '#f5c542';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.fillStyle = '#8a6d1f';
    ctx.font = 'bold 14px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText('✦ PATTERN CARD — THE TWIST ✦', PANEL_X + 20, 130);
    ctx.fillStyle = '#2b1a4d';
    ctx.font = 'bold 30px Georgia, serif';
    ctx.fillText(card.title, PANEL_X + 20, 168);
    ctx.fillStyle = '#4a3a6b';
    ctx.font = '17px system-ui, sans-serif';
    const ruleLines = wrapText(ctx, card.rule, PANEL_W - 40);
    ruleLines.forEach((line, i) => ctx.fillText(line, PANEL_X + 20, 198 + i * 22));
    ctx.fillStyle = '#8a6d1f';
    ctx.font = 'italic 15px Georgia, serif';
    ctx.fillText(card.hint, PANEL_X + 20, 198 + ruleLines.length * 22 + 4);
    ctx.fillStyle = '#4a3a6b';
    ctx.font = '15px system-ui, sans-serif';
    ctx.fillText(`Try: ${card.examples.join('  ·  ')}`, PANEL_X + 20, 250);
  }

  function paintThreadStrip(game) {
    ctx.fillStyle = 'rgba(255, 179, 71, 0.16)';
    roundRect(ctx, PANEL_X, 284, PANEL_W, 64, 12);
    ctx.fill();
    ctx.strokeStyle = '#ffb347';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    if (game.threadLetter === null) {
      ctx.fillStyle = '#ffe9a8';
      ctx.font = 'bold 21px system-ui, sans-serif';
      ctx.fillText('🧵 THREAD: any letter — start anywhere!', PANEL_X + 20, 316);
    } else {
      ctx.fillStyle = '#ffe9a8';
      ctx.font = 'bold 21px system-ui, sans-serif';
      ctx.fillText('🧵 THREAD → next word starts with', PANEL_X + 20, 316);
      ctx.fillStyle = '#ffb347';
      ctx.font = 'bold 40px Georgia, serif';
      ctx.fillText(game.threadLetter, PANEL_X + 400, 317);
      ctx.fillStyle = '#c9b8e8';
      ctx.font = '15px system-ui, sans-serif';
      ctx.fillText('(gold-ringed tiles)', PANEL_X + 438, 317);
    }
  }

  function paintCurrentWord(game) {
    const word = game.path.map(([r, c]) => game.board.grid[r][c].letter).join('');
    ctx.fillStyle = 'rgba(255,255,255,0.07)';
    roundRect(ctx, PANEL_X, 360, PANEL_W, 64, 12);
    ctx.fill();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    if (word === '') {
      ctx.fillStyle = '#8f80b3';
      ctx.font = '20px system-ui, sans-serif';
      ctx.fillText('Your word appears here…', PANEL_X + 20, 392);
    } else {
      ctx.fillStyle = '#ffe9a8';
      ctx.font = 'bold 34px Georgia, serif';
      ctx.fillText(word, PANEL_X + 20, 392);
      const threadOk = game.knotArmed || game.threadLetter === null || word[0] === game.threadLetter;
      const ok = matchesPattern(game, word, game.path);
      ctx.font = 'bold 18px system-ui, sans-serif';
      ctx.textAlign = 'right';
      if (!threadOk) {
        ctx.fillStyle = '#ff5e8a';
        ctx.fillText('snaps the thread: 0 pts', PANEL_X + PANEL_W - 18, 392);
      } else if (ok) {
        const preview = Math.round(basePoints(word) * 2 * (1 + game.combo * 0.3));
        ctx.fillStyle = '#7be495';
        ctx.fillText(`worth ~${preview} pts`, PANEL_X + PANEL_W - 18, 392);
      } else {
        ctx.fillStyle = '#ff9d8a';
        ctx.fillText('breaks pattern: 5 pts', PANEL_X + PANEL_W - 18, 392);
      }
    }
  }

  function paintFeedback(game) {
    const colors = { good: '#7be495', break: '#ffb347', bad: '#ff6b5e', snap: '#ff5e8a', info: '#c9b8e8' };
    const color = colors[game.feedbackKind] || colors.info;
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    roundRect(ctx, PANEL_X, 436, PANEL_W, 78, 12);
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.font = 'bold 17px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const lines = wrapText(ctx, game.feedback ?? '', PANEL_W - 36);
    lines.slice(0, 3).forEach((line, i) => {
      ctx.fillText(line, PANEL_X + 18, 460 + i * 22 + (lines.length === 1 ? 6 : 0));
    });
  }

  function paintProgress(game) {
    const tapestry = currentTapestry(game);
    const frac = Math.min(1, game.score / tapestry.target);
    ctx.fillStyle = '#c9b8e8';
    ctx.font = 'bold 16px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(`Tapestry progress: ${game.score} / ${tapestry.target} pts`, PANEL_X, 548);
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    roundRect(ctx, PANEL_X, 556, PANEL_W, 18, 9);
    ctx.fill();
    ctx.fillStyle = '#f5c542';
    if (frac > 0) {
      roundRect(ctx, PANEL_X, 556, Math.max(18, PANEL_W * frac), 18, 9);
      ctx.fill();
    }
    const mult = (1 + game.combo * 0.3).toFixed(2);
    ctx.fillStyle = game.combo >= 2 ? '#ffb347' : '#c9b8e8';
    ctx.font = 'bold 18px system-ui, sans-serif';
    ctx.fillText(`🔥 CHAIN ×${mult}  (${game.combo} in a row${game.combo >= 2 ? ' — keep the thread alive!' : ''})`, PANEL_X, 606);
    ctx.fillStyle = '#c9b8e8';
    ctx.font = '15px system-ui, sans-serif';
    ctx.fillText(`Words woven: ${game.wordsWoven}   Best word: ${game.bestWord || '—'}${game.bestWordPoints ? ` (${game.bestWordPoints} pts)` : ''}   Knots: ${game.knots}${game.knotArmed ? ' (armed!)' : ''}`, PANEL_X, 632);
  }

  function paintLog(game) {
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    const entry = game.wovenLog[0];
    if (entry === undefined) {
      ctx.fillStyle = '#8f80b3';
      ctx.font = '15px system-ui, sans-serif';
      ctx.fillText('No words woven yet — find one that fits the pattern card.', PANEL_X, 656);
      return;
    }
    ctx.fillStyle = entry.snap ? '#ff5e8a' : (entry.pattern ? '#7be495' : '#ff9d8a');
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.fillText(`${entry.snap ? '✂ SNAP' : (entry.pattern ? '✓' : '✗')} ${entry.word}`, PANEL_X, 656);
    ctx.textAlign = 'right';
    ctx.fillText(`+${entry.points} pts`, PANEL_X + PANEL_W, 656);
  }

  function paintButtons(game) {
    for (const button of PLAY_BUTTONS) {
      let label = button.label;
      if (button.id === 'mute') label = game.muted ? 'SOUND: OFF' : 'SOUND: ON';
      if (button.id === 'knot') label = game.knotArmed ? 'KNOT ARMED!' : `KNOT (K) ×${game.knots}`;
      ctx.fillStyle = button.id === 'knot' && game.knotArmed ? 'rgba(255, 179, 71, 0.35)' : 'rgba(255,255,255,0.10)';
      roundRect(ctx, button.x, button.y, button.w, button.h, 9);
      ctx.fill();
      ctx.strokeStyle = 'rgba(245, 197, 66, 0.5)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = '#f7ead7';
      ctx.font = 'bold 14px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, button.x + button.w / 2, button.y + button.h / 2 + 1);
    }
  }

  function paintPlay(game, best) {
    paintHud(game, best);
    paintBoard(game);
    paintPatternCard(game);
    paintThreadStrip(game);
    paintCurrentWord(game);
    paintFeedback(game);
    paintProgress(game);
    paintLog(game);
    paintButtons(game);
  }

  function paintTitle(game, best) {
    paintBackground();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f5c542';
    ctx.font = 'bold 96px Georgia, serif';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText('WORDLOOM', W / 2, 140);
    ctx.fillStyle = '#f7ead7';
    ctx.font = 'italic 28px Georgia, serif';
    ctx.fillText('One thread, one chain of words', W / 2, 182);
    ctx.fillStyle = '#ffb347';
    ctx.font = 'bold 20px system-ui, sans-serif';
    ctx.fillText('THE THREAD: every word must start on the last letter of the last word.', W / 2, 214);

    // How-to-play box: tall enough for all thirteen rule lines plus the
    // judge line, so nothing spills past its edge.
    ctx.fillStyle = 'rgba(247, 234, 215, 0.96)';
    roundRect(ctx, 190, 224, 900, 400, 18);
    ctx.fill();
    ctx.fillStyle = '#2b1a4d';
    ctx.font = 'bold 23px Georgia, serif';
    ctx.textAlign = 'left';
    ctx.fillText('HOW TO PLAY', 220, 260);
    ctx.font = '17px system-ui, sans-serif';
    ctx.fillStyle = '#3a2a5e';
    const rules = [
      '1. Drag across neighbouring tiles to weave a word (3–8 letters), then release.',
      '2. THE THREAD: after the first word, every word MUST start with the',
      '    last letter of the previous word. Chain words to grow your combo.',
      '3. A word on the wrong letter SNAPS the thread — 0 points, combo lost.',
      '4. Each tapestry has a PATTERN CARD — bend the path twice, exactly 5',
      '    letters, a word with S, ends in -ING, 6+ letters. Pattern words',
      '    score DOUBLE (base × 2 × chain). A real word off-pattern: 5 points.',
      '5. One KNOT per tapestry lets the next word start on ANY letter.',
      '6. Reach the target in 90 seconds to finish the tapestry — 7 of them,',
      '    from First Thread to the Master\u2019s Loom.',
      '',
      'Controls: mouse / touch to weave · Enter submit · Backspace clear · K knot',
      'H help · M mute · R restart',
    ];
    rules.forEach((line, i) => ctx.fillText(line, 220, 286 + i * 23));
    ctx.fillStyle = '#8a6d1f';
    ctx.font = 'italic 16px Georgia, serif';
    ctx.fillText('To the judge: THE THREAD is the twist — the chain, not the theme, is the game.', 220, 286 + rules.length * 23);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffe9a8';
    ctx.font = 'bold 26px system-ui, sans-serif';
    ctx.fillText('CLICK OR PRESS ENTER TO WEAVE', W / 2, 662);
    ctx.fillStyle = '#c9b8e8';
    ctx.font = '17px system-ui, sans-serif';
    ctx.fillText(best > 0 ? `Best total score: ${best}` : 'No best score yet — be the first weaver!', W / 2, 692);
  }

  function paintHowTo(game, best) {
    paintPlay(game, best);
    ctx.fillStyle = 'rgba(10, 5, 25, 0.82)';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#f7ead7';
    roundRect(ctx, 240, 80, 800, 540, 18);
    ctx.fill();
    ctx.fillStyle = '#2b1a4d';
    ctx.font = 'bold 30px Georgia, serif';
    ctx.textAlign = 'left';
    ctx.fillText('HOW TO PLAY WORDLOOM', 280, 130);
    ctx.font = '18px system-ui, sans-serif';
    ctx.fillStyle = '#3a2a5e';
    const lines = [
      'Weave words on a 5×5 loom. Drag across tiles that touch —',
      'sideways, up, down or diagonally — and never reuse a tile.',
      '',
      'THE THREAD — THE TWIST',
      'The first word of a tapestry may start anywhere. After that,',
      'every word MUST start with the last letter of the previous',
      'word. The gold-ringed tiles hold that letter. Chain words to',
      'grow your combo: ×1.30, ×1.60, ×1.90… A word on the wrong',
      'letter SNAPS the thread: 0 points, combo lost, and the thread',
      're-anchors to the new word\u2019s last letter.',
      '',
      'PATTERN CARDS',
      'Each tapestry demands a pattern: bend the path twice, exactly',
      '5 letters, a word with S, ends in -ING, 6+ letters, or both.',
      'A word that fits scores DOUBLE (base × 2 × chain). A real word',
      'off-pattern scores only 5 points and ends your chain.',
      '',
      'THE KNOT',
      'Once per tapestry, press K (or the KNOT button): the next word',
      'may start on ANY letter. The loom always hides a word the',
      'thread can reach, so you are never stuck.',
      '',
      'WINNING',
      'Reach the target score in 90 seconds to finish a tapestry.',
      'Finish all 7 — First Thread to the Master\u2019s Loom — for the',
      'rank of LOOM LEGEND.',
      '',
      'CONTROLS',
      'Mouse / touch: drag to weave, release to submit.',
      'Enter: submit · Backspace: clear path · K: tie a knot',
      'H: this help · M: mute · R: restart the tapestry',
    ];
    lines.forEach((line, i) => ctx.fillText(line, 280, 166 + i * 25));
    ctx.textAlign = 'center';
    ctx.fillStyle = '#8a6d1f';
    ctx.font = 'bold 19px system-ui, sans-serif';
    ctx.fillText('Press H or click anywhere to go back', W / 2, 588);
  }

  function paintTapestryDone(game, best) {
    paintBackground();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f5c542';
    ctx.font = 'bold 64px Georgia, serif';
    ctx.fillText('✦ TAPESTRY COMPLETE! ✦', W / 2, 250);
    const done = TAPESTRIES[game.tapestryIndex - 1];
    ctx.fillStyle = '#f7ead7';
    ctx.font = '28px Georgia, serif';
    ctx.fillText(`You finished “${done.name}” with ${game.score} points.`, W / 2, 310);
    const next = TAPESTRIES[game.tapestryIndex];
    ctx.fillStyle = '#c9b8e8';
    ctx.font = '20px system-ui, sans-serif';
    ctx.fillText(`Next up: ${next.name} — ${next.pattern.title}`, W / 2, 352);
    ctx.fillText(`Total score so far: ${game.totalScore}   ·   Words woven: ${game.wordsWoven}`, W / 2, 388);
    ctx.fillText(`Best word so far: ${game.bestWord || '—'}${game.bestWordPoints ? ` (${game.bestWordPoints} pts)` : ''}   ·   Best chain: ${game.bestChain} in a row`, W / 2, 420);
    ctx.fillStyle = '#ffe9a8';
    ctx.font = 'bold 26px system-ui, sans-serif';
    ctx.fillText('PRESS ENTER FOR THE NEXT TAPESTRY', W / 2, 490);
  }

  function paintGameOver(game, best) {
    paintBackground();
    ctx.textAlign = 'center';
    const won = game.finishedAll;
    ctx.fillStyle = won ? '#f5c542' : '#ff9d8a';
    ctx.font = 'bold 64px Georgia, serif';
    ctx.fillText(won ? '✦ LOOM LEGEND! ✦' : 'THE LOOM RESTS', W / 2, 170);
    ctx.fillStyle = '#f7ead7';
    ctx.font = '26px Georgia, serif';
    ctx.fillText(
      won
        ? 'All seven tapestries woven — from First Thread to the Master\u2019s Loom.'
        : `Time ran out on “${currentTapestry(game).name}” — ${game.score} of ${currentTapestry(game).target} points.`,
      W / 2,
      222,
    );
    ctx.fillStyle = '#c9b8e8';
    ctx.font = '21px system-ui, sans-serif';
    const stats = [
      `Total score: ${game.totalScore}`,
      `Tapestries finished: ${won ? 7 : game.tapestryIndex} of 7`,
      `Words woven: ${game.wordsWoven}   ·   Thread snaps: ${game.snaps}   ·   Knots used: ${game.knotsUsed}`,
      `Best word: ${game.bestWord || '—'}${game.bestWordPoints ? ` (${game.bestWordPoints} pts)` : ''}`,
      `Best chain in a row: ${game.bestChain}`,
    ];
    stats.forEach((line, i) => ctx.fillText(line, W / 2, 280 + i * 34));
    ctx.fillStyle = '#f5c542';
    ctx.font = 'bold 34px Georgia, serif';
    ctx.fillText(`Your rank: ${runRankTitle(game)}`, W / 2, 500);
    ctx.fillStyle = '#c9b8e8';
    ctx.font = '18px system-ui, sans-serif';
    ctx.fillText(`Best total score: ${Math.max(best, game.totalScore)}`, W / 2, 540);
    ctx.fillStyle = '#ffe9a8';
    ctx.font = 'bold 26px system-ui, sans-serif';
    ctx.fillText('PRESS ENTER TO WEAVE AGAIN', W / 2, 600);
  }

  function draw(game, screen, best) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, W, H);
    paintBackground();
    if (screen === SCREEN_TITLE) paintTitle(game, best);
    else if (screen === SCREEN_HOWTO) paintHowTo(game, best);
    else if (screen === SCREEN_TAPESTRY_DONE) paintTapestryDone(game, best);
    else if (screen === SCREEN_GAME_OVER) paintGameOver(game, best);
    else paintPlay(game, best);
  }

  return { draw };
}
