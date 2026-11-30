'use strict';

const {
  MAX_NAME_LENGTH,
  ROOM_CODE_LENGTH,
  ROUND_SECONDS_MIN,
  ROUND_SECONDS_MAX,
  ROUND_SECONDS_STEP,
  ROUNDS_PER_PLAYER_MIN,
  ROUNDS_PER_PLAYER_MAX,
  DRAW_MAX_POINTS_PER_BATCH,
  DRAW_MIN_WIDTH,
  DRAW_MAX_WIDTH,
  DRAW_MAX_PAYLOAD_BYTES,
} = require('./config');

const CODE_PATTERN = new RegExp(`^[A-Z0-9]{${ROOM_CODE_LENGTH}}$`);
const COLOR_PATTERN = /^#[0-9a-f]{6}$/;

function normalizeName(value) {
  if (typeof value !== 'string') return null;
  const name = value.trim().replace(/\s+/g, ' ');
  return name.length > 0 && name.length <= MAX_NAME_LENGTH ? name : null;
}

function normalizeCode(value) {
  if (typeof value !== 'string') return null;
  const code = value.trim().toUpperCase();
  return CODE_PATTERN.test(code) ? code : null;
}

function isRoundNumber(value) {
  return Number.isSafeInteger(value) && value >= 1;
}

function normalizeRoundSeconds(value) {
  if (!Number.isSafeInteger(value)) return null;
  if (value < ROUND_SECONDS_MIN || value > ROUND_SECONDS_MAX) return null;
  if ((value - ROUND_SECONDS_MIN) % ROUND_SECONDS_STEP !== 0) return null;
  return value;
}

function normalizeRoundsPerPlayer(value) {
  if (!Number.isSafeInteger(value)) return null;
  return value >= ROUNDS_PER_PLAYER_MIN && value <= ROUNDS_PER_PLAYER_MAX ? value : null;
}

function normalizeColor(value) {
  if (typeof value !== 'string') return null;
  const color = value.trim().toLowerCase();
  return COLOR_PATTERN.test(color) ? color : null;
}

function normalizeWidth(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return value >= DRAW_MIN_WIDTH && value <= DRAW_MAX_WIDTH ? value : null;
}

function normalizePoint(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const { x, y } = value;
  if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || x > 1 || y < 0 || y > 1) return null;
  return { x: Math.round(x * 10000) / 10000, y: Math.round(y * 10000) / 10000 };
}

// Vrátí sanitizovaný tah nebo null. Guma.barva se na serveru vždy sjednotí.
function parseStroke(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null;
  const { round, strokeId, points, color, width, erase } = payload;
  if (!isRoundNumber(round) || !Number.isSafeInteger(strokeId) || strokeId < 1) return null;
  if (!Array.isArray(points) || points.length < 1 || points.length > DRAW_MAX_POINTS_PER_BATCH) return null;
  if (typeof erase !== 'boolean') return null;

  const cleanColor = erase ? '#000000' : normalizeColor(color);
  const cleanWidth = normalizeWidth(width);
  if (!cleanColor || !cleanWidth) return null;

  const cleanPoints = [];
  for (const point of points) {
    const cleanPoint = normalizePoint(point);
    if (!cleanPoint) return null;
    cleanPoints.push(cleanPoint);
  }

  const size = Buffer.byteLength(JSON.stringify(payload), 'utf8');
  if (size > DRAW_MAX_PAYLOAD_BYTES) return null;

  return { round, strokeId, points: cleanPoints, color: cleanColor, width: cleanWidth, erase };
}

module.exports = {
  normalizeName,
  normalizeCode,
  isRoundNumber,
  normalizeRoundSeconds,
  normalizeRoundsPerPlayer,
  normalizeColor,
  normalizeWidth,
  normalizePoint,
  parseStroke,
};
