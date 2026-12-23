import {
  BODY_RADIUS_FACTOR,
  EVOLVE_HEAL_FRACTION,
  RESPAWN_XP_PENALTY,
  SURVIVAL_LIVES,
  computeScore,
  getTierBalance,
  tierFromXp,
  type TierBalance,
} from '../shared/balance';
import { clamp } from '../shared/constants';
import type { BotWorld, SimPlayer } from './simTypes';

export function tierBalanceOf(p: SimPlayer): TierBalance {
  return getTierBalance(p.tier);
}

/** Collision radius used against other bodies, pylons and the arena rim. */
export function bodyRadiusOf(p: SimPlayer): number {
  return getTierBalance(p.tier).radius * BODY_RADIUS_FACTOR;
}

export function createSimPlayer(
  id: string,
  name: string,
  color: string,
  aura: string,
  bot: boolean,
  survival: boolean,
  x: number,
  y: number,
): SimPlayer {
  const bal = getTierBalance(0);
  return {
    id, name, color, aura, bot,
    x, y, vx: 0, vy: 0, kx: 0, ky: 0, angle: 0,
    tier: 0, xp: 0, topTier: 0,
    hp: bal.maxHp, maxHp: bal.maxHp,
    lives: survival ? SURVIVAL_LIVES : 0,
    kills: 0, deaths: 0, combo: 0, comboTimer: 0, bestCombo: 0,
    alive: true, eliminated: false, score: 0,
    deadFor: 0, lastKillAt: 0, lastDamagedAt: -999,
    attackPhase: 'idle', attackTimer: 0, attackDur: 0, attackId: 0, attackAngle: 0, attackDir: -1,
    attackCombo: 0, slashStreak: 0, lastSlashAt: -999, slashCombo: 0,
    hitIds: new Set<string>(),
    dashTime: 0, dashTimer: 0, dashDirX: 1, dashDirY: 0,
    invulnTimer: 0, hitFlash: 0,
    buffs: {}, slow: 0,
    bladeAngle: 0, bladeCount: 0, bladeHits: new Map<string, number>(),
    cloneAttackTimer: 0, fireTickTimer: 0,
    input: { seq: 0, moveX: 0, moveY: 0, aim: 0, attack: false, dashSeq: 0 },
    lastDashSeq: 0, lastSeq: 0, botBrain: null,
  };
}

export function cancelAttack(p: SimPlayer): void {
  p.attackPhase = 'idle';
  p.attackTimer = 0;
  p.attackDur = 0;
  p.hitIds.clear();
}

export interface XpResult {
  oldTier: number;
  newTier: number;
  evolved: boolean;
}

/**
 * Add XP and resolve evolution. Each tier gained adds the new max-HP delta plus
 * a small heal bonus (never a full heal), matching the balance contract.
 */
export function applyXpToPlayer(p: SimPlayer, amount: number): XpResult {
  const oldTier = p.tier;
  if (amount > 0) {
    p.xp = Math.round(p.xp + amount);
    const resolved = tierFromXp(p.xp);
    if (resolved.tier > p.tier) {
      while (p.tier < resolved.tier) {
        const oldMax = p.maxHp;
        p.tier++;
        const bal = getTierBalance(p.tier);
        p.maxHp = bal.maxHp;
        const heal = Math.max(0, p.maxHp - oldMax) + bal.maxHp * EVOLVE_HEAL_FRACTION;
        p.hp = Math.min(p.maxHp, p.hp + heal);
      }
      p.topTier = Math.max(p.topTier, p.tier);
    }
  }
  p.score = computeScore(p.kills, p.xp);
  return { oldTier, newTier: p.tier, evolved: p.tier > oldTier };
}

/** Apply the 25% XP penalty when respawning and reconcile tier/HP. */
export function applyRespawnPenalty(p: SimPlayer): void {
  const kept = Math.floor(p.xp * (1 - RESPAWN_XP_PENALTY));
  p.xp = kept;
  const resolved = tierFromXp(kept);
  p.tier = resolved.tier;
  const bal = getTierBalance(p.tier);
  p.maxHp = bal.maxHp;
  p.hp = bal.maxHp;
  p.score = computeScore(p.kills, p.xp);
}

/** Clear every temporary buff / debuff / item-driven state. */
export function clearCombatEffects(p: SimPlayer): void {
  p.buffs = {};
  p.slow = 0;
  p.bladeCount = 0;
  p.bladeHits.clear();
  p.cloneAttackTimer = 0;
  p.fireTickTimer = 0;
}

/** Reset transient combat state for a fresh life. */
export function resetForRespawn(p: SimPlayer, x: number, y: number, invuln: number): void {
  p.x = x;
  p.y = y;
  p.vx = 0;
  p.vy = 0;
  p.kx = 0;
  p.ky = 0;
  p.alive = true;
  p.deadFor = 0;
  p.combo = 0;
  p.comboTimer = 0;
  p.attackPhase = 'idle';
  p.attackTimer = 0;
  p.attackDur = 0;
  p.hitIds.clear();
  p.dashTime = 0;
  p.dashTimer = 0;
  p.invulnTimer = invuln;
  p.hitFlash = 0;
  clearCombatEffects(p);
  p.lastDamagedAt = -999;
  p.angle = Math.atan2(-y, -x);
}

export function clampStat(v: number, lo: number, hi: number): number {
  return clamp(v, lo, hi);
}

export type { BotWorld };
