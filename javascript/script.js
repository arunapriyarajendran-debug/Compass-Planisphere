"use strict";

const GRID_SIZE = 7;
const TOTAL_STONES = 3;
const STARTING_STEPS = 45;
const STARTING_SECONDS = 120;
const STORM_FIRST_WARNING_DELAY_SECONDS = 12;
const STORM_DIFFICULTY = [
  {
    warningSeconds: 5,
    durationSeconds: 10,
    intervalSeconds: 28,
    blockedRoutes: 3,
    alignmentShift: 12,
    matchTimeBonus: 5
  },
  {
    warningSeconds: 4,
    durationSeconds: 12,
    intervalSeconds: 24,
    blockedRoutes: 4,
    alignmentShift: 16,
    matchTimeBonus: 8
  },
  {
    warningSeconds: 3,
    durationSeconds: 14,
    intervalSeconds: 20,
    blockedRoutes: 5,
    alignmentShift: 20,
    matchTimeBonus: 12
  },
  {
    warningSeconds: 2,
    durationSeconds: 16,
    intervalSeconds: 18,
    blockedRoutes: 6,
    alignmentShift: 24,
    matchTimeBonus: 15
  },
  {
    warningSeconds: 2,
    durationSeconds: 18,
    intervalSeconds: 16,
    blockedRoutes: 7,
    alignmentShift: 28,
    matchTimeBonus: 18
  }
];
const FINAL_PORTAL_PATTERN = "polaris";
const START = { x: 3, y: 3 };
const DIRECTIONS = {
  north: { x: 0, y: -1 },
  east: { x: 1, y: 0 },
  south: { x: 0, y: 1 },
  west: { x: -1, y: 0 }
};
const KEY_DIRECTIONS = {
  ArrowUp: "north",
  w: "north",
  W: "north",
  ArrowRight: "east",
  d: "east",
  D: "east",
  ArrowDown: "south",
  s: "south",
  S: "south",
  ArrowLeft: "west",
  a: "west",
  A: "west"
};

const gridElement = document.querySelector("#map-grid");
const messageElement = document.querySelector("#game-message");
const needleElement = document.querySelector("#compass-needle");
const compassElement = document.querySelector("#compass");
const directionElement = document.querySelector("#compass-title");
const azimuthElement = document.querySelector("#azimuth-value");
const starWheelElement = document.querySelector("#star-wheel");
const wheelRotationElement = document.querySelector("#wheel-rotation");
const wheelAngleInput = document.querySelector("#wheel-angle");
const patternButtons = Array.from(document.querySelectorAll("[data-pattern]"));
const alignmentInstructionElement = document.querySelector("#alignment-instruction");
const alignmentAngleElement = document.querySelector("#alignment-angle");
const alignmentToleranceElement = document.querySelector("#alignment-tolerance");
const stormAlignmentOffsetElement = document.querySelector("#storm-alignment-offset");
const alignmentStatusElement = document.querySelector("#alignment-status");
const scoreElement = document.querySelector("#score-value");
const levelElement = document.querySelector("#level-value");
const targetScoreElement = document.querySelector("#target-score");
const scoreTrackElement = document.querySelector("#score-track");
const scoreProgressElement = document.querySelector("#score-progress");
const comboElement = document.querySelector("#combo-value");
const stoneCountElement = document.querySelector("#stone-count");
const stoneTrackElement = document.querySelector("#stone-track");
const stepsElement = document.querySelector("#steps-left");
const coordinateElement = document.querySelector("#coordinate");
const resetButton = document.querySelector("#reset-button");
const victoryScreenElement = document.querySelector("#victory-screen");
const finalScoreElement = document.querySelector("#final-score");
const victoryRestartButton = document.querySelector("#victory-restart");
const timerElement = document.querySelector("#timer-remaining");
const stormStatusElement = document.querySelector("#storm-event-status");
const movementButtons = Array.from(document.querySelectorAll("[data-direction]"));
const wheelTurnButtons = Array.from(document.querySelectorAll("[data-wheel-turn]"));
const LEVEL_TOLERANCES = [6, 4, 2, 1, 1];
const LEVEL_SCORE_TARGETS = [100, 225, 375, 550, 750];
const FINAL_LEVEL = LEVEL_SCORE_TARGETS.length;
const MATCH_REWARD = 100;
const PERFECT_ALIGNMENT_BONUS = 50;
const COMBO_REWARD = 25;

let player = { ...START };
let stones = [];
let stepsLeft = STARTING_STEPS;
let gameOver = false;
let wheelRotation = 0;
let dragAngle = null;
let activePattern = "mariner";
let currentLevel = 1;
let score = 0;
let comboStreak = 0;
let timeRemaining = STARTING_SECONDS;
let timerDeadline = 0;
let timerInterval = null;
let stormPhase = "calm";
let nextStormAt = 0;
let stormEndsAt = 0;
let stormOffset = 0;
let stormDifficultyLevel = 1;
let lastStormStatusText = "";
const blockedRouteKeys = new Set();
const matchedPatterns = new Set();

function normalizeAngle(angle) {
  return (angle % 360 + 360) % 360;
}

function stormDifficultyForLevel(level) {
  return STORM_DIFFICULTY[level - 1];
}

function renderCountdown() {
  const minutes = Math.floor(timeRemaining / 60);
  const seconds = timeRemaining % 60;
  timerElement.textContent = `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  timerElement.classList.toggle("is-low", timeRemaining <= 20);
}

function stopCountdown() {
  if (timerInterval !== null) {
    window.clearInterval(timerInterval);
    timerInterval = null;
  }
}

function countdownExpired() {
  if (!gameOver && timerDeadline > 0 && timerDeadline <= performance.now()) {
    finishGame(false, "timer");
    return true;
  }
  return gameOver;
}

function updateCountdown() {
  const remainingMilliseconds = Math.max(0, timerDeadline - performance.now());
  const nextTimeRemaining = Math.ceil(remainingMilliseconds / 1000);
  if (nextTimeRemaining !== timeRemaining) {
    timeRemaining = nextTimeRemaining;
    renderCountdown();
  }
  if (remainingMilliseconds === 0) {
    finishGame(false, "timer");
    return;
  }
  updateStormWatch(performance.now());
}

function startCountdown() {
  stopCountdown();
  timeRemaining = STARTING_SECONDS;
  timerDeadline = performance.now() + STARTING_SECONDS * 1000;
  renderCountdown();
  timerInterval = window.setInterval(updateCountdown, 250);
}

function formatStormTime(milliseconds) {
  const seconds = Math.max(0, Math.ceil(milliseconds / 1000));
  return `00:${String(seconds).padStart(2, "0")}`;
}

function renderStormStatus(now) {
  let statusText;
  if (stormPhase === "paused") {
    statusText = "Storm watch paused · routes open";
  } else if (stormPhase === "active") {
    const routeStatus = blockedRouteKeys.size
      ? `${blockedRouteKeys.size} route${blockedRouteKeys.size === 1 ? "" : "s"} closed`
      : "routes cleared by combo";
    statusText = `Level ${stormDifficultyLevel} storm · ${routeStatus} · ${formatStormTime(stormEndsAt - now)}`;
  } else if (stormPhase === "warning") {
    statusText = `Level ${currentLevel} storm warning · ${formatStormTime(nextStormAt - now)}`;
  } else {
    statusText = `Calm waters · storm in ${formatStormTime(nextStormAt - now)}`;
  }

  if (statusText !== lastStormStatusText) {
    stormStatusElement.querySelector("span").textContent = statusText;
    lastStormStatusText = statusText;
  }
  stormStatusElement.dataset.phase = stormPhase === "paused" ? "calm" : stormPhase;
  stormStatusElement.classList.toggle("is-warning", stormPhase === "warning");
  stormStatusElement.classList.toggle("is-active", stormPhase === "active");
}

function resetStormWatch() {
  blockedRouteKeys.clear();
  stormPhase = "calm";
  stormEndsAt = 0;
  stormOffset = 0;
  stormDifficultyLevel = currentLevel;
  nextStormAt = performance.now() + (
    STORM_FIRST_WARNING_DELAY_SECONDS + stormDifficultyForLevel(currentLevel).warningSeconds
  ) * 1000;
  lastStormStatusText = "";
  renderStormStatus(performance.now());
}

function pauseStormWatch() {
  blockedRouteKeys.clear();
  stormPhase = "paused";
  stormEndsAt = 0;
  stormOffset = 0;
  nextStormAt = 0;
  renderStormStatus(performance.now());
}

function startDeclinationStorm(now) {
  stormPhase = "active";
  stormDifficultyLevel = currentLevel;
  const difficulty = stormDifficultyForLevel(stormDifficultyLevel);
  stormEndsAt = now + difficulty.durationSeconds * 1000;
  stormOffset = matchedPatterns.size < patternButtons.length
    ? (Math.random() < 0.5 ? -1 : 1) * difficulty.alignmentShift
    : 0;
  blockedRouteKeys.clear();
  createStormBlockedRoutes(difficulty.blockedRoutes).forEach((routeKey) => blockedRouteKeys.add(routeKey));
  renderMap();
  updatePatternStatus(false, false);
  if (stormOffset !== 0) {
    const patternName = patternButtons.find((button) => button.dataset.pattern === activePattern)
      .querySelector(".pattern-name").textContent;
    const offsetText = `${stormOffset > 0 ? "+" : ""}${stormOffset}°`;
    alignmentStatusElement.textContent = activePattern === FINAL_PORTAL_PATTERN
      ? stormDifficultyLevel === FINAL_LEVEL
        ? `Level ${FINAL_LEVEL} portal storm shifts the ${patternName} by ${offsetText}. Align within ±${LEVEL_TOLERANCES[FINAL_LEVEL - 1]}° to open it for +${difficulty.matchTimeBonus}s.`
        : `The ${patternName} needs a Level ${FINAL_LEVEL} storm. Current surge shifts it by ${offsetText}.`
      : `Level ${stormDifficultyLevel} storm shifts ${patternName} by ${offsetText}. Re-align for +${difficulty.matchTimeBonus}s.`;
  }
  messageElement.textContent = `Level ${stormDifficultyLevel} storm closes ${blockedRouteKeys.size} sea lanes for ${difficulty.durationSeconds}s.`;
}

function reopenStormRoutesForCombo(combo) {
  if (stormPhase !== "active" || combo <= 0 || blockedRouteKeys.size === 0) return 0;

  const routesReopened = Math.min(combo, blockedRouteKeys.size);
  Array.from(blockedRouteKeys).slice(0, routesReopened).forEach((routeKey) => {
    blockedRouteKeys.delete(routeKey);
  });
  renderMap();
  renderStormStatus(performance.now());
  return routesReopened;
}

function updateStormWatch(now) {
  if (gameOver || stormPhase === "paused") return;

  if (
    stormPhase === "calm" &&
    now >= nextStormAt - stormDifficultyForLevel(currentLevel).warningSeconds * 1000
  ) {
    stormPhase = "warning";
    messageElement.textContent = `Level ${currentLevel} declination storm forming. Prepare for shifted bearings and closed sea lanes.`;
  }

  if (stormPhase === "warning" && now >= nextStormAt) {
    startDeclinationStorm(now);
  } else if (stormPhase === "active" && now >= stormEndsAt) {
    const challengeShifted = stormOffset !== 0;
    blockedRouteKeys.clear();
    stormPhase = "calm";
    stormOffset = 0;
    nextStormAt = now + stormDifficultyForLevel(currentLevel).intervalSeconds * 1000;
    renderMap();
    updatePatternStatus(false, false);
    if (challengeShifted && matchedPatterns.size < patternButtons.length) {
      alignmentStatusElement.textContent = activePattern === FINAL_PORTAL_PATTERN && currentLevel === FINAL_LEVEL
        ? `The Level ${FINAL_LEVEL} front passed. The Polaris Crown awaits the next portal storm.`
        : "The magnetic front has passed. Constellation bearings are steady again.";
    }
    messageElement.textContent = "The magnetic front has passed. All sea lanes are open again.";
  }

  renderStormStatus(now);
}

function extendCountdown(seconds) {
  if (seconds <= 0 || gameOver || timerInterval === null) return;
  timerDeadline += seconds * 1000;
  timeRemaining = Math.ceil(Math.max(0, timerDeadline - performance.now()) / 1000);
  renderCountdown();
}

function patternTargetRotation() {
  const targetStar = starWheelElement.querySelector(`.pattern-${activePattern} .target-star`);
  const x = Number(targetStar.getAttribute("cx")) - 50;
  const northOffset = 50 - Number(targetStar.getAttribute("cy"));
  const starBearing = normalizeAngle(Math.atan2(x, northOffset) * (180 / Math.PI));
  return normalizeAngle(-starBearing + stormOffset);
}

function updatePatternStatus(announceSelection = false, allowMatch = true) {
  const targetRotation = patternTargetRotation();
  const alignmentTolerance = LEVEL_TOLERANCES[currentLevel - 1];
  const currentScoreTarget = LEVEL_SCORE_TARGETS[currentLevel - 1];
  const activeButton = patternButtons.find((button) => button.dataset.pattern === activePattern);
  const patternName = activeButton.querySelector(".pattern-name").textContent;
  const isMatched = matchedPatterns.has(activePattern);
  const isFinalPortal = activePattern === FINAL_PORTAL_PATTERN;
  const portalStormReady = !isFinalPortal || (
    stormPhase === "active" && stormDifficultyLevel === FINAL_LEVEL
  );
  const angleDifference = (wheelRotation - targetRotation + 540) % 360 - 180;
  const isAligned = Math.abs(angleDifference) <= alignmentTolerance;
  const newlyMatched = allowMatch && !gameOver && !isMatched && portalStormReady && isAligned;
  let matchMessage = "";

  if (newlyMatched) {
    matchedPatterns.add(activePattern);
    starWheelElement.querySelector(`.pattern-${activePattern}`).classList.add("is-open");
    comboStreak += 1;
    const stormRoutesReopened = reopenStormRoutesForCombo(comboStreak);
    const comboTimeBonus = Math.max(0, comboStreak - 1) * 5;
    const stormTimeBonus = stormPhase === "active"
      ? stormDifficultyForLevel(stormDifficultyLevel).matchTimeBonus
      : 0;
    const timeBonus = comboTimeBonus + stormTimeBonus;
    extendCountdown(timeBonus);
    const precisionBonus = Math.round(
      PERFECT_ALIGNMENT_BONUS * Math.max(0, 1 - Math.abs(angleDifference) / alignmentTolerance)
    );
    const comboBonus = Math.max(0, comboStreak - 1) * COMBO_REWARD;
    const reward = MATCH_REWARD + precisionBonus + comboBonus;
    score += reward;
    scoreElement.textContent = String(score);
    comboElement.textContent = `${comboStreak}x`;

    const rewardParts = ["100 base"];
    if (precisionBonus) rewardParts.push(`${precisionBonus} precision`);
    if (comboBonus) rewardParts.push(`${comboBonus} combo (${comboStreak}x)`);

    const nextButton = patternButtons.find((button) => !matchedPatterns.has(button.dataset.pattern));
    const targetReached = score >= currentScoreTarget;
    if (targetReached && nextButton && currentLevel < LEVEL_SCORE_TARGETS.length) {
      currentLevel += 1;
      activePattern = nextButton.dataset.pattern;
    }

    const rewardText = `+${reward} pts (${rewardParts.join(" + ")})`;
    const timeBonusParts = [];
    if (stormTimeBonus) timeBonusParts.push(`${stormTimeBonus}s storm bonus`);
    if (comboTimeBonus) timeBonusParts.push(`${comboTimeBonus}s combo bonus`);
    const bonusMessages = [];
    if (timeBonusParts.length) bonusMessages.push(`${timeBonusParts.join(" + ")} added to the clock`);
    if (stormRoutesReopened) {
      bonusMessages.push(`${stormRoutesReopened} storm route${stormRoutesReopened === 1 ? "" : "s"} reopened`);
    }
    const timeMessage = bonusMessages.length ? ` ${bonusMessages.join(". ")}.` : "";
    matchMessage = matchedPatterns.size === patternButtons.length
      ? `${patternName} portal activated! ${rewardText}.${timeMessage} Level ${currentLevel} complete at ${currentScoreTarget} pts. Final score: ${score}.`
      : targetReached
        ? `${patternName} portal activated! ${rewardText}.${timeMessage} Target ${currentScoreTarget} reached. Level ${currentLevel} unlocked: ${nextButton.querySelector(".pattern-name").textContent}. Storms intensify at the next front.`
        : `${patternName} portal activated! ${rewardText}.${timeMessage} Score ${score} of ${currentScoreTarget}; keep matching to progress.`;
  }

  const allMatched = matchedPatterns.size === patternButtons.length;
  const finalPortalAwaitingStorm = isFinalPortal && !portalStormReady;
  const showStormShift = stormPhase === "active" && stormOffset !== 0 && !allMatched;
  const finalPortalReady = isFinalPortal && portalStormReady;
  const nextTargetRotation = allMatched ? 0 : patternTargetRotation();
  const nextTargetAngle = Math.round(nextTargetRotation) % 360;
  const nextAlignmentTolerance = LEVEL_TOLERANCES[currentLevel - 1];
  const nextScoreTarget = LEVEL_SCORE_TARGETS[currentLevel - 1];
  const nextActiveButton = patternButtons.find((button) => button.dataset.pattern === activePattern);
  const nextPatternName = nextActiveButton.querySelector(".pattern-name").textContent;
  const scoreProgress = Math.min(100, Math.round(score / nextScoreTarget * 100));

  starWheelElement.dataset.targetPattern = activePattern;
  starWheelElement.classList.toggle("is-storm-challenge", showStormShift);
  starWheelElement.classList.toggle("is-final-portal-challenge", isFinalPortal);
  starWheelElement.classList.toggle("is-final-portal-ready", finalPortalReady);
  alignmentInstructionElement.textContent = allMatched
    ? "The Polaris Crown is open. The final sky portal challenge is complete!"
    : finalPortalAwaitingStorm
      ? `The ${nextPatternName} opens only during a Level ${FINAL_LEVEL} storm.`
    : showStormShift
      ? `Storm shift: bring the ${nextPatternName}'s brightest star to N.`
      : `Bring the ${nextPatternName}'s brightest star to N.`;
  alignmentAngleElement.textContent = allMatched ? "—" : `${String(nextTargetAngle).padStart(3, "0")}°`;
  alignmentToleranceElement.textContent = allMatched ? "—" : `±${nextAlignmentTolerance}°`;
  stormAlignmentOffsetElement.hidden = !showStormShift;
  stormAlignmentOffsetElement.textContent = showStormShift
    ? `STORM SHIFT ${stormOffset > 0 ? "+" : ""}${stormOffset}°`
    : "";
  levelElement.textContent = String(currentLevel);
  targetScoreElement.textContent = String(nextScoreTarget);
  scoreProgressElement.style.width = `${scoreProgress}%`;
  scoreTrackElement.setAttribute("aria-valuenow", String(scoreProgress));
  scoreTrackElement.setAttribute("aria-valuetext", `${score} of ${nextScoreTarget} points`);
  patternButtons.forEach((button) => {
    const selected = button === nextActiveButton;
    button.setAttribute("aria-pressed", String(selected));
    button.disabled = gameOver || allMatched || !selected;
    button.classList.toggle("is-matched", matchedPatterns.has(button.dataset.pattern));
    const name = button.querySelector(".pattern-name").textContent;
    const state = matchedPatterns.has(button.dataset.pattern)
      ? ", aligned"
      : selected ? ", current level target" : ", locked until the next level";
    button.setAttribute("aria-label", `${name} constellation${state}`);
  });
  wheelTurnButtons.forEach((button) => {
    button.disabled = gameOver;
  });
  wheelAngleInput.disabled = gameOver;
  starWheelElement.setAttribute("aria-disabled", String(gameOver));

  if (matchMessage) {
    alignmentStatusElement.textContent = matchMessage;
  } else if (finalPortalAwaitingStorm) {
    alignmentStatusElement.textContent = isAligned
      ? `${nextPatternName} aligned. Wait for a Level ${FINAL_LEVEL} storm to open the sky portal.`
      : `Final portal challenge: align within ±${nextAlignmentTolerance}° during a Level ${FINAL_LEVEL} storm.`;
  } else if (announceSelection) {
    alignmentStatusElement.textContent = matchedPatterns.has(activePattern)
      ? `${nextPatternName} is already aligned. ${matchedPatterns.size} of ${patternButtons.length} constellations matched.`
      : `Level ${currentLevel}: reach ${nextScoreTarget} points; rotate to ${String(nextTargetAngle).padStart(3, "0")}° within ±${nextAlignmentTolerance}°.`;
  }
}

function setWheelRotation(angle, allowMatch = true) {
  if (countdownExpired()) return;
  wheelRotation = normalizeAngle(angle);
  const displayedAngle = Math.round(wheelRotation) % 360;
  starWheelElement.querySelector(".star-wheel-map").style.transform = `rotate(${wheelRotation}deg)`;
  starWheelElement.setAttribute("aria-valuenow", String(displayedAngle));
  starWheelElement.setAttribute("aria-valuetext", `${displayedAngle} degrees clockwise`);
  wheelRotationElement.textContent = `${String(displayedAngle).padStart(3, "0")}°`;
  wheelAngleInput.value = String(displayedAngle);
  updatePatternStatus(false, allowMatch);
}

function getPointerAngle(event) {
  const bounds = starWheelElement.getBoundingClientRect();
  return Math.atan2(
    event.clientY - bounds.top - bounds.height / 2,
    event.clientX - bounds.left - bounds.width / 2
  ) * (180 / Math.PI);
}

function endWheelDrag() {
  dragAngle = null;
  starWheelElement.classList.remove("is-dragging");
}

wheelTurnButtons.forEach((button) => {
  button.addEventListener("click", () => {
    setWheelRotation(wheelRotation + Number(button.dataset.wheelTurn));
  });
});

wheelAngleInput.addEventListener("input", () => {
  if (!wheelAngleInput.value || !wheelAngleInput.checkValidity()) return;
  setWheelRotation(wheelAngleInput.valueAsNumber, false);
});

wheelAngleInput.addEventListener("blur", () => {
  if (!wheelAngleInput.value) {
    wheelAngleInput.value = String(Math.round(wheelRotation) % 360);
    return;
  }
  if (!wheelAngleInput.reportValidity()) return;
  setWheelRotation(wheelAngleInput.valueAsNumber);
});

wheelAngleInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    event.preventDefault();
    wheelAngleInput.blur();
  }
});

patternButtons.forEach((button) => {
  button.addEventListener("click", () => {
    activePattern = button.dataset.pattern;
    updatePatternStatus(true);
  });
});

starWheelElement.addEventListener("pointerdown", (event) => {
  if (gameOver || event.button !== 0) return;
  event.preventDefault();
  starWheelElement.setPointerCapture(event.pointerId);
  starWheelElement.classList.add("is-dragging");
  dragAngle = getPointerAngle(event);
});

starWheelElement.addEventListener("pointermove", (event) => {
  if (dragAngle === null || !starWheelElement.hasPointerCapture(event.pointerId)) return;
  const nextAngle = getPointerAngle(event);
  const difference = (nextAngle - dragAngle + 540) % 360 - 180;
  setWheelRotation(wheelRotation + difference);
  dragAngle = nextAngle;
});

starWheelElement.addEventListener("pointerup", endWheelDrag);
starWheelElement.addEventListener("pointercancel", endWheelDrag);
starWheelElement.addEventListener("lostpointercapture", endWheelDrag);
starWheelElement.addEventListener("keydown", (event) => {
  if (gameOver) return;
  const step = event.shiftKey ? 15 : 1;
  if (event.key === "ArrowLeft") {
    setWheelRotation(wheelRotation - step);
  } else if (event.key === "ArrowRight") {
    setWheelRotation(wheelRotation + step);
  } else if (event.key === "Home") {
    setWheelRotation(0);
  } else if (event.key === "End") {
    setWheelRotation(359);
  } else {
    return;
  }
  event.preventDefault();
});

function randomCell() {
  return {
    x: Math.floor(Math.random() * GRID_SIZE),
    y: Math.floor(Math.random() * GRID_SIZE)
  };
}

function cellKey(x, y) {
  return `${x},${y}`;
}

function canReachEveryStone(blockedRoutes) {
  const visited = new Set([cellKey(player.x, player.y)]);
  const queue = [{ ...player }];

  for (let index = 0; index < queue.length; index += 1) {
    const current = queue[index];
    Object.values(DIRECTIONS).forEach((direction) => {
      const next = { x: current.x + direction.x, y: current.y + direction.y };
      const key = cellKey(next.x, next.y);
      if (
        next.x >= 0 && next.x < GRID_SIZE &&
        next.y >= 0 && next.y < GRID_SIZE &&
        !blockedRoutes.has(key) &&
        !visited.has(key)
      ) {
        visited.add(key);
        queue.push(next);
      }
    });
  }

  return stones.every((stone) => visited.has(cellKey(stone.x, stone.y)));
}

function createStormBlockedRoutes(routeCount) {
  const candidates = [];
  for (let y = 0; y < GRID_SIZE; y += 1) {
    for (let x = 0; x < GRID_SIZE; x += 1) {
      const isPlayer = player.x === x && player.y === y;
      const isStone = stones.some((stone) => stone.x === x && stone.y === y);
      if (!isPlayer && !isStone) candidates.push(cellKey(x, y));
    }
  }

  for (let index = candidates.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [candidates[index], candidates[swapIndex]] = [candidates[swapIndex], candidates[index]];
  }

  const selectedRoutes = new Set();
  for (const key of candidates) {
    if (selectedRoutes.size >= routeCount) break;
    selectedRoutes.add(key);
    if (!canReachEveryStone(selectedRoutes)) selectedRoutes.delete(key);
  }
  return selectedRoutes;
}

function createStones() {
  const chosen = [];
  while (chosen.length < TOTAL_STONES) {
    const cell = randomCell();
    const isFarEnough = Math.abs(cell.x - START.x) + Math.abs(cell.y - START.y) >= 3;
    const isUnique = !chosen.some((stone) => stone.x === cell.x && stone.y === cell.y);
    if (isFarEnough && isUnique) chosen.push(cell);
  }
  return chosen;
}

function nearestStone() {
  return stones.reduce((nearest, stone) => {
    const distance = Math.abs(stone.x - player.x) + Math.abs(stone.y - player.y);
    if (!nearest || distance < nearest.distance) return { stone, distance };
    return nearest;
  }, null);
}

function directionName(dx, dy) {
  if (dx === 0 && dy === 0) return "Right here";
  const vertical = dy < 0 ? "North" : dy > 0 ? "South" : "";
  const horizontal = dx < 0 ? "West" : dx > 0 ? "East" : "";
  return [vertical, horizontal].filter(Boolean).join(" ") || "Right here";
}

function renderMap() {
  const fragment = document.createDocumentFragment();
  for (let y = 0; y < GRID_SIZE; y += 1) {
    for (let x = 0; x < GRID_SIZE; x += 1) {
      const isPlayer = player.x === x && player.y === y;
      const isStone = stones.some((stone) => stone.x === x && stone.y === y);
      const isStormBlocked = blockedRouteKeys.has(cellKey(x, y));
      const terrain = (x * 7 + y * 11 + x * y) % 4;
      const cell = document.createElement("button");
      cell.type = "button";
      cell.className = `map-cell terrain-${terrain}`;
      cell.setAttribute("role", "gridcell");
      cell.setAttribute("aria-label", `Column ${x + 1}, row ${y + 1}${isPlayer ? ", you are here" : ""}${isStone ? ", starstone" : ""}${isStormBlocked ? ", route closed by magnetic storm" : ""}`);
      cell.setAttribute("aria-disabled", String(isStormBlocked));
      if (isPlayer) cell.classList.add("is-player");
      if (isStone) cell.classList.add("is-stone");
      if (isStormBlocked) cell.classList.add("is-storm-blocked");
      if (isPlayer && isStone) {
        cell.textContent = "✦";
      } else if (isPlayer) {
        cell.textContent = "●";
      } else if (isStone) {
        cell.textContent = "✧";
      } else if (isStormBlocked) {
        cell.textContent = "×";
      }
      cell.addEventListener("click", () => moveToCell(x, y));
      fragment.appendChild(cell);
    }
  }
  gridElement.replaceChildren(fragment);
}

function updateCompass() {
  const target = nearestStone();
  if (!target) {
    directionElement.textContent = "All stones found";
    compassElement.setAttribute("aria-label", "Compass: all starstones found");
    azimuthElement.textContent = "—";
    needleElement.style.opacity = "0";
    return;
  }

  const dx = target.stone.x - player.x;
  const dy = target.stone.y - player.y;
  const angle = normalizeAngle(Math.atan2(dx, -dy) * (180 / Math.PI));
  const heading = directionName(dx, dy);
  const azimuth = Math.round(angle) % 360;
  needleElement.style.opacity = "1";
  needleElement.style.transform = `rotate(${angle}deg)`;
  azimuthElement.textContent = `${String(azimuth).padStart(3, "0")}°`;
  directionElement.textContent = heading;
  compassElement.setAttribute("aria-label", `Compass points ${heading.toLowerCase()} toward the nearest starstone`);
}

function updateInterface() {
  const found = TOTAL_STONES - stones.length;
  stoneCountElement.textContent = String(found);
  stepsElement.textContent = String(stepsLeft);
  coordinateElement.textContent = `${String(player.x + 1).padStart(2, "0")} · ${String(player.y + 1).padStart(2, "0")}`;
  stoneTrackElement.setAttribute("aria-label", `${found} of ${TOTAL_STONES} starstones recovered`);
  Array.from(stoneTrackElement.children).forEach((segment, index) => {
    segment.classList.toggle("found", index < found);
  });
  movementButtons.forEach((button) => {
    button.disabled = gameOver;
  });
  renderMap();
  updateCompass();
}

function finishGame(won, reason = "steps") {
  if (gameOver) return;
  gameOver = true;
  stopCountdown();
  pauseStormWatch();
  updatePatternStatus();
  if (won) {
    messageElement.textContent = `Every starstone is home. You found the sea's quiet heart in ${STARTING_STEPS - stepsLeft} steps.`;
  } else if (reason === "timer") {
    messageElement.textContent = "The last grains of stardust have fallen. Start a new expedition to try again.";
  } else {
    messageElement.textContent = "Your trail has run cold. Start a new expedition and follow the needle again.";
  }
  updateInterface();
  if (won) {
    finalScoreElement.textContent = String(score);
    victoryScreenElement.hidden = false;
    victoryRestartButton.focus();
  }
}

function move(direction) {
  if (!DIRECTIONS[direction] || countdownExpired()) return;
  const vector = DIRECTIONS[direction];
  const next = { x: player.x + vector.x, y: player.y + vector.y };
  if (next.x < 0 || next.x >= GRID_SIZE || next.y < 0 || next.y >= GRID_SIZE) {
    messageElement.textContent = "The edge of the chart is near. Choose another heading.";
    return;
  }
  if (blockedRouteKeys.has(cellKey(next.x, next.y))) {
    messageElement.textContent = "A declination storm seals that route. Sail another way or wait for the front to pass.";
    return;
  }

  player = next;
  stepsLeft -= 1;
  const stoneIndex = stones.findIndex((stone) => stone.x === player.x && stone.y === player.y);
  if (stoneIndex !== -1) {
    stones.splice(stoneIndex, 1);
    messageElement.textContent = "A starstone! Its soft light joins your trail.";
  } else {
    messageElement.textContent = "The current carries you onward. Keep following the needle.";
  }

  if (stones.length === 0) {
    finishGame(true);
  } else if (stepsLeft === 0) {
    finishGame(false);
  } else {
    updateInterface();
  }
}

function moveToCell(x, y) {
  const dx = x - player.x;
  const dy = y - player.y;
  if (Math.abs(dx) + Math.abs(dy) !== 1) return;
  const direction = Object.keys(DIRECTIONS).find((name) => {
    const vector = DIRECTIONS[name];
    return vector.x === dx && vector.y === dy;
  });
  if (direction) move(direction);
}

function startExpedition() {
  victoryScreenElement.hidden = true;
  player = { ...START };
  stones = createStones();
  stepsLeft = STARTING_STEPS;
  gameOver = false;
  activePattern = "mariner";
  currentLevel = 1;
  matchedPatterns.clear();
  score = 0;
  comboStreak = 0;
  scoreElement.textContent = String(score);
  comboElement.textContent = "0x";
  startCountdown();
  resetStormWatch();
  starWheelElement.querySelectorAll(".constellation > g.is-open").forEach((pattern) => {
    pattern.classList.remove("is-open");
  });
  setWheelRotation(0);
  updatePatternStatus(true);
  messageElement.textContent = "The tide is calm. Your compass is ready.";
  updateInterface();
}

movementButtons.forEach((button) => {
  button.addEventListener("click", () => move(button.dataset.direction));
});

document.addEventListener("keydown", (event) => {
  if (event.target instanceof HTMLElement && event.target.closest("button, input, select, textarea, [role='slider']")) return;
  const direction = KEY_DIRECTIONS[event.key];
  if (!direction) return;
  event.preventDefault();
  move(direction);
});

resetButton.addEventListener("click", startExpedition);
victoryRestartButton.addEventListener("click", () => {
  startExpedition();
  resetButton.focus();
});
victoryScreenElement.addEventListener("keydown", (event) => {
  if (event.key === "Tab") {
    event.preventDefault();
    victoryRestartButton.focus();
  }
});
startExpedition();
