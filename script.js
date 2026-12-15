const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");

const scoreElement = document.getElementById("score");
const highScoreElement = document.getElementById("highScore");
const messageElement = document.getElementById("message");
const startBtn = document.getElementById("startBtn");
const restartBtn = document.getElementById("restartBtn");
const soundBtn = document.getElementById("soundBtn");
const playerNameInput = document.getElementById("playerName");
const leaderboardList = document.getElementById("leaderboardList");
const leaderboard = document.querySelector(".leaderboard");
const leaderboardHandle = document.getElementById("leaderboardHandle");

const gridSize = 20;
const tileCount = canvas.width / gridSize;

const AudioContextClass = window.AudioContext || window.webkitAudioContext;
let audioContext = null;
let soundEnabled = true;
let snake;
let foods = [];
let direction;
let nextDirection;
let score;
let gameRunning = false;
let gameLoop = null;
let leaderboardDrag = null;

let highScore = Number(localStorage.getItem("snakeHighScore")) || 0;
highScoreElement.textContent = highScore;

function getLeaderboard() {
  try {
    const savedScores = JSON.parse(localStorage.getItem("kingSnakeLeaderboard") || "[]");
    if (!Array.isArray(savedScores)) return [];
    const scoresByName = new Map();
    savedScores.forEach((entry) => {
      if (!entry || typeof entry.name !== "string" ||
          !Number.isFinite(entry.score) || entry.score < 0) return;

      const name = entry.name.trim().slice(0, 12);
      if (!name) return;
      const key = name.toLowerCase();
      const existing = scoresByName.get(key);
      if (!existing || entry.score > existing.score) {
        scoresByName.set(key, { name, score: entry.score });
      }
    });
    return Array.from(scoresByName.values());
  } catch (error) {
    console.warn("Could not read The snake leaderboard:", error);
    return [];
  }
}

function renderLeaderboard() {
  const scores = getLeaderboard()
    .sort((a, b) => b.score - a.score)
    .slice(0, 5);
  leaderboardList.replaceChildren();

  if (scores.length === 0) {
    const emptyItem = document.createElement("li");
    emptyItem.textContent = "Play a game to set the first score!";
    leaderboardList.appendChild(emptyItem);
    return;
  }

  scores.forEach((entry) => {
    const item = document.createElement("li");
    const name = document.createElement("span");
    const value = document.createElement("strong");
    name.textContent = scores[0] === entry ? `👑 ${entry.name}` : entry.name;
    value.textContent = entry.score;
    item.append(name, value);
    leaderboardList.appendChild(item);
  });
}

function saveLeaderboardScore() {
  const scores = getLeaderboard();
  let name = playerNameInput.value.trim().slice(0, 12);
  if (!name) {
    let suffix = Math.floor(1000 + Math.random() * 9000);
    name = `Player${suffix}`;
    while (scores.some((entry) => entry.name.toLowerCase() === name.toLowerCase())) {
      suffix = suffix >= 9999 ? 1000 : suffix + 1;
      name = `Player${suffix}`;
    }
  }

  const existing = scores.find((entry) => entry.name.toLowerCase() === name.toLowerCase());
  if (existing) {
    existing.score = Math.max(existing.score, score);
  } else {
    scores.push({ name, score });
  }
  scores.sort((a, b) => b.score - a.score);

  try {
    localStorage.setItem("kingSnakeLeaderboard", JSON.stringify(scores.slice(0, 5)));
  } catch (error) {
    console.warn("Could not save The snake leaderboard:", error);
  }
  renderLeaderboard();
}

function playTone(frequency, duration, delay = 0, volume = 0.08) {
  if (!soundEnabled || !AudioContextClass) return;

  audioContext = audioContext || new AudioContextClass();
  if (audioContext.state === "suspended") {
    audioContext.resume().catch((error) => {
      console.warn("Could not resume game audio:", error);
    });
  }

  const startAt = audioContext.currentTime + delay;
  const oscillator = audioContext.createOscillator();
  const gain = audioContext.createGain();
  oscillator.type = "square";
  oscillator.frequency.setValueAtTime(frequency, startAt);
  gain.gain.setValueAtTime(0.001, startAt);
  gain.gain.exponentialRampToValueAtTime(volume, startAt + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.001, startAt + duration);
  oscillator.connect(gain);
  gain.connect(audioContext.destination);
  oscillator.start(startAt);
  oscillator.stop(startAt + duration);
}

function playSound(name) {
  const sounds = {
    start: [[523, 0.1, 0], [659, 0.1, 0.1], [784, 0.16, 0.2]],
    eat: [[880, 0.08, 0], [1175, 0.1, 0.07]],
    gameOver: [[392, 0.14, 0], [311, 0.16, 0.14], [196, 0.24, 0.3]]
  };

  (sounds[name] || []).forEach(([frequency, duration, delay]) => {
    playTone(frequency, duration, delay);
  });
}

function startGame() {
  clearInterval(gameLoop);

  snake = [
    { x: 10, y: 10 },
    { x: 9, y: 10 },
    { x: 8, y: 10 }
  ];
  foods = [];
  for (let i = 0; i < 3; i++) createFood();
  direction = { x: 1, y: 0 };
  nextDirection = { x: 1, y: 0 };
  score = 0;
  scoreElement.textContent = score;
  gameRunning = true;

  messageElement.textContent = "Good luck!";
  startBtn.textContent = "Playing...";
  playSound("start");
  drawGame();
  gameLoop = setInterval(updateGame, 170);
}

function createFood() {
  const availableTiles = [];
  const wallMargin = 2;
  for (let y = wallMargin; y < tileCount - wallMargin; y++) {
    for (let x = wallMargin; x < tileCount - wallMargin; x++) {
      const occupiedBySnake = snake.some((part) => part.x === x && part.y === y);
      const occupiedByFood = foods.some((part) => part.x === x && part.y === y);
      if (!occupiedBySnake && !occupiedByFood) availableTiles.push({ x, y });
    }
  }

  if (availableTiles.length === 0) return;
  foods.push(availableTiles[Math.floor(Math.random() * availableTiles.length)]);
}

function updateGame() {
  direction = nextDirection;

  const head = {
    x: snake[0].x + direction.x,
    y: snake[0].y + direction.y
  };

  if (head.x < 0 || head.x >= tileCount || head.y < 0 || head.y >= tileCount) {
    endGame();
    return;
  }

  const foodIndex = foods.findIndex((part) => part.x === head.x && part.y === head.y);
  const eatingFood = foodIndex !== -1;
  const bodyToCheck = eatingFood ? snake : snake.slice(0, -1);

  if (bodyToCheck.some((part) => part.x === head.x && part.y === head.y)) {
    endGame();
    return;
  }

  snake.unshift(head);

  if (eatingFood) {
    foods.splice(foodIndex, 1);
    playSound("eat");
    score += 10;
    scoreElement.textContent = score;

    if (score > highScore) {
      highScore = score;
      highScoreElement.textContent = highScore;
      localStorage.setItem("snakeHighScore", highScore);
    }
    createFood();
  } else {
    snake.pop();
  }

  drawGame();
}

function drawGame() {
  ctx.fillStyle = "#83bd54";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = "#ff4141";
  foods.forEach((food) => {
    ctx.beginPath();
    ctx.arc(
      food.x * gridSize + gridSize / 2,
      food.y * gridSize + gridSize / 2,
      gridSize / 2 - 2,
      0,
      Math.PI * 2
    );
    ctx.fill();
  });

  const head = snake[0];
  const centerOf = (part) => ({
    x: part.x * gridSize + gridSize / 2,
    y: part.y * gridSize + gridSize / 2
  });
  const bodyPath = new Path2D();
  const firstPoint = centerOf(snake[0]);
  bodyPath.moveTo(firstPoint.x, firstPoint.y);
  snake.slice(1).forEach((part) => {
    const point = centerOf(part);
    bodyPath.lineTo(point.x, point.y);
  });

  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = "#000000";
  ctx.lineWidth = 20;
  ctx.stroke(bodyPath);
  ctx.save();
  ctx.shadowColor = "rgba(255, 255, 255, 0.8)";
  ctx.shadowBlur = 12;
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 15;
  ctx.stroke(bodyPath);
  ctx.restore();

  const headCenter = centerOf(head);
  ctx.beginPath();
  ctx.arc(headCenter.x, headCenter.y, 9, 0, Math.PI * 2);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.strokeStyle = "#000000";
  ctx.lineWidth = 2;
  ctx.stroke();

  const crownX = head.x * gridSize + 3;
  const crownY = head.y * gridSize - 4;
  ctx.fillStyle = "#ffd700";
  ctx.strokeStyle = "#000000";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(crownX, crownY + 3);
  ctx.lineTo(crownX + 1, crownY - 2);
  ctx.lineTo(crownX + 4, crownY + 1);
  ctx.lineTo(crownX + 7, crownY - 4);
  ctx.lineTo(crownX + 10, crownY + 1);
  ctx.lineTo(crownX + 13, crownY - 2);
  ctx.lineTo(crownX + 14, crownY + 3);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillRect(crownX, crownY + 3, 14, 3);
  ctx.strokeRect(crownX, crownY + 3, 14, 3);

  ctx.fillStyle = "#101820";
  [[5, 5], [13, 5]].forEach(([offsetX, offsetY]) => {
    ctx.beginPath();
    ctx.arc(
      head.x * gridSize + offsetX,
      head.y * gridSize + offsetY,
      2,
      0,
      Math.PI * 2
    );
    ctx.fill();
  });
}

function endGame() {
  if (!gameRunning) return;
  clearInterval(gameLoop);
  gameRunning = false;
  saveLeaderboardScore();
  playSound("gameOver");
  messageElement.textContent = "Game Over!";
  startBtn.textContent = "Play Again";
  drawGame();
}

function changeDirection(newDirection) {
  if (!gameRunning) return;
  if (newDirection.x === -direction.x && newDirection.y === -direction.y) return;
  if (newDirection.x === nextDirection.x && newDirection.y === nextDirection.y) return;
  nextDirection = newDirection;
}

leaderboardHandle.addEventListener("pointerdown", (event) => {
  if (!window.matchMedia("(min-width: 1000px)").matches || event.button !== 0) return;

  const bounds = leaderboard.getBoundingClientRect();
  leaderboardDrag = {
    offsetX: event.clientX - bounds.left,
    offsetY: event.clientY - bounds.top
  };
  leaderboard.style.right = "auto";
  leaderboard.style.left = `${bounds.left}px`;
  leaderboard.style.top = `${bounds.top}px`;
  leaderboard.style.transform = "none";
  leaderboardHandle.setPointerCapture(event.pointerId);
});

leaderboardHandle.addEventListener("pointermove", (event) => {
  if (!leaderboardDrag) return;

  const maxLeft = window.innerWidth - leaderboard.offsetWidth;
  const maxTop = window.innerHeight - leaderboard.offsetHeight;
  const left = Math.min(Math.max(0, event.clientX - leaderboardDrag.offsetX), maxLeft);
  const top = Math.min(Math.max(0, event.clientY - leaderboardDrag.offsetY), maxTop);
  leaderboard.style.left = `${left}px`;
  leaderboard.style.top = `${top}px`;
});

leaderboardHandle.addEventListener("pointerup", () => {
  leaderboardDrag = null;
});

leaderboardHandle.addEventListener("pointercancel", () => {
  leaderboardDrag = null;
});

document.addEventListener("keydown", (event) => {
  const activeElement = document.activeElement;
  const isEditingText = activeElement instanceof HTMLElement &&
    (activeElement.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(activeElement.tagName));
  if (isEditingText) return;

  if (event.code === "Space") {
    event.preventDefault();
    if (!gameRunning) startGame();
    return;
  }

  const directions = {
    ArrowUp: { x: 0, y: -1 },
    w: { x: 0, y: -1 },
    W: { x: 0, y: -1 },
    ArrowDown: { x: 0, y: 1 },
    s: { x: 0, y: 1 },
    S: { x: 0, y: 1 },
    ArrowLeft: { x: -1, y: 0 },
    a: { x: -1, y: 0 },
    A: { x: -1, y: 0 },
    ArrowRight: { x: 1, y: 0 },
    d: { x: 1, y: 0 },
    D: { x: 1, y: 0 }
  };

  if (directions[event.key]) {
    event.preventDefault();
    changeDirection(directions[event.key]);
  }
});

document.querySelectorAll(".control").forEach((button) => {
  button.addEventListener("click", () => {
    const directions = {
      up: { x: 0, y: -1 },
      down: { x: 0, y: 1 },
      left: { x: -1, y: 0 },
      right: { x: 1, y: 0 }
    };
    changeDirection(directions[button.dataset.direction]);
  });
});

let swipeStart = null;

canvas.addEventListener("pointerdown", (event) => {
  swipeStart = { x: event.clientX, y: event.clientY };
  canvas.setPointerCapture(event.pointerId);
});

canvas.addEventListener("pointerup", (event) => {
  if (!swipeStart) return;

  const deltaX = event.clientX - swipeStart.x;
  const deltaY = event.clientY - swipeStart.y;
  swipeStart = null;

  if (Math.max(Math.abs(deltaX), Math.abs(deltaY)) < 20) return;

  if (Math.abs(deltaX) > Math.abs(deltaY)) {
    changeDirection({ x: Math.sign(deltaX), y: 0 });
  } else {
    changeDirection({ x: 0, y: Math.sign(deltaY) });
  }
});

canvas.addEventListener("pointercancel", () => {
  swipeStart = null;
});

startBtn.addEventListener("click", startGame);
restartBtn.addEventListener("click", startGame);
soundBtn.addEventListener("click", () => {
  soundEnabled = !soundEnabled;
  soundBtn.textContent = `Sound: ${soundEnabled ? "On" : "Off"}`;
  soundBtn.setAttribute("aria-pressed", String(soundEnabled));
});

renderLeaderboard();
ctx.fillStyle = "#83bd54";
ctx.fillRect(0, 0, canvas.width, canvas.height);

document.body.style.background =
  "radial-gradient(1px 1px at 25px 35px, white 99%, transparent), " +
  "radial-gradient(1px 1px at 90px 125px, #c9dcff 99%, transparent), #090f24";
  