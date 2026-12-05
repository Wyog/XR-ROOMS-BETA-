import * as THREE from 'three';
import * as xb from 'xrblocks';

export type OpticScanPhase = 'idle' | 'scanning' | 'granted' | 'denied';

function seededRandom(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function createIrisTexture(seed: number): THREE.CanvasTexture {
  const rand = seededRandom(seed || 42891);
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  const cx = 256;
  const cy = 256;

  // Sclera & dark rim
  ctx.fillStyle = '#070b14';
  ctx.fillRect(0, 0, 512, 512);

  const hueA = Math.floor(rand() * 360);
  const hueB = (hueA + 42 + Math.floor(rand() * 60)) % 360;

  // Iris base gradient
  const grad = ctx.createRadialGradient(cx, cy, 42, cx, cy, 224);
  grad.addColorStop(0, `hsl(${hueB}, 95%, 65%)`);
  grad.addColorStop(0.45, `hsl(${hueA}, 85%, 48%)`);
  grad.addColorStop(0.85, `hsl(${hueA}, 78%, 22%)`);
  grad.addColorStop(1, '#080c16');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, 224, 0, Math.PI * 2);
  ctx.fill();

  // Radial iris fibers & retinal crypts
  for (let i = 0; i < 160; i++) {
    const angle = (i / 160) * Math.PI * 2 + (rand() - 0.5) * 0.04;
    const innerR = 56 + rand() * 24;
    const outerR = 178 + rand() * 42;
    ctx.strokeStyle =
      i % 3 === 0
        ? `hsla(${hueB}, 95%, 78%, 0.45)`
        : `hsla(${hueA}, 90%, 35%, 0.5)`;
    ctx.lineWidth = 1 + rand() * 2.2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(angle) * innerR, cy + Math.sin(angle) * innerR);
    ctx.lineTo(
      cx + Math.cos(angle + (rand() - 0.5) * 0.06) * outerR,
      cy + Math.sin(angle + (rand() - 0.5) * 0.06) * outerR
    );
    ctx.stroke();
  }

  // Retinal vascular micro-filaments
  ctx.strokeStyle = `hsla(${hueB}, 100%, 72%, 0.55)`;
  ctx.lineWidth = 1.4;
  for (let v = 0; v < 14; v++) {
    let angle = rand() * Math.PI * 2;
    let r = 82;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(angle) * r, cy + Math.sin(angle) * r);
    for (let step = 0; step < 5; step++) {
      r += 24;
      angle += (rand() - 0.5) * 0.22;
      ctx.lineTo(cx + Math.cos(angle) * r, cy + Math.sin(angle) * r);
    }
    ctx.stroke();
  }

  // Biometric telemetry ticks
  ctx.strokeStyle = 'rgba(0, 245, 212, 0.72)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, 138, 0, Math.PI * 2);
  ctx.stroke();

  // Pupil
  ctx.fillStyle = '#03050a';
  ctx.beginPath();
  ctx.arc(cx, cy, 62, 0, Math.PI * 2);
  ctx.fill();

  // Specular highlight
  ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
  ctx.beginPath();
  ctx.ellipse(cx - 28, cy - 32, 16, 10, -0.45, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class OpticEyeScanner extends xb.Script {
  private eyeGroup = new THREE.Group();
  private irisMesh: THREE.Mesh<THREE.CircleGeometry, THREE.MeshStandardMaterial>;
  private outerRing: THREE.Mesh<THREE.TorusGeometry, THREE.MeshStandardMaterial>;
  private innerRing: THREE.Mesh<THREE.TorusGeometry, THREE.MeshBasicMaterial>;
  private scanBar: THREE.Mesh<THREE.BoxGeometry, THREE.MeshBasicMaterial>;
  private irisTex: THREE.CanvasTexture;

  private infoCard: xb.UICard;
  private titleText: xb.UIText;
  private detailText: xb.UIText;
  private stateText: xb.UIText;

  private phase: OpticScanPhase = 'idle';
  private phaseTimer = 0;
  private autoHideAfter = 0;
  private currentSeed = 42891;

  constructor() {
    super();
    this.name = 'Optic Eye Scanner';
    this.visible = false;

    this.irisTex = createIrisTexture(this.currentSeed);

    const shell = new THREE.Mesh(
      new THREE.SphereGeometry(0.145, 32, 24),
      new THREE.MeshStandardMaterial({
        color: 0x101624,
        roughness: 0.25,
        metalness: 0.78,
      })
    );
    shell.scale.z = 0.65;
    shell.xb = {pointerEvents: 'none'};

    const irisMat = new THREE.MeshStandardMaterial({
      map: this.irisTex,
      emissiveMap: this.irisTex,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.65,
      roughness: 0.14,
      metalness: 0.1,
    });
    this.irisMesh = new THREE.Mesh(new THREE.CircleGeometry(0.128, 40), irisMat);
    this.irisMesh.position.z = 0.095;
    this.irisMesh.xb = {pointerEvents: 'none'};

    this.outerRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.168, 0.011, 14, 48),
      new THREE.MeshStandardMaterial({
        color: 0x00f5d4,
        emissive: new THREE.Color(0x00f5d4),
        emissiveIntensity: 0.85,
        roughness: 0.2,
        metalness: 0.6,
      })
    );
    this.outerRing.position.z = 0.05;
    this.outerRing.xb = {pointerEvents: 'none'};

    this.innerRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.146, 0.0045, 10, 48, Math.PI * 1.45),
      new THREE.MeshBasicMaterial({
        color: 0x4f8cff,
        transparent: true,
        opacity: 0.9,
      })
    );
    this.innerRing.position.z = 0.1;
    this.innerRing.xb = {pointerEvents: 'none'};

    this.scanBar = new THREE.Mesh(
      new THREE.BoxGeometry(0.27, 0.009, 0.012),
      new THREE.MeshBasicMaterial({
        color: 0x00f5d4,
        transparent: true,
        opacity: 0.88,
      })
    );
    this.scanBar.position.z = 0.108;
    this.scanBar.xb = {pointerEvents: 'none'};

    this.eyeGroup.add(
      shell,
      this.irisMesh,
      this.outerRing,
      this.innerRing,
      this.scanBar
    );

    this.titleText = new xb.UIText({
      text: 'OPTIC EYE SYSTEM',
      pointerEvents: 'none',
      style: {
        fontSize: 20,
        fontWeight: 'bold',
        color: '#FFFFFF',
        textAlign: 'center',
      },
    });
    this.detailText = new xb.UIText({
      text: 'Biometric Iris Signature',
      pointerEvents: 'none',
      style: {
        fontSize: 15,
        color: '#B8C1D9',
        textAlign: 'center',
      },
    });
    this.stateText = new xb.UIText({
      text: 'RETINA READY',
      pointerEvents: 'none',
      style: {
        fontSize: 16,
        fontWeight: 'bold',
        color: '#00F5D4',
        textAlign: 'center',
      },
    });

    this.infoCard = new xb.UICard({
      size: {width: 0.44, height: 'auto'},
      pointerEvents: 'none',
      style: {
        padding: 12,
        gap: 4,
        borderRadius: 16,
        backgroundColor: 'rgba(11, 16, 28, 0.88)',
        borderColor: '#00F5D4',
        borderWidth: 2,
      },
      children: [this.titleText, this.detailText, this.stateText],
    });
    this.infoCard.position.set(0, -0.25, 0.04);

    this.add(this.eyeGroup, this.infoCard);
  }

  private setIrisSeed(seed: number) {
    if (seed === this.currentSeed) return;
    this.currentSeed = seed;
    const nextTex = createIrisTexture(seed);
    this.irisMesh.material.map = nextTex;
    this.irisMesh.material.emissiveMap = nextTex;
    this.irisMesh.material.needsUpdate = true;
    this.irisTex.dispose();
    this.irisTex = nextTex;
  }

  private positionInFrontOfCamera() {
    const pos = new THREE.Vector3();
    const dir = new THREE.Vector3();
    const right = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);

    xb.core.camera.getWorldPosition(pos);
    xb.core.camera.getWorldDirection(dir);
    dir.y = 0;
    if (dir.lengthSq() < 0.001) dir.set(0, 0, -1);
    dir.normalize();
    right.crossVectors(dir, up).normalize();

    const isPortrait =
      window.innerWidth < 768 && window.innerHeight >= window.innerWidth;
    const distance = isPortrait ? 1.12 : 1.08;
    const rightOffset = isPortrait ? 0 : 0.34;
    const yOffset = isPortrait ? 0.14 : 0.02;

    this.scale.setScalar(isPortrait ? 0.8 : 1.0);
    this.position
      .copy(pos)
      .addScaledVector(dir, distance)
      .addScaledVector(right, rightOffset);
    this.position.y = pos.y + yOffset;
    this.lookAt(pos.x, this.position.y, pos.z);
  }

  showForGate(
    roomCode: string,
    roomTitle: string,
    ownerName: string,
    ownerIrisSeed: number,
    phase: OpticScanPhase = 'idle',
    statusLabel = 'RETINA KEY REQUIRED'
  ) {
    this.setIrisSeed(ownerIrisSeed);
    this.titleText.text = `OPTIC GATE • ${roomCode}`;
    this.detailText.text = `${roomTitle} • Owner: ${ownerName}`;
    this.setPhase(phase, statusLabel);
    this.autoHideAfter = 0;
    this.positionInFrontOfCamera();
    this.visible = true;
  }

  showForSelf(ownerName: string, irisSeed: number, retinaKey: string) {
    this.setIrisSeed(irisSeed);
    this.titleText.text = `${ownerName}'s OPTIC EYE`;
    this.detailText.text = retinaKey;
    this.setPhase('idle', 'PERSONAL RETINA ACTIVE');
    this.autoHideAfter = 0;
    this.positionInFrontOfCamera();
    this.visible = true;
  }

  setPhase(phase: OpticScanPhase, statusLabel: string, autoHideSec = 0) {
    this.phase = phase;
    this.phaseTimer = 0;
    this.autoHideAfter = autoHideSec;
    this.stateText.text = statusLabel;

    let accent = '#00F5D4';
    if (phase === 'scanning') accent = '#FFB703';
    else if (phase === 'granted') accent = '#38D9A9';
    else if (phase === 'denied') accent = '#FF6B6B';

    this.stateText.style.color = accent;
    this.infoCard.style.borderColor = accent;
    this.outerRing.material.color.set(accent);
    this.outerRing.material.emissive.set(accent);
    this.scanBar.material.color.set(accent);
    this.innerRing.material.color.set(accent);
  }

  hide() {
    this.visible = false;
    this.autoHideAfter = 0;
  }

  override update() {
    if (!this.visible) return;
    const dt = Math.min(xb.getDeltaTime(), 0.1);
    this.phaseTimer += dt;

    const ringSpeed = this.phase === 'scanning' ? 2.8 : 0.75;
    this.innerRing.rotation.z += dt * ringSpeed;
    this.outerRing.rotation.z -= dt * ringSpeed * 0.45;

    const sweepSpeed = this.phase === 'scanning' ? 5.2 : 1.8;
    this.scanBar.position.y = Math.sin(this.phaseTimer * sweepSpeed) * 0.115;
    this.scanBar.visible = this.phase !== 'granted';

    this.eyeGroup.position.y = Math.sin(this.phaseTimer * 2.1) * 0.012;

    if (this.autoHideAfter > 0 && this.phaseTimer >= this.autoHideAfter) {
      this.hide();
    }
  }

  override dispose() {
    this.eyeGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry?.dispose();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m.dispose());
        } else {
          obj.material?.dispose();
        }
      }
    });
    this.irisTex.dispose();
    super.dispose();
  }
}
