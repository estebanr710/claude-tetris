'use strict';

const COLS = 10;
const ROWS = 20;
const BLOCK = 30;

const COLORS = [
  null,
  '#4dd0e1', // I - cyan
  '#ffd54f', // O - yellow
  '#ba68c8', // T - purple
  '#81c784', // S - green
  '#e57373', // Z - red
  '#90caf9', // J - azul pálido
  '#ffb74d', // L - orange
];

const PIECES = [
  null,
  [[0,0,0,0],[1,1,1,1],[0,0,0,0],[0,0,0,0]], // I
  [[2,2],[2,2]],                               // O
  [[0,3,0],[3,3,3],[0,0,0]],                  // T
  [[0,4,4],[4,4,0],[0,0,0]],                  // S
  [[5,5,0],[0,5,5],[0,0,0]],                  // Z
  [[6,0,0],[6,6,6],[0,0,0]],                  // J
  [[0,0,7],[7,7,7],[0,0,0]],                  // L
];

const LINE_SCORES = [0, 100, 300, 500, 800];

const canvas = document.getElementById('board');
const ctx = canvas.getContext('2d');
const nextCanvas = document.getElementById('next-canvas');
const nextCtx = nextCanvas.getContext('2d');
const scoreEl = document.getElementById('score');
const linesEl = document.getElementById('lines');
const levelEl = document.getElementById('level');
const overlay = document.getElementById('overlay');
const overlayTitle = document.getElementById('overlay-title');
const overlayScore = document.getElementById('overlay-score');
const restartBtn = document.getElementById('restart-btn');
const themeBtn = document.getElementById('theme-toggle');
const themeBtnText = document.getElementById('theme-toggle-text');
const startScreen = document.getElementById('start-screen');
const startRecords = document.getElementById('start-records');
const playBtn = document.getElementById('play-btn');
const gameoverRecords = document.getElementById('gameover-records');
const gameoverTable = document.getElementById('gameover-table');
const recordMsg = document.getElementById('record-msg');
const recordForm = document.getElementById('record-form');
const nameInput = document.getElementById('record-name');
const resetRecordsBtns = document.querySelectorAll('.reset-records-btn');

const GRID_COLORS = { dark: '#22222e', light: '#e1e3ee' };
const THEME_KEY = 'tetris-theme';
let theme = 'dark';

let board, current, next, score, lines, level, paused, gameOver, lastTime, dropAccum, dropInterval, animId;

function createBoard() {
  return Array.from({ length: ROWS }, () => new Array(COLS).fill(0));
}

function randomPiece() {
  const type = Math.floor(Math.random() * 7) + 1;
  const shape = PIECES[type].map(row => [...row]);
  return { type, shape, x: Math.floor(COLS / 2) - Math.floor(shape[0].length / 2), y: 0 };
}

function collide(shape, ox, oy) {
  for (let r = 0; r < shape.length; r++) {
    for (let c = 0; c < shape[r].length; c++) {
      if (!shape[r][c]) continue;
      const nx = ox + c;
      const ny = oy + r;
      if (nx < 0 || nx >= COLS || ny >= ROWS) return true;
      if (ny >= 0 && board[ny][nx]) return true;
    }
  }
  return false;
}

function rotateCW(shape) {
  const rows = shape.length, cols = shape[0].length;
  const result = Array.from({ length: cols }, () => new Array(rows).fill(0));
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++)
      result[c][rows - 1 - r] = shape[r][c];
  return result;
}

function tryRotate() {
  const rotated = rotateCW(current.shape);
  const kicks = [0, -1, 1, -2, 2];
  for (const kick of kicks) {
    if (!collide(rotated, current.x + kick, current.y)) {
      current.shape = rotated;
      current.x += kick;
      return;
    }
  }
}

function merge() {
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      if (current.shape[r][c])
        board[current.y + r][current.x + c] = current.shape[r][c];
}

function clearLines() {
  let cleared = 0;
  for (let r = ROWS - 1; r >= 0; r--) {
    if (board[r].every(v => v !== 0)) {
      board.splice(r, 1);
      board.unshift(new Array(COLS).fill(0));
      cleared++;
      r++;
    }
  }
  registerCombo(cleared);
  if (cleared) {
    lines += cleared;
    score += (LINE_SCORES[cleared] || 0) * level;
    level = Math.floor(lines / 10) + 1;
    dropInterval = Math.max(100, 1000 - (level - 1) * 90);
    updateHUD();
  }
}

function ghostY() {
  let gy = current.y;
  while (!collide(current.shape, current.x, gy + 1)) gy++;
  return gy;
}

function hardDrop() {
  const gy = ghostY();
  score += (gy - current.y) * 2;
  current.y = gy;
  lockPiece();
}

function softDrop() {
  if (!collide(current.shape, current.x, current.y + 1)) {
    current.y++;
    score += 1;
    updateHUD();
  } else {
    lockPiece();
  }
}

function lockPiece() {
  merge();
  clearLines();
  spawn();
}

function spawn() {
  current = next;
  next = randomPiece();
  if (collide(current.shape, current.x, current.y)) {
    endGame();
  }
  drawNext();
}

function updateHUD() {
  scoreEl.textContent = score.toLocaleString();
  linesEl.textContent = lines;
  levelEl.textContent = level;
}

function drawBlock(context, x, y, colorIndex, size, alpha) {
  if (!colorIndex) return;
  const color = COLORS[colorIndex];
  context.globalAlpha = alpha ?? 1;
  context.fillStyle = color;
  context.fillRect(x * size + 1, y * size + 1, size - 2, size - 2);
  // highlight
  context.fillStyle = 'rgba(255,255,255,0.12)';
  context.fillRect(x * size + 1, y * size + 1, size - 2, 4);
  context.globalAlpha = 1;
}

function drawGrid() {
  ctx.strokeStyle = GRID_COLORS[theme];
  ctx.lineWidth = 0.5;
  for (let c = 1; c < COLS; c++) {
    ctx.beginPath();
    ctx.moveTo(c * BLOCK, 0);
    ctx.lineTo(c * BLOCK, ROWS * BLOCK);
    ctx.stroke();
  }
  for (let r = 1; r < ROWS; r++) {
    ctx.beginPath();
    ctx.moveTo(0, r * BLOCK);
    ctx.lineTo(COLS * BLOCK, r * BLOCK);
    ctx.stroke();
  }
}

function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  drawGrid();

  // board
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++)
      drawBlock(ctx, c, r, board[r][c], BLOCK);

  // ghost
  const gy = ghostY();
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      if (current.shape[r][c])
        drawBlock(ctx, current.x + c, gy + r, current.shape[r][c], BLOCK, 0.2);

  // current piece
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      drawBlock(ctx, current.x + c, current.y + r, current.shape[r][c], BLOCK);
}

function drawNext() {
  const NB = 30;
  nextCtx.clearRect(0, 0, nextCanvas.width, nextCanvas.height);
  const shape = next.shape;
  const offX = Math.floor((4 - shape[0].length) / 2);
  const offY = Math.floor((4 - shape.length) / 2);
  for (let r = 0; r < shape.length; r++)
    for (let c = 0; c < shape[r].length; c++)
      drawBlock(nextCtx, offX + c, offY + r, shape[r][c], NB);
}

function setTheme(t, persist = true) {
  theme = t === 'light' ? 'light' : 'dark';
  document.documentElement.dataset.theme = theme;
  themeBtnText.textContent = theme === 'light' ? 'Modo oscuro' : 'Modo claro';
  themeBtn.setAttribute('aria-pressed', String(theme === 'light'));
  if (persist) {
    try { localStorage.setItem(THEME_KEY, theme); } catch (e) { /* almacenamiento no disponible */ }
  }
  // el canvas no se redibuja en pausa/game over: forzar redibujado
  if (current && next) {
    draw();
    drawNext();
  }
}

function toggleTheme() {
  setTheme(theme === 'dark' ? 'light' : 'dark');
}

function endGame() {
  gameOver = true;
  cancelAnimationFrame(animId);
  overlayTitle.textContent = 'GAME OVER';
  overlayScore.textContent = `Puntuación: ${score.toLocaleString()}`;
  overlay.classList.remove('hidden');
  showGameOverRecords();
}

function togglePause() {
  if (gameOver) return;
  paused = !paused;
  if (!paused) {
    lastTime = performance.now();
    loop(lastTime);
  } else {
    cancelAnimationFrame(animId);
    overlayTitle.textContent = 'PAUSA';
    overlayScore.textContent = '';
    overlay.classList.remove('hidden');
  }
}

function loop(ts) {
  if (gameOver || paused) return;
  const dt = ts - lastTime;
  lastTime = ts;
  dropAccum += dt;
  if (dropAccum >= dropInterval) {
    dropAccum = 0;
    if (!collide(current.shape, current.x, current.y + 1)) {
      current.y++;
    } else {
      lockPiece();
    }
  }
  draw();
  if (gameOver) return;
  animId = requestAnimationFrame(loop);
}

function init() {
  board = createBoard();
  score = 0;
  lines = 0;
  level = 1;
  paused = false;
  gameOver = false;
  dropInterval = 1000;
  dropAccum = 0;
  lastTime = performance.now();
  resetRecordsState();
  next = randomPiece();
  spawn();
  updateHUD();
  overlay.classList.add('hidden');
  cancelAnimationFrame(animId);
  animId = requestAnimationFrame(loop);
}

// ---- Records ----
const RECORDS_KEY = 'tetris-records';
const MAX_RECORDS = 5;
const NAME_MAX = 12;

let records = emptyRecords();
let unsavedRecords = false; // la última escritura falló
let combo = 0;
let maxCombo = 0;
let pendingEntry = null; // puntuación en el top, aún sin guardar
let savedEntry = null;   // fila recién guardada (para resaltarla)

function emptyRecords() {
  return { top: [], bestCombo: 0, maxLines: 0 };
}

// descarta cualquier dato con formato inesperado
function sanitizeRecords(data) {
  const num = v => (Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
  const top = (Array.isArray(data?.top) ? data.top : [])
    .filter(e => e && typeof e.name === 'string' && Number.isFinite(e.score))
    .map(e => ({
      name: e.name.slice(0, NAME_MAX),
      score: num(e.score),
      lines: num(e.lines),
      level: num(e.level),
      date: typeof e.date === 'string' ? e.date : '',
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_RECORDS);
  return { top, bestCombo: num(data?.bestCombo), maxLines: num(data?.maxLines) };
}

// relee el almacenamiento (puede haber otra pestaña); si falla, conserva lo que hay en memoria
function loadRecords() {
  if (unsavedRecords) return; // lo almacenado está desfasado respecto a la memoria
  try {
    records = sanitizeRecords(JSON.parse(localStorage.getItem(RECORDS_KEY)));
  } catch (e) { /* almacenamiento no disponible o datos corruptos */ }
}

function saveRecords() {
  try {
    localStorage.setItem(RECORDS_KEY, JSON.stringify(records));
    unsavedRecords = false;
  } catch (e) {
    unsavedRecords = true; // almacenamiento no disponible o lleno
  }
}

function updateStats() {
  records.bestCombo = Math.max(records.bestCombo, maxCombo);
  records.maxLines = Math.max(records.maxLines, lines);
}

function qualifies(points) {
  const { top } = records;
  return points > 0 && (top.length < MAX_RECORDS || points > top[top.length - 1].score);
}

// el sort es estable: en empate, la puntuación más antigua queda arriba
function withEntry(top, entry) {
  return [...top, entry].sort((a, b) => b.score - a.score).slice(0, MAX_RECORDS);
}

// combo = piezas consecutivas que limpian líneas
function registerCombo(cleared) {
  combo = cleared ? combo + 1 : 0;
  maxCombo = Math.max(maxCombo, combo);
}

function createRow(cellTag, values) {
  const tr = document.createElement('tr');
  for (const value of values) {
    const cell = document.createElement(cellTag);
    cell.textContent = value; // nunca innerHTML: el nombre lo escribe el jugador
    tr.appendChild(cell);
  }
  return tr;
}

function renderRecords(container, top, highlight) {
  container.textContent = '';
  if (top.length) {
    const table = document.createElement('table');
    table.className = 'records-table';
    table.appendChild(createRow('th', ['#', 'Nombre', 'Puntos', 'Líneas', 'Nivel']));
    top.forEach((entry, i) => {
      const row = createRow('td', [i + 1, entry.name, entry.score.toLocaleString(), entry.lines, entry.level]);
      if (entry === highlight) row.className = 'highlight';
      table.appendChild(row);
    });
    container.appendChild(table);
  } else {
    const empty = document.createElement('p');
    empty.textContent = 'Sin récords todavía';
    container.appendChild(empty);
  }
  const stats = document.createElement('p');
  stats.textContent = `Mejor combo: ${records.bestCombo} · Líneas máximas: ${records.maxLines}`;
  container.appendChild(stats);
}

function renderGameOverRecords() {
  if (pendingEntry) {
    pendingEntry.name = nameInput.value || '...';
    renderRecords(gameoverTable, withEntry(records.top, pendingEntry), pendingEntry);
  } else {
    renderRecords(gameoverTable, records.top, savedEntry);
  }
  recordForm.classList.toggle('hidden', !pendingEntry);
  recordMsg.classList.toggle('hidden', !pendingEntry && !savedEntry);
}

function showGameOverRecords() {
  loadRecords();
  updateStats();
  saveRecords();
  savedEntry = null;
  pendingEntry = qualifies(score)
    ? { name: '', score, lines, level, date: new Date().toISOString() }
    : null;
  nameInput.value = '';
  renderGameOverRecords();
  gameoverRecords.classList.remove('hidden');
  if (pendingEntry) nameInput.focus();
}

function submitRecord(e) {
  e.preventDefault();
  if (!pendingEntry) return;
  loadRecords();
  savedEntry = { ...pendingEntry, name: nameInput.value.trim() || 'Anónimo' };
  pendingEntry = null;
  records.top = withEntry(records.top, savedEntry);
  if (!records.top.includes(savedEntry)) savedEntry = null; // otra pestaña llenó el top
  updateStats(); // por si se borraron los récords antes de guardar
  saveRecords();
  nameInput.blur();
  renderGameOverRecords();
}

function resetRecords() {
  if (!confirm('¿Borrar todos los récords?')) return;
  records = emptyRecords();
  savedEntry = null;
  saveRecords();
  renderRecords(startRecords, records.top);
  if (gameOver) renderGameOverRecords();
}

// estado limpio al empezar o reiniciar una partida
function resetRecordsState() {
  combo = 0;
  maxCombo = 0;
  pendingEntry = null;
  savedEntry = null;
  nameInput.blur();
  gameoverRecords.classList.add('hidden');
}

function showStartScreen() {
  loadRecords();
  renderRecords(startRecords, records.top);
  startScreen.classList.remove('hidden');
}

recordForm.addEventListener('submit', submitRecord);
nameInput.addEventListener('keydown', e => {
  // una tecla de juego mantenida al terminar la partida no debe escribir en el campo
  if (e.repeat && e.key.length === 1) e.preventDefault();
});
nameInput.addEventListener('input', () => {
  // las pulsaciones de Space que siguen al game over no deben llenar el campo
  nameInput.value = nameInput.value.trimStart();
  renderGameOverRecords();
});
playBtn.addEventListener('click', () => {
  playBtn.blur(); // evita que Space (caída) active el botón
  startScreen.classList.add('hidden');
  init();
});
restartBtn.addEventListener('click', () => restartBtn.blur());
for (const btn of resetRecordsBtns) {
  btn.addEventListener('click', () => {
    btn.blur();
    resetRecords();
  });
}

document.addEventListener('keydown', e => {
  if (e.target.matches?.('input[type="text"], textarea')) return; // escribiendo el nombre
  if (!current && e.code !== 'KeyT') return; // pantalla de inicio: aún no hay partida
  if (e.code === 'KeyP') { togglePause(); return; }
  if (e.code === 'KeyT') { toggleTheme(); return; }
  if (paused || gameOver) return;
  switch (e.code) {
    case 'ArrowLeft':
      if (!collide(current.shape, current.x - 1, current.y)) current.x--;
      break;
    case 'ArrowRight':
      if (!collide(current.shape, current.x + 1, current.y)) current.x++;
      break;
    case 'ArrowDown':
      softDrop();
      break;
    case 'ArrowUp':
    case 'KeyX':
      tryRotate();
      break;
    case 'Space':
      e.preventDefault();
      hardDrop();
      break;
  }
  updateHUD();
});

restartBtn.addEventListener('click', init);
themeBtn.addEventListener('click', () => {
  toggleTheme();
  themeBtn.blur(); // evita que Space (caída) active el botón
});

let savedTheme = null;
try { savedTheme = localStorage.getItem(THEME_KEY); } catch (e) { /* ignorar */ }
setTheme(savedTheme === 'light' ? 'light' : 'dark', false);

showStartScreen(); // la partida empieza al pulsar Jugar
