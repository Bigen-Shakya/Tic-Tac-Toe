/* ==========================================================================
   Tic Tac Toe - script.js
   Sections: 1 Constants · 2 Storage · 3 State · 4 Game rules · 5 Computer AI
             6 Rendering · 7 Game flow · 8 Sound · 9 Screens & modals
             10 Effects · 11 Events · 12 Init
   ========================================================================== */
(() => {
  'use strict';

  /* 1. CONSTANTS ---------------------------------------------------------- */
  const LINES = [
    [0, 1, 2], [3, 4, 5], [6, 7, 8],   // rows
    [0, 3, 6], [1, 4, 7], [2, 5, 8],   // columns
    [0, 4, 8], [2, 4, 6]               // diagonals
  ];
  const KEYS = { scores: 'ttt.scores.v1', stats: 'ttt.stats.v1', settings: 'ttt.settings.v1' };
  const AI_DELAY = 550;       // ms the computer "thinks"
  const RESULT_DELAY = 1000;  // ms before the result popup, so the win line is visible
  const DIFFICULTY_LABEL = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };

  const X_SVG = '<svg class="mark mark-x" viewBox="0 0 100 100" aria-hidden="true">' +
    '<line x1="24" y1="24" x2="76" y2="76" pathLength="1"/><line x1="76" y1="24" x2="24" y2="76" pathLength="1"/></svg>';
  const O_SVG = '<svg class="mark mark-o" viewBox="0 0 100 100" aria-hidden="true">' +
    '<circle cx="50" cy="50" r="27" pathLength="1" transform="rotate(-90 50 50)"/></svg>';

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* 2. STORAGE ------------------------------------------------------------ */
  const defaultScores = () => ({ X: 0, O: 0, draw: 0 });
  const defaultStats = () => ({
    played: 0, xWins: 0, oWins: 0, draws: 0,
    pvp: { played: 0 },
    pvc: { easy: { w: 0, l: 0, d: 0 }, medium: { w: 0, l: 0, d: 0 }, hard: { w: 0, l: 0, d: 0 } },
    streak: 0, bestStreak: 0
  });

  function read(key) {
    try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : null; }
    catch (e) { return null; }
  }
  function write(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* storage unavailable */ }
  }

  // Merge saved data over defaults so missing/corrupt fields never break the game.
  function loadScores() {
    const s = Object.assign(defaultScores(), read(KEYS.scores) || {});
    ['X', 'O', 'draw'].forEach(k => { if (!Number.isFinite(s[k])) s[k] = 0; });
    return s;
  }
  function loadStats() {
    const saved = read(KEYS.stats) || {};
    const s = Object.assign(defaultStats(), saved);
    s.pvp = Object.assign({ played: 0 }, saved.pvp || {});
    const pvc = defaultStats().pvc;
    Object.keys(pvc).forEach(d => { pvc[d] = Object.assign(pvc[d], (saved.pvc || {})[d] || {}); });
    s.pvc = pvc;
    return s;
  }

  /* 3. STATE -------------------------------------------------------------- */
  const settings = Object.assign({ theme: 'dark', muted: false }, read(KEYS.settings) || {});
  let scores = loadScores();
  let stats = loadStats();

  const game = {
    mode: null,          // 'pvc' | 'pvp'
    difficulty: 'medium',
    board: Array(9).fill(null),
    current: 'X',
    over: false,
    locked: false,       // true while the computer is "thinking"
    winLine: null,
    aiTimer: null,
    resultTimer: null
  };

  const els = {};
  let cells = [];

  /* 4. GAME RULES --------------------------------------------------------- */
  /** Returns { winner, line } if someone has three in a row, otherwise null. */
  function findWinner(board) {
    for (const line of LINES) {
      const [a, b, c] = line;
      if (board[a] && board[a] === board[b] && board[a] === board[c]) {
        return { winner: board[a], line };
      }
    }
    return null;
  }
  const isFull = board => board.every(Boolean);
  const emptyCells = board => board.reduce((acc, v, i) => (v ? acc : (acc.push(i), acc)), []);
  const pick = arr => arr[Math.floor(Math.random() * arr.length)];

  /* 5. COMPUTER AI (the computer is always O) ----------------------------- */
  const AI = 'O', HUMAN = 'X';

  /** Index that completes a line for `player`, or -1. */
  function findCompletingMove(board, player) {
    for (const [a, b, c] of LINES) {
      const vals = [board[a], board[b], board[c]];
      if (vals.filter(v => v === player).length === 2 && vals.includes(null)) {
        return [a, b, c][vals.indexOf(null)];
      }
    }
    return -1;
  }

  /** Moves that leave `player` with two in a line and a free third square. */
  function findOpportunityMoves(board, player) {
    return emptyCells(board).filter(i => {
      const test = board.slice(); test[i] = player;
      return LINES.some(([a, b, c]) => {
        const vals = [test[a], test[b], test[c]];
        return vals.filter(v => v === player).length === 2 && vals.includes(null) && [a, b, c].includes(i);
      });
    });
  }

  /** EASY: completely random. */
  function easyMove(board) { return pick(emptyCells(board)); }

  /** MEDIUM: a mix of smart and random play. Beatable on purpose. */
  function mediumMove(board) {
    const win = findCompletingMove(board, AI);
    if (win !== -1 && Math.random() < 0.7) return win;           // usually takes a win
    const block = findCompletingMove(board, HUMAN);
    if (block !== -1 && Math.random() < 0.65) return block;      // often blocks
    const setups = findOpportunityMoves(board, AI);
    if (setups.length && Math.random() < 0.5) return pick(setups); // sometimes builds a threat
    return pick(emptyCells(board));
  }

  /** Minimax: O maximises, X minimises. Faster wins / slower losses score higher. */
  function minimax(board, isMaximising, depth) {
    const result = findWinner(board);
    if (result) return result.winner === AI ? 10 - depth : depth - 10;
    if (isFull(board)) return 0;
    let best = isMaximising ? -Infinity : Infinity;
    for (let i = 0; i < 9; i++) {
      if (board[i]) continue;
      board[i] = isMaximising ? AI : HUMAN;
      const score = minimax(board, !isMaximising, depth + 1);
      board[i] = null;
      best = isMaximising ? Math.max(best, score) : Math.min(best, score);
    }
    return best;
  }

  /** HARD: optimal play. Ties are broken randomly so games still vary. */
  function hardMove(board) {
    const b = board.slice();
    let bestScore = -Infinity, bestMoves = [];
    for (const i of emptyCells(b)) {
      b[i] = AI;
      const score = minimax(b, false, 1);
      b[i] = null;
      if (score > bestScore) { bestScore = score; bestMoves = [i]; }
      else if (score === bestScore) bestMoves.push(i);
    }
    return pick(bestMoves);
  }

  function chooseComputerMove() {
    switch (game.difficulty) {
      case 'easy': return easyMove(game.board);
      case 'hard': return hardMove(game.board);
      default: return mediumMove(game.board);
    }
  }

  /* 6. RENDERING ---------------------------------------------------------- */
  function buildBoard() {
    cells = [];
    for (let i = 0; i < 9; i++) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cell';
      btn.dataset.index = i;
      btn.setAttribute('role', 'gridcell');
      btn.setAttribute('aria-label', `Row ${Math.floor(i / 3) + 1}, column ${(i % 3) + 1}, empty`);
      btn.addEventListener('click', () => onCellClick(i));
      els.board.appendChild(btn);
      cells.push(btn);
    }
  }

  function renderMark(i, player) {
    const cell = cells[i];
    cell.innerHTML = player === 'X' ? X_SVG : O_SVG;
    cell.classList.add('filled');
    cell.disabled = true;
    cell.setAttribute('aria-label',
      `Row ${Math.floor(i / 3) + 1}, column ${(i % 3) + 1}, ${player}`);
  }

  function clearBoardUI() {
    cells.forEach((cell, i) => {
      cell.innerHTML = '';
      cell.disabled = false;
      cell.className = 'cell';
      cell.setAttribute('aria-label', `Row ${Math.floor(i / 3) + 1}, column ${(i % 3) + 1}, empty`);
    });
    els.winSvg.classList.remove('show');
    els.board.classList.remove('locked');
    els.board.dataset.turn = 'x';
    game.winLine = null;
  }

  function updateTurnUI() {
    const pill = els.turnPill;
    pill.classList.remove('turn-x', 'turn-o', 'turn-end', 'thinking');
    if (game.over) {
      pill.classList.add('turn-end');
      els.turnText.textContent = 'Game over';
      return;
    }
    const p = game.current;
    pill.classList.add(p === 'X' ? 'turn-x' : 'turn-o');
    els.board.dataset.turn = p.toLowerCase();
    if (game.mode === 'pvc') {
      if (p === 'X') els.turnText.textContent = 'Your turn (X)';
      else { els.turnText.textContent = 'Computer is thinking'; pill.classList.add('thinking'); }
    } else {
      els.turnText.textContent = p === 'X' ? "Player 1's turn (X)" : "Player 2's turn (O)";
    }
  }

  function updateScoreUI(bump) {
    els.scoreX.textContent = scores.X;
    els.scoreO.textContent = scores.O;
    els.scoreD.textContent = scores.draw;
    if (bump) {
      const el = { X: '.score-x', O: '.score-o', draw: '.score-d' }[bump];
      const box = $(el);
      box.classList.remove('bump'); void box.offsetWidth; box.classList.add('bump');
    }
  }

  function updateLabels() {
    const cpu = game.mode === 'pvc';
    els.labelX.textContent = cpu ? 'You (X)' : 'Player 1 (X)';
    els.labelO.textContent = cpu ? 'Computer (O)' : 'Player 2 (O)';
    els.chipMode.textContent = cpu ? 'Player vs Computer' : 'Two Players';
    els.chipDiff.textContent = cpu ? `Difficulty: ${DIFFICULTY_LABEL[game.difficulty]}` : 'Same device';
  }

  /** Position the winning strike-through from the real cell positions. */
  function drawWinLine(line, winner) {
    const a = cells[line[0]], c = cells[line[2]];
    const x1 = a.offsetLeft + a.offsetWidth / 2, y1 = a.offsetTop + a.offsetHeight / 2;
    const x2 = c.offsetLeft + c.offsetWidth / 2, y2 = c.offsetTop + c.offsetHeight / 2;
    const el = els.winLine;
    el.setAttribute('x1', x1); el.setAttribute('y1', y1);
    el.setAttribute('x2', x2); el.setAttribute('y2', y2);
    els.winSvg.classList.remove('show'); void els.winSvg.getBoundingClientRect();
    els.winSvg.classList.add('show');
  }

  /* 7. GAME FLOW ---------------------------------------------------------- */
  function clearTimers() {
    clearTimeout(game.aiTimer); clearTimeout(game.resultTimer);
    game.aiTimer = null; game.resultTimer = null;
  }

  function newRound() {
    clearTimers();
    closeAllModals();
    game.board = Array(9).fill(null);
    game.current = 'X';
    game.over = false;
    game.locked = false;
    clearBoardUI();
    updateTurnUI();
  }

  function startGame(mode, difficulty) {
    game.mode = mode;
    game.difficulty = difficulty || 'medium';
    updateLabels();
    updateScoreUI();
    newRound();
    showScreen('game');
  }

  function onCellClick(i) {
    if (game.over || game.locked || game.board[i]) return;
    if (game.mode === 'pvc' && game.current !== HUMAN) return;
    playMove(i);
  }

  /** Place the current player's mark, then check for a result or pass the turn. */
  function playMove(i) {
    const player = game.current;
    game.board[i] = player;
    renderMark(i, player);
    play(player === 'X' ? 'x' : 'o');

    const result = findWinner(game.board);
    if (result) return endGame(result.winner, result.line);
    if (isFull(game.board)) return endGame(null, null);

    game.current = player === 'X' ? 'O' : 'X';
    updateTurnUI();
    if (game.mode === 'pvc' && game.current === AI) scheduleComputer();
  }

  function scheduleComputer() {
    game.locked = true;
    els.board.classList.add('locked');
    game.aiTimer = setTimeout(() => {
      game.aiTimer = null;
      game.locked = false;
      els.board.classList.remove('locked');
      if (game.over) return;
      const move = chooseComputerMove();
      if (move !== undefined && move !== -1) playMove(move);
    }, AI_DELAY);
  }

  function endGame(winner, line) {
    game.over = true;
    game.locked = false;
    els.board.classList.remove('locked');
    cells.forEach(c => { c.disabled = true; });

    // Scores + statistics
    const outcomeKey = winner || 'draw';
    scores[outcomeKey]++;
    stats.played++;
    if (winner === 'X') stats.xWins++; else if (winner === 'O') stats.oWins++; else stats.draws++;
    if (game.mode === 'pvp') {
      stats.pvp.played++;
    } else {
      const d = stats.pvc[game.difficulty];
      if (winner === HUMAN) { d.w++; stats.streak++; stats.bestStreak = Math.max(stats.bestStreak, stats.streak); }
      else if (winner === AI) { d.l++; stats.streak = 0; }
      else d.d++;
    }
    write(KEYS.scores, scores);
    write(KEYS.stats, stats);
    updateScoreUI(outcomeKey);

    // Highlight the winning combination
    if (line) {
      game.winLine = { line, winner };
      cells.forEach((c, i) => c.classList.add(line.includes(i) ? 'win' : 'dim'));
      drawWinLine(line, winner);
    } else {
      cells.forEach(c => c.classList.add('dim'));
    }
    updateTurnUI();

    // Sound + result popup
    const playerWon = game.mode === 'pvp' ? !!winner : winner === HUMAN;
    setTimeout(() => play(!winner ? 'draw' : playerWon ? 'win' : 'lose'), 250);
    game.resultTimer = setTimeout(() => showResult(winner, playerWon), RESULT_DELAY);
  }

  function showResult(winner, playerWon) {
    const card = els.resultCard;
    card.classList.remove('is-win', 'is-lose', 'is-draw');
    let title, text, badge = '';
    const markHtml = p => (p === 'X' ? X_SVG : O_SVG);

    if (!winner) {
      card.classList.add('is-draw');
      title = "It's a draw";
      text = 'Nobody got three in a row. Ready for another round?';
      badge = markHtml('X') + markHtml('O');
    } else if (game.mode === 'pvp') {
      card.classList.add('is-win');
      title = winner === 'X' ? 'Player 1 wins!' : 'Player 2 wins!';
      text = `${winner} got three in a row.`;
      badge = markHtml(winner);
    } else if (playerWon) {
      card.classList.add('is-win');
      title = 'You win!';
      text = game.difficulty === 'hard'
        ? 'You beat the unbeatable computer. That should not be possible.'
        : `You beat the ${DIFFICULTY_LABEL[game.difficulty].toLowerCase()} computer.`;
      badge = markHtml('X');
    } else {
      card.classList.add('is-lose');
      title = 'You lose';
      text = 'The computer got three in a row. Try again?';
      badge = markHtml('O');
    }
    els.resultTitle.textContent = title;
    els.resultText.textContent = text;
    els.resultBadge.innerHTML = badge;
    if (card.classList.contains('is-win')) launchConfetti();
    openModal('modal-result', els.againBtn);
  }

  /** Home button: ask first if a round is in progress. */
  function requestHome() {
    const inProgress = !game.over && game.board.some(Boolean);
    if (inProgress) {
      showConfirm('Leave this game?', 'The current round will be lost. Your scoreboard is kept.', 'Go home', goHome);
    } else {
      goHome();
    }
  }
  function goHome() {
    clearTimers();
    closeAllModals();
    game.locked = false;
    showScreen('home');
  }

  /* 8. SOUND (Web Audio API, no audio files needed) ----------------------- */
  let audioCtx = null;
  function getAudio() {
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      audioCtx = new AC();
    }
    if (audioCtx.state === 'suspended') audioCtx.resume();
    return audioCtx;
  }
  function tone(freq, start, dur, type, vol) {
    const ctx = getAudio();
    if (!ctx) return;
    const t = ctx.currentTime + start;
    const osc = ctx.createOscillator(), gain = ctx.createGain();
    osc.type = type; osc.frequency.setValueAtTime(freq, t);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(vol, t + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(gain); gain.connect(ctx.destination);
    osc.start(t); osc.stop(t + dur + 0.05);
  }
  const SOUNDS = {
    click: () => tone(760, 0, 0.06, 'sine', 0.07),
    x: () => { tone(660, 0, 0.13, 'triangle', 0.18); tone(990, 0.03, 0.08, 'sine', 0.06); },
    o: () => { tone(440, 0, 0.15, 'triangle', 0.18); tone(330, 0.03, 0.1, 'sine', 0.06); },
    win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.12, 0.3, 'sine', 0.2)),
    lose: () => [392, 330, 262, 196].forEach((f, i) => tone(f, i * 0.17, 0.32, 'sawtooth', 0.07)),
    draw: () => { tone(392, 0, 0.2, 'square', 0.06); tone(392, 0.26, 0.28, 'square', 0.06); }
  };
  function play(name) {
    if (settings.muted) return;
    try { SOUNDS[name](); } catch (e) { /* audio blocked, ignore */ }
  }

  /* 9. SCREENS, MODALS, SETTINGS ------------------------------------------ */
  function showScreen(name) {
    const next = $(`#screen-${name}`);
    const current = $('.screen.active');
    if (current === next) return;
    if (current && !reducedMotion()) {
      current.classList.remove('active');
      current.classList.add('leaving');
      setTimeout(() => {
        current.classList.remove('leaving');
        next.classList.add('active');
      }, 180);
    } else {
      if (current) current.classList.remove('active');
      next.classList.add('active');
    }
    window.scrollTo(0, 0);
  }

  let lastFocus = null;
  function openModal(id, focusEl) {
    const modal = document.getElementById(id);
    if (!modal.classList.contains('open')) lastFocus = document.activeElement;
    modal.classList.add('open');
    (focusEl || $('button', modal)).focus({ preventScroll: true });
  }
  function closeModal(id) {
    const modal = document.getElementById(id);
    if (!modal.classList.contains('open')) return;
    modal.classList.remove('open');
    if (lastFocus && document.contains(lastFocus) && lastFocus.offsetParent !== null) lastFocus.focus({ preventScroll: true });
  }
  function closeAllModals() { $$('.modal.open').forEach(m => closeModal(m.id)); }

  let confirmAction = null;
  function showConfirm(title, text, yesLabel, onYes) {
    $('#confirmTitle').textContent = title;
    $('#confirmText').textContent = text;
    els.confirmYes.textContent = yesLabel;
    confirmAction = onYes;
    openModal('modal-confirm', els.confirmNo);
  }

  function renderStats() {
    const pct = (w, total) => (total ? Math.round((w / total) * 100) + '%' : '-');
    const rows = ['easy', 'medium', 'hard'].map(d => {
      const r = stats.pvc[d], total = r.w + r.l + r.d;
      return `<tr><td>${DIFFICULTY_LABEL[d]}</td><td>${r.w}</td><td>${r.l}</td><td>${r.d}</td><td>${pct(r.w, total)}</td></tr>`;
    }).join('');
    $('#statsBody').innerHTML =
      `<div class="stat-grid">
         <div class="stat"><b>${stats.played}</b><span>Games</span></div>
         <div class="stat"><b>${stats.xWins}</b><span>X wins</span></div>
         <div class="stat"><b>${stats.oWins}</b><span>O wins</span></div>
         <div class="stat"><b>${stats.draws}</b><span>Draws</span></div>
         <div class="stat"><b>${stats.streak}</b><span>Win streak</span></div>
         <div class="stat"><b>${stats.bestStreak}</b><span>Best streak</span></div>
       </div>
       <table class="stat-table">
         <thead><tr><th>You vs computer</th><th>Won</th><th>Lost</th><th>Drawn</th><th>Win rate</th></tr></thead>
         <tbody>${rows}</tbody>
       </table>
       <p class="stat-note">Two-player games played: ${stats.pvp.played}</p>`;
  }

  let toastTimer = null;
  function toast(message) {
    els.toast.textContent = message;
    els.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => els.toast.classList.remove('show'), 2200);
  }

  function applyTheme() {
    document.documentElement.dataset.theme = settings.theme;
    els.themeBtn.setAttribute('aria-label',
      settings.theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme');
  }
  function applySound() {
    els.soundBtn.setAttribute('aria-pressed', String(settings.muted));
    els.soundBtn.setAttribute('aria-label', settings.muted ? 'Unmute sound' : 'Mute sound');
  }

  /* 10. EFFECTS ----------------------------------------------------------- */
  function launchConfetti() {
    if (reducedMotion()) return;
    const box = els.confetti;
    box.innerHTML = '';
    const colors = ['#27e8ff', '#4a7dff', '#b05cff', '#ff6bd6', '#ffd75e'];
    for (let i = 0; i < 80; i++) {
      const s = document.createElement('span');
      s.style.setProperty('--l', (Math.random() * 100) + 'vw');
      s.style.setProperty('--c', pick(colors));
      s.style.setProperty('--dx', (Math.random() * 240 - 120) + 'px');
      s.style.setProperty('--rot', (Math.random() * 900 - 450) + 'deg');
      s.style.setProperty('--d', (2.2 + Math.random() * 2) + 's');
      s.style.setProperty('--delay', (Math.random() * 0.5) + 's');
      box.appendChild(s);
    }
    setTimeout(() => { box.innerHTML = ''; }, 5000);
  }

  /** Soft drifting particles on a canvas behind everything. */
  function initBackground() {
    const canvas = $('#bg');
    const ctx = canvas.getContext && canvas.getContext('2d');
    if (!ctx) return;
    const colors = ['39,232,255', '74,125,255', '176,92,255'];
    let w = 0, h = 0, dpr = 1, particles = [], raf = null;

    function resize() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = window.innerWidth; h = window.innerHeight;
      canvas.width = w * dpr; canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const count = Math.max(24, Math.min(70, Math.round((w * h) / 22000)));
      particles = Array.from({ length: count }, () => ({
        x: Math.random() * w, y: Math.random() * h,
        r: Math.random() * 2 + 0.6,
        vx: (Math.random() - 0.5) * 0.25, vy: -(Math.random() * 0.35 + 0.08),
        c: pick(colors), a: Math.random() * 0.5 + 0.25
      }));
      if (reducedMotion()) frame(true);
    }

    function frame(once) {
      ctx.clearRect(0, 0, w, h);
      const light = document.documentElement.dataset.theme === 'light';
      for (const p of particles) {
        p.x += p.vx; p.y += p.vy;
        if (p.y < -5) { p.y = h + 5; p.x = Math.random() * w; }
        if (p.x < -5) p.x = w + 5; else if (p.x > w + 5) p.x = -5;
        ctx.beginPath();
        ctx.fillStyle = `rgba(${p.c},${light ? p.a * 0.7 : p.a})`;
        ctx.shadowColor = `rgba(${p.c},0.9)`; ctx.shadowBlur = light ? 0 : 8;
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
      if (once !== true && !reducedMotion()) raf = requestAnimationFrame(frame);
    }

    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', () => {
      cancelAnimationFrame(raf);
      if (!document.hidden && !reducedMotion()) raf = requestAnimationFrame(frame);
    });
    resize();
    if (!reducedMotion()) raf = requestAnimationFrame(frame);
  }

  /* 11. EVENTS ------------------------------------------------------------ */
  function bindEvents() {
    // Click sound on any button (cells have their own mark sounds)
    document.addEventListener('click', e => {
      const btn = e.target.closest('button');
      if (btn && !btn.classList.contains('cell')) play('click');
    });

    // Home
    $('#playBtn').addEventListener('click', () => showScreen('mode'));
    $('#howBtn').addEventListener('click', () => openModal('modal-how'));

    // Generic navigation buttons (Back)
    $$('[data-go]').forEach(b => b.addEventListener('click', () => showScreen(b.dataset.go)));

    // Mode selection
    $('#modeCpu').addEventListener('click', () => showScreen('difficulty'));
    $('#modePvp').addEventListener('click', () => startGame('pvp'));

    // Difficulty selection
    $$('[data-difficulty]').forEach(b =>
      b.addEventListener('click', () => startGame('pvc', b.dataset.difficulty)));

    // Game controls
    $('#restartBtn').addEventListener('click', newRound);
    $('#homeBtn').addEventListener('click', requestHome);
    $('#resetScoreBtn').addEventListener('click', () =>
      showConfirm('Reset scoreboard?', 'Wins and draws on the scoreboard go back to zero. Statistics are kept.', 'Reset', () => {
        scores = defaultScores(); write(KEYS.scores, scores); updateScoreUI(); toast('Scoreboard reset');
      }));

    // Result modal
    els.againBtn.addEventListener('click', newRound);
    els.resultHomeBtn.addEventListener('click', goHome);

    // Confirm modal
    els.confirmNo.addEventListener('click', () => { confirmAction = null; closeModal('modal-confirm'); });
    els.confirmYes.addEventListener('click', () => {
      const action = confirmAction; confirmAction = null;
      closeModal('modal-confirm');
      if (action) action();
    });

    // Close buttons and backdrop clicks for informational modals
    $$('[data-close]').forEach(b => b.addEventListener('click', () => closeModal(b.closest('.modal').id)));
    $$('.modal').forEach(m => m.addEventListener('mousedown', e => {
      if (e.target === m && m.id !== 'modal-result') closeModal(m.id);
    }));
    document.addEventListener('keydown', e => {
      if (e.key !== 'Escape') return;
      const open = $$('.modal.open').pop();
      if (open && open.id !== 'modal-result') closeModal(open.id);
    });

    // Statistics
    $('#statsBtn').addEventListener('click', () => { renderStats(); openModal('modal-stats'); });
    $('#resetStatsBtn').addEventListener('click', () => {
      closeModal('modal-stats');
      showConfirm('Reset statistics?', 'All saved game statistics will be erased.', 'Reset', () => {
        stats = defaultStats(); write(KEYS.stats, stats); toast('Statistics reset');
      });
    });

    // Sound + theme
    els.soundBtn.addEventListener('click', () => {
      settings.muted = !settings.muted; write(KEYS.settings, settings); applySound();
      toast(settings.muted ? 'Sound off' : 'Sound on');
    });
    els.themeBtn.addEventListener('click', () => {
      settings.theme = settings.theme === 'dark' ? 'light' : 'dark';
      write(KEYS.settings, settings); applyTheme();
    });

    // Keep the win line aligned if the window is resized
    window.addEventListener('resize', () => {
      if (game.winLine) drawWinLine(game.winLine.line, game.winLine.winner);
    });
  }

  /* 12. INIT -------------------------------------------------------------- */
  function init() {
    Object.assign(els, {
      board: $('#board'), winSvg: $('#winSvg'), winLine: $('#winLine'),
      turnPill: $('#turnPill'), turnText: $('#turnText'),
      scoreX: $('#scoreX'), scoreO: $('#scoreO'), scoreD: $('#scoreD'),
      labelX: $('#labelX'), labelO: $('#labelO'),
      chipMode: $('#chipMode'), chipDiff: $('#chipDiff'),
      resultCard: $('#resultCard'), resultTitle: $('#resultTitle'),
      resultText: $('#resultText'), resultBadge: $('#resultBadge'),
      againBtn: $('#againBtn'), resultHomeBtn: $('#resultHomeBtn'),
      confirmYes: $('#confirmYes'), confirmNo: $('#confirmNo'),
      soundBtn: $('#soundBtn'), themeBtn: $('#themeBtn'),
      toast: $('#toast'), confetti: $('#confetti')
    });
    buildBoard();
    applyTheme();
    applySound();
    updateScoreUI();
    bindEvents();
    initBackground();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
