import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {WebSocket, WebSocketServer} from 'ws';
import type {
  CatalogItemId,
  ClientToServerMessage,
  CustomAccentShape,
  CustomBaseShape,
  CustomDecorationSpec,
  CustomPatternStyle,
  PeerInfo,
  PlacedObjectData,
  RoomLockMetadata,
  RoomSummary,
  ServerToClientMessage,
} from './src/types.ts';
import {
  createCommunityLoftObjects,
  createStarterRoomObjects,
  DEFAULT_ROOM_CODE,
} from './src/constants.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const DATA_FILE = path.join(__dirname, '.xr-rooms-state.json');

interface RoomData {
  code: string;
  title: string;
  ownerName: string;
  ownerRetinaHash: string | null;
  ownerIrisSeed: number;
  locked: boolean;
  updatedAt: number;
  objects: Map<string, PlacedObjectData>;
  peers: Map<string, {info: PeerInfo; socket: WebSocket; isOwner: boolean}>;
}

interface PersistedRoomRecord {
  code: string;
  title: string;
  ownerName: string;
  ownerRetinaHash: string | null;
  ownerIrisSeed: number;
  locked: boolean;
  updatedAt: number;
  objects: PlacedObjectData[];
}

const VALID_CATALOG_IDS = new Set<CatalogItemId>([
  'lamp',
  'arcade',
  'speaker',
  'plant',
  'globe',
  'chair',
  'neonframe',
  'toy',
  'custom',
]);
const VALID_BASE_SHAPES = new Set<CustomBaseShape>([
  'pedestal',
  'vase',
  'crystal',
  'totem',
  'arch',
  'orbiter',
]);
const VALID_ACCENT_SHAPES = new Set<CustomAccentShape>([
  'ring',
  'crown',
  'spikes',
  'halo',
  'wings',
  'none',
]);
const VALID_PATTERNS = new Set<CustomPatternStyle>([
  'solid',
  'grid',
  'stripes',
  'nebula',
]);

const rooms = new Map<string, RoomData>();
const connectedSockets = new Set<WebSocket>();
let saveTimer: ReturnType<typeof setTimeout> | null = null;

function normalizeRoomCode(raw: string | undefined): string {
  const cleaned = (raw || DEFAULT_ROOM_CODE)
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 8);
  return cleaned || DEFAULT_ROOM_CODE;
}

function normalizeRetinaKey(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 48);
}

function hashRetinaKey(retinaKey: string): string {
  return crypto.createHash('sha256').update(retinaKey).digest('hex');
}

function verifyRetinaKey(providedKey: string, storedHash: string | null): boolean {
  if (!storedHash) return false;
  const clean = normalizeRetinaKey(providedKey);
  if (clean.length < 8) return false;
  const candidateHash = hashRetinaKey(clean);
  const bufA = Buffer.from(candidateHash, 'hex');
  const bufB = Buffer.from(storedHash, 'hex');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function sanitizeCustomSpec(raw: unknown): CustomDecorationSpec | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  const baseShape = VALID_BASE_SHAPES.has(obj.baseShape as CustomBaseShape)
    ? (obj.baseShape as CustomBaseShape)
    : 'crystal';
  const accentShape = VALID_ACCENT_SHAPES.has(
    obj.accentShape as CustomAccentShape
  )
    ? (obj.accentShape as CustomAccentShape)
    : 'halo';
  const pattern = VALID_PATTERNS.has(obj.pattern as CustomPatternStyle)
    ? (obj.pattern as CustomPatternStyle)
    : 'nebula';
  const label =
    typeof obj.label === 'string' && obj.label.trim()
      ? obj.label.trim().slice(0, 24)
      : 'Custom Decor';
  const glowIntensity = Math.min(
    1.5,
    Math.max(0, Number.isFinite(Number(obj.glowIntensity)) ? Number(obj.glowIntensity) : 0.7)
  );
  const spinSpeed = Math.min(
    2.5,
    Math.max(0, Number.isFinite(Number(obj.spinSpeed)) ? Number(obj.spinSpeed) : 0.7)
  );
  return {label, baseShape, accentShape, pattern, glowIntensity, spinSpeed};
}

function loadPersistedRooms() {
  try {
    if (fs.existsSync(DATA_FILE)) {
      const raw = fs.readFileSync(DATA_FILE, 'utf8');
      const parsed = JSON.parse(raw) as Record<
        string,
        PlacedObjectData[] | PersistedRoomRecord
      >;
      for (const [code, entry] of Object.entries(parsed)) {
        const normalized = normalizeRoomCode(code);
        const map = new Map<string, PlacedObjectData>();
        if (Array.isArray(entry)) {
          for (const obj of entry) {
            if (obj && typeof obj.id === 'string') map.set(obj.id, obj);
          }
          rooms.set(normalized, {
            code: normalized,
            title: normalized === DEFAULT_ROOM_CODE ? 'Nova Showcase' : `Room ${normalized}`,
            ownerName: 'Room Host',
            ownerRetinaHash: null,
            ownerIrisSeed: 104729,
            locked: false,
            updatedAt: Date.now(),
            objects: map,
            peers: new Map(),
          });
        } else if (entry && Array.isArray(entry.objects)) {
          for (const obj of entry.objects) {
            if (obj && typeof obj.id === 'string') map.set(obj.id, obj);
          }
          rooms.set(normalized, {
            code: normalized,
            title: String(entry.title || `Room ${normalized}`).slice(0, 28),
            ownerName: String(entry.ownerName || 'Room Host').slice(0, 20),
            ownerRetinaHash:
              typeof entry.ownerRetinaHash === 'string' ? entry.ownerRetinaHash : null,
            ownerIrisSeed: Number.isFinite(entry.ownerIrisSeed)
              ? Number(entry.ownerIrisSeed)
              : 104729,
            locked: Boolean(entry.locked && entry.ownerRetinaHash),
            updatedAt: Number.isFinite(entry.updatedAt)
              ? Number(entry.updatedAt)
              : Date.now(),
            objects: map,
            peers: new Map(),
          });
        }
      }
    }
  } catch (error) {
    console.warn('Could not load persisted room state:', error);
  }

  // Ensure starter community rooms exist so visitors always have rooms to browse
  if (!rooms.has(DEFAULT_ROOM_CODE)) {
    const starterMap = new Map<string, PlacedObjectData>();
    for (const item of createStarterRoomObjects()) {
      starterMap.set(item.id, item);
    }
    rooms.set(DEFAULT_ROOM_CODE, {
      code: DEFAULT_ROOM_CODE,
      title: 'Nova Showcase',
      ownerName: 'StudioHost',
      ownerRetinaHash: null,
      ownerIrisSeed: 42891,
      locked: false,
      updatedAt: Date.now(),
      objects: starterMap,
      peers: new Map(),
    });
  }
  if (!rooms.has('APEX')) {
    const loftMap = new Map<string, PlacedObjectData>();
    for (const item of createCommunityLoftObjects()) {
      loftMap.set(item.id, item);
    }
    rooms.set('APEX', {
      code: 'APEX',
      title: 'Aria Skyline Loft',
      ownerName: 'AriaXR',
      ownerRetinaHash: null,
      ownerIrisSeed: 88317,
      locked: false,
      updatedAt: Date.now() - 60_000,
      objects: loftMap,
      peers: new Map(),
    });
  }
}

function scheduleSave() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      const snapshot: Record<string, PersistedRoomRecord> = {};
      for (const [code, room] of rooms.entries()) {
        snapshot[code] = {
          code: room.code,
          title: room.title,
          ownerName: room.ownerName,
          ownerRetinaHash: room.ownerRetinaHash,
          ownerIrisSeed: room.ownerIrisSeed,
          locked: room.locked,
          updatedAt: room.updatedAt,
          objects: Array.from(room.objects.values()),
        };
      }
      fs.writeFileSync(DATA_FILE, JSON.stringify(snapshot, null, 2), 'utf8');
    } catch (error) {
      console.warn('Could not persist room state:', error);
    }
  }, 350);
}

function getOrCreateRoom(
  rawCode: string,
  creator?: {
    name: string;
    retinaKey?: string;
    irisSeed: number;
    title?: string;
    createLocked?: boolean;
  }
): RoomData {
  const code = normalizeRoomCode(rawCode);
  let room = rooms.get(code);
  if (!room) {
    const cleanKey = normalizeRetinaKey(creator?.retinaKey);
    const shouldLock = Boolean(creator?.createLocked && cleanKey.length >= 8);
    room = {
      code,
      title:
        creator?.title?.trim().slice(0, 28) ||
        (creator?.name ? `${creator.name}'s Room` : `Room ${code}`),
      ownerName: creator?.name || 'Room Host',
      ownerRetinaHash: cleanKey.length >= 8 ? hashRetinaKey(cleanKey) : null,
      ownerIrisSeed: creator?.irisSeed || 104729,
      locked: shouldLock,
      updatedAt: Date.now(),
      objects: new Map<string, PlacedObjectData>(),
      peers: new Map(),
    };
    if (code === DEFAULT_ROOM_CODE) {
      for (const item of createStarterRoomObjects()) {
        room.objects.set(item.id, item);
      }
    }
    rooms.set(code, room);
    scheduleSave();
  }
  return room;
}

function buildRoomSummary(room: RoomData): RoomSummary {
  return {
    code: room.code,
    title: room.title,
    ownerName: room.ownerName,
    ownerIrisSeed: room.ownerIrisSeed,
    objectCount: room.objects.size,
    peerCount: room.peers.size,
    locked: room.locked,
    updatedAt: room.updatedAt,
  };
}

function buildDirectory(): RoomSummary[] {
  return Array.from(rooms.values())
    .map(buildRoomSummary)
    .sort((a, b) => {
      if (b.peerCount !== a.peerCount) return b.peerCount - a.peerCount;
      return b.updatedAt - a.updatedAt;
    })
    .slice(0, 24);
}

function buildRoomMeta(room: RoomData, isOwner: boolean): RoomLockMetadata {
  return {
    code: room.code,
    title: room.title,
    ownerName: room.ownerName,
    ownerIrisSeed: room.ownerIrisSeed,
    locked: room.locked,
    isOwner,
  };
}

function sendJson(socket: WebSocket, message: ServerToClientMessage) {
  if (socket.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify(message));
  }
}

function broadcast(
  room: RoomData,
  message: ServerToClientMessage,
  excludePeerId?: string
) {
  const payload = JSON.stringify(message);
  for (const [peerId, peer] of room.peers.entries()) {
    if (excludePeerId && peerId === excludePeerId) continue;
    if (peer.socket.readyState === WebSocket.OPEN) {
      peer.socket.send(payload);
    }
  }
}

function broadcastDirectory() {
  const payload = JSON.stringify({
    type: 'rooms:directory',
    rooms: buildDirectory(),
  } satisfies ServerToClientMessage);
  for (const sock of connectedSockets) {
    if (sock.readyState === WebSocket.OPEN) {
      sock.send(payload);
    }
  }
}

function sanitizeVec3(
  value: unknown,
  fallback: [number, number, number] = [0, 0, 0]
): [number, number, number] {
  if (
    Array.isArray(value) &&
    value.length === 3 &&
    value.every((n) => typeof n === 'number' && Number.isFinite(n))
  ) {
    return [value[0], value[1], value[2]];
  }
  return fallback;
}

function sanitizeQuat(
  value: unknown,
  fallback: [number, number, number, number] = [0, 0, 0, 1]
): [number, number, number, number] {
  if (
    Array.isArray(value) &&
    value.length === 4 &&
    value.every((n) => typeof n === 'number' && Number.isFinite(n))
  ) {
    return [value[0], value[1], value[2], value[3]];
  }
  return fallback;
}

async function startServer() {
  loadPersistedRooms();

  const app = express();
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ok: true, rooms: rooms.size});
  });

  app.get('/api/rooms', (_req, res) => {
    res.json({rooms: buildDirectory()});
  });

  app.get('/api/rooms/:code', (req, res) => {
    const code = normalizeRoomCode(req.params.code);
    const existing = rooms.get(code);
    if (!existing) {
      res.status(404).json({error: 'Room not found'});
      return;
    }
    res.json(buildRoomSummary(existing));
  });

  const httpServer = http.createServer(app);

  // Multiplayer + WebRTC signaling + Optic gate WebSocket server on port 3000 (/ws)
  const wss = new WebSocketServer({server: httpServer, path: '/ws'});
  let peerCounter = 1;

  wss.on('connection', (socket) => {
    connectedSockets.add(socket);
    const peerId = `peer-${Date.now().toString(36)}-${peerCounter++}`;
    let currentRoom: RoomData | null = null;
    let currentIsOwner = false;
    let currentPeerInfo: PeerInfo = {
      id: peerId,
      name: `Guest${peerCounter}`,
      color: '#4F8CFF',
      irisSeed: 10000 + peerCounter,
      voiceActive: false,
      voiceMuted: true,
      speaking: false,
    };

    const leaveCurrentRoom = () => {
      if (!currentRoom) return;
      currentRoom.peers.delete(peerId);
      broadcast(currentRoom, {type: 'peer:left', peerId}, peerId);
      currentRoom = null;
      currentIsOwner = false;
      broadcastDirectory();
    };

    socket.on('message', (raw) => {
      if (Buffer.byteLength(raw as Buffer) > 64_000) return;
      let msg: ClientToServerMessage;
      try {
        msg = JSON.parse(raw.toString()) as ClientToServerMessage;
      } catch {
        return;
      }

      if (msg.type === 'rooms:list') {
        sendJson(socket, {type: 'rooms:directory', rooms: buildDirectory()});
        return;
      }

      if (msg.type === 'join') {
        const cleanName = String(msg.playerName || currentPeerInfo.name)
          .trim()
          .slice(0, 20);
        const cleanColor = String(msg.playerColor || currentPeerInfo.color).slice(
          0,
          16
        );
        const cleanIrisSeed = Number.isFinite(msg.irisSeed)
          ? Math.abs(Math.floor(Number(msg.irisSeed))) % 999999
          : 55123;

        const room = getOrCreateRoom(msg.roomCode, {
          name: cleanName || currentPeerInfo.name,
          retinaKey: msg.retinaKey,
          irisSeed: cleanIrisSeed,
          title: msg.roomTitle,
          createLocked: msg.createLocked,
        });

        const providedRetina = normalizeRetinaKey(msg.retinaKey);
        const isOwnerMatch = room.ownerRetinaHash
          ? verifyRetinaKey(providedRetina, room.ownerRetinaHash)
          : false;

        if (room.locked && !isOwnerMatch) {
          sendJson(socket, {
            type: 'room:locked',
            roomCode: room.code,
            title: room.title,
            ownerName: room.ownerName,
            ownerIrisSeed: room.ownerIrisSeed,
            reason: providedRetina
              ? 'Optic retina mismatch — access denied.'
              : `Room ${room.code} requires ${room.ownerName}'s retina scan to enter.`,
          });
          return;
        }

        leaveCurrentRoom();
        currentRoom = room;
        currentIsOwner = isOwnerMatch || !room.ownerRetinaHash;
        currentPeerInfo = {
          id: peerId,
          name: cleanName || currentPeerInfo.name,
          color: cleanColor,
          irisSeed: cleanIrisSeed,
          voiceActive: currentPeerInfo.voiceActive,
          voiceMuted: currentPeerInfo.voiceMuted,
          speaking: false,
        };
        room.peers.set(peerId, {
          info: currentPeerInfo,
          socket,
          isOwner: currentIsOwner,
        });

        sendJson(socket, {
          type: 'room:state',
          roomCode: room.code,
          roomMeta: buildRoomMeta(room, currentIsOwner),
          selfId: peerId,
          objects: Array.from(room.objects.values()),
          peers: Array.from(room.peers.values())
            .map((p) => p.info)
            .filter((p) => p.id !== peerId),
        });

        sendJson(socket, {
          type: 'rooms:directory',
          rooms: buildDirectory(),
        });

        broadcast(
          room,
          {type: 'peer:joined', peer: currentPeerInfo},
          peerId
        );
        broadcastDirectory();
        return;
      }

      if (!currentRoom) return;

      switch (msg.type) {
        case 'room:set-lock': {
          const retinaKey = normalizeRetinaKey(msg.retinaKey);
          if (retinaKey.length < 8) {
            sendJson(socket, {
              type: 'room:error',
              message: 'Valid retina signature required.',
            });
            return;
          }

          if (currentRoom.ownerRetinaHash) {
            const authorized = verifyRetinaKey(
              retinaKey,
              currentRoom.ownerRetinaHash
            );
            if (!authorized) {
              sendJson(socket, {
                type: 'room:error',
                message: `Only ${currentRoom.ownerName}'s retina can change this room's lock.`,
              });
              return;
            }
          } else {
            currentRoom.ownerRetinaHash = hashRetinaKey(retinaKey);
            currentRoom.ownerName = currentPeerInfo.name;
            currentRoom.ownerIrisSeed = Number.isFinite(msg.irisSeed)
              ? Math.abs(Math.floor(Number(msg.irisSeed))) % 999999
              : currentPeerInfo.irisSeed || 104729;
          }

          if (msg.roomTitle && msg.roomTitle.trim()) {
            currentRoom.title = msg.roomTitle.trim().slice(0, 28);
          }
          currentRoom.locked = Boolean(msg.locked);
          currentRoom.updatedAt = Date.now();
          currentIsOwner = true;
          const peerRecord = currentRoom.peers.get(peerId);
          if (peerRecord) peerRecord.isOwner = true;
          scheduleSave();

          for (const [, peer] of currentRoom.peers.entries()) {
            sendJson(peer.socket, {
              type: 'room:lock-updated',
              roomMeta: buildRoomMeta(currentRoom, peer.isOwner),
              byName: currentPeerInfo.name,
            });
          }
          broadcastDirectory();
          break;
        }

        case 'player:update': {
          currentPeerInfo.name =
            String(msg.playerName || currentPeerInfo.name)
              .trim()
              .slice(0, 20) || currentPeerInfo.name;
          currentPeerInfo.color = String(
            msg.playerColor || currentPeerInfo.color
          ).slice(0, 16);
          broadcast(
            currentRoom,
            {type: 'peer:updated', peer: currentPeerInfo},
            peerId
          );
          break;
        }

        case 'voice:state': {
          currentPeerInfo.voiceActive = Boolean(msg.voiceActive);
          currentPeerInfo.voiceMuted = Boolean(msg.voiceMuted);
          currentPeerInfo.speaking = Boolean(msg.speaking && !msg.voiceMuted);
          broadcast(
            currentRoom,
            {
              type: 'peer:voice-state',
              peerId,
              voiceActive: currentPeerInfo.voiceActive,
              voiceMuted: currentPeerInfo.voiceMuted,
              speaking: currentPeerInfo.speaking,
            },
            peerId
          );
          break;
        }

        case 'rtc:offer': {
          const target = currentRoom.peers.get(msg.targetPeerId);
          if (!target || !msg.sdp || typeof msg.sdp.sdp !== 'string') return;
          sendJson(target.socket, {
            type: 'rtc:offer',
            fromPeerId: peerId,
            sdp: {
              type: 'offer',
              sdp: msg.sdp.sdp.slice(0, 32_000),
            },
          });
          break;
        }

        case 'rtc:answer': {
          const target = currentRoom.peers.get(msg.targetPeerId);
          if (!target || !msg.sdp || typeof msg.sdp.sdp !== 'string') return;
          sendJson(target.socket, {
            type: 'rtc:answer',
            fromPeerId: peerId,
            sdp: {
              type: 'answer',
              sdp: msg.sdp.sdp.slice(0, 32_000),
            },
          });
          break;
        }

        case 'rtc:ice': {
          const target = currentRoom.peers.get(msg.targetPeerId);
          if (
            !target ||
            !msg.candidate ||
            typeof msg.candidate.candidate !== 'string'
          ) {
            return;
          }
          sendJson(target.socket, {
            type: 'rtc:ice',
            fromPeerId: peerId,
            candidate: {
              candidate: msg.candidate.candidate.slice(0, 2048),
              sdpMid:
                typeof msg.candidate.sdpMid === 'string'
                  ? msg.candidate.sdpMid.slice(0, 64)
                  : null,
              sdpMLineIndex:
                typeof msg.candidate.sdpMLineIndex === 'number'
                  ? msg.candidate.sdpMLineIndex
                  : null,
            },
          });
          break;
        }

        case 'avatar:pose': {
          currentPeerInfo.pose = {
            headPos: sanitizeVec3(msg.pose?.headPos),
            headQuat: sanitizeQuat(msg.pose?.headQuat),
            leftHandPos: msg.pose?.leftHandPos
              ? sanitizeVec3(msg.pose.leftHandPos)
              : undefined,
            rightHandPos: msg.pose?.rightHandPos
              ? sanitizeVec3(msg.pose.rightHandPos)
              : undefined,
            gesture: msg.pose?.gesture
              ? String(msg.pose.gesture).slice(0, 24)
              : undefined,
          };
          broadcast(
            currentRoom,
            {type: 'peer:pose', peerId, pose: currentPeerInfo.pose},
            peerId
          );
          break;
        }

        case 'object:create': {
          const incoming = msg.object;
          if (!incoming || typeof incoming.id !== 'string') return;
          if (!VALID_CATALOG_IDS.has(incoming.itemId)) return;
          if (currentRoom.objects.has(incoming.id)) return;
          if (currentRoom.objects.size >= 120) return;

          const customSpec =
            incoming.itemId === 'custom'
              ? sanitizeCustomSpec(incoming.customSpec)
              : undefined;

          const cleanObject: PlacedObjectData = {
            id: incoming.id.slice(0, 64),
            itemId: incoming.itemId,
            position: sanitizeVec3(incoming.position),
            quaternion: sanitizeQuat(incoming.quaternion),
            scale: Math.min(2.5, Math.max(0.35, Number(incoming.scale) || 1)),
            color: String(incoming.color || '#4F8CFF').slice(0, 16),
            active: Boolean(incoming.active),
            variant: Number.isFinite(incoming.variant)
              ? Number(incoming.variant)
              : 0,
            surfaceLabel: String(incoming.surfaceLabel || 'room').slice(0, 24),
            updatedBy: currentPeerInfo.name,
            updatedAt: Date.now(),
            ...(customSpec ? {customSpec} : {}),
          };
          currentRoom.objects.set(cleanObject.id, cleanObject);
          currentRoom.updatedAt = Date.now();
          scheduleSave();
          broadcast(currentRoom, {
            type: 'object:created',
            object: cleanObject,
            byPeerId: peerId,
          });
          broadcastDirectory();
          break;
        }

        case 'object:update': {
          const existing = currentRoom.objects.get(msg.id);
          if (!existing || !msg.patch) return;
          const updated: PlacedObjectData = {
            ...existing,
            position: msg.patch.position
              ? sanitizeVec3(msg.patch.position, existing.position)
              : existing.position,
            quaternion: msg.patch.quaternion
              ? sanitizeQuat(msg.patch.quaternion, existing.quaternion)
              : existing.quaternion,
            scale:
              msg.patch.scale !== undefined
                ? Math.min(
                    2.5,
                    Math.max(0.35, Number(msg.patch.scale) || existing.scale)
                  )
                : existing.scale,
            color:
              msg.patch.color !== undefined
                ? String(msg.patch.color).slice(0, 16)
                : existing.color,
            active:
              msg.patch.active !== undefined
                ? Boolean(msg.patch.active)
                : existing.active,
            variant:
              msg.patch.variant !== undefined &&
              Number.isFinite(msg.patch.variant)
                ? Number(msg.patch.variant)
                : existing.variant,
            surfaceLabel:
              msg.patch.surfaceLabel !== undefined
                ? String(msg.patch.surfaceLabel).slice(0, 24)
                : existing.surfaceLabel,
            customSpec:
              existing.itemId === 'custom' && msg.patch.customSpec
                ? sanitizeCustomSpec(msg.patch.customSpec)
                : existing.customSpec,
            updatedBy: currentPeerInfo.name,
            updatedAt: Date.now(),
          };
          currentRoom.objects.set(updated.id, updated);
          currentRoom.updatedAt = Date.now();
          scheduleSave();
          broadcast(
            currentRoom,
            {
              type: 'object:updated',
              object: updated,
              byPeerId: peerId,
            },
            peerId
          );
          break;
        }

        case 'object:delete': {
          if (!currentRoom.objects.has(msg.id)) return;
          currentRoom.objects.delete(msg.id);
          currentRoom.updatedAt = Date.now();
          scheduleSave();
          broadcast(currentRoom, {
            type: 'object:deleted',
            id: msg.id,
            byPeerId: peerId,
          });
          broadcastDirectory();
          break;
        }

        case 'object:interact': {
          const existing = currentRoom.objects.get(msg.id);
          if (!existing) return;
          existing.active = Boolean(msg.active);
          existing.variant = Number.isFinite(msg.variant)
            ? Number(msg.variant)
            : existing.variant;
          existing.updatedBy = currentPeerInfo.name;
          existing.updatedAt = Date.now();
          scheduleSave();
          broadcast(
            currentRoom,
            {
              type: 'object:interacted',
              id: existing.id,
              active: existing.active,
              variant: existing.variant,
              byPeerId: peerId,
              byName: currentPeerInfo.name,
              byColor: currentPeerInfo.color,
            },
            peerId
          );
          break;
        }

        case 'room:scan-ping': {
          broadcast(
            currentRoom,
            {
              type: 'room:scan-ping',
              origin: sanitizeVec3(msg.origin),
              color: currentPeerInfo.color,
              byPeerId: peerId,
            },
            peerId
          );
          break;
        }

        case 'room:clear': {
          currentRoom.objects.clear();
          currentRoom.updatedAt = Date.now();
          scheduleSave();
          broadcast(currentRoom, {
            type: 'room:cleared',
            byPeerId: peerId,
          });
          broadcastDirectory();
          break;
        }
      }
    });

    socket.on('close', () => {
      connectedSockets.delete(socket);
      leaveCurrentRoom();
    });
    socket.on('error', () => {
      connectedSockets.delete(socket);
      leaveCurrentRoom();
    });
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.use((_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`XR Rooms server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
