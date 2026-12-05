export type CatalogItemId =
  | 'lamp'
  | 'arcade'
  | 'speaker'
  | 'plant'
  | 'globe'
  | 'chair'
  | 'neonframe'
  | 'toy'
  | 'custom';

export type CustomBaseShape =
  | 'pedestal'
  | 'vase'
  | 'crystal'
  | 'totem'
  | 'arch'
  | 'orbiter';

export type CustomAccentShape =
  | 'ring'
  | 'crown'
  | 'spikes'
  | 'halo'
  | 'wings'
  | 'none';

export type CustomPatternStyle = 'solid' | 'grid' | 'stripes' | 'nebula';

export interface CustomDecorationSpec {
  label: string;
  baseShape: CustomBaseShape;
  accentShape: CustomAccentShape;
  pattern: CustomPatternStyle;
  glowIntensity: number;
  spinSpeed: number;
}

export type PlacementSurfacePreference = 'horizontal' | 'wall' | 'any';

export interface CatalogItemDef {
  id: CatalogItemId;
  name: string;
  category: 'Decor' | 'Furniture' | 'Interactive' | 'Play' | 'Custom';
  icon: string;
  description: string;
  defaultColor: string;
  defaultScale: number;
  surfacePreference: PlacementSurfacePreference;
}

export interface FinishSwatch {
  id: string;
  label: string;
  hex: string;
}

export type Vec3Tuple = [number, number, number];
export type QuatTuple = [number, number, number, number];

export interface PlacedObjectData {
  id: string;
  itemId: CatalogItemId;
  position: Vec3Tuple;
  quaternion: QuatTuple;
  scale: number;
  color: string;
  active: boolean;
  variant: number;
  surfaceLabel: string;
  updatedBy: string;
  updatedAt: number;
  customSpec?: CustomDecorationSpec;
}

export interface PeerPose {
  headPos: Vec3Tuple;
  headQuat: QuatTuple;
  leftHandPos?: Vec3Tuple;
  rightHandPos?: Vec3Tuple;
  gesture?: string;
}

export interface PeerInfo {
  id: string;
  name: string;
  color: string;
  irisSeed?: number;
  voiceActive?: boolean;
  voiceMuted?: boolean;
  speaking?: boolean;
  pose?: PeerPose;
}

export interface RoomSummary {
  code: string;
  title: string;
  ownerName: string;
  ownerIrisSeed: number;
  objectCount: number;
  peerCount: number;
  locked: boolean;
  updatedAt: number;
}

export interface RoomLockMetadata {
  code: string;
  title: string;
  ownerName: string;
  ownerIrisSeed: number;
  locked: boolean;
  isOwner: boolean;
}

export interface OpticIdentity {
  retinaKey: string;
  irisSeed: number;
}

export type ScanOverlayMode = 'mesh' | 'furniture' | 'clean';

export type InteractionMode = 'interact' | 'place';

export interface RoomSurfaceStats {
  floors: number;
  furniture: number;
  walls: number;
  meshes: number;
  depthReady: boolean;
}

export interface RtcSessionDescriptionPayload {
  type: 'offer' | 'answer';
  sdp: string;
}

export interface RtcIceCandidatePayload {
  candidate: string;
  sdpMid?: string | null;
  sdpMLineIndex?: number | null;
}

export type ClientToServerMessage =
  | {
      type: 'join';
      roomCode: string;
      playerName: string;
      playerColor: string;
      irisSeed: number;
      retinaKey?: string;
      roomTitle?: string;
      createLocked?: boolean;
    }
  | {
      type: 'rooms:list';
    }
  | {
      type: 'room:set-lock';
      locked: boolean;
      retinaKey: string;
      irisSeed: number;
      roomTitle?: string;
    }
  | {
      type: 'object:create';
      object: PlacedObjectData;
    }
  | {
      type: 'object:update';
      id: string;
      patch: Partial<Omit<PlacedObjectData, 'id' | 'itemId'>>;
    }
  | {
      type: 'object:delete';
      id: string;
    }
  | {
      type: 'object:interact';
      id: string;
      active: boolean;
      variant: number;
    }
  | {
      type: 'room:scan-ping';
      origin: Vec3Tuple;
      color: string;
    }
  | {
      type: 'room:clear';
    }
  | {
      type: 'avatar:pose';
      pose: PeerPose;
    }
  | {
      type: 'player:update';
      playerName: string;
      playerColor: string;
    }
  | {
      type: 'voice:state';
      voiceActive: boolean;
      voiceMuted: boolean;
      speaking: boolean;
    }
  | {
      type: 'rtc:offer';
      targetPeerId: string;
      sdp: RtcSessionDescriptionPayload;
    }
  | {
      type: 'rtc:answer';
      targetPeerId: string;
      sdp: RtcSessionDescriptionPayload;
    }
  | {
      type: 'rtc:ice';
      targetPeerId: string;
      candidate: RtcIceCandidatePayload;
    };

export type ServerToClientMessage =
  | {
      type: 'room:state';
      roomCode: string;
      roomMeta: RoomLockMetadata;
      selfId: string;
      objects: PlacedObjectData[];
      peers: PeerInfo[];
    }
  | {
      type: 'room:locked';
      roomCode: string;
      title: string;
      ownerName: string;
      ownerIrisSeed: number;
      reason: string;
    }
  | {
      type: 'room:lock-updated';
      roomMeta: RoomLockMetadata;
      byName: string;
    }
  | {
      type: 'room:error';
      message: string;
    }
  | {
      type: 'rooms:directory';
      rooms: RoomSummary[];
    }
  | {
      type: 'peer:joined';
      peer: PeerInfo;
    }
  | {
      type: 'peer:updated';
      peer: PeerInfo;
    }
  | {
      type: 'peer:left';
      peerId: string;
    }
  | {
      type: 'peer:pose';
      peerId: string;
      pose: PeerPose;
    }
  | {
      type: 'peer:voice-state';
      peerId: string;
      voiceActive: boolean;
      voiceMuted: boolean;
      speaking: boolean;
    }
  | {
      type: 'rtc:offer';
      fromPeerId: string;
      sdp: RtcSessionDescriptionPayload;
    }
  | {
      type: 'rtc:answer';
      fromPeerId: string;
      sdp: RtcSessionDescriptionPayload;
    }
  | {
      type: 'rtc:ice';
      fromPeerId: string;
      candidate: RtcIceCandidatePayload;
    }
  | {
      type: 'object:created';
      object: PlacedObjectData;
      byPeerId: string;
    }
  | {
      type: 'object:updated';
      object: PlacedObjectData;
      byPeerId: string;
    }
  | {
      type: 'object:deleted';
      id: string;
      byPeerId: string;
    }
  | {
      type: 'object:interacted';
      id: string;
      active: boolean;
      variant: number;
      byPeerId: string;
      byName: string;
      byColor: string;
    }
  | {
      type: 'room:scan-ping';
      origin: Vec3Tuple;
      color: string;
      byPeerId: string;
    }
  | {
      type: 'room:cleared';
      byPeerId: string;
    };
