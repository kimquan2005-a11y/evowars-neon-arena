import { clamp, normAngle } from '../shared/constants';
import type { ClientInput } from '../shared/types';

/** Neutral input frame. */
export const EMPTY_INPUT: Readonly<ClientInput> = Object.freeze({
  seq: 0,
  moveX: 0,
  moveY: 0,
  aim: 0,
  attack: false,
  dashSeq: 0,
  sprint: false,
});

/**
 * Host/server-side sanitizer for untrusted client input frames.
 * Never throws: garbage becomes a neutral frame.
 */
export function sanitizeInput(raw: unknown, fallback: ClientInput = EMPTY_INPUT): ClientInput {
  if (typeof raw !== 'object' || raw === null) return { ...fallback };
  const r = raw as Record<string, unknown>;
  let mx = Number(r.moveX);
  let my = Number(r.moveY);
  if (!Number.isFinite(mx)) mx = 0;
  if (!Number.isFinite(my)) my = 0;
  mx = clamp(mx, -1, 1);
  my = clamp(my, -1, 1);
  const len = Math.hypot(mx, my);
  if (len > 1) {
    mx /= len;
    my /= len;
  }
  let aim = Number(r.aim);
  if (!Number.isFinite(aim)) aim = fallback.aim;
  aim = normAngle(aim);
  const seqRaw = Number(r.seq);
  const seq = Number.isFinite(seqRaw) ? Math.max(0, Math.floor(seqRaw)) : fallback.seq;
  const dashRaw = Number(r.dashSeq);
  const dashSeq = Number.isFinite(dashRaw) ? Math.max(0, Math.floor(dashRaw)) : fallback.dashSeq;
  return {
    seq, moveX: mx, moveY: my, aim, attack: r.attack === true, dashSeq,
    sprint: r.sprint === true,
  };
}

/** Normalize an analog stick vector (already expected in -1..1). */
export function normalizeStick(x: number, y: number, deadzone = 0.16): { x: number; y: number; active: boolean } {
  const len = Math.hypot(x, y);
  if (len < deadzone) return { x: 0, y: 0, active: false };
  const scaled = Math.min(1, (len - deadzone) / (1 - deadzone)) / len;
  return { x: x * scaled, y: y * scaled, active: true };
}
