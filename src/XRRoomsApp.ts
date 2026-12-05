import * as THREE from 'three';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import * as xb from 'xrblocks';
import {soundFX} from './audio/SoundFX';
import {
  createStarterRoomObjects,
  DEFAULT_ROOM_CODE,
  FINISH_SWATCHES,
  generateDefaultPlayerName,
  generateRoomCode,
  getCatalogItem,
  PEER_AVATAR_COLORS,
} from './constants';
import {HandGestureController} from './gestures/HandGestureController';
import {MobileWebcamController} from './mobile/MobileWebcamController';
import {FriendAvatar} from './network/FriendAvatar';
import {RoomSyncClient} from './network/RoomSyncClient';
import {
  VoiceChatManager,
  type VoiceStatusSnapshot,
} from './network/VoiceChatManager';
import {PlacedItemScript} from './objects/PlacedItemScript';
import {OpticEyeScanner} from './optic/OpticEyeScanner';
import {loadOrCreateOpticIdentity} from './optic/OpticIdentity';
import {RoomScannerScript} from './scanner/RoomScannerScript';
import type {
  CatalogItemId,
  CustomDecorationSpec,
  InteractionMode,
  OpticIdentity,
  PeerInfo,
  PeerPose,
  PlacedObjectData,
  RoomLockMetadata,
  RoomSummary,
} from './types';
import {StatusOverlay} from './ui/StatusOverlay';
import {StudioCard} from './ui/StudioCard';

const _camPos = new THREE.Vector3();
const _camQuat = new THREE.Quaternion();
const _camDir = new THREE.Vector3();
const _handPos = new THREE.Vector3();

export class XRRoomsApp extends xb.Script {
  private scanner!: RoomScannerScript;
  private gestures!: HandGestureController;
  private studioCard!: StudioCard;
  private statusOverlay!: StatusOverlay;
  private opticScanner!: OpticEyeScanner;
  private mobileWebcam!: MobileWebcamController;
  private sync!: RoomSyncClient;
  private voice!: VoiceChatManager;
  private pointerRaycaster = new THREE.Raycaster();
  private pointerNdc = new THREE.Vector2();

  private opticIdentity: OpticIdentity = loadOrCreateOpticIdentity();
  private currentRoomMeta: RoomLockMetadata = {
    code: DEFAULT_ROOM_CODE,
    title: 'Nova Showcase',
    ownerName: 'StudioHost',
    ownerIrisSeed: 42891,
    locked: false,
    isOwner: false,
  };

  private itemsRoot = new THREE.Group();
  private peersRoot = new THREE.Group();
  private itemsById = new Map<string, PlacedItemScript>();
  private peersById = new Map<string, FriendAvatar>();
  private peerInfos = new Map<string, PeerInfo>();

  private selectedItemId: string | null = null;
  private interactionMode: InteractionMode = 'interact';
  private armedCatalogId: CatalogItemId | null = null;
  private armedCustomSpec: CustomDecorationSpec | null = null;
  private armedCustomColor: string | null = null;
  private connected = false;
  private playerName = generateDefaultPlayerName();
  private playerColor =
    PEER_AVATAR_COLORS[Math.floor(Math.random() * PEER_AVATAR_COLORS.length)];
  private lastPoseSentAt = 0;
  private envMap: THREE.Texture | null = null;
  private uiValidated = false;
  private hasCustomCardPose = false;
  private onWindowResize = () => {
    this.uiValidated = false;
    if (this.mobileWebcam?.isActive()) {
      if (this.studioCard?.visible) {
        this.summonStudioCard();
      }
      return;
    }
    if (!this.hasCustomCardPose && !xb.core.renderer?.xr?.isPresenting) {
      this.positionDesktopStudioCard();
    }
  };

  override init() {
    this.setupLighting();
    this.add(this.itemsRoot, this.peersRoot);

    const initialRoom = this.getRoomCodeFromUrl();
    const initialRetina = this.getRetinaKeyFromUrl();

    this.scanner = new RoomScannerScript((stats) => {
      this.studioCard?.updateScanStats(stats);
    });
    this.add(this.scanner);

    this.gestures = new HandGestureController({
      onGestureStateChange: (label) => {
        this.statusOverlay?.setGestureLabel(label);
      },
      onSpreadMenuToggle: () => this.summonStudioCard(),
      onThumbsUpColorCycle: () => this.cycleSelectedColor(),
      onFistScanPulse: () => this.handlePulseScan(),
    });
    this.add(this.gestures);

    this.statusOverlay = new StatusOverlay();
    this.add(this.statusOverlay);

    this.opticScanner = new OpticEyeScanner();
    this.add(this.opticScanner);

    this.studioCard = new StudioCard(
      initialRoom,
      this.playerName,
      this.opticIdentity.retinaKey,
      {
        onPulseScan: () => this.handlePulseScan(),
        onCycleOverlay: () => this.handleCycleOverlay(),
        onSpawnStarterPack: () => this.handleSpawnStarterPack(),
        onClearRoom: () => this.handleClearRoom(),
        onArmPlaceItem: (itemId) => this.armPlaceMode(itemId),
        onDropItemNearby: (itemId) => void this.dropItemNearby(itemId),
        onCancelPlaceMode: () => this.disarmPlaceMode(),
        onCreateCustomDecor: (spec, colorHex, armForTap) =>
          void this.handleCreateCustomDecor(spec, colorHex, armForTap),
        onSelectColorSwatch: (hex) => this.customizeSelectedColor(hex),
        onScaleSelected: (delta) => this.scaleSelectedItem(delta),
        onRotateSelected: () => this.rotateSelectedItem(),
        onInteractSelected: () => this.interactSelectedItem(),
        onDeleteSelected: () => this.deleteSelectedItem(),
        onJoinRoomCode: (code, retina) => this.joinRoom(code, retina),
        onCreateNewRoom: (locked) => this.createPersonalRoom(locked),
        onRefreshRooms: () => this.sync.requestRoomsDirectory(),
        onCopyInviteLink: () => void this.copyInviteLink(),
        onUpdatePlayerName: (name) => this.updatePlayerName(name),
        onToggleVoiceJoin: () => void this.toggleVoiceChat(),
        onToggleVoiceMute: () => this.toggleVoiceMute(),
        onToggleRoomLock: () => this.toggleCurrentRoomLock(),
        onCopyMyRetinaKey: () => void this.copyMyRetinaKey(),
        onPreviewMyOpticEye: () => this.previewMyOpticEye(),
        onSubmitGateRetina: (code, retina) =>
          this.submitGateRetina(code, retina),
        onToggleMobileWebcam: () => void this.toggleMobileWebcamMode(),
        onFlipMobileCamera: () => void this.flipMobileCamera(),
        onTabChanged: () => {
          this.uiValidated = false;
        },
      }
    );
    this.positionDesktopStudioCard();
    this.add(this.studioCard);
    window.addEventListener('resize', this.onWindowResize);

    this.mobileWebcam = new MobileWebcamController({
      onModeChanged: (active) => this.handleMobileWebcamModeChanged(active),
      onSummonMenu: () => this.toggleMobileStudioCard(),
      isPointerOverInteractive: (clientX, clientY) =>
        this.isPointerOverInteractive(clientX, clientY),
    });
    this.attachMobileLauncherButton();

    this.sync = new RoomSyncClient(
      initialRoom,
      this.playerName,
      this.playerColor,
      this.opticIdentity.irisSeed,
      initialRetina || this.opticIdentity.retinaKey,
      {
        onConnectionChange: (isOnline) => {
          this.connected = isOnline;
          this.refreshRoomUI();
        },
        onRoomState: ({roomCode, roomMeta, objects, peers}) => {
          this.currentRoomMeta = roomMeta;
          this.applyFullRoomState(roomCode, objects, peers);
          this.studioCard.updateRoomMeta(roomMeta);
          this.studioCard.clearLockedRoomGate();
          this.voice.resetRoomPeers(peers.map((p) => p.id));
          if (this.opticScanner.visible) {
            this.opticScanner.setPhase(
              'granted',
              'RETINA MATCHED — ACCESS GRANTED',
              2.2
            );
            soundFX.playOpticGranted();
          }
        },
        onRoomLocked: ({roomCode, title, ownerName, ownerIrisSeed, reason}) => {
          this.studioCard.promptLockedRoomGate(
            roomCode,
            title,
            ownerName,
            reason
          );
          this.studioCard.setStatusMessage(reason);
          this.opticScanner.showForGate(
            roomCode,
            title,
            ownerName,
            ownerIrisSeed,
            reason.toLowerCase().includes('mismatch') ? 'denied' : 'idle',
            reason.toLowerCase().includes('mismatch')
              ? 'RETINA MISMATCH — DENIED'
              : 'OWNER RETINA REQUIRED'
          );
          if (reason.toLowerCase().includes('mismatch')) {
            soundFX.playOpticDenied();
          } else {
            soundFX.playOpticScan();
          }
        },
        onRoomLockUpdated: (roomMeta, byName) => {
          this.currentRoomMeta = roomMeta;
          this.studioCard.updateRoomMeta(roomMeta);
          this.studioCard.setStatusMessage(
            roomMeta.locked
              ? `${byName} locked room ${roomMeta.code} with their Optic Retina.`
              : `${byName} unlocked room ${roomMeta.code}.`
          );
          this.refreshRoomUI();
        },
        onRoomError: (message) => {
          this.studioCard.setStatusMessage(message);
          soundFX.playOpticDenied();
        },
        onRoomsDirectory: (rooms: RoomSummary[]) => {
          this.studioCard.updateRoomsDirectory(rooms, this.sync.getRoomCode());
        },
        onPeerJoined: (peer) => {
          this.upsertPeer(peer);
          this.voice.handlePeerJoined(peer.id);
          soundFX.playPeerJoin();
          this.studioCard.setStatusMessage(`${peer.name} joined the room!`);
          this.refreshRoomUI();
        },
        onPeerUpdated: (peer) => {
          this.upsertPeer(peer);
          this.refreshRoomUI();
        },
        onPeerLeft: (peerId) => {
          const info = this.peerInfos.get(peerId);
          this.voice.handlePeerLeft(peerId);
          this.removePeer(peerId);
          if (info) {
            this.studioCard.setStatusMessage(`${info.name} left the room.`);
          }
          this.refreshRoomUI();
        },
        onPeerPose: (peerId, pose) => {
          this.peersById.get(peerId)?.applyPose(pose);
        },
        onPeerVoiceState: (peerId, voiceActive, voiceMuted, speaking) => {
          const info = this.peerInfos.get(peerId);
          if (info) {
            info.voiceActive = voiceActive;
            info.voiceMuted = voiceMuted;
            info.speaking = speaking;
          }
          this.peersById
            .get(peerId)
            ?.setVoiceState(voiceActive, voiceMuted, speaking);
          this.refreshRoomUI();
        },
        onRtcOffer: (fromPeerId, sdp) =>
          void this.voice.handleOffer(fromPeerId, sdp),
        onRtcAnswer: (fromPeerId, sdp) =>
          void this.voice.handleAnswer(fromPeerId, sdp),
        onRtcIce: (fromPeerId, candidate) =>
          void this.voice.handleIce(fromPeerId, candidate),
        onObjectCreated: (object, byPeerId) => {
          this.upsertObject(object, byPeerId !== this.sync.getSelfId());
          if (byPeerId !== this.sync.getSelfId()) {
            const peer = this.peersById.get(byPeerId);
            peer?.pulseBeamTo(
              new THREE.Vector3(
                object.position[0],
                object.position[1] + 0.12,
                object.position[2]
              )
            );
            const label = getCatalogItem(
              object.itemId,
              object.customSpec?.label
            ).name;
            this.studioCard.setStatusMessage(`${object.updatedBy} placed ${label}`);
          }
        },
        onObjectUpdated: (object, byPeerId) => {
          if (byPeerId === this.sync.getSelfId()) return;
          this.upsertObject(object, false);
          if (this.selectedItemId === object.id) {
            this.studioCard.updateSelectedObject(
              object,
              getCatalogItem(object.itemId, object.customSpec?.label).name
            );
          }
        },
        onObjectDeleted: (id) => {
          this.removeObjectLocally(id);
        },
        onObjectInteracted: ({id, active, variant, byPeerId, byName}) => {
          if (byPeerId === this.sync.getSelfId()) return;
          const item = this.itemsById.get(id);
          if (item) {
            item.triggerRemoteInteraction(active, variant);
            const peer = this.peersById.get(byPeerId);
            peer?.pulseBeamTo(
              item.position.clone().add(new THREE.Vector3(0, 0.15, 0))
            );
            const label = getCatalogItem(
              item.data.itemId,
              item.data.customSpec?.label
            ).name;
            this.studioCard.setStatusMessage(
              `${byName} interacted with ${label}`
            );
            if (this.selectedItemId === id) {
              this.studioCard.updateSelectedObject(item.data, label);
            }
          }
        },
        onScanPing: (origin, color, byPeerId) => {
          if (byPeerId === this.sync.getSelfId()) return;
          this.scanner.triggerScanWave(
            new THREE.Vector3(origin[0], origin[1], origin[2]),
            color
          );
          soundFX.playScanPing();
        },
        onRoomCleared: () => {
          this.clearAllObjectsLocally();
          this.studioCard.setStatusMessage('Room cleared by a friend.');
        },
      }
    );

    this.voice = new VoiceChatManager(this.sync, (snapshot) => {
      this.handleVoiceStatusChange(snapshot);
    });

    this.sync.connect();
    this.statusOverlay.setModeLabel('Interact Objects', '#00F5D4');
    this.refreshRoomUI();
  }

  private setupLighting() {
    this.add(new THREE.HemisphereLight(0xddeeff, 0x3b4252, 2.2));
    const keyLight = new THREE.DirectionalLight(0xfff4e0, 2.4);
    keyLight.position.set(2.5, 4.8, 2.2);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    this.add(keyLight);

    const renderer = xb.core.renderer;
    if (renderer && renderer instanceof THREE.WebGLRenderer) {
      const pmrem = new THREE.PMREMGenerator(renderer);
      this.envMap = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      xb.core.scene.environment = this.envMap;
      pmrem.dispose();
    }
  }

  private getRoomCodeFromUrl(): string {
    const param = new URLSearchParams(window.location.search).get('room');
    if (param) {
      const cleaned = param
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, '')
        .slice(0, 8);
      if (cleaned) return cleaned;
    }
    return DEFAULT_ROOM_CODE;
  }

  private getRetinaKeyFromUrl(): string | undefined {
    const param = new URLSearchParams(window.location.search).get('retina');
    if (param && param.trim().length >= 8) {
      return param.trim().toUpperCase();
    }
    return undefined;
  }

  override onSimulatorStarted() {
    this.scanner.triggerScanWave();
  }

  override onXRSessionStarted() {
    this.scanner.triggerScanWave();
  }

  private applyFullRoomState(
    roomCode: string,
    objects: PlacedObjectData[],
    peers: PeerInfo[]
  ) {
    this.clearAllObjectsLocally();
    for (const obj of objects) {
      this.upsertObject(obj, false);
    }

    const incomingIds = new Set(peers.map((p) => p.id));
    for (const existingId of Array.from(this.peersById.keys())) {
      if (!incomingIds.has(existingId)) {
        this.removePeer(existingId);
      }
    }
    for (const peer of peers) {
      this.upsertPeer(peer);
    }
    this.refreshRoomUI(roomCode);
  }

  private upsertPeer(peer: PeerInfo) {
    this.peerInfos.set(peer.id, peer);
    let avatar = this.peersById.get(peer.id);
    if (!avatar) {
      avatar = new FriendAvatar(peer);
      this.peersById.set(peer.id, avatar);
      this.peersRoot.add(avatar);
    } else {
      avatar.updatePeerInfo(peer);
      if (peer.pose) avatar.applyPose(peer.pose);
      avatar.setVoiceState(
        Boolean(peer.voiceActive),
        Boolean(peer.voiceMuted),
        Boolean(peer.speaking)
      );
    }
  }

  private removePeer(peerId: string) {
    this.peerInfos.delete(peerId);
    const avatar = this.peersById.get(peerId);
    if (avatar) {
      this.peersRoot.remove(avatar);
      avatar.dispose();
      this.peersById.delete(peerId);
    }
  }

  private upsertObject(data: PlacedObjectData, triggerPop: boolean) {
    let item = this.itemsById.get(data.id);
    if (!item) {
      item = new PlacedItemScript(data, {
        onSelectItem: (target) => this.selectItem(target),
        onTransformChange: (target) => this.broadcastTransform(target),
        onInteractItem: (target) => this.broadcastInteraction(target),
      });
      this.itemsById.set(data.id, item);
      this.itemsRoot.add(item);
      if (triggerPop) {
        item.applyData(data, true);
      }
    } else {
      item.applyData(data, triggerPop);
    }
  }

  private removeObjectLocally(id: string) {
    const item = this.itemsById.get(id);
    if (item) {
      this.itemsRoot.remove(item);
      item.dispose();
      this.itemsById.delete(id);
    }
    if (this.selectedItemId === id) {
      this.selectedItemId = null;
      this.studioCard.updateSelectedObject(null);
    }
  }

  private clearAllObjectsLocally() {
    for (const id of Array.from(this.itemsById.keys())) {
      this.removeObjectLocally(id);
    }
  }

  private selectItem(item: PlacedItemScript) {
    if (this.selectedItemId && this.selectedItemId !== item.data.id) {
      this.itemsById.get(this.selectedItemId)?.setSelected(false);
    }
    this.selectedItemId = item.data.id;
    item.setSelected(true);
    this.studioCard.updateSelectedObject(
      item.data,
      getCatalogItem(item.data.itemId, item.data.customSpec?.label).name
    );
  }

  private broadcastTransform(item: PlacedItemScript) {
    this.sync.updateObject(item.data.id, {
      position: item.data.position,
      quaternion: item.data.quaternion,
      scale: item.data.scale,
    });
    if (this.selectedItemId === item.data.id) {
      this.studioCard.updateSelectedObject(
        item.data,
        getCatalogItem(item.data.itemId, item.data.customSpec?.label).name
      );
    }
  }

  private broadcastInteraction(item: PlacedItemScript) {
    this.sync.interactObject(
      item.data.id,
      item.data.active,
      item.data.variant
    );
    const label = getCatalogItem(
      item.data.itemId,
      item.data.customSpec?.label
    ).name;
    this.studioCard.setStatusMessage(`Triggered ${label}`);
    if (this.selectedItemId === item.data.id) {
      this.studioCard.updateSelectedObject(item.data, label);
    }
  }

  private armPlaceMode(
    itemId: CatalogItemId,
    customSpec?: CustomDecorationSpec,
    customColor?: string
  ) {
    const def = getCatalogItem(itemId, customSpec?.label);
    this.armedCatalogId = itemId;
    this.armedCustomSpec = customSpec ?? null;
    this.armedCustomColor = customColor ?? null;
    this.interactionMode = 'place';
    this.studioCard.setArmedPlaceItem(def.name);
    this.studioCard.setStatusMessage(
      `Point & tap any scanned surface to place ${def.name}.`
    );
    this.statusOverlay.setModeLabel(`Place: ${def.name}`, '#FFB703');
    soundFX.playSelect();
  }

  private disarmPlaceMode() {
    this.armedCatalogId = null;
    this.armedCustomSpec = null;
    this.armedCustomColor = null;
    this.interactionMode = 'interact';
    this.studioCard.setArmedPlaceItem(null);
    this.studioCard.setStatusMessage(
      'Tap objects to interact or drag to move & rotate.'
    );
    this.statusOverlay.setModeLabel('Interact Objects', '#00F5D4');
  }

  private async handleCreateCustomDecor(
    spec: CustomDecorationSpec,
    colorHex: string,
    armForSurfaceTap: boolean
  ) {
    if (armForSurfaceTap) {
      this.armPlaceMode('custom', spec, colorHex);
      return;
    }
    await this.dropItemNearby('custom', spec, colorHex);
  }

  private async dropItemNearby(
    itemId: CatalogItemId,
    customSpec?: CustomDecorationSpec,
    overrideColor?: string
  ) {
    const def = getCatalogItem(itemId, customSpec?.label);
    const dummy = new THREE.Object3D();
    let placedOnSurface = false;

    if (def.surfacePreference !== 'wall') {
      placedOnSurface = await xb.world.placeOnHorizontalSurface(
        dummy,
        {milliseconds: 350},
        7
      );
    }

    if (!placedOnSurface) {
      xb.core.camera.getWorldPosition(_camPos);
      xb.core.camera.getWorldDirection(_camDir);
      _camDir.y = 0;
      if (_camDir.lengthSq() < 0.001) _camDir.set(0, 0, -1);
      _camDir.normalize();

      dummy.position.copy(_camPos).addScaledVector(_camDir, 1.05);
      dummy.position.y =
        def.id === 'chair' ? 0.0 : Math.max(0.75, _camPos.y - 0.55);
      const yaw = Math.atan2(-_camDir.x, -_camDir.z);
      dummy.quaternion.setFromEuler(new THREE.Euler(0, yaw, 0));
    }

    this.createAndSyncObject(
      def.id,
      dummy.position,
      dummy.quaternion,
      placedOnSurface ? 'furniture' : 'room',
      customSpec,
      overrideColor
    );
  }

  private createAndSyncObject(
    itemId: CatalogItemId,
    position: THREE.Vector3,
    quaternion: THREE.Quaternion,
    surfaceLabel: string,
    customSpec?: CustomDecorationSpec,
    overrideColor?: string
  ) {
    const def = getCatalogItem(itemId, customSpec?.label);
    const id = `obj-${Date.now().toString(36)}-${Math.random()
      .toString(36)
      .slice(2, 6)}`;
    const newObj: PlacedObjectData = {
      id,
      itemId,
      position: [position.x, position.y, position.z],
      quaternion: [quaternion.x, quaternion.y, quaternion.z, quaternion.w],
      scale: def.defaultScale,
      color: overrideColor ?? def.defaultColor,
      active:
        itemId === 'lamp' ||
        itemId === 'globe' ||
        itemId === 'neonframe' ||
        itemId === 'custom',
      variant: 0,
      surfaceLabel,
      updatedBy: this.playerName,
      updatedAt: Date.now(),
      ...(itemId === 'custom' && customSpec ? {customSpec} : {}),
    };

    this.upsertObject(newObj, true);
    const created = this.itemsById.get(id);
    if (created) this.selectItem(created);
    this.sync.createObject(newObj);
    soundFX.playPlace();
    this.studioCard.setStatusMessage(`Placed ${def.name} on ${surfaceLabel}!`);
  }

  override onSelectStart(event: xb.SelectEvent) {
    if (this.interactionMode !== 'place' || !this.armedCatalogId) return;

    const target = event.target ?? event.surface;
    if (target) {
      if (xb.objectIsDescendantOf(target, this.studioCard)) return;
      if (xb.objectIsDescendantOf(target, this.itemsRoot)) return;
    }

    const def = getCatalogItem(
      this.armedCatalogId,
      this.armedCustomSpec?.label
    );
    const hit =
      this.scanner.updatePlacementPreview(true, def) ??
      this.scanner.findBestSurfaceHit();

    if (!hit) return;

    const {position, quaternion} = this.scanner.computePlacementTransform(
      hit.point,
      hit.normal,
      def.surfacePreference
    );
    this.createAndSyncObject(
      def.id,
      position,
      quaternion,
      hit.surfaceLabel,
      this.armedCustomSpec ?? undefined,
      this.armedCustomColor ?? undefined
    );
  }

  private handlePulseScan() {
    xb.core.camera.getWorldPosition(_camPos);
    const origin = new THREE.Vector3(_camPos.x, 0.04, _camPos.z);
    this.scanner.triggerScanWave(origin, this.playerColor);
    this.sync.sendScanPing([origin.x, origin.y, origin.z]);
    soundFX.playScanPing();
    const stats = this.scanner.getStats();
    this.studioCard.updateScanStats(stats);
    this.studioCard.setStatusMessage(
      `Room scanned: ${stats.furniture} furniture zones, ${stats.walls} walls.`
    );
  }

  private handleCycleOverlay() {
    const mode = this.scanner.cycleOverlayMode();
    this.studioCard.updateOverlayMode(mode);
    soundFX.playTap();
  }

  private handleSpawnStarterPack() {
    for (const starter of createStarterRoomObjects()) {
      const obj: PlacedObjectData = {
        ...starter,
        id: `pack-${starter.itemId}-${Date.now().toString(36)}-${Math.random()
          .toString(36)
          .slice(2, 5)}`,
        updatedBy: this.playerName,
        updatedAt: Date.now(),
      };
      this.upsertObject(obj, true);
      this.sync.createObject(obj);
    }
    soundFX.playPlace();
    this.studioCard.setStatusMessage('Dropped cozy starter furniture pack!');
  }

  private handleClearRoom() {
    this.clearAllObjectsLocally();
    this.sync.clearRoom();
    soundFX.playDelete();
    this.studioCard.setStatusMessage('Cleared all virtual objects in room.');
  }

  private customizeSelectedColor(hex: string) {
    const item = this.selectedItemId
      ? this.itemsById.get(this.selectedItemId)
      : undefined;
    if (!item) {
      this.studioCard.setStatusMessage('Tap an object first to change its color.');
      return;
    }
    item.data.color = hex;
    item.applyData(item.data, true);
    this.sync.updateObject(item.data.id, {color: hex});
    this.studioCard.updateSelectedObject(
      item.data,
      getCatalogItem(item.data.itemId, item.data.customSpec?.label).name
    );
    soundFX.playCustomize();
  }

  private cycleSelectedColor() {
    if (!this.selectedItemId) {
      const first = this.itemsById.values().next().value;
      if (first) this.selectItem(first);
    }
    const item = this.selectedItemId
      ? this.itemsById.get(this.selectedItemId)
      : undefined;
    if (!item) return;

    const currentIdx = FINISH_SWATCHES.findIndex(
      (s) => s.hex.toLowerCase() === item.data.color.toLowerCase()
    );
    const nextSwatch =
      FINISH_SWATCHES[(currentIdx + 1) % FINISH_SWATCHES.length];
    this.customizeSelectedColor(nextSwatch.hex);
    const label = getCatalogItem(
      item.data.itemId,
      item.data.customSpec?.label
    ).name;
    this.studioCard.setStatusMessage(
      `Thumbs Up! Styled ${label} to ${nextSwatch.label}`
    );
  }

  private scaleSelectedItem(delta: number) {
    const item = this.selectedItemId
      ? this.itemsById.get(this.selectedItemId)
      : undefined;
    if (!item) return;
    const nextScale = THREE.MathUtils.clamp(item.data.scale + delta, 0.45, 2.1);
    item.data.scale = nextScale;
    item.applyData(item.data, true);
    this.sync.updateObject(item.data.id, {scale: nextScale});
    this.studioCard.updateSelectedObject(
      item.data,
      getCatalogItem(item.data.itemId, item.data.customSpec?.label).name
    );
    soundFX.playTap();
  }

  private rotateSelectedItem() {
    const item = this.selectedItemId
      ? this.itemsById.get(this.selectedItemId)
      : undefined;
    if (!item) return;
    const deltaQ = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(0, 1, 0),
      Math.PI / 4
    );
    item.quaternion.multiply(deltaQ);
    item.data.quaternion = [
      item.quaternion.x,
      item.quaternion.y,
      item.quaternion.z,
      item.quaternion.w,
    ];
    this.sync.updateObject(item.data.id, {quaternion: item.data.quaternion});
    soundFX.playTap();
  }

  private interactSelectedItem() {
    const item = this.selectedItemId
      ? this.itemsById.get(this.selectedItemId)
      : undefined;
    if (!item) return;
    item.triggerInteraction(true);
  }

  private deleteSelectedItem() {
    if (!this.selectedItemId) return;
    const id = this.selectedItemId;
    this.removeObjectLocally(id);
    this.sync.deleteObject(id);
    soundFX.playDelete();
    this.studioCard.setStatusMessage('Removed object from room.');
  }

  private joinRoom(code: string, retinaKey?: string) {
    const cleaned = code
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 8);
    if (!cleaned) return;
    this.sync.joinRoom(cleaned, {
      retinaKey: retinaKey ?? this.opticIdentity.retinaKey,
    });
    this.studioCard.setInviteFeedback(`Connecting to room ${cleaned}...`);
    soundFX.playSelect();
  }

  private createPersonalRoom(locked: boolean) {
    const code = generateRoomCode();
    this.sync.joinRoom(code, {
      retinaKey: this.opticIdentity.retinaKey,
      roomTitle: `${this.playerName}'s Space`,
      createLocked: locked,
    });
    this.studioCard.setInviteFeedback(
      locked
        ? `Created Retina-Locked room ${code}! Share your Retina Key to invite friends.`
        : `Created Open room ${code}!`
    );
    soundFX.playPlace();
  }

  private submitGateRetina(roomCode: string, retinaKey: string) {
    const cleanCode = roomCode
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 8);
    const cleanRetina = retinaKey.trim().toUpperCase();
    if (!cleanCode || !cleanRetina) {
      this.studioCard.setStatusMessage(
        'Enter the room code and owner Retina Key to scan.'
      );
      return;
    }
    this.opticScanner.setPhase('scanning', 'SCANNING OWNER RETINA...');
    soundFX.playOpticScan();
    window.setTimeout(() => {
      this.sync.joinRoom(cleanCode, {retinaKey: cleanRetina});
    }, 320);
  }

  private toggleCurrentRoomLock() {
    const nextLock = !this.currentRoomMeta.locked;
    this.sync.setRoomLock(
      nextLock,
      this.opticIdentity.retinaKey,
      this.opticIdentity.irisSeed
    );
    soundFX.playOpticScan();
  }

  private async copyMyRetinaKey() {
    try {
      await navigator.clipboard.writeText(this.opticIdentity.retinaKey);
      this.studioCard.setStatusMessage(
        `Copied Retina Key (${this.opticIdentity.retinaKey})!`
      );
    } catch {
      this.studioCard.setStatusMessage(
        `Retina Key: ${this.opticIdentity.retinaKey}`
      );
    }
    soundFX.playTap();
  }

  private previewMyOpticEye() {
    if (this.opticScanner.visible) {
      this.opticScanner.hide();
      this.studioCard.setStatusMessage('Hid Optic Eye preview.');
    } else {
      this.opticScanner.showForSelf(
        this.playerName,
        this.opticIdentity.irisSeed,
        this.opticIdentity.retinaKey
      );
      soundFX.playOpticScan();
      this.studioCard.setStatusMessage('Displaying your live Optic Retina.');
    }
  }

  private async toggleVoiceChat() {
    const snap = this.voice.getSnapshot();
    if (snap.active) {
      this.voice.disableVoice();
      soundFX.playTap();
      this.studioCard.setStatusMessage('Left voice chat.');
      return;
    }
    const next = await this.voice.enableVoice(
      Array.from(this.peerInfos.keys())
    );
    soundFX.playSelect();
    this.studioCard.setStatusMessage(
      next.listenOnly
        ? 'Voice joined in Listen-Only mode (mic unavailable).'
        : 'Voice chat live! Friends can hear you.'
    );
  }

  private toggleVoiceMute() {
    const snap = this.voice.toggleMute();
    soundFX.playTap();
    this.studioCard.setStatusMessage(
      snap.muted ? 'Microphone muted.' : 'Microphone live.'
    );
  }

  private handleVoiceStatusChange(snapshot: VoiceStatusSnapshot) {
    this.studioCard.updateVoiceStatus(snapshot);
    this.statusOverlay.setVoiceLabel(
      snapshot.statusLabel,
      snapshot.active,
      snapshot.speaking
    );
  }

  private async copyInviteLink() {
    const url = new URL(window.location.href);
    url.searchParams.set('room', this.sync.getRoomCode());
    try {
      await navigator.clipboard.writeText(url.toString());
      this.studioCard.setInviteFeedback(
        `Copied invite link for room ${this.sync.getRoomCode()}!`
      );
    } catch {
      this.studioCard.setInviteFeedback(
        `Share room code: ${this.sync.getRoomCode()}`
      );
    }
    soundFX.playTap();
  }

  private updatePlayerName(rawName: string) {
    const cleaned = rawName.trim().slice(0, 18);
    if (!cleaned) return;
    this.playerName = cleaned;
    this.sync.updateProfile(this.playerName, this.playerColor);
    this.refreshRoomUI();
    this.studioCard.setInviteFeedback(`Display name saved as ${this.playerName}.`);
    soundFX.playTap();
  }

  private computeViewportScale(distance: number, widthFraction: number, heightFraction: number): number {
    const cam = xb.core.camera as THREE.PerspectiveCamera | undefined;
    const fov = typeof cam?.fov === 'number' && cam.fov > 0 ? cam.fov : 50;
    const aspect = Math.max(
      0.45,
      window.innerWidth / Math.max(1, window.innerHeight)
    );
    const halfV = distance * Math.tan(THREE.MathUtils.degToRad(fov / 2));
    const visibleWidth = 2 * halfV * aspect;
    const visibleHeight = 2 * halfV;
    return THREE.MathUtils.clamp(
      Math.min(
        (visibleWidth * widthFraction) / 0.68,
        (visibleHeight * heightFraction) / 0.66
      ),
      0.54,
      1.0
    );
  }

  private positionDesktopStudioCard() {
    if (!this.studioCard) return;
    const distance = 1.24;
    const cam = xb.core.camera as THREE.PerspectiveCamera | undefined;
    const fov = typeof cam?.fov === 'number' && cam.fov > 0 ? cam.fov : 50;
    const aspect = Math.max(
      0.45,
      window.innerWidth / Math.max(1, window.innerHeight)
    );
    const halfV = distance * Math.tan(THREE.MathUtils.degToRad(fov / 2));
    const halfH = halfV * aspect;

    this.studioCard.visible = true;
    if (aspect < 1.0) {
      const scale = this.computeViewportScale(distance, 0.88, 0.76);
      this.studioCard.scale.setScalar(scale);
      this.studioCard.position.set(0, 1.42, -distance);
      this.studioCard.rotation.set(0, 0, 0);
      return;
    }

    const scale = this.computeViewportScale(distance, 0.9, 0.82);
    const cardHalfWidth = 0.34 * scale;
    const minCenterX = -(halfH - (cardHalfWidth + 0.05));
    const targetX = minCenterX >= -0.05 ? 0 : Math.max(-0.34, minCenterX);
    const yaw = targetX < -0.14 ? 0.14 : 0;

    this.studioCard.scale.setScalar(scale);
    this.studioCard.position.set(targetX, 1.42, -distance);
    this.studioCard.rotation.set(0, yaw, 0);
  }

  private summonStudioCard() {
    xb.core.camera.getWorldPosition(_camPos);
    xb.core.camera.getWorldDirection(_camDir);
    _camDir.y = 0;
    if (_camDir.lengthSq() < 0.001) _camDir.set(0, 0, -1);
    _camDir.normalize();

    const aspect = Math.max(
      0.45,
      window.innerWidth / Math.max(1, window.innerHeight)
    );
    const isPortrait = aspect < 0.95;
    const distance = isPortrait ? 1.24 : 1.08;
    const scale = this.computeViewportScale(
      distance,
      isPortrait ? 0.88 : 0.86,
      isPortrait ? 0.74 : 0.8
    );

    this.hasCustomCardPose = true;
    this.uiValidated = false;
    this.studioCard.visible = true;
    this.studioCard.scale.setScalar(scale);
    this.studioCard.position.copy(_camPos).addScaledVector(_camDir, distance);
    this.studioCard.position.y = _camPos.y - 0.08;
    this.studioCard.lookAt(_camPos.x, this.studioCard.position.y, _camPos.z);
    soundFX.playSelect();
    this.studioCard.setStatusMessage('Open Palm: Summoned XR Rooms Studio.');
  }

  private toggleMobileStudioCard() {
    if (this.studioCard.visible) {
      this.studioCard.visible = false;
      soundFX.playTap();
      return;
    }
    this.summonStudioCard();
  }

  private attachMobileLauncherButton() {
    const wrapper =
      xb.core.xrButton?.domElement ??
      document.getElementById('XRButtonWrapper');
    if (!wrapper || wrapper.querySelector('.mobile-launch-btn')) return;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'mobile-launch-btn';
    btn.textContent = 'Mobile Webcam Mode';
    btn.addEventListener('click', () => {
      btn.disabled = true;
      btn.textContent = 'Starting Camera...';
      void this.mobileWebcam.start('environment').then((ok) => {
        if (!ok) {
          btn.disabled = false;
          btn.textContent = 'Mobile Webcam Mode';
        }
      });
    });

    const errorEl = wrapper.querySelector('.XRButtonError');
    if (errorEl) {
      wrapper.insertBefore(btn, errorEl);
    } else {
      wrapper.appendChild(btn);
    }
  }

  private async toggleMobileWebcamMode() {
    await this.mobileWebcam.toggle('environment');
  }

  private async flipMobileCamera() {
    await this.mobileWebcam.flipCamera();
    this.studioCard.updateMobileWebcamState(
      this.mobileWebcam.isActive(),
      this.mobileWebcam.getFacingMode()
    );
  }

  private handleMobileWebcamModeChanged(active: boolean) {
    this.scanner.setMobileWebcamActive(active);
    this.studioCard.updateOverlayMode(this.scanner.getOverlayMode());
    this.studioCard.updateMobileWebcamState(
      active,
      this.mobileWebcam.getFacingMode()
    );

    if (active) {
      this.summonStudioCard();
      this.statusOverlay.setModeLabel(
        this.interactionMode === 'place' && this.armedCatalogId
          ? `Place: ${getCatalogItem(this.armedCatalogId, this.armedCustomSpec?.label).name}`
          : 'Mobile AR Active',
        '#00F5D4'
      );
      this.studioCard.setStatusMessage(
        'Mobile Webcam AR active! Point your camera and tap to place or interact.'
      );
    } else {
      this.hasCustomCardPose = false;
      this.uiValidated = false;
      this.positionDesktopStudioCard();
      this.statusOverlay.setModeLabel(
        this.interactionMode === 'place' && this.armedCatalogId
          ? `Place: ${getCatalogItem(this.armedCatalogId, this.armedCustomSpec?.label).name}`
          : 'Interact Objects',
        '#00F5D4'
      );
      this.studioCard.setStatusMessage('Returned to standard 3D room view.');
    }
  }

  private isPointerOverInteractive(clientX: number, clientY: number): boolean {
    const cam = xb.core.camera;
    const dom = xb.core.renderer?.domElement;
    if (!cam || !(dom instanceof HTMLCanvasElement)) return false;

    const rect = dom.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    this.pointerNdc.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    this.pointerRaycaster.setFromCamera(this.pointerNdc, cam);
    const targets: THREE.Object3D[] = [this.itemsRoot];
    if (this.studioCard.visible) targets.push(this.studioCard);
    if (this.opticScanner.visible) targets.push(this.opticScanner);
    const hits = this.pointerRaycaster.intersectObjects(targets, true);
    return hits.length > 0;
  }

  private refreshRoomUI(overrideCode?: string) {
    const code = overrideCode || this.sync.getRoomCode();
    const peers = Array.from(this.peerInfos.values());
    const locked = this.currentRoomMeta.locked;
    this.studioCard.updateRoomAndPeers(
      code,
      this.playerName,
      peers,
      this.connected,
      locked
    );
    this.statusOverlay.setRoomStatus(
      code,
      peers.length + 1,
      this.connected,
      locked
    );
  }

  override update() {
    const activeDef = this.armedCatalogId
      ? getCatalogItem(this.armedCatalogId, this.armedCustomSpec?.label)
      : undefined;
    this.scanner.updatePlacementPreview(
      this.interactionMode === 'place' && Boolean(this.armedCatalogId),
      activeDef
    );

    if (!this.uiValidated) {
      const report = xb.ui.validate();
      if (report.ready) {
        this.uiValidated = true;
        if (!report.ok) {
          console.warn('Spatial UI validation issues:', report.issues);
        }
      }
    }

    const now = performance.now();
    if (this.connected && now - this.lastPoseSentAt > 55) {
      this.lastPoseSentAt = now;
      xb.core.camera.getWorldPosition(_camPos);
      xb.core.camera.getWorldQuaternion(_camQuat);

      const pose: PeerPose = {
        headPos: [_camPos.x, _camPos.y, _camPos.z],
        headQuat: [_camQuat.x, _camQuat.y, _camQuat.z, _camQuat.w],
        gesture: this.gestures.getActiveGestureLabel(),
      };

      const leftTip = xb.core.user.hands?.getIndexTip(xb.Handedness.LEFT);
      if (leftTip) {
        leftTip.getWorldPosition(_handPos);
        if (_handPos.lengthSq() > 0.0001) {
          pose.leftHandPos = [_handPos.x, _handPos.y, _handPos.z];
        }
      }

      const rightTip = xb.core.user.hands?.getIndexTip(xb.Handedness.RIGHT);
      if (rightTip) {
        rightTip.getWorldPosition(_handPos);
        if (_handPos.lengthSq() > 0.0001) {
          pose.rightHandPos = [_handPos.x, _handPos.y, _handPos.z];
        }
      }

      this.sync.sendPose(pose);
    }
  }

  override dispose() {
    window.removeEventListener('resize', this.onWindowResize);
    this.mobileWebcam?.dispose();
    this.voice?.dispose();
    this.sync?.dispose();
    this.envMap?.dispose();
    this.clearAllObjectsLocally();
    for (const peerId of Array.from(this.peersById.keys())) {
      this.removePeer(peerId);
    }
    super.dispose();
  }
}
