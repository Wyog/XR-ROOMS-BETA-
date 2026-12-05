import * as THREE from 'three';
import * as xb from 'xrblocks';

export interface GestureCallbacks {
  onGestureStateChange: (gestureLabel: string) => void;
  onSpreadMenuToggle: () => void;
  onThumbsUpColorCycle: () => void;
  onFistScanPulse: () => void;
}

export class HandGestureController extends xb.Script {
  private callbacks: GestureCallbacks;
  private activeByHand: Record<'left' | 'right', string> = {
    left: '',
    right: '',
  };
  private lastActionTime: Record<string, number> = {};
  private onGestureStartBound: (event: {detail: xb.GestureEventDetail}) => void;
  private onGestureEndBound: (event: {detail: xb.GestureEventDetail}) => void;
  private tapRings: Array<{
    mesh: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
    age: number;
  }> = [];

  constructor(callbacks: GestureCallbacks) {
    super();
    this.callbacks = callbacks;

    this.onGestureStartBound = (event) => this.handleGestureStart(event.detail);
    this.onGestureEndBound = (event) => this.handleGestureEnd(event.detail);
  }

  override init() {
    const gestures = xb.core.gestureRecognition;
    if (gestures) {
      gestures.addEventListener(
        'gesturestart',
        this.onGestureStartBound as unknown as THREE.EventListener<
          THREE.Event,
          'gesturestart',
          xb.GestureRecognition
        >
      );
      gestures.addEventListener(
        'gestureend',
        this.onGestureEndBound as unknown as THREE.EventListener<
          THREE.Event,
          'gestureend',
          xb.GestureRecognition
        >
      );
    }
  }

  getActiveGestureLabel(): string {
    return this.activeByHand.right || this.activeByHand.left || 'Ready';
  }

  spawnTapRing(position: THREE.Vector3, colorHex = '#00F5D4') {
    const geo = new THREE.RingGeometry(0.015, 0.026, 24);
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(colorHex),
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(position);
    mesh.lookAt(xb.core.camera.position);
    mesh.xb = {pointerEvents: 'none'};
    this.add(mesh);
    this.tapRings.push({mesh, age: 0});
  }

  private canTrigger(key: string, cooldownMs = 950): boolean {
    const now = performance.now();
    const prev = this.lastActionTime[key] ?? 0;
    if (now - prev < cooldownMs) return false;
    this.lastActionTime[key] = now;
    return true;
  }

  private handleGestureStart(detail: xb.GestureEventDetail) {
    const {name, hand} = detail;
    this.activeByHand[hand] = name;
    this.callbacks.onGestureStateChange(this.getReadableName(name, hand));

    if (name === 'spread' && this.canTrigger('spread', 1200)) {
      this.callbacks.onSpreadMenuToggle();
    } else if (name === 'thumbs-up' && this.canTrigger('thumbs-up', 900)) {
      this.callbacks.onThumbsUpColorCycle();
    } else if (name === 'fist' && this.canTrigger('fist', 1300)) {
      this.callbacks.onFistScanPulse();
    } else if (name === 'pinch') {
      const handedness =
        hand === 'left' ? xb.Handedness.LEFT : xb.Handedness.RIGHT;
      const tip = xb.core.user.hands?.getIndexTip(handedness);
      if (tip) {
        const pos = new THREE.Vector3();
        tip.getWorldPosition(pos);
        this.spawnTapRing(pos, '#00F5D4');
      }
    }
  }

  private handleGestureEnd(detail: xb.GestureEventDetail) {
    if (this.activeByHand[detail.hand] === detail.name) {
      this.activeByHand[detail.hand] = '';
    }
    const remaining = this.activeByHand.right || this.activeByHand.left;
    this.callbacks.onGestureStateChange(
      remaining
        ? this.getReadableName(
            remaining,
            this.activeByHand.right ? 'right' : 'left'
          )
        : 'Ready'
    );
  }

  private getReadableName(name: string, hand: 'left' | 'right'): string {
    const labelMap: Record<string, string> = {
      pinch: 'Pinch / Tap',
      point: 'Point',
      spread: 'Open Palm (Menu)',
      'open-palm': 'Open Palm',
      'thumbs-up': 'Thumbs Up (Color)',
      'thumbs-down': 'Thumbs Down',
      fist: 'Fist (Scan)',
    };
    const pretty = labelMap[name] ?? name;
    return `${hand === 'left' ? 'L' : 'R'}: ${pretty}`;
  }

  override update() {
    const dt = Math.min(xb.getDeltaTime(), 0.1);
    for (let i = this.tapRings.length - 1; i >= 0; i--) {
      const ring = this.tapRings[i];
      ring.age += dt;
      const p = ring.age / 0.45;
      if (p >= 1) {
        this.remove(ring.mesh);
        ring.mesh.geometry.dispose();
        ring.mesh.material.dispose();
        this.tapRings.splice(i, 1);
      } else {
        ring.mesh.scale.setScalar(1 + p * 2.2);
        ring.mesh.material.opacity = (1 - p) * 0.9;
        ring.mesh.lookAt(xb.core.camera.position);
      }
    }
  }

  override dispose() {
    const gestures = xb.core.gestureRecognition;
    if (gestures) {
      gestures.removeEventListener(
        'gesturestart',
        this.onGestureStartBound as unknown as THREE.EventListener<
          THREE.Event,
          'gesturestart',
          xb.GestureRecognition
        >
      );
      gestures.removeEventListener(
        'gestureend',
        this.onGestureEndBound as unknown as THREE.EventListener<
          THREE.Event,
          'gestureend',
          xb.GestureRecognition
        >
      );
    }
    for (const ring of this.tapRings) {
      ring.mesh.geometry.dispose();
      ring.mesh.material.dispose();
    }
    this.tapRings = [];
    super.dispose();
  }
}
