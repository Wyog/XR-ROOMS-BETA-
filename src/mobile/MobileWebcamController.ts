import * as THREE from 'three';
import * as xb from 'xrblocks';

export type CameraFacingMode = 'environment' | 'user';

export interface MobileWebcamCallbacks {
  onModeChanged: (active: boolean) => void;
  onSummonMenu: () => void;
  isPointerOverInteractive: (clientX: number, clientY: number) => boolean;
}

const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _deviceEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const _deviceQuat = new THREE.Quaternion();
const _screenQuat = new THREE.Quaternion();
const _worldTransform = new THREE.Quaternion(
  -Math.sqrt(0.5),
  0,
  0,
  Math.sqrt(0.5)
); // -PI/2 around X
const _zee = new THREE.Vector3(0, 0, 1);
const _deltaQuat = new THREE.Quaternion();
const _invBaseQuat = new THREE.Quaternion();
const _baseCamQuat = new THREE.Quaternion();

interface IOSDeviceOrientationEvent {
  requestPermission?: () => Promise<'granted' | 'denied'>;
}

export class MobileWebcamController {
  private callbacks: MobileWebcamCallbacks;
  private active = false;
  private starting = false;
  private facingMode: CameraFacingMode = 'environment';
  private gyroEnabled = false;
  private hasCameraStream = false;

  private stream: MediaStream | null = null;
  private videoEl: HTMLVideoElement | null = null;
  private hudRoot: HTMLDivElement | null = null;
  private flipBtn: HTMLButtonElement | null = null;
  private gyroBtn: HTMLButtonElement | null = null;
  private menuBtn: HTMLButtonElement | null = null;
  private exitBtn: HTMLButtonElement | null = null;
  private toastEl: HTMLDivElement | null = null;
  private toastTimer: number | null = null;

  private origRenderFrame: (() => void) | null = null;
  private patchedSimulator: xb.Core['simulator'] | null = null;
  private prevEnvVisible = true;

  // Touch-drag look state (when touching empty background)
  private activeLookPointerId: number | null = null;
  private lastTouchX = 0;
  private lastTouchY = 0;
  private attachedCanvas: HTMLCanvasElement | null = null;

  // Gyroscope orientation tracking
  private gyroCalibrated = false;

  constructor(callbacks: MobileWebcamCallbacks) {
    this.callbacks = callbacks;
  }

  isActive(): boolean {
    return this.active;
  }

  getFacingMode(): CameraFacingMode {
    return this.facingMode;
  }

  isGyroEnabled(): boolean {
    return this.gyroEnabled;
  }

  static isLikelyMobileDevice(): boolean {
    if (typeof navigator === 'undefined') return false;
    return (
      /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(
        navigator.userAgent
      ) ||
      (typeof window !== 'undefined' &&
        window.matchMedia?.('(pointer: coarse)').matches === true)
    );
  }

  async start(preferredFacing: CameraFacingMode = 'environment'): Promise<boolean> {
    if (this.starting) return this.active;
    if (this.active) return true;
    this.starting = true;
    this.facingMode = preferredFacing;

    try {
      // Ensure XR Blocks simulator/runtime is initialized without desktop modal popups
      if (!xb.core.simulatorRunning) {
        if (xb.core.options?.simulator?.instructions) {
          xb.core.options.simulator.instructions.showAutomatically = false;
        }
        await xb.core.startSimulator();
      }

      // Cleanly remove landing wrapper if still present
      xb.core.xrButton?.domElement?.remove();
      document.getElementById('XRButtonWrapper')?.remove();

      this.ensureVideoElement();
      this.ensureHud();

      const camOk = await this.openWebcamStream(this.facingMode);
      this.active = true;
      document.body.classList.add('mobile-webcam-active');

      this.applyTransparentCompositing(true);
      this.attachTouchLookHandlers();

      // Auto-enable gyroscope when browser does not require explicit iOS permission prompt
      const doe = window.DeviceOrientationEvent as
        | IOSDeviceOrientationEvent
        | undefined;
      if (doe && typeof doe.requestPermission !== 'function') {
        this.enableGyroInternal();
      }

      this.refreshHudButtons();
      this.callbacks.onModeChanged(true);

      if (camOk) {
        this.showToast(
          this.facingMode === 'environment'
            ? 'Rear camera AR active • Tap surfaces to place objects'
            : 'Front camera AR active'
        );
      } else {
        this.showToast(
          'Webcam unavailable or blocked — mobile touch studio active'
        );
      }
      return true;
    } catch (error) {
      console.error('Failed to launch Mobile Webcam Mode:', error);
      this.showToast('Could not start mobile webcam mode.');
      return false;
    } finally {
      this.starting = false;
    }
  }

  async stop(): Promise<void> {
    if (!this.active) return;
    this.active = false;

    this.disableGyroInternal();
    this.detachTouchLookHandlers();
    this.applyTransparentCompositing(false);
    this.stopMediaStream();

    if (this.videoEl) {
      this.videoEl.srcObject = null;
      this.videoEl.remove();
      this.videoEl = null;
    }
    if (this.hudRoot) {
      this.hudRoot.remove();
      this.hudRoot = null;
    }
    this.flipBtn = null;
    this.gyroBtn = null;
    this.menuBtn = null;
    this.exitBtn = null;
    this.toastEl = null;

    document.body.classList.remove('mobile-webcam-active');
    this.callbacks.onModeChanged(false);
  }

  async toggle(preferredFacing: CameraFacingMode = 'environment'): Promise<boolean> {
    if (this.active) {
      await this.stop();
      return false;
    }
    return this.start(preferredFacing);
  }

  async flipCamera(): Promise<void> {
    const nextFacing: CameraFacingMode =
      this.facingMode === 'environment' ? 'user' : 'environment';
    this.facingMode = nextFacing;
    if (!this.active) {
      await this.start(nextFacing);
      return;
    }
    const ok = await this.openWebcamStream(nextFacing);
    this.refreshHudButtons();
    if (ok) {
      this.showToast(
        nextFacing === 'environment'
          ? 'Switched to Rear Camera'
          : 'Switched to Front Camera'
      );
    } else {
      this.showToast('Could not switch camera on this device.');
    }
  }

  async toggleGyroLook(): Promise<void> {
    if (this.gyroEnabled) {
      this.disableGyroInternal();
      this.refreshHudButtons();
      this.showToast('Gyro look off • Drag canvas to look');
      return;
    }

    const doe = window.DeviceOrientationEvent as
      | IOSDeviceOrientationEvent
      | undefined;
    if (!doe) {
      this.showToast('Gyroscope is not supported on this device.');
      return;
    }

    if (typeof doe.requestPermission === 'function') {
      try {
        const perm = await doe.requestPermission();
        if (perm !== 'granted') {
          this.showToast('Motion sensor permission denied.');
          return;
        }
      } catch {
        this.showToast('Could not request motion sensor permission.');
        return;
      }
    }

    this.enableGyroInternal();
    this.refreshHudButtons();
    this.showToast('Gyro look enabled • Move device to look around');
  }

  private async openWebcamStream(facingMode: CameraFacingMode): Promise<boolean> {
    this.stopMediaStream();

    if (!navigator.mediaDevices?.getUserMedia) {
      this.hasCameraStream = false;
      this.updateVideoTransform();
      return false;
    }

    const attempts: MediaStreamConstraints[] = [
      {
        audio: false,
        video: {
          facingMode: {ideal: facingMode},
          width: {ideal: 1920},
          height: {ideal: 1080},
        },
      },
      {
        audio: false,
        video: {facingMode},
      },
      {
        audio: false,
        video: true,
      },
    ];

    for (const constraints of attempts) {
      try {
        const media = await navigator.mediaDevices.getUserMedia(constraints);
        this.stream = media;
        this.hasCameraStream = true;
        if (this.videoEl) {
          this.videoEl.srcObject = media;
          await this.videoEl.play().catch(() => {});
        }
        this.updateVideoTransform();
        return true;
      } catch (err) {
        const name = err instanceof Error ? err.name : '';
        if (name === 'NotAllowedError' || name === 'SecurityError') {
          break;
        }
      }
    }

    this.hasCameraStream = false;
    this.updateVideoTransform();
    return false;
  }

  private stopMediaStream() {
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
      this.stream = null;
    }
    this.hasCameraStream = false;
  }

  private ensureVideoElement() {
    if (this.videoEl) return;
    const video = document.createElement('video');
    video.className = 'mobile-webcam-video';
    video.autoplay = true;
    video.playsInline = true;
    video.muted = true;
    video.setAttribute('playsinline', 'true');
    video.setAttribute('webkit-playsinline', 'true');
    document.body.prepend(video);
    this.videoEl = video;
    this.updateVideoTransform();
  }

  private updateVideoTransform() {
    if (!this.videoEl) return;
    this.videoEl.style.transform =
      this.facingMode === 'user' ? 'scaleX(-1)' : 'none';
    this.videoEl.style.opacity = this.hasCameraStream ? '1' : '0';
  }

  private applyTransparentCompositing(enable: boolean) {
    const simulator = xb.core.simulator;
    const renderer = xb.core.renderer;

    if (enable) {
      if (xb.core.scene) {
        xb.core.scene.background = null;
      }
      if (simulator?.simulatorScene?.environmentRoot) {
        this.prevEnvVisible = simulator.simulatorScene.environmentRoot.visible;
        simulator.simulatorScene.environmentRoot.visible = false;
      }
      if (simulator && !this.origRenderFrame) {
        this.patchedSimulator = simulator;
        const orig = simulator.renderFrame.bind(simulator);
        this.origRenderFrame = orig;
        simulator.renderFrame = () => {
          if (renderer && renderer instanceof THREE.WebGLRenderer) {
            renderer.setClearColor(0x000000, 0);
            renderer.clear(true, true, true);
          }
          orig();
        };
      }
    } else {
      if (this.patchedSimulator && this.origRenderFrame) {
        this.patchedSimulator.renderFrame = this.origRenderFrame;
      }
      this.origRenderFrame = null;
      this.patchedSimulator = null;
      if (simulator?.simulatorScene?.environmentRoot) {
        simulator.simulatorScene.environmentRoot.visible = this.prevEnvVisible;
      }
      if (renderer && renderer instanceof THREE.WebGLRenderer) {
        renderer.setClearColor(0x000000, 1);
      }
    }
  }

  private attachTouchLookHandlers() {
    const canvas = xb.core.renderer?.domElement;
    if (!(canvas instanceof HTMLCanvasElement)) return;
    if (this.attachedCanvas === canvas) return;

    this.detachTouchLookHandlers();
    this.attachedCanvas = canvas;
    canvas.addEventListener('pointerdown', this.onCanvasPointerDown);
    canvas.addEventListener('pointermove', this.onCanvasPointerMove);
    canvas.addEventListener('pointerup', this.onCanvasPointerUp);
    canvas.addEventListener('pointercancel', this.onCanvasPointerUp);
  }

  private detachTouchLookHandlers() {
    if (!this.attachedCanvas) return;
    this.attachedCanvas.removeEventListener(
      'pointerdown',
      this.onCanvasPointerDown
    );
    this.attachedCanvas.removeEventListener(
      'pointermove',
      this.onCanvasPointerMove
    );
    this.attachedCanvas.removeEventListener(
      'pointerup',
      this.onCanvasPointerUp
    );
    this.attachedCanvas.removeEventListener(
      'pointercancel',
      this.onCanvasPointerUp
    );
    this.attachedCanvas = null;
    this.activeLookPointerId = null;
  }

  private onCanvasPointerDown = (event: PointerEvent) => {
    if (!this.active) return;
    // Allow XR Blocks native drag/tap when touching UI card or placed items
    if (this.callbacks.isPointerOverInteractive(event.clientX, event.clientY)) {
      return;
    }
    this.activeLookPointerId = event.pointerId;
    this.lastTouchX = event.clientX;
    this.lastTouchY = event.clientY;
  };

  private onCanvasPointerMove = (event: PointerEvent) => {
    if (!this.active || this.activeLookPointerId !== event.pointerId) return;
    const dx = event.clientX - this.lastTouchX;
    const dy = event.clientY - this.lastTouchY;
    this.lastTouchX = event.clientX;
    this.lastTouchY = event.clientY;

    if (Math.abs(dx) + Math.abs(dy) < 0.5) return;

    const cam = xb.core.camera;
    if (!cam) return;
    _euler.setFromQuaternion(cam.quaternion, 'YXZ');
    _euler.y += dx * 0.0042;
    _euler.x = THREE.MathUtils.clamp(
      _euler.x + dy * 0.0042,
      -Math.PI / 2 + 0.05,
      Math.PI / 2 - 0.05
    );
    cam.quaternion.setFromEuler(_euler);

    if (this.gyroEnabled) {
      // Recalibrate gyro base after manual drag
      this.gyroCalibrated = false;
    }
  };

  private onCanvasPointerUp = (event: PointerEvent) => {
    if (this.activeLookPointerId === event.pointerId) {
      this.activeLookPointerId = null;
    }
  };

  private enableGyroInternal() {
    if (this.gyroEnabled) return;
    this.gyroEnabled = true;
    this.gyroCalibrated = false;
    window.addEventListener('deviceorientation', this.onDeviceOrientation);
  }

  private disableGyroInternal() {
    if (!this.gyroEnabled) return;
    this.gyroEnabled = false;
    this.gyroCalibrated = false;
    window.removeEventListener('deviceorientation', this.onDeviceOrientation);
  }

  private onDeviceOrientation = (event: DeviceOrientationEvent) => {
    if (!this.active || !this.gyroEnabled) return;
    if (event.alpha == null || event.beta == null || event.gamma == null) {
      return;
    }

    const alpha = THREE.MathUtils.degToRad(event.alpha);
    const beta = THREE.MathUtils.degToRad(event.beta);
    const gamma = THREE.MathUtils.degToRad(event.gamma);
    const screenAngle =
      typeof window.screen?.orientation?.angle === 'number'
        ? THREE.MathUtils.degToRad(window.screen.orientation.angle)
        : 0;

    _deviceEuler.set(beta, alpha, -gamma, 'YXZ');
    _deviceQuat.setFromEuler(_deviceEuler);
    _deviceQuat.multiply(_worldTransform);
    _screenQuat.setFromAxisAngle(_zee, -screenAngle);
    _deviceQuat.multiply(_screenQuat);

    const cam = xb.core.camera;
    if (!cam) return;

    if (!this.gyroCalibrated) {
      _invBaseQuat.copy(_deviceQuat).invert();
      _baseCamQuat.copy(cam.quaternion);
      this.gyroCalibrated = true;
      return;
    }

    _deltaQuat.multiplyQuaternions(_deviceQuat, _invBaseQuat);
    cam.quaternion.multiplyQuaternions(_deltaQuat, _baseCamQuat);
  };

  private ensureHud() {
    if (this.hudRoot) return;

    const root = document.createElement('div');
    root.className = 'mobile-hud-container';

    const toast = document.createElement('div');
    toast.className = 'mobile-toast';
    toast.hidden = true;

    const bar = document.createElement('div');
    bar.className = 'mobile-hud-bar';

    const flipBtn = this.makeHudButton('Flip Cam', () => {
      void this.flipCamera();
    });
    const gyroBtn = this.makeHudButton('Gyro: Off', () => {
      void this.toggleGyroLook();
    });
    const menuBtn = this.makeHudButton('Studio Menu', () => {
      this.callbacks.onSummonMenu();
    });
    const exitBtn = this.makeHudButton(
      'Exit AR',
      () => {
        void this.stop();
      },
      true
    );

    bar.append(flipBtn, gyroBtn, menuBtn, exitBtn);
    root.append(toast, bar);
    document.body.appendChild(root);

    this.hudRoot = root;
    this.toastEl = toast;
    this.flipBtn = flipBtn;
    this.gyroBtn = gyroBtn;
    this.menuBtn = menuBtn;
    this.exitBtn = exitBtn;
  }

  private makeHudButton(
    label: string,
    onClick: () => void,
    danger = false
  ): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = danger ? 'mobile-hud-btn mobile-hud-btn-exit' : 'mobile-hud-btn';
    btn.textContent = label;
    btn.addEventListener('click', onClick);
    return btn;
  }

  private refreshHudButtons() {
    if (this.flipBtn) {
      this.flipBtn.textContent =
        this.facingMode === 'environment' ? 'Cam: Rear' : 'Cam: Front';
    }
    if (this.gyroBtn) {
      this.gyroBtn.textContent = this.gyroEnabled ? 'Gyro: On' : 'Gyro: Off';
      this.gyroBtn.classList.toggle('mobile-hud-btn-active', this.gyroEnabled);
    }
  }

  private showToast(message: string) {
    if (!this.toastEl) return;
    this.toastEl.textContent = message;
    this.toastEl.hidden = false;
    if (this.toastTimer !== null) {
      window.clearTimeout(this.toastTimer);
    }
    this.toastTimer = window.setTimeout(() => {
      if (this.toastEl) this.toastEl.hidden = true;
      this.toastTimer = null;
    }, 3400);
  }

  dispose() {
    if (this.toastTimer !== null) {
      window.clearTimeout(this.toastTimer);
      this.toastTimer = null;
    }
    void this.stop();
  }
}
