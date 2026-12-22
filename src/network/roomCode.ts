import { generateClientId, randomBase36 } from '../shared/constants';

/**
 * PeerJS id conventions. A room code alone is enough to find its host:
 *   host  : evowars-v2-<env>-<CODE>
 *   client: evowars-v2-<env>-c-<clientId>
 * The client's full peer id doubles as its authority clientId, so transport
 * identity (`from`) always matches the hello clientId without any trust on payloads.
 */
export const PEER_PREFIX = 'evowars-v2';

export function appEnv(): string {
  return import.meta.env.MODE === 'development' ? 'dev' : 'prod';
}

export function hostPeerId(code: string, env = appEnv()): string {
  return `${PEER_PREFIX}-${env}-${code}`;
}

export function clientPeerId(clientId: string, env = appEnv()): string {
  return `${PEER_PREFIX}-${env}-c-${clientId}`;
}

export function isHostPeerId(peerId: string): boolean {
  return peerId.startsWith(`${PEER_PREFIX}-`) && !peerId.includes('-c-');
}

const CLIENT_ID_KEY = 'evowars.clientId.v1';

function safeSessionGet(key: string): string | null {
  try {
    return window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSessionSet(key: string, value: string): void {
  try {
    window.sessionStorage.setItem(key, value);
  } catch {
    /* storage may be unavailable in private mode — id stays in memory */
  }
}

/** Stable per-tab client id (survives reconnect retries and page reloads in the same tab). */
export function loadClientId(): string {
  const existing = safeSessionGet(CLIENT_ID_KEY);
  if (existing && /^p_[a-z0-9]{6}$/.test(existing)) return existing;
  const id = generateClientId();
  safeSessionSet(CLIENT_ID_KEY, id);
  return id;
}

export function freshClientId(): string {
  return `p_${randomBase36(6)}`;
}
