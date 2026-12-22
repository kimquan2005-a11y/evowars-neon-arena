/** ICE / STUN / optional TURN configuration for WebRTC P2P (PeerJS). */

const DEFAULT_STUN: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
];

export function getIceConfig(): RTCConfiguration {
  const iceServers: RTCIceServer[] = [...DEFAULT_STUN];
  const turnUrl = import.meta.env.VITE_TURN_URL;
  if (turnUrl) {
    iceServers.push({
      urls: turnUrl,
      username: import.meta.env.VITE_TURN_USERNAME,
      credential: import.meta.env.VITE_TURN_CREDENTIAL,
    });
  }
  return { iceServers, iceCandidatePoolSize: 4 };
}

/** Public server URL from env (can be overridden in the menu settings). */
export const DEFAULT_SERVER_URL: string = (import.meta.env.VITE_SERVER_URL ?? '').trim();
