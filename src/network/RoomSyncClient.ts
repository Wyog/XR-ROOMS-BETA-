import type {
  ClientToServerMessage,
  PeerInfo,
  PeerPose,
  PlacedObjectData,
  RoomLockMetadata,
  RoomSummary,
  RtcIceCandidatePayload,
  RtcSessionDescriptionPayload,
  ServerToClientMessage,
} from '../types';

export interface RoomSyncHandlers {
  onConnectionChange: (connected: boolean) => void;
  onRoomState: (data: {
    roomCode: string;
    roomMeta: RoomLockMetadata;
    selfId: string;
    objects: PlacedObjectData[];
    peers: PeerInfo[];
  }) => void;
  onRoomLocked: (data: {
    roomCode: string;
    title: string;
    ownerName: string;
    ownerIrisSeed: number;
    reason: string;
  }) => void;
  onRoomLockUpdated: (roomMeta: RoomLockMetadata, byName: string) => void;
  onRoomError: (message: string) => void;
  onRoomsDirectory: (rooms: RoomSummary[]) => void;
  onPeerJoined: (peer: PeerInfo) => void;
  onPeerUpdated: (peer: PeerInfo) => void;
  onPeerLeft: (peerId: string) => void;
  onPeerPose: (peerId: string, pose: PeerPose) => void;
  onPeerVoiceState: (
    peerId: string,
    voiceActive: boolean,
    voiceMuted: boolean,
    speaking: boolean
  ) => void;
  onRtcOffer: (fromPeerId: string, sdp: RtcSessionDescriptionPayload) => void;
  onRtcAnswer: (fromPeerId: string, sdp: RtcSessionDescriptionPayload) => void;
  onRtcIce: (fromPeerId: string, candidate: RtcIceCandidatePayload) => void;
  onObjectCreated: (object: PlacedObjectData, byPeerId: string) => void;
  onObjectUpdated: (object: PlacedObjectData, byPeerId: string) => void;
  onObjectDeleted: (id: string, byPeerId: string) => void;
  onObjectInteracted: (msg: {
    id: string;
    active: boolean;
    variant: number;
    byPeerId: string;
    byName: string;
    byColor: string;
  }) => void;
  onScanPing: (
    origin: [number, number, number],
    color: string,
    byPeerId: string
  ) => void;
  onRoomCleared: (byPeerId: string) => void;
}

export class RoomSyncClient {
  private socket: WebSocket | null = null;
  private reconnectTimer: number | null = null;
  private reconnectAttempt = 0;
  private disposed = false;
  private roomCode: string;
  private playerName: string;
  private playerColor: string;
  private irisSeed: number;
  private lastRetinaKey?: string;
  private selfId = '';
  private handlers: RoomSyncHandlers;

  constructor(
    roomCode: string,
    playerName: string,
    playerColor: string,
    irisSeed: number,
    retinaKey: string | undefined,
    handlers: RoomSyncHandlers
  ) {
    this.roomCode = roomCode;
    this.playerName = playerName;
    this.playerColor = playerColor;
    this.irisSeed = irisSeed;
    this.lastRetinaKey = retinaKey;
    this.handlers = handlers;
  }

  getSelfId(): string {
    return this.selfId;
  }

  getRoomCode(): string {
    return this.roomCode;
  }

  connect() {
    if (this.disposed) return;
    if (
      this.socket &&
      (this.socket.readyState === WebSocket.OPEN ||
        this.socket.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws`;
    const ws = new WebSocket(wsUrl);
    this.socket = ws;

    ws.onopen = () => {
      this.reconnectAttempt = 0;
      this.handlers.onConnectionChange(true);
      this.send({
        type: 'join',
        roomCode: this.roomCode,
        playerName: this.playerName,
        playerColor: this.playerColor,
        irisSeed: this.irisSeed,
        retinaKey: this.lastRetinaKey,
      });
    };

    ws.onmessage = (event) => {
      let msg: ServerToClientMessage;
      try {
        msg = JSON.parse(String(event.data)) as ServerToClientMessage;
      } catch {
        return;
      }
      this.handleMessage(msg);
    };

    ws.onclose = () => {
      this.handlers.onConnectionChange(false);
      if (this.socket === ws) {
        this.socket = null;
      }
      if (!this.disposed) {
        const delay = Math.min(
          5000,
          600 * Math.pow(1.6, this.reconnectAttempt++)
        );
        this.reconnectTimer = window.setTimeout(() => this.connect(), delay);
      }
    };

    ws.onerror = () => {
      ws.close();
    };
  }

  private handleMessage(msg: ServerToClientMessage) {
    switch (msg.type) {
      case 'room:state':
        this.selfId = msg.selfId;
        this.roomCode = msg.roomCode;
        this.syncUrlRoomParam(msg.roomCode);
        this.handlers.onRoomState(msg);
        break;
      case 'room:locked':
        this.handlers.onRoomLocked(msg);
        break;
      case 'room:lock-updated':
        this.handlers.onRoomLockUpdated(msg.roomMeta, msg.byName);
        break;
      case 'room:error':
        this.handlers.onRoomError(msg.message);
        break;
      case 'rooms:directory':
        this.handlers.onRoomsDirectory(msg.rooms);
        break;
      case 'peer:joined':
        this.handlers.onPeerJoined(msg.peer);
        break;
      case 'peer:updated':
        this.handlers.onPeerUpdated(msg.peer);
        break;
      case 'peer:left':
        this.handlers.onPeerLeft(msg.peerId);
        break;
      case 'peer:pose':
        this.handlers.onPeerPose(msg.peerId, msg.pose);
        break;
      case 'peer:voice-state':
        this.handlers.onPeerVoiceState(
          msg.peerId,
          msg.voiceActive,
          msg.voiceMuted,
          msg.speaking
        );
        break;
      case 'rtc:offer':
        this.handlers.onRtcOffer(msg.fromPeerId, msg.sdp);
        break;
      case 'rtc:answer':
        this.handlers.onRtcAnswer(msg.fromPeerId, msg.sdp);
        break;
      case 'rtc:ice':
        this.handlers.onRtcIce(msg.fromPeerId, msg.candidate);
        break;
      case 'object:created':
        this.handlers.onObjectCreated(msg.object, msg.byPeerId);
        break;
      case 'object:updated':
        this.handlers.onObjectUpdated(msg.object, msg.byPeerId);
        break;
      case 'object:deleted':
        this.handlers.onObjectDeleted(msg.id, msg.byPeerId);
        break;
      case 'object:interacted':
        this.handlers.onObjectInteracted(msg);
        break;
      case 'room:scan-ping':
        this.handlers.onScanPing(msg.origin, msg.color, msg.byPeerId);
        break;
      case 'room:cleared':
        this.handlers.onRoomCleared(msg.byPeerId);
        break;
    }
  }

  private syncUrlRoomParam(code: string) {
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.get('room') !== code) {
        url.searchParams.set('room', code);
        window.history.replaceState({}, '', url.toString());
      }
    } catch {
      // Ignore history errors in restricted contexts
    }
  }

  send(message: ClientToServerMessage) {
    if (this.socket && this.socket.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify(message));
    }
  }

  joinRoom(
    roomCode: string,
    opts?: {retinaKey?: string; roomTitle?: string; createLocked?: boolean}
  ) {
    const cleaned = roomCode.trim().toUpperCase().slice(0, 8) || this.roomCode;
    if (opts?.retinaKey !== undefined) {
      this.lastRetinaKey = opts.retinaKey;
    }
    this.send({
      type: 'join',
      roomCode: cleaned,
      playerName: this.playerName,
      playerColor: this.playerColor,
      irisSeed: this.irisSeed,
      retinaKey: opts?.retinaKey ?? this.lastRetinaKey,
      roomTitle: opts?.roomTitle,
      createLocked: opts?.createLocked,
    });
  }

  requestRoomsDirectory() {
    this.send({type: 'rooms:list'});
  }

  setRoomLock(
    locked: boolean,
    retinaKey: string,
    irisSeed: number,
    roomTitle?: string
  ) {
    this.lastRetinaKey = retinaKey;
    this.send({
      type: 'room:set-lock',
      locked,
      retinaKey,
      irisSeed,
      roomTitle,
    });
  }

  updateProfile(playerName: string, playerColor: string) {
    this.playerName = playerName;
    this.playerColor = playerColor;
    this.send({type: 'player:update', playerName, playerColor});
  }

  sendVoiceState(voiceActive: boolean, voiceMuted: boolean, speaking: boolean) {
    this.send({type: 'voice:state', voiceActive, voiceMuted, speaking});
  }

  sendRtcOffer(targetPeerId: string, sdp: RtcSessionDescriptionPayload) {
    this.send({type: 'rtc:offer', targetPeerId, sdp});
  }

  sendRtcAnswer(targetPeerId: string, sdp: RtcSessionDescriptionPayload) {
    this.send({type: 'rtc:answer', targetPeerId, sdp});
  }

  sendRtcIce(targetPeerId: string, candidate: RtcIceCandidatePayload) {
    this.send({type: 'rtc:ice', targetPeerId, candidate});
  }

  createObject(object: PlacedObjectData) {
    this.send({type: 'object:create', object});
  }

  updateObject(
    id: string,
    patch: Partial<Omit<PlacedObjectData, 'id' | 'itemId'>>
  ) {
    this.send({type: 'object:update', id, patch});
  }

  deleteObject(id: string) {
    this.send({type: 'object:delete', id});
  }

  interactObject(id: string, active: boolean, variant: number) {
    this.send({type: 'object:interact', id, active, variant});
  }

  sendScanPing(origin: [number, number, number]) {
    this.send({type: 'room:scan-ping', origin, color: this.playerColor});
  }

  clearRoom() {
    this.send({type: 'room:clear'});
  }

  sendPose(pose: PeerPose) {
    this.send({type: 'avatar:pose', pose});
  }

  dispose() {
    this.disposed = true;
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.socket?.close();
    this.socket = null;
  }
}
