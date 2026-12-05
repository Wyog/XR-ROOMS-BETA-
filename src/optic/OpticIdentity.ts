import type {OpticIdentity} from '../types';

const STORAGE_KEY = 'xr_rooms_optic_identity_v1';

export function deriveIrisSeed(retinaKey: string): number {
  let hash = 2166136261;
  for (let i = 0; i < retinaKey.length; i++) {
    hash ^= retinaKey.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash) % 999999 || 42891;
}

export function generateRetinaKey(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(12);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let raw = '';
  for (let i = 0; i < bytes.length; i++) {
    raw += alphabet[bytes[i] % alphabet.length];
  }
  return `RET-${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`;
}

export function loadOrCreateOpticIdentity(): OpticIdentity {
  try {
    const existing = window.localStorage.getItem(STORAGE_KEY);
    if (existing) {
      const parsed = JSON.parse(existing) as Partial<OpticIdentity>;
      if (
        typeof parsed.retinaKey === 'string' &&
        parsed.retinaKey.startsWith('RET-') &&
        parsed.retinaKey.length >= 12
      ) {
        return {
          retinaKey: parsed.retinaKey,
          irisSeed:
            typeof parsed.irisSeed === 'number'
              ? parsed.irisSeed
              : deriveIrisSeed(parsed.retinaKey),
        };
      }
    }
  } catch {
    // Ignore storage errors in sandboxed iframes
  }

  const retinaKey = generateRetinaKey();
  const identity: OpticIdentity = {
    retinaKey,
    irisSeed: deriveIrisSeed(retinaKey),
  };
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(identity));
  } catch {
    // Ignore storage errors
  }
  return identity;
}
