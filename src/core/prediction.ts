import { ARENA_RADIUS, FIXED_DT, clamp } from '../shared/constants';
import {
  BODY_RADIUS_FACTOR, EXP_CONFIG, HASTE_MULT, SLOW_MULT, SPRINT_SPEED_MULT, getTierBalance,
  type TierBalance,
} from '../shared/balance';
import type { ClientInput, PlayerSnapshot } from '../shared/types';

/**
 * Client-side movement prediction for the local fighter.
 *
/**
 * Pure math mirroring the authoritative movement rules (normal move, buffs,
 * slow, sprint tốn EXP, dash). The local fighter therefore reacts on the very
 * next animation frame instead of waiting for the next 15 Hz snapshot, while
 * reconciliation replays unacknowledged inputs from the latest authoritative
 * snapshot so any residual error is small and can be blended away smoothly.
 */
export interface LocalPrediction {
  x: number;
  y: number;
  /** Remaining predicted dash time in seconds (0 when not dashing). */
  dashLeft: number;
  dashDirX: number;
  dashDirY: number;
  lastDashSeq: number;
}

/** Cap how many unacknowledged inputs we replay (≈ 530 ms of history). */
const MAX_PENDING_REPLAY = 16;
/** Tolerance when deciding whether a locally pressed dash can still be valid. */
const DASH_ALLOW_TOLERANCE = 0.08;

export function createLocalPrediction(): LocalPrediction {
  return { x: 0, y: 0, dashLeft: 0, dashDirX: 1, dashDirY: 0, lastDashSeq: 0 };
}

export function maxDashSeqUpTo(inputs: readonly ClientInput[], ack: number): number {
  let max = 0;
  for (let i = 0; i < inputs.length; i++) {
    const inp = inputs[i]!;
    if (inp.seq <= ack && inp.dashSeq > max) max = inp.dashSeq;
  }
  return max;
}

/** Direction used when a dash is triggered (normalized stick, fallback to aim). */
export function dashDirection(inp: ClientInput): { x: number; y: number } {
  const len = Math.hypot(inp.moveX, inp.moveY);
  if (len >= 0.2) return { x: inp.moveX / len, y: inp.moveY / len };
  return { x: Math.cos(inp.aim), y: Math.sin(inp.aim) };
}

function clampArena(p: LocalPrediction, radius: number): void {
  const r = Math.hypot(p.x, p.y);
  const maxR = Math.max(0, ARENA_RADIUS - radius * BODY_RADIUS_FACTOR);
  if (r > maxR) {
    const k = maxR / r;
    p.x *= k;
    p.y *= k;
  }
}

/** Effective movement speed for a snapshot's tier, buffs and slow (không còn slow khi chém). */
export function predictedMoveSpeed(snap: PlayerSnapshot, sprinting = false): number {
  const bal = getTierBalance(snap.tier);
  let speed = bal.moveSpeed;
  if (sprinting) speed *= SPRINT_SPEED_MULT;
  if ((snap.buffs.haste ?? 0) > 0) speed *= HASTE_MULT;
  if ((snap.slow ?? 0) > 0) speed *= SLOW_MULT;
  return speed;
}

/** True when snapshot còn đủ EXP tối thiểu để Lướt. */
export function hasDashExp(snap: PlayerSnapshot): boolean {
  return snap.exp === undefined ? true : snap.exp >= EXP_CONFIG.minExpToBoost;
}

/**
 * Advance one step of `dt` seconds with an input frame.
 * `allowDash` is false when the host cooldown (from the snapshot) forbids a dash.
 */
export function stepLocalPrediction(
  p: LocalPrediction,
  inp: ClientInput,
  snap: PlayerSnapshot,
  dt: number,
  allowDash: boolean,
): void {
  const bal = getTierBalance(snap.tier);
  if (inp.dashSeq > p.lastDashSeq) {
    p.lastDashSeq = inp.dashSeq;
    if (allowDash && p.dashLeft <= 0 && snap.alive && !snap.eliminated) {
      const dir = dashDirection(inp);
      p.dashDirX = dir.x;
      p.dashDirY = dir.y;
      p.dashLeft = bal.dashDuration;
    }
  }
  if (p.dashLeft > 0 && dt > 0) {
    const step = Math.min(p.dashLeft, dt);
    p.x += p.dashDirX * bal.dashSpeed * step;
    p.y += p.dashDirY * bal.dashSpeed * step;
    p.dashLeft -= step;
    if (p.dashLeft < 1e-6) p.dashLeft = 0;
  } else if (dt > 0) {
    const moving = inp.moveX !== 0 || inp.moveY !== 0;
    const canSprint = inp.sprint === true && moving && (snap.exp ?? 1) > 0;
    const speed = predictedMoveSpeed(snap, canSprint);
    p.x += inp.moveX * speed * dt;
    p.y += inp.moveY * speed * dt;
  }
  clampArena(p, bal.radius);
}

function remainingDashFromSnapshot(snap: PlayerSnapshot, bal: TierBalance): number {
  // tryDash() starts dashTime and dashTimer on the same tick, so the remaining
  // dash can be recovered from the cooldown without a dedicated snapshot field.
  const raw = snap.dashCd - (bal.dashCooldown - bal.dashDuration) - FIXED_DT;
  return clamp(raw, 0, bal.dashDuration);
}

function dashDirFromHistory(
  inputs: readonly ClientInput[],
  ack: number,
  dashSeq: number,
  fallbackAngle: number,
): { x: number; y: number } {
  for (let i = inputs.length - 1; i >= 0; i--) {
    const inp = inputs[i]!;
    if (inp.seq <= ack && inp.dashSeq === dashSeq) return dashDirection(inp);
  }
  return { x: Math.cos(fallbackAngle), y: Math.sin(fallbackAngle) };
}

/**
 * Re-anchor the prediction to an authoritative snapshot and replay every input
 * sent after `snap.ack`. Mutates `p` in place (no allocations).
 */
export function reconcileLocalPrediction(
  p: LocalPrediction,
  snap: PlayerSnapshot,
  inputs: readonly ClientInput[],
  replayPending = true,
): void {
  const bal = getTierBalance(snap.tier);
  p.x = snap.x;
  p.y = snap.y;

  if (!replayPending) {
    // Host-authoritative local play has zero network latency: the dash was
    // already predicted when the key was pressed, so a snapshot produced before
    // the host applied that input must not cancel or re-trigger it.
    p.lastDashSeq = Math.max(p.lastDashSeq, maxDashSeqUpTo(inputs, Number.MAX_SAFE_INTEGER));
    return;
  }

  p.lastDashSeq = maxDashSeqUpTo(inputs, snap.ack);

  if (snap.dashActive) {
    p.dashLeft = remainingDashFromSnapshot(snap, bal);
    const dir = dashDirFromHistory(inputs, snap.ack, p.lastDashSeq, snap.angle);
    p.dashDirX = dir.x;
    p.dashDirY = dir.y;
  } else {
    p.dashLeft = 0;
  }

  // ack = 0 means the host has not applied any input of this match yet; without a
  // reliable anchor in the history we simply wait for the next snapshot.
  if (snap.ack <= 0) return;

  let start = inputs.length;
  while (start > 0 && inputs[start - 1]!.seq > snap.ack) start--;
  const from = Math.max(start, inputs.length - MAX_PENDING_REPLAY);
  for (let i = from; i < inputs.length; i++) {
    const inp = inputs[i]!;
    const elapsedTicks = i - from;
    const allowDash = snap.dashCd <= 0.06 + elapsedTicks * FIXED_DT && hasDashExp(snap);
    stepLocalPrediction(p, inp, snap, FIXED_DT, allowDash);
  }
}

/** True when a locally pressed dash is allowed by the snapshot's cooldown state. */
export function canPredictDash(snap: PlayerSnapshot): boolean {
  return snap.alive && !snap.eliminated && snap.dashCd <= DASH_ALLOW_TOLERANCE && hasDashExp(snap);
}
