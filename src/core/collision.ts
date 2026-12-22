import { angleDiff, clamp, dist2 } from '../shared/constants';
import { ARENA_RADIUS, PYLONS } from '../shared/constants';

export interface Vec2 {
  x: number;
  y: number;
}

export interface Pylon {
  x: number;
  y: number;
  r: number;
}

/**
 * Does a target circle intersect the attack sector (fan) centered on the attacker?
 * The angular tolerance accounts for the target's radius so close/large targets
 * are hit fairly at the sector edges.
 */
export function inAttackArc(
  ax: number,
  ay: number,
  attackAngle: number,
  halfArc: number,
  range: number,
  tx: number,
  ty: number,
  targetRadius: number,
): boolean {
  const dx = tx - ax;
  const dy = ty - ay;
  const d = Math.hypot(dx, dy);
  if (d > range + targetRadius) return false;
  if (d < 1e-4) return true;
  const angularRadius = Math.asin(clamp(targetRadius / d, 0, 1));
  return Math.abs(angleDiff(attackAngle, Math.atan2(dy, dx))) <= halfArc + angularRadius;
}

/** Keep a circle inside the circular arena boundary. Returns true if clamped. */
export function clampInsideArena(pos: Vec2, radius: number, arenaRadius = ARENA_RADIUS): boolean {
  const maxDist = Math.max(0, arenaRadius - radius);
  const d = Math.hypot(pos.x, pos.y);
  if (d <= maxDist || d < 1e-6) return false;
  const k = maxDist / d;
  pos.x *= k;
  pos.y *= k;
  return true;
}

/** Keep a circle inside a moving safe zone (used during sudden death). */
export function clampInsideRadius(pos: Vec2, radius: number, zoneRadius: number): boolean {
  const maxDist = Math.max(0, zoneRadius - radius);
  const d = Math.hypot(pos.x, pos.y);
  if (d <= maxDist || d < 1e-6) return false;
  const k = maxDist / d;
  pos.x *= k;
  pos.y *= k;
  return true;
}

/**
 * Push a circle out of a static pylon. Writes corrected position into `pos`.
 * Returns the pylon if a collision occurred.
 */
export function resolvePylonCollision(pos: Vec2, radius: number, pylons: ReadonlyArray<Pylon> = PYLONS): Pylon | null {
  let hit: Pylon | null = null;
  for (const pylon of pylons) {
    const dx = pos.x - pylon.x;
    const dy = pos.y - pylon.y;
    const minDist = radius + pylon.r;
    const d = Math.hypot(dx, dy);
    if (d < minDist) {
      if (d < 1e-4) {
        pos.x = pylon.x + minDist;
        pos.y = pylon.y;
      } else {
        const k = minDist / d;
        pos.x = pylon.x + dx * k;
        pos.y = pylon.y + dy * k;
      }
      hit = pylon;
    }
  }
  return hit;
}

/** Push two overlapping circles apart symmetrically. Returns true if they overlapped. */
export function separateCircles(a: Vec2 & { r: number }, b: Vec2 & { r: number }): boolean {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const minDist = a.r + b.r;
  const d2 = dx * dx + dy * dy;
  if (d2 >= minDist * minDist) return false;
  let d = Math.sqrt(d2);
  let nx: number;
  let ny: number;
  if (d < 1e-4) {
    nx = 1;
    ny = 0;
    d = 0.0001;
  } else {
    nx = dx / d;
    ny = dy / d;
  }
  const overlap = minDist - d;
  const push = overlap * 0.5;
  a.x -= nx * push;
  a.y -= ny * push;
  b.x += nx * push;
  b.y += ny * push;
  return true;
}

/** Distance from point to nearest pylon edge (negative if inside). Used for spawns/AI. */
export function pylonClearance(x: number, y: number, radius: number, pylons: ReadonlyArray<Pylon> = PYLONS): number {
  let best = Infinity;
  for (const pylon of pylons) {
    const clear = Math.sqrt(dist2(x, y, pylon.x, pylon.y)) - pylon.r - radius;
    if (clear < best) best = clear;
  }
  return best;
}

export function pointInArena(x: number, y: number, margin = 0, arenaRadius = ARENA_RADIUS): boolean {
  return x * x + y * y <= (arenaRadius - margin) * (arenaRadius - margin);
}
