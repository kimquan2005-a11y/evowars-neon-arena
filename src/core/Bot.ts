import {
  BODY_RADIUS_FACTOR, EXP_CONFIG, GIANT_BLADE_ARC_MULT, GIANT_BLADE_RANGE_MULT, STEALTH_DETECT_RADIUS,
  getTierBalance, type BotTuning, type TierBalance,
} from '../shared/balance';
import { ARENA_RADIUS, PYLONS, angleDiff, clamp, normAngle } from '../shared/constants';
import type { Rng } from '../shared/rng';
import type { ClientInput } from '../shared/types';
import type { BotBrain, BotWorld, SimPickup, SimPlayer } from './simTypes';

const DEG = Math.PI / 180;
const TAU = Math.PI * 2;

/** Stealthed fighters are very hard to notice unless the bot bumps into them. */
function canSee(p: SimPlayer, e: SimPlayer): boolean {
  if ((e.buffs.stealth ?? 0) <= 0) return true;
  return Math.hypot(e.x - p.x, e.y - p.y) <= STEALTH_DETECT_RADIUS;
}

export function createBotBrain(rng: Rng): BotBrain {
  return {
    thinkTimer: 0,
    targetId: null,
    targetSince: 0,
    targetSwitchAt: 0,
    reactionDelay: 0.3,
    strafeDir: rng() < 0.5 ? -1 : 1,
    strafeTimer: 0.8 + rng() * 1.4,
    orbitScale: 1,
    aimErr: 0,
    attackAllowed: false,
    mistake: false,
    state: 'idle',
    wanderSeed: rng() * TAU,
    stuckTimer: 0,
    unstuckTimer: 0,
    unstuckAngle: 0,
    lastX: 0,
    lastY: 0,
    dashSeq: 0,
    dashPending: false,
    dashX: 0,
    dashY: 0,
    pickupId: null,
    xpPool: 0,
    dodgeKey: '',
  };
}

/** Reset decisions on respawn without clearing dashSeq (monotonic contract). */
export function resetBotBrain(brain: BotBrain): void {
  brain.thinkTimer = 0;
  brain.targetId = null;
  brain.targetSince = 0;
  brain.targetSwitchAt = 0;
  brain.aimErr = 0;
  brain.attackAllowed = false;
  brain.mistake = false;
  brain.state = 'idle';
  brain.stuckTimer = 0;
  brain.unstuckTimer = 0;
  brain.dashPending = false;
  brain.pickupId = null;
  brain.xpPool = 0;
  brain.dodgeKey = '';
}

/** Pick the most attractive enemy: close, weaker and low HP preferred. */
function thinkBot(
  p: SimPlayer,
  brain: BotBrain,
  world: BotWorld,
  bal: TierBalance,
  tuning: BotTuning,
): void {
  const rng = world.rng;
  brain.thinkTimer = tuning.thinkInterval;
  brain.mistake = rng() < tuning.mistakeChance;
  if (brain.strafeTimer <= 0) {
    brain.strafeDir = rng() < 0.5 ? -1 : 1;
    brain.strafeTimer = 0.8 + rng() * 1.4;
  }

  // Anti-stuck: if the bot barely moved for 1.2s, break away in a fresh direction.
  const moved = Math.hypot(p.x - brain.lastX, p.y - brain.lastY);
  if (moved < 8) brain.stuckTimer += tuning.thinkInterval;
  else brain.stuckTimer = 0;
  brain.lastX = p.x;
  brain.lastY = p.y;
  if (brain.stuckTimer > 1.2 && brain.unstuckTimer <= 0) {
    brain.stuckTimer = 0;
    brain.unstuckTimer = 0.8;
    brain.unstuckAngle = Math.atan2(-p.y, -p.x) + (rng() * 2 - 1) * 1.4;
    brain.strafeDir *= -1;
    brain.dodgeKey = '';
  }

  const cur = brain.targetId ? world.players.get(brain.targetId) : undefined;
  const curAlive = !!(cur && cur.alive && !cur.eliminated && cur.id !== p.id);

  // Perception-based target + wider "seek" candidate.
  let bestNear: SimPlayer | null = null;
  let bestNearScore = Infinity;
  let bestSeek: SimPlayer | null = null;
  let bestSeekScore = Infinity;
  for (const e of world.players.values()) {
    if (e.id === p.id || !e.alive || e.eliminated) continue;
    if (!canSee(p, e)) continue;
    const d = Math.hypot(e.x - p.x, e.y - p.y);
    const gap = e.tier - p.tier;
    if (d <= tuning.perceptionRadius) {
      const score = d + (gap > 0 ? gap * 45 : gap * 18) + (e.hp < e.maxHp * 0.35 ? -40 : 0) + (e.invulnTimer > 0 ? 50 : 0);
      if (score < bestNearScore) {
        bestNearScore = score;
        bestNear = e;
      }
    }
    if (d <= ARENA_RADIUS * 0.92) {
      const score = d + Math.max(0, gap) * 160;
      if (score < bestSeekScore) {
        bestSeekScore = score;
        bestSeek = e;
      }
    }
  }
  let chosen: SimPlayer | null = bestNear ?? bestSeek;
  if (curAlive && cur && chosen && chosen.id !== cur.id && world.elapsed < brain.targetSwitchAt) {
    if (Math.hypot(cur.x - p.x, cur.y - p.y) < ARENA_RADIUS * 0.92) chosen = cur;
  }
  if (chosen) {
    if (chosen.id !== brain.targetId) {
      brain.targetId = chosen.id;
      brain.targetSince = world.elapsed;
      brain.targetSwitchAt = world.elapsed + tuning.targetSwitchCooldown;
      brain.reactionDelay = tuning.reactionDelay + rng() * 0.06;
      brain.attackAllowed = false;
      brain.stuckTimer = 0;
    }
  } else {
    brain.targetId = null;
  }

  const tgt = brain.targetId ? world.players.get(brain.targetId) : undefined;
  const targetOk = !!(tgt && tgt.alive && !tgt.eliminated && tgt.id !== p.id && canSee(p, tgt));
  brain.aimErr = (rng() * 2 - 1) * tuning.aimErrorDeg * DEG;
  brain.attackAllowed = false;
  brain.pickupId = null;

  if (targetOk && tgt) {
    const dist = Math.hypot(tgt.x - p.x, tgt.y - p.y);
    const hpFrac = p.hp / p.maxHp;
    if (hpFrac < tuning.fleeHpRatio && dist <= tuning.perceptionRadius * 1.3) {
      brain.state = 'flee';
    } else {
      brain.state = dist <= tuning.perceptionRadius ? 'attack' : 'hunt';
      if (!brain.mistake && world.elapsed - brain.targetSince >= brain.reactionDelay) {
        brain.attackAllowed = true;
      }
    }

    // ── DODGE: react once per incoming swing ────────────────────────────────
    let threat: SimPlayer | null = null;
    let threatDx = 0;
    let threatDy = 0;
    let threatDist = 0;
    for (const e of world.players.values()) {
      if (e.id === p.id || !e.alive) continue;
      if (e.attackPhase !== 'windup' && e.attackPhase !== 'active') continue;
      const eb = getTierBalance(e.tier);
      const dx = p.x - e.x;
      const dy = p.y - e.y;
      const d = Math.hypot(dx, dy);
      if (d > eb.range + 55) continue;
      const angleToMe = Math.atan2(dy, dx);
      if (Math.abs(angleDiff(e.attackAngle, angleToMe)) <= eb.arc * 0.5 + 0.32) {
        threat = e;
        threatDx = dx;
        threatDy = dy;
        threatDist = d;
        break;
      }
    }
    if (threat && threatDist > 1 && !brain.dashPending) {
      const key = `${threat.id}:${threat.attackId}`;
      if (brain.dodgeKey !== key) {
        brain.dodgeKey = key;
        if (!brain.mistake && p.dashTimer <= 0.05 && p.exp >= EXP_CONFIG.dashExpCost && rng() < tuning.dodgeChance) {
          const nx = threatDx / threatDist;
          const ny = threatDy / threatDist;
          let dx = -ny * brain.strafeDir + nx * 0.35;
          let dy = nx * brain.strafeDir + ny * 0.35;
          const len = Math.hypot(dx, dy) || 1;
          dx /= len;
          dy /= len;
          const testX = p.x + dx * 180;
          const testY = p.y + dy * 180;
          if (Math.hypot(testX, testY) > world.safeRadius - 45) {
            dx = -dx;
            dy = -dy;
          }
          brain.dashPending = true;
          brain.dashX = dx;
          brain.dashY = dy;
          brain.state = 'dodge';
          brain.attackAllowed = false;
        }
      }
    }

    // ── Gap-close dash against a fleeing low-HP target ──────────────────────
    if (
      p.exp >= EXP_CONFIG.dashExpCost &&
      !brain.dashPending && brain.state !== 'flee' && !brain.mistake && p.dashTimer <= 0 && p.attackPhase === 'idle'
    ) {
      const tgtBal = getTierBalance(tgt.tier);
      if (
        dist > bal.range + tgtBal.radius + 25 &&
        dist < 330 &&
        tgt.hp < tgt.maxHp * 0.38 &&
        rng() < 0.3
      ) {
        const ux = (tgt.x - p.x) / (dist || 1);
        const uy = (tgt.y - p.y) / (dist || 1);
        brain.dashPending = true;
        brain.dashX = ux;
        brain.dashY = uy;
      }
    }
  } else {
    // ── FARM: nearest valuable pickup (heal weighted when hurt) ─────────────
    brain.state = 'farm';
    brain.targetId = null;
    let best: SimPickup | null = null;
    let bestScore = Infinity;
    const lowHp = p.hp < p.maxHp * 0.55;
    for (const pk of world.pickups.values()) {
      if (world.stage === 'sudden-death' && Math.hypot(pk.x, pk.y) > world.safeRadius - 35) continue;
      const d = Math.hypot(pk.x - p.x, pk.y - p.y);
      if (d > 1150) continue;
      let w = d;
      if (pk.k === 'heal') w = lowHp ? d * 0.35 : d * 2.2;
      else if (pk.k === 'xp') w = d * 0.8;
      else if (pk.k === 'xpBig') w = d * 0.55;
      // Thiếu EXP tiêu hao → ưu tiên ăn buff/item để hồi EXP thay vì lao vào đánh.
      else w = d * (p.exp < EXP_CONFIG.maxExpBase * 0.6 ? 0.55 : 0.95);
      if (w < bestScore) {
        bestScore = w;
        best = pk;
      }
    }
    brain.pickupId = best ? best.id : null;
  }
}

/**
 * Produce this tick's InputFrame for a bot. The frame is consumed by the same
 * movement/attack/dash pipeline as human input; bots never teleport or cheat.
 */
export function updateBotInput(p: SimPlayer, world: BotWorld, dt: number): ClientInput {
  const out = p.input;
  out.attack = false;
  out.sprint = false;
  if (!p.alive || p.eliminated || world.stage === 'ended') {
    out.moveX = 0;
    out.moveY = 0;
    return out;
  }
  const brain = p.botBrain;
  if (!brain) {
    out.moveX = 0;
    out.moveY = 0;
    out.attack = false;
    return out;
  }
  const tuning = world.tuning;
  let bal = getTierBalance(p.tier);

  // Passive training XP (×2 in sudden death) so bots keep evolving over time.
  const xpMult = world.stage === 'sudden-death' ? 2 : 1;
  brain.xpPool += tuning.trainingXpPerSec * dt * xpMult;
  if (brain.xpPool >= 1) {
    const gain = Math.floor(brain.xpPool);
    brain.xpPool -= gain;
    world.addXp(p, gain, true);
    bal = getTierBalance(p.tier);
  }

  brain.thinkTimer -= dt;
  brain.strafeTimer -= dt;
  if (brain.unstuckTimer > 0) brain.unstuckTimer -= dt;
  if (brain.thinkTimer <= 0) thinkBot(p, brain, world, bal, tuning);

  // One-shot dash frame (DODGE or gap-close).
  if (brain.dashPending) {
    brain.dashPending = false;
    out.moveX = brain.dashX;
    out.moveY = brain.dashY;
    out.attack = false;
    out.aim = Math.atan2(brain.dashY, brain.dashX);
    out.dashSeq = ++brain.dashSeq;
    out.sprint = false;
    out.seq++;
    return out;
  }

  let mx = 0;
  let my = 0;
  let aim = Math.atan2(-p.y, -p.x);
  let wantAttack = false;

  const tgt = brain.targetId ? world.players.get(brain.targetId) : undefined;
  const targetOk = !!(tgt && tgt.alive && !tgt.eliminated && tgt.id !== p.id && canSee(p, tgt));

  if (brain.unstuckTimer > 0) {
    mx = Math.cos(brain.unstuckAngle);
    my = Math.sin(brain.unstuckAngle);
    if (targetOk && tgt) aim = Math.atan2(tgt.y - p.y, tgt.x - p.x);
  } else if (brain.state === 'flee' && targetOk && tgt) {
    const dx = p.x - tgt.x;
    const dy = p.y - tgt.y;
    const d = Math.hypot(dx, dy) || 1;
    const ux = dx / d;
    const uy = dy / d;
    mx = ux;
    my = uy;
    let heal: SimPickup | null = null;
    let healDist = Infinity;
    for (const pk of world.pickups.values()) {
      if (pk.k !== 'heal') continue;
      const dd = Math.hypot(pk.x - p.x, pk.y - p.y);
      if (dd < 650 && dd < healDist) {
        healDist = dd;
        heal = pk;
      }
    }
    if (heal) {
      const hx = heal.x - p.x;
      const hy = heal.y - p.y;
      const hl = Math.hypot(hx, hy) || 1;
      mx = ux * 0.55 + (hx / hl) * 0.9;
      my = uy * 0.55 + (hy / hl) * 0.9;
    }
    mx += -uy * brain.strafeDir * 0.38 * tuning.orbitSpeed;
    my += ux * brain.strafeDir * 0.38 * tuning.orbitSpeed;
    aim = Math.atan2(tgt.y - p.y, tgt.x - p.x);
  } else if (targetOk && tgt) {
    const dist = Math.hypot(tgt.x - p.x, tgt.y - p.y);
    const lead = clamp(dist / 600, 0, 1) * clamp(1 - tuning.aimErrorDeg / 20, 0, 1) * 0.45;
    const tvx = clamp(tgt.vx, -320, 320);
    const tvy = clamp(tgt.vy, -320, 320);
    const px = tgt.x + tvx * lead * 0.3;
    const py = tgt.y + tvy * lead * 0.3;
    const angleToTarget = Math.atan2(py - p.y, px - p.x);
    aim = angleToTarget + brain.aimErr;
    const ux = (tgt.x - p.x) / (dist || 1);
    const uy = (tgt.y - p.y) / (dist || 1);
    const perpX = -uy * brain.strafeDir;
    const perpY = ux * brain.strafeDir;
    const tgtBal = getTierBalance(tgt.tier);
    const rangeMult = (p.buffs.giantBlade ?? 0) > 0 ? GIANT_BLADE_RANGE_MULT : 1;
    const arcMult = (p.buffs.giantBlade ?? 0) > 0 ? GIANT_BLADE_ARC_MULT : 1;
    const effRange = bal.range * rangeMult;
    const effArc = bal.arc * arcMult;
    const desired = effRange * 0.78 + tgtBal.radius * 0.3;
    let fwd = 0;
    if (brain.state === 'hunt') fwd = 1;
    else if (dist > desired + 14) fwd = 1;
    else if (dist < desired - 42) fwd = -0.85;
    const strafe = 0.72 * tuning.orbitSpeed;
    mx = ux * fwd + perpX * strafe;
    my = uy * fwd + perpY * strafe;
    const attackReach = effRange * tuning.attackRangeFactor + tgtBal.radius;
    const align = Math.abs(angleDiff(aim, angleToTarget));
    const canHit = dist <= attackReach && align <= effArc * 0.38;
    if (brain.attackAllowed && canHit) wantAttack = true;
    else if (p.attackPhase !== 'idle' && dist <= (effRange + tgtBal.radius) * 1.06) {
      // Keep pressure while a swing is already underway to chain combos.
      wantAttack = true;
    }
  } else {
    const pick = brain.pickupId != null ? world.pickups.get(brain.pickupId) : undefined;
    if (pick) {
      const dx = pick.x - p.x;
      const dy = pick.y - p.y;
      const d = Math.hypot(dx, dy) || 1;
      mx = dx / d;
      my = dy / d;
    } else {
      const t = world.elapsed * 0.16 * tuning.orbitSpeed + brain.wanderSeed;
      const orbitR = ARENA_RADIUS * 0.36 + ARENA_RADIUS * 0.14 * Math.sin(world.elapsed * 0.11 + brain.wanderSeed * 2.1);
      const tx = Math.cos(t) * orbitR;
      const ty = Math.sin(t) * orbitR;
      const dx = tx - p.x;
      const dy = ty - p.y;
      const d = Math.hypot(dx, dy) || 1;
      mx = dx / d;
      my = dy / d;
    }
    aim = Math.atan2(my, mx);
  }

  // ── Boundary & safe-zone steering ─────────────────────────────────────────
  const centerDist = Math.hypot(p.x, p.y) || 0.0001;
  const safeLimit = Math.max(120, world.safeRadius - 190);
  if (centerDist > safeLimit) {
    const ix = -p.x / centerDist;
    const iy = -p.y / centerDist;
    const w = clamp((centerDist - safeLimit) / 130, 0, 1.6);
    const keep = 1 - Math.min(0.85, w * 0.6);
    mx = mx * keep + ix * w * 1.35;
    my = my * keep + iy * w * 1.35;
    if (centerDist > world.safeRadius - 70) {
      mx = ix * 1.4;
      my = iy * 1.4;
      wantAttack = false;
    }
  }

  // ── Pylon avoidance ───────────────────────────────────────────────────────
  const bodyR = bal.radius * BODY_RADIUS_FACTOR;
  for (const py of PYLONS) {
    const dx = p.x - py.x;
    const dy = p.y - py.y;
    const d = Math.hypot(dx, dy) || 1;
    const clear = d - py.r - bodyR;
    if (clear < 95) {
      const w = clamp((95 - clear) / 95, 0, 1) * 1.6;
      mx += (dx / d) * w;
      my += (dy / d) * w;
    }
  }

  const ml = Math.hypot(mx, my);
  if (ml > 1e-4) {
    const norm = Math.min(1, ml);
    mx = (mx / ml) * norm;
    my = (my / ml) * norm;
  } else {
    mx = 0;
    my = 0;
  }

  out.moveX = mx;
  out.moveY = my;
  out.aim = normAngle(aim);
  out.attack = wantAttack;
  out.dashSeq = brain.dashSeq;
  // Chỉ chạy tăng tốc khi EXP dư dả (giữ đủ cho Lướt) và đang truy đuổi/bỏ chạy.
  out.sprint = p.exp >= EXP_CONFIG.dashExpCost * 2 && (brain.state === 'hunt' || brain.state === 'flee');
  out.seq++;
  return out;
}
