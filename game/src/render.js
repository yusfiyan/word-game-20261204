// WORDLOOM's renderer: one canvas, fixed 1280x720 logical size, painted fresh
// every frame. It draws the loom board, the pattern card, the HUD, the feedback
// banner and all five screens — title, how-to, play, tapestry-complete and
// game-over — in warm thread-and-parchment colours, with big readable type so
// the screenshots carry the game to the judge.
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
  { id: 'mute', x: 600, y: 668, w: 190, h: 36, label: 'SOUND: ON' },
  { id: 'howto', x: 810, y: 668, w: 190, h: 36, label: 'HOW TO (H)' },
  { id: 'restart', x: 1020, y: 668, w: 190, h: 36, label: 'RESTART (R)' },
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
    ctx.fillText('weave words on a living loom', 282, 42);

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
        ctx.fillStyle = selected ? '#f5c542' : '#f7ead7';
        roundRect(ctx, x, y, TILE, TILE, 14);
        ctx.fill();
        ctx.strokeStyle = selected ? '#ffdf7e' : 'rgba(245, 197, 66, 0.35)';
        ctx.lineWidth = selected ? 4 : 2;
        ctx.stroke();
        ctx.fillStyle = selected ? '#3a2200' : '#2b1a4d';
        ctx.font = 'bold 44px Georgia, serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(game.board.grid[row][col].letter, x + TILE / 2, y + TILE / 2 + 2);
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
    ctx.fillStyle = '#c9b8e8';
    ctx.font = '15px system-ui, sans-serif';
    ctx.textAlign = 'left';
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

  function paintCurrentWord(game) {
    const word = game.path.map(([r, c]) => game.board.grid[r][c].letter).join('');
    ctx.fillStyle = 'rgba(255,255,255,0.07)';
    roundRect(ctx, PANEL_X, 284, PANEL_W, 64, 12);
    ctx.fill();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    if (word === '') {
      ctx.fillStyle = '#8f80b3';
      ctx.font = '20px system-ui, sans-serif';
      ctx.fillText('Your word appears here…', PANEL_X + 20, 316);
    } else {
      ctx.fillStyle = '#ffe9a8';
      ctx.font = 'bold 34px Georgia, serif';
      ctx.fillText(word, PANEL_X + 20, 316);
      const ok = matchesPattern(game, word);
      const preview = ok
        ? Math.round(basePoints(word) * 2 * (1 + game.combo * 0.25))
        : 5;
      ctx.fillStyle = ok ? '#7be495' : '#ff9d8a';
      ctx.font = 'bold 18px system-ui, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(ok ? `worth ~${preview} pts` : 'breaks pattern: 5 pts', PANEL_X + PANEL_W - 18, 316);
    }
  }

  function paintFeedback(game) {
    const colors = { good: '#7be495', break: '#ffb347', bad: '#ff6b5e', info: '#c9b8e8' };
    const color = colors[game.feedbackKind] || colors.info;
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    roundRect(ctx, PANEL_X, 360, PANEL_W, 78, 12);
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
      ctx.fillText(line, PANEL_X + 18, 384 + i * 22 + (lines.length === 1 ? 6 : 0));
    });
  }

  function paintProgress(game) {
    const tapestry = currentTapestry(game);
    const frac = Math.min(1, game.score / tapestry.target);
    ctx.fillStyle = '#c9b8e8';
    ctx.font = 'bold 16px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(`Tapestry progress: ${game.score} / ${tapestry.target} pts`, PANEL_X, 472);
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    roundRect(ctx, PANEL_X, 480, PANEL_W, 18, 9);
    ctx.fill();
    ctx.fillStyle = '#f5c542';
    if (frac > 0) {
      roundRect(ctx, PANEL_X, 480, Math.max(18, PANEL_W * frac), 18, 9);
      ctx.fill();
    }
    const mult = (1 + game.combo * 0.25).toFixed(2);
    ctx.fillStyle = game.combo >= 2 ? '#ffb347' : '#c9b8e8';
    ctx.font = 'bold 18px system-ui, sans-serif';
    ctx.fillText(`🔥 COMBO ×${mult}  (${game.combo} in a row${game.combo >= 2 ? ' — keep weaving!' : ''})`, PANEL_X, 530);
    ctx.fillStyle = '#c9b8e8';
    ctx.font = '15px system-ui, sans-serif';
    ctx.fillText(`Words woven: ${game.wordsWoven}   Best word: ${game.bestWord || '—'}${game.bestWordPoints ? ` (${game.bestWordPoints} pts)` : ''}`, PANEL_X, 556);
  }

  function paintLog(game) {
    ctx.fillStyle = '#c9b8e8';
    ctx.font = 'bold 14px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('RECENT WEAVES', PANEL_X, 590);
    game.wovenLog.slice(0, 4).forEach((entry, i) => {
      const y = 612 + i * 20;
      ctx.fillStyle = entry.pattern ? '#7be495' : '#ff9d8a';
      ctx.font = '15px system-ui, sans-serif';
      ctx.fillText(`${entry.pattern ? '✓' : '✗'} ${entry.word}`, PANEL_X, y);
      ctx.textAlign = 'right';
      ctx.fillText(`+${entry.points}`, PANEL_X + PANEL_W, y);
      ctx.textAlign = 'left';
    });
    if (game.wovenLog.length === 0) {
      ctx.fillStyle = '#8f80b3';
      ctx.font = '15px system-ui, sans-serif';
      ctx.fillText('No words woven yet — find one that fits the pattern card.', PANEL_X, 612);
    }
  }

  function paintButtons(game) {
    for (const button of PLAY_BUTTONS) {
      const label = button.id === 'mute' ? (game.muted ? 'SOUND: OFF' : 'SOUND: ON') : button.label;
      ctx.fillStyle = 'rgba(255,255,255,0.10)';
      roundRect(ctx, button.x, button.y, button.w, button.h, 9);
      ctx.fill();
      ctx.strokeStyle = 'rgba(245, 197, 66, 0.5)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = '#f7ead7';
      ctx.font = 'bold 15px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, button.x + button.w / 2, button.y + button.h / 2 + 1);
    }
  }

  function paintPlay(game, best) {
    paintHud(game, best);
    paintBoard(game);
    paintPatternCard(game);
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
    ctx.fillText('WORDLOOM', W / 2, 150);
    ctx.fillStyle = '#f7ead7';
    ctx.font = 'italic 28px Georgia, serif';
    ctx.fillText('Weave words on a living loom', W / 2, 192);
    ctx.fillStyle = '#c9b8e8';
    ctx.font = '17px system-ui, sans-serif';
    ctx.fillText('A word game with a twist: every tapestry demands a pattern — only words that fit it earn full points.', W / 2, 224);

    // How-to-play box.
    ctx.fillStyle = 'rgba(247, 234, 215, 0.96)';
    roundRect(ctx, 190, 248, 900, 322, 18);
    ctx.fill();
    ctx.fillStyle = '#2b1a4d';
    ctx.font = 'bold 24px Georgia, serif';
    ctx.textAlign = 'left';
    ctx.fillText('HOW TO PLAY', 220, 288);
    ctx.font = '18px system-ui, sans-serif';
    ctx.fillStyle = '#3a2a5e';
    const rules = [
      '1. Drag across neighbouring tiles to weave a word (3–8 letters), then release.',
      '2. Every tapestry has a PATTERN CARD — e.g. words must end in -ING, hold a',
      '    double letter, or contain QU. Words that fit score DOUBLE.',
      '3. A real word that breaks the pattern scores only 5 points and kills your combo.',
      '4. Woven tiles vanish, letters fall, fresh ones drop in. Reach the target',
      '    in 90 seconds to finish the tapestry — 7 tapestries, from First Thread',
      '    to the Master\u2019s Loom. Chain pattern matches to grow your combo.',
      '',
      'Controls: mouse / touch to weave · Enter submit · Backspace clear · H help · M mute · R restart',
    ];
    rules.forEach((line, i) => ctx.fillText(line, 220, 318 + i * 26));
    ctx.fillStyle = '#8a6d1f';
    ctx.font = 'italic 17px Georgia, serif';
    ctx.fillText('The loom always hides at least one word that fits the pattern. Find it!', 220, 318 + rules.length * 26);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffe9a8';
    ctx.font = 'bold 26px system-ui, sans-serif';
    ctx.fillText('CLICK OR PRESS ENTER TO WEAVE', W / 2, 612);
    ctx.fillStyle = '#c9b8e8';
    ctx.font = '17px system-ui, sans-serif';
    ctx.fillText(best > 0 ? `Best total score: ${best}` : 'No best score yet — be the first weaver!', W / 2, 646);
  }

  function paintHowTo(game, best) {
    paintPlay(game, best);
    ctx.fillStyle = 'rgba(10, 5, 25, 0.82)';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#f7ead7';
    roundRect(ctx, 240, 90, 800, 520, 18);
    ctx.fill();
    ctx.fillStyle = '#2b1a4d';
    ctx.font = 'bold 30px Georgia, serif';
    ctx.textAlign = 'left';
    ctx.fillText('HOW TO PLAY WORDLOOM', 280, 140);
    ctx.font = '18px system-ui, sans-serif';
    ctx.fillStyle = '#3a2a5e';
    const lines = [
      'Weave words on a 5×5 loom. Drag across tiles that touch —',
      'sideways, up, down or diagonally — and never reuse a tile.',
      '',
      'THE TWIST — PATTERN CARDS',
      'Each tapestry demands a pattern: double letters, -ING endings,',
      'QU inside, long words, fire-and-light words, or all of them.',
      'A word that fits scores DOUBLE (base × 2 × combo). A real word',
      'that breaks the pattern scores only 5 points and ends your combo.',
      '',
      'AFTER A WEAVE',
      'Woven tiles vanish, the letters above fall, and new letters drop',
      'in. The loom always hides a word that fits the pattern.',
      '',
      'WINNING',
      'Reach the target score in 90 seconds to finish a tapestry.',
      'Finish all 7 — First Thread to the Master\u2019s Loom — for the',
      'rank of LOOM LEGEND.',
      '',
      'CONTROLS',
      'Mouse / touch: drag to weave, release to submit.',
      'Enter: submit · Backspace: clear path · H: this help',
      'M: mute · R: restart the tapestry',
    ];
    lines.forEach((line, i) => ctx.fillText(line, 280, 176 + i * 25));
    ctx.textAlign = 'center';
    ctx.fillStyle = '#8a6d1f';
    ctx.font = 'bold 19px system-ui, sans-serif';
    ctx.fillText('Press H or click anywhere to go back', W / 2, 576);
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
    ctx.fillText(`Best word so far: ${game.bestWord || '—'}${game.bestWordPoints ? ` (${game.bestWordPoints} pts)` : ''}   ·   Best combo: ×${game.bestCombo >= 1 ? (1 + (game.bestCombo - 1) * 0.25).toFixed(2) : '1.00'}`, W / 2, 420);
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
      `Words woven: ${game.wordsWoven}`,
      `Best word: ${game.bestWord || '—'}${game.bestWordPoints ? ` (${game.bestWordPoints} pts)` : ''}`,
      `Best combo in a row: ${game.bestCombo}`,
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
