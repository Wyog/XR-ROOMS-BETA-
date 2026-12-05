import * as THREE from 'three';
import * as xb from 'xrblocks';
import type {PlacedObjectData} from '../types';
import {buildProceduralModel, type ProceduralModelRig} from './VirtualObjectFactory';
import {soundFX} from '../audio/SoundFX';

export interface PlacedItemCallbacks {
  onSelectItem: (item: PlacedItemScript) => void;
  onTransformChange: (item: PlacedItemScript) => void;
  onInteractItem: (item: PlacedItemScript) => void;
}

export class PlacedItemScript extends xb.Script {
  readonly data: PlacedObjectData;
  private rig: ProceduralModelRig;
  private selectionRing: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  private callbacks: PlacedItemCallbacks;
  private selected = false;
  private hovered = false;
  private bouncePop = 0;
  private elapsed = Math.random() * 10;
  private lastTransformBroadcast = 0;
  private isVinylPlaying = false;

  constructor(data: PlacedObjectData, callbacks: PlacedItemCallbacks) {
    super();
    this.data = {...data};
    this.callbacks = callbacks;
    this.name = `item-${data.itemId}-${data.id}`;

    this.rig = buildProceduralModel(data.itemId, data.color, data.customSpec);
    this.add(this.rig.root);

    const ringGeo = new THREE.RingGeometry(0.14, 0.162, 36);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x00f5d4,
      transparent: true,
      opacity: 0.0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.selectionRing = new THREE.Mesh(ringGeo, ringMat);
    this.selectionRing.position.y = 0.004;
    this.selectionRing.xb = {pointerEvents: 'none'};
    this.add(this.selectionRing);

    this.xb = {
      manipulation: {
        actions: {
          translate: {faceCamera: false},
          rotate: {axis: 'y', space: 'world'},
          scale: {minScale: 0.4, maxScale: 2.2},
        },
      },
    };

    this.applyData(this.data, false);
  }

  setSelected(selected: boolean) {
    this.selected = selected;
    this.updateRingStyle();
  }

  private updateRingStyle() {
    if (this.selected) {
      this.selectionRing.material.color.set(0x00f5d4);
      this.selectionRing.material.opacity = 0.85;
    } else if (this.hovered) {
      this.selectionRing.material.color.set(0xffffff);
      this.selectionRing.material.opacity = 0.45;
    } else {
      this.selectionRing.material.opacity = 0.0;
    }
  }

  applyData(next: PlacedObjectData, triggerPop = false) {
    const prevActive = this.data.active;
    Object.assign(this.data, next);
    this.position.set(next.position[0], next.position[1], next.position[2]);
    this.quaternion.set(
      next.quaternion[0],
      next.quaternion[1],
      next.quaternion[2],
      next.quaternion[3]
    );
    this.scale.setScalar(next.scale);
    this.rig.applyColor(next.color);
    this.rig.applyActive(next.active, next.variant);

    if (this.data.itemId === 'speaker' && prevActive !== next.active) {
      this.syncVinylAudio(next.active);
    }
    if (triggerPop) {
      this.bouncePop = 1;
    }
  }

  private syncVinylAudio(active: boolean) {
    if (active && !this.isVinylPlaying) {
      this.isVinylPlaying = true;
      soundFX.setVinylPlaying(true);
    } else if (!active && this.isVinylPlaying) {
      this.isVinylPlaying = false;
      soundFX.setVinylPlaying(false);
    }
  }

  triggerInteraction(playSound = true) {
    this.data.active = !this.data.active;
    this.data.variant += 1;
    this.bouncePop = 1;
    this.rig.applyActive(this.data.active, this.data.variant);

    if (this.data.itemId === 'speaker') {
      this.syncVinylAudio(this.data.active);
    }
    if (playSound) {
      if (this.data.itemId === 'toy') {
        soundFX.playToyBounce(this.data.variant);
      } else {
        soundFX.playTap();
      }
    }
    this.callbacks.onInteractItem(this);
  }

  triggerRemoteInteraction(active: boolean, variant: number) {
    const prevActive = this.data.active;
    this.data.active = active;
    this.data.variant = variant;
    this.bouncePop = 1;
    this.rig.applyActive(active, variant);
    if (this.data.itemId === 'speaker' && prevActive !== active) {
      this.syncVinylAudio(active);
    }
    if (this.data.itemId === 'toy') {
      soundFX.playToyBounce(variant);
    } else {
      soundFX.playSelect();
    }
  }

  override onHoverEnter(event: xb.HoverEvent) {
    this.hovered = true;
    this.updateRingStyle();
    event.stopPropagation();
  }

  override onHoverExit(event: xb.HoverEvent) {
    this.hovered = false;
    this.updateRingStyle();
    event.stopPropagation();
  }

  override onObjectTouchStart(event: xb.ObjectTouchStartEvent) {
    this.callbacks.onSelectItem(this);
    this.triggerInteraction(true);
    event.stopPropagation();
  }

  override onObjectSelectStart(event: xb.SelectEvent) {
    this.callbacks.onSelectItem(this);
    if (event.source.type !== 'direct-touch') {
      this.triggerInteraction(true);
    }
    event.stopGlobalPropagation();
    event.stopPropagation();
  }

  override onObjectManipulate(event: xb.ManipulationEvent) {
    if (event.phase === 'start') {
      this.callbacks.onSelectItem(this);
    }
    const now = performance.now();
    if (
      event.phase === 'end' ||
      (event.phase === 'update' && now - this.lastTransformBroadcast > 55)
    ) {
      this.lastTransformBroadcast = now;
      this.data.position = [this.position.x, this.position.y, this.position.z];
      this.data.quaternion = [
        this.quaternion.x,
        this.quaternion.y,
        this.quaternion.z,
        this.quaternion.w,
      ];
      this.data.scale = this.scale.x;
      this.callbacks.onTransformChange(this);
    }
    event.stopPropagation();
  }

  override update() {
    const dt = Math.min(xb.getDeltaTime(), 0.1);
    this.elapsed += dt;
    this.rig.update(dt, this.elapsed, this.data.active, this.data.variant);

    if (this.bouncePop > 0) {
      this.bouncePop = Math.max(0, this.bouncePop - dt * 4.2);
      const pop = 1 + Math.sin(this.bouncePop * Math.PI) * 0.14;
      this.rig.root.scale.setScalar(pop);
    } else if (this.rig.root.scale.x !== 1) {
      this.rig.root.scale.setScalar(1);
    }

    if (this.selected) {
      this.selectionRing.scale.setScalar(1 + Math.sin(this.elapsed * 4) * 0.04);
    }
  }

  override dispose() {
    this.syncVinylAudio(false);
    this.rig.dispose();
    this.selectionRing.geometry.dispose();
    this.selectionRing.material.dispose();
    super.dispose();
  }
}
