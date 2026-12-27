import { computeScore } from '../shared/balance';
import type { MatchResult } from '../shared/types';
import type { SimPlayer } from './simTypes';

/**
 * Ranking per contract: kills desc → total XP desc → fewer deaths → earlier
 * moment of the last kill. Returns fresh result records (only at match end).
 */
export function buildResults(players: Iterable<SimPlayer>): MatchResult[] {
  const list = Array.from(players);
  list.sort((a, b) => {
    if (b.kills !== a.kills) return b.kills - a.kills;
    if (b.xp !== a.xp) return b.xp - a.xp;
    if (a.deaths !== b.deaths) return a.deaths - b.deaths;
    const at = a.lastKillAt > 0 ? a.lastKillAt : Number.POSITIVE_INFINITY;
    const bt = b.lastKillAt > 0 ? b.lastKillAt : Number.POSITIVE_INFINITY;
    if (at !== bt) return at - bt;
    return a.name.localeCompare(b.name);
  });
  return list.map((p, i) => ({
    rank: i + 1,
    id: p.id,
    name: p.name,
    color: p.color,
    aura: p.aura,
    isBot: p.bot,
    tier: p.tier,
    topTier: p.topTier,
    kills: p.kills,
    deaths: p.deaths,
    respawns: p.respawns,
    bestCombo: p.bestCombo,
    xp: p.xp,
    score: computeScore(p.kills, p.xp),
    lives: p.lives,
    eliminated: p.eliminated,
  }));
}

export function rankOf(results: ReadonlyArray<MatchResult>, id: string): number {
  const r = results.find((x) => x.id === id);
  return r ? r.rank : 0;
}
