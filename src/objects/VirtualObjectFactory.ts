import * as THREE from 'three';
import {DEFAULT_CUSTOM_SPEC} from '../constants';
import type {
  CatalogItemId,
  CustomDecorationSpec,
  CustomPatternStyle,
} from '../types';

export interface ProceduralModelRig {
  root: THREE.Group;
  applyColor: (hex: string) => void;
  applyActive: (active: boolean, variant: number) => void;
  update: (dt: number, elapsed: number, active: boolean, variant: number) => void;
  dispose: () => void;
}

function createPatternTexture(
  pattern: CustomPatternStyle,
  accentHex: string
): THREE.CanvasTexture | null {
  if (pattern === 'solid') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#121826';
  ctx.fillRect(0, 0, 256, 256);

  if (pattern === 'grid') {
    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 3;
    ctx.globalAlpha = 0.8;
    for (let i = 0; i <= 256; i += 32) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 256);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(256, i);
      ctx.stroke();
    }
  } else if (pattern === 'stripes') {
    ctx.fillStyle = accentHex;
    for (let i = -256; i < 512; i += 32) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + 16, 0);
      ctx.lineTo(i + 144, 256);
      ctx.lineTo(i + 128, 256);
      ctx.closePath();
      ctx.fill();
    }
  } else if (pattern === 'nebula') {
    const grad = ctx.createRadialGradient(128, 128, 12, 128, 128, 128);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.35, accentHex);
    grad.addColorStop(0.85, '#191336');
    grad.addColorStop(1, '#090b14');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
    for (let s = 0; s < 36; s++) {
      const sx = ((s * 73) % 240) + 8;
      const sy = ((s * 137) % 240) + 8;
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.beginPath();
      ctx.arc(sx, sy, (s % 3) + 1, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createWoodTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#8b5a3c';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 64; i++) {
    ctx.strokeStyle =
      i % 2 === 0 ? 'rgba(62, 35, 20, 0.25)' : 'rgba(180, 125, 85, 0.18)';
    ctx.lineWidth = 2 + (i % 4);
    ctx.beginPath();
    const y = (i / 64) * 256;
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(85, y + Math.sin(i) * 6, 170, y - Math.cos(i) * 6, 256, y);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createGlobeTexture(accentHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#091526';
  ctx.fillRect(0, 0, 512, 256);

  ctx.strokeStyle = accentHex;
  ctx.globalAlpha = 0.35;
  ctx.lineWidth = 1.5;
  for (let x = 0; x <= 512; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 256);
    ctx.stroke();
  }
  for (let y = 0; y <= 256; y += 32) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(512, y);
    ctx.stroke();
  }

  ctx.globalAlpha = 0.85;
  ctx.fillStyle = accentHex;
  const blobs = [
    [110, 82, 42, 24],
    [145, 145, 24, 34],
    [258, 76, 48, 28],
    [275, 134, 28, 38],
    [358, 88, 56, 32],
    [402, 168, 26, 20],
  ];
  for (const [cx, cy, rx, ry] of blobs) {
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0.2, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createArcadeScreenCanvas(): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  texture: THREE.CanvasTexture;
} {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return {canvas, ctx, texture};
}

function createVinylTexture(accentHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#111318';
  ctx.fillRect(0, 0, 256, 256);
  for (let r = 48; r < 120; r += 4) {
    ctx.strokeStyle =
      r % 8 === 0 ? 'rgba(255,255,255,0.12)' : 'rgba(255,255,255,0.04)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(128, 128, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = accentHex;
  ctx.beginPath();
  ctx.arc(128, 128, 38, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(128, 128, 7, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildProceduralModel(
  itemId: CatalogItemId,
  initialColor: string,
  customSpec?: CustomDecorationSpec
): ProceduralModelRig {
  const root = new THREE.Group();
  const disposables: Array<{dispose: () => void}> = [];
  const track = <T extends {dispose: () => void}>(item: T): T => {
    disposables.push(item);
    return item;
  };

  let applyColor = (_hex: string) => {};
  let applyActive = (_active: boolean, _variant: number) => {};
  let update = (
    _dt: number,
    _elapsed: number,
    _active: boolean,
    _variant: number
  ) => {};

  const brassMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xd4af37,
      metalness: 0.88,
      roughness: 0.24,
    })
  );
  const darkMetalMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x1e222b,
      metalness: 0.72,
      roughness: 0.36,
    })
  );

  switch (itemId) {
    case 'lamp': {
      // Weighted base, brass collar, slender stem, pleated shade, glowing bulb, pointLight
      const accentMat = track(
        new THREE.MeshStandardMaterial({
          color: initialColor,
          roughness: 0.65,
          metalness: 0.08,
          emissive: new THREE.Color(initialColor),
          emissiveIntensity: 0.45,
          side: THREE.DoubleSide,
        })
      );
      const bulbMat = track(
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          emissive: new THREE.Color(initialColor),
          emissiveIntensity: 1.6,
          roughness: 0.2,
        })
      );

      const base = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.085, 0.095, 0.028, 28)),
        darkMetalMat
      );
      base.position.y = 0.014;
      base.castShadow = true;

      const collar = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.025, 0.036, 0.03, 24)),
        brassMat
      );
      collar.position.y = 0.042;

      const stem = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.011, 0.013, 0.22, 16)),
        brassMat
      );
      stem.position.y = 0.165;
      stem.castShadow = true;

      const shade = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.078, 0.13, 0.135, 32, 1, true)),
        accentMat
      );
      shade.position.y = 0.305;
      shade.castShadow = true;

      const shadeCap = new THREE.Mesh(
        track(new THREE.TorusGeometry(0.078, 0.006, 12, 32)),
        brassMat
      );
      shadeCap.rotation.x = Math.PI / 2;
      shadeCap.position.y = 0.372;

      const bulb = new THREE.Mesh(
        track(new THREE.SphereGeometry(0.032, 20, 16)),
        bulbMat
      );
      bulb.position.y = 0.285;

      const light = new THREE.PointLight(initialColor, 1.4, 2.6, 2);
      light.position.set(0, 0.28, 0);

      root.add(base, collar, stem, shade, shadeCap, bulb, light);

      applyColor = (hex: string) => {
        accentMat.color.set(hex);
        accentMat.emissive.set(hex);
        bulbMat.emissive.set(hex);
        light.color.set(hex);
      };
      applyActive = (active: boolean) => {
        accentMat.emissiveIntensity = active ? 0.55 : 0.05;
        bulbMat.emissiveIntensity = active ? 1.8 : 0.1;
        light.intensity = active ? 1.6 : 0;
      };
      update = (_dt, elapsed, active) => {
        if (active) {
          light.intensity = 1.55 + Math.sin(elapsed * 3.2) * 0.12;
        }
      };
      break;
    }

    case 'arcade': {
      const bodyMat = track(
        new THREE.MeshStandardMaterial({
          color: initialColor,
          roughness: 0.42,
          metalness: 0.18,
        })
      );
      const {canvas, ctx, texture} = createArcadeScreenCanvas();
      track(texture);
      const screenMat = track(
        new THREE.MeshStandardMaterial({
          map: texture,
          emissiveMap: texture,
          emissive: new THREE.Color(0xffffff),
          emissiveIntensity: 0.85,
          roughness: 0.15,
        })
      );
      const marqueeMat = track(
        new THREE.MeshStandardMaterial({
          color: initialColor,
          emissive: new THREE.Color(initialColor),
          emissiveIntensity: 0.9,
          roughness: 0.25,
        })
      );

      const cabinetLower = new THREE.Mesh(
        track(new THREE.BoxGeometry(0.22, 0.24, 0.19)),
        bodyMat
      );
      cabinetLower.position.y = 0.12;
      cabinetLower.castShadow = true;

      const controlDeck = new THREE.Mesh(
        track(new THREE.BoxGeometry(0.23, 0.032, 0.23)),
        darkMetalMat
      );
      controlDeck.position.set(0, 0.24, 0.025);
      controlDeck.rotation.x = 0.16;

      const cabinetUpper = new THREE.Mesh(
        track(new THREE.BoxGeometry(0.22, 0.2, 0.15)),
        bodyMat
      );
      cabinetUpper.position.set(0, 0.34, -0.02);
      cabinetUpper.castShadow = true;

      const screen = new THREE.Mesh(
        track(new THREE.PlaneGeometry(0.17, 0.125)),
        screenMat
      );
      screen.position.set(0, 0.335, 0.056);
      screen.rotation.x = -0.1;

      const marquee = new THREE.Mesh(
        track(new THREE.BoxGeometry(0.19, 0.04, 0.02)),
        marqueeMat
      );
      marquee.position.set(0, 0.425, 0.058);

      const stickBase = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.012, 0.015, 0.03, 12)),
        brassMat
      );
      stickBase.position.set(-0.05, 0.265, 0.085);

      const stickBall = new THREE.Mesh(
        track(new THREE.SphereGeometry(0.014, 14, 14)),
        marqueeMat
      );
      stickBall.position.set(-0.05, 0.285, 0.085);

      const btn1 = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.011, 0.011, 0.01, 14)),
        marqueeMat
      );
      btn1.position.set(0.03, 0.258, 0.088);

      const btn2 = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.011, 0.011, 0.01, 14)),
        brassMat
      );
      btn2.position.set(0.062, 0.258, 0.082);

      root.add(
        cabinetLower,
        controlDeck,
        cabinetUpper,
        screen,
        marquee,
        stickBase,
        stickBall,
        btn1,
        btn2
      );

      let frameAcc = 0;
      const drawScreen = (t: number, active: boolean, variant: number) => {
        ctx.fillStyle = '#070b18';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        const speed = active ? 2.6 : 0.7;
        for (let i = 0; i < 6; i++) {
          const x = ((i * 44 + t * 55 * speed) % 280) - 24;
          const y = 40 + Math.sin(t * 2.5 + i + variant) * 28;
          ctx.fillStyle = i % 2 === 0 ? '#00F5D4' : '#FF6B6B';
          ctx.fillRect(x, y, 22, 16);
        }
        // Player ship
        const px = 112 + Math.sin(t * (active ? 4 : 1.2)) * 70;
        ctx.fillStyle = '#FFD166';
        ctx.fillRect(px, 152, 32, 12);
        ctx.fillRect(px + 10, 142, 12, 10);
        // Score bar
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 16px monospace';
        ctx.fillText(active ? 'PLAYING XR!' : 'TAP TO PLAY', 68, 22);
        texture.needsUpdate = true;
      };
      drawScreen(0, false, 0);

      applyColor = (hex: string) => {
        bodyMat.color.set(hex);
        marqueeMat.color.set(hex);
        marqueeMat.emissive.set(hex);
      };
      applyActive = (active: boolean) => {
        screenMat.emissiveIntensity = active ? 1.1 : 0.6;
        marqueeMat.emissiveIntensity = active ? 1.2 : 0.55;
      };
      update = (dt, elapsed, active, variant) => {
        frameAcc += dt;
        if (frameAcc > 0.06) {
          frameAcc = 0;
          drawScreen(elapsed, active, variant);
        }
        stickBall.position.x = active
          ? -0.05 + Math.sin(elapsed * 8) * 0.008
          : -0.05;
      };
      break;
    }

    case 'speaker': {
      const woodTex = track(createWoodTexture());
      const plinthMat = track(
        new THREE.MeshStandardMaterial({
          map: woodTex,
          roughness: 0.58,
          metalness: 0.08,
        })
      );
      const accentMat = track(
        new THREE.MeshStandardMaterial({
          color: initialColor,
          roughness: 0.35,
          metalness: 0.45,
          emissive: new THREE.Color(initialColor),
          emissiveIntensity: 0.25,
        })
      );
      let vinylTex = track(createVinylTexture(initialColor));
      const vinylMat = track(
        new THREE.MeshStandardMaterial({
          map: vinylTex,
          roughness: 0.26,
          metalness: 0.25,
        })
      );

      const plinth = new THREE.Mesh(
        track(new THREE.BoxGeometry(0.3, 0.048, 0.24)),
        plinthMat
      );
      plinth.position.y = 0.028;
      plinth.castShadow = true;

      for (const [fx, fz] of [
        [-0.12, -0.09],
        [0.12, -0.09],
        [-0.12, 0.09],
        [0.12, 0.09],
      ]) {
        const foot = new THREE.Mesh(
          track(new THREE.CylinderGeometry(0.012, 0.01, 0.012, 12)),
          brassMat
        );
        foot.position.set(fx, 0.006, fz);
        root.add(foot);
      }

      const platter = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.095, 0.098, 0.012, 36)),
        darkMetalMat
      );
      platter.position.set(-0.032, 0.058, 0);

      const record = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.088, 0.088, 0.004, 36)),
        vinylMat
      );
      record.position.set(-0.032, 0.066, 0);

      const spindle = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.004, 0.004, 0.02, 12)),
        brassMat
      );
      spindle.position.set(-0.032, 0.072, 0);

      const armPivot = new THREE.Group();
      armPivot.position.set(0.105, 0.068, -0.065);
      const pivotBase = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.016, 0.018, 0.018, 16)),
        brassMat
      );
      const armRod = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.0035, 0.0035, 0.135, 10)),
        brassMat
      );
      armRod.rotation.x = Math.PI / 2;
      armRod.position.set(0, 0.006, 0.065);
      const cartridge = new THREE.Mesh(
        track(new THREE.BoxGeometry(0.014, 0.01, 0.022)),
        accentMat
      );
      cartridge.position.set(0, 0.003, 0.132);
      armPivot.add(pivotBase, armRod, cartridge);

      const powerRing = new THREE.Mesh(
        track(new THREE.TorusGeometry(0.014, 0.0035, 10, 24)),
        accentMat
      );
      powerRing.rotation.x = Math.PI / 2;
      powerRing.position.set(0.108, 0.054, 0.075);

      root.add(plinth, platter, record, spindle, armPivot, powerRing);

      applyColor = (hex: string) => {
        accentMat.color.set(hex);
        accentMat.emissive.set(hex);
        vinylTex.dispose();
        vinylTex = track(createVinylTexture(hex));
        vinylMat.map = vinylTex;
        vinylMat.needsUpdate = true;
      };
      applyActive = (active: boolean) => {
        accentMat.emissiveIntensity = active ? 0.95 : 0.15;
      };
      update = (dt, elapsed, active) => {
        const targetAngle = active ? 0.34 : 0.0;
        armPivot.rotation.y = THREE.MathUtils.damp(
          armPivot.rotation.y,
          targetAngle,
          8,
          dt
        );
        if (active) {
          record.rotation.y -= dt * 2.4;
          powerRing.scale.setScalar(1 + Math.sin(elapsed * 5) * 0.08);
        } else {
          powerRing.scale.setScalar(1);
        }
      };
      break;
    }

    case 'plant': {
      const potMat = track(
        new THREE.MeshStandardMaterial({
          color: initialColor,
          roughness: 0.42,
          metalness: 0.1,
        })
      );
      const soilMat = track(
        new THREE.MeshStandardMaterial({
          color: 0x3b281c,
          roughness: 0.95,
          metalness: 0.0,
        })
      );
      const barkMat = track(
        new THREE.MeshStandardMaterial({
          color: 0x5c3d28,
          roughness: 0.88,
          metalness: 0.02,
        })
      );
      const leafMat = track(
        new THREE.MeshStandardMaterial({
          color: 0x2ec47d,
          roughness: 0.72,
          metalness: 0.02,
        })
      );
      const glassMat = track(
        new THREE.MeshPhysicalMaterial({
          color: 0xdff6ff,
          roughness: 0.08,
          metalness: 0.0,
          transparent: true,
          opacity: 0.24,
          depthWrite: false,
          clearcoat: 1,
        })
      );

      const pot = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.115, 0.09, 0.082, 28)),
        potMat
      );
      pot.position.y = 0.041;
      pot.castShadow = true;

      const rim = new THREE.Mesh(
        track(new THREE.TorusGeometry(0.114, 0.008, 12, 32)),
        brassMat
      );
      rim.rotation.x = Math.PI / 2;
      rim.position.y = 0.082;

      const soil = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.106, 0.106, 0.012, 24)),
        soilMat
      );
      soil.position.y = 0.078;

      const trunkCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0.08, 0),
        new THREE.Vector3(-0.018, 0.13, 0.01),
        new THREE.Vector3(0.022, 0.19, -0.01),
        new THREE.Vector3(0.0, 0.24, 0.005),
      ]);
      const trunk = new THREE.Mesh(
        track(new THREE.TubeGeometry(trunkCurve, 18, 0.014, 10, false)),
        barkMat
      );
      trunk.castShadow = true;

      const treeCrown = new THREE.Group();
      const clusters: Array<[number, number, number, number]> = [
        [0, 0.25, 0.005, 0.056],
        [-0.048, 0.21, 0.015, 0.04],
        [0.048, 0.22, -0.012, 0.042],
        [0.01, 0.275, -0.02, 0.036],
      ];
      for (const [cx, cy, cz, r] of clusters) {
        const tuft = new THREE.Mesh(
          track(new THREE.IcosahedronGeometry(r, 1)),
          leafMat
        );
        tuft.position.set(cx, cy, cz);
        tuft.scale.set(1.2, 0.72, 1.1);
        tuft.castShadow = true;
        treeCrown.add(tuft);
      }

      const dome = new THREE.Mesh(
        track(new THREE.SphereGeometry(0.112, 28, 20, 0, Math.PI * 2, 0, Math.PI * 0.62)),
        glassMat
      );
      dome.position.y = 0.16;
      dome.renderOrder = 5;

      const domeCylinder = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.112, 0.112, 0.12, 28, 1, true)),
        glassMat
      );
      domeCylinder.position.y = 0.142;
      domeCylinder.renderOrder = 5;

      root.add(pot, rim, soil, trunk, treeCrown, domeCylinder, dome);

      applyColor = (hex: string) => {
        potMat.color.set(hex);
      };
      applyActive = (active: boolean) => {
        leafMat.emissive.set(active ? 0x1a7f4e : 0x000000);
        leafMat.emissiveIntensity = active ? 0.55 : 0;
      };
      update = (_dt, elapsed, active) => {
        const amp = active ? 0.055 : 0.015;
        treeCrown.rotation.z = Math.sin(elapsed * 2.1) * amp;
        treeCrown.rotation.x = Math.cos(elapsed * 1.6) * amp * 0.7;
      };
      break;
    }

    case 'globe': {
      let globeTex = track(createGlobeTexture(initialColor));
      const sphereMat = track(
        new THREE.MeshStandardMaterial({
          map: globeTex,
          emissiveMap: globeTex,
          emissive: new THREE.Color(initialColor),
          emissiveIntensity: 0.45,
          roughness: 0.28,
          metalness: 0.22,
        })
      );
      const orbitMat = track(
        new THREE.MeshStandardMaterial({
          color: initialColor,
          emissive: new THREE.Color(initialColor),
          emissiveIntensity: 0.85,
          roughness: 0.2,
        })
      );

      const pedestal = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.068, 0.088, 0.036, 28)),
        darkMetalMat
      );
      pedestal.position.y = 0.018;
      pedestal.castShadow = true;

      const neck = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.012, 0.018, 0.05, 16)),
        brassMat
      );
      neck.position.y = 0.06;

      const cradle = new THREE.Mesh(
        track(new THREE.TorusGeometry(0.118, 0.007, 12, 40, Math.PI * 1.18)),
        brassMat
      );
      cradle.position.y = 0.205;
      cradle.rotation.z = -Math.PI * 0.59;

      const globePivot = new THREE.Group();
      globePivot.position.y = 0.205;
      globePivot.rotation.z = 0.28;

      const sphere = new THREE.Mesh(
        track(new THREE.SphereGeometry(0.095, 32, 24)),
        sphereMat
      );
      sphere.castShadow = true;

      const ring = new THREE.Mesh(
        track(new THREE.TorusGeometry(0.125, 0.004, 10, 48)),
        orbitMat
      );
      ring.rotation.x = Math.PI * 0.42;

      const moon = new THREE.Mesh(
        track(new THREE.SphereGeometry(0.012, 14, 14)),
        orbitMat
      );
      moon.position.set(0.125, 0, 0);
      ring.add(moon);

      globePivot.add(sphere, ring);
      root.add(pedestal, neck, cradle, globePivot);

      applyColor = (hex: string) => {
        globeTex.dispose();
        globeTex = track(createGlobeTexture(hex));
        sphereMat.map = globeTex;
        sphereMat.emissiveMap = globeTex;
        sphereMat.emissive.set(hex);
        sphereMat.needsUpdate = true;
        orbitMat.color.set(hex);
        orbitMat.emissive.set(hex);
      };
      applyActive = (active: boolean) => {
        sphereMat.emissiveIntensity = active ? 0.8 : 0.35;
      };
      update = (dt, _elapsed, active) => {
        const speed = active ? 1.55 : 0.4;
        sphere.rotation.y += dt * speed;
        ring.rotation.z += dt * speed * 1.4;
      };
      break;
    }

    case 'chair': {
      // Digital accent lounge chair: 4 tapered legs, seat cushion, curved back, throw pillow
      const fabricMat = track(
        new THREE.MeshPhysicalMaterial({
          color: initialColor,
          roughness: 0.85,
          metalness: 0.0,
          sheen: 0.9,
          sheenRoughness: 0.5,
          sheenColor: new THREE.Color(0xffffff),
        })
      );
      const pillowMat = track(
        new THREE.MeshStandardMaterial({
          color: 0xf4f6fb,
          roughness: 0.88,
          metalness: 0.0,
        })
      );
      const woodTex = track(createWoodTexture());
      const legWoodMat = track(
        new THREE.MeshStandardMaterial({
          map: woodTex,
          roughness: 0.48,
          metalness: 0.05,
        })
      );

      for (const [lx, lz, tiltX, tiltZ] of [
        [-0.17, 0.16, 0.1, 0.1],
        [0.17, 0.16, 0.1, -0.1],
        [-0.17, -0.16, -0.1, 0.1],
        [0.17, -0.16, -0.1, -0.1],
      ]) {
        const leg = new THREE.Mesh(
          track(new THREE.CylinderGeometry(0.017, 0.011, 0.22, 14)),
          legWoodMat
        );
        leg.position.set(lx, 0.11, lz);
        leg.rotation.set(tiltX, 0, tiltZ);
        leg.castShadow = true;
        const ferrule = new THREE.Mesh(
          track(new THREE.CylinderGeometry(0.012, 0.011, 0.025, 14)),
          brassMat
        );
        ferrule.position.set(lx * 1.05, 0.012, lz * 1.05);
        root.add(leg, ferrule);
      }

      const seat = new THREE.Mesh(
        track(new THREE.BoxGeometry(0.42, 0.085, 0.4)),
        fabricMat
      );
      seat.position.set(0, 0.24, 0);
      seat.castShadow = true;

      const back = new THREE.Mesh(
        track(new THREE.BoxGeometry(0.42, 0.3, 0.08)),
        fabricMat
      );
      back.position.set(0, 0.4, -0.17);
      back.rotation.x = -0.18;
      back.castShadow = true;

      const armLeft = new THREE.Mesh(
        track(new THREE.BoxGeometry(0.065, 0.14, 0.36)),
        fabricMat
      );
      armLeft.position.set(-0.205, 0.33, -0.01);
      armLeft.castShadow = true;

      const armRight = new THREE.Mesh(
        track(new THREE.BoxGeometry(0.065, 0.14, 0.36)),
        fabricMat
      );
      armRight.position.set(0.205, 0.33, -0.01);
      armRight.castShadow = true;

      const pillow = new THREE.Mesh(
        track(new THREE.BoxGeometry(0.18, 0.15, 0.065)),
        pillowMat
      );
      pillow.position.set(-0.04, 0.34, -0.08);
      pillow.rotation.set(-0.28, 0.25, 0.12);

      root.add(seat, back, armLeft, armRight, pillow);

      applyColor = (hex: string) => {
        fabricMat.color.set(hex);
      };
      applyActive = (active: boolean) => {
        pillowMat.color.set(active ? initialColor : 0xf4f6fb);
      };
      break;
    }

    case 'neonframe': {
      const neonMat = track(
        new THREE.MeshStandardMaterial({
          color: initialColor,
          emissive: new THREE.Color(initialColor),
          emissiveIntensity: 1.5,
          roughness: 0.2,
          metalness: 0.1,
        })
      );
      const backplateMat = track(
        new THREE.MeshStandardMaterial({
          color: 0x10131c,
          roughness: 0.72,
          metalness: 0.3,
        })
      );

      // Anchored bottom-center with slight wall offset along Z
      const backing = new THREE.Mesh(
        track(new THREE.BoxGeometry(0.38, 0.28, 0.022)),
        backplateMat
      );
      backing.position.set(0, 0.15, 0);
      backing.castShadow = true;

      const outerFrame = new THREE.Mesh(
        track(new THREE.TorusGeometry(0.095, 0.008, 12, 48)),
        neonMat
      );
      outerFrame.position.set(0, 0.15, 0.018);

      const innerDiamond = new THREE.Mesh(
        track(new THREE.TorusGeometry(0.058, 0.007, 10, 4)),
        neonMat
      );
      innerDiamond.position.set(0, 0.15, 0.022);

      const topBar = new THREE.Mesh(
        track(new THREE.BoxGeometry(0.34, 0.01, 0.012)),
        neonMat
      );
      topBar.position.set(0, 0.27, 0.016);

      const bottomBar = new THREE.Mesh(
        track(new THREE.BoxGeometry(0.34, 0.01, 0.012)),
        neonMat
      );
      bottomBar.position.set(0, 0.03, 0.016);

      root.add(backing, outerFrame, innerDiamond, topBar, bottomBar);

      applyColor = (hex: string) => {
        neonMat.color.set(hex);
        neonMat.emissive.set(hex);
      };
      applyActive = (active: boolean) => {
        neonMat.emissiveIntensity = active ? 2.1 : 1.0;
      };
      update = (dt, elapsed, active) => {
        innerDiamond.rotation.z += dt * (active ? 1.8 : 0.35);
        neonMat.emissiveIntensity = active
          ? 1.75 + Math.sin(elapsed * 5.5) * 0.55
          : 1.0;
      };
      break;
    }

    case 'toy': {
      // Gyroscope Bounce Orb toy
      const coreMat = track(
        new THREE.MeshPhysicalMaterial({
          color: initialColor,
          emissive: new THREE.Color(initialColor),
          emissiveIntensity: 0.75,
          roughness: 0.15,
          metalness: 0.2,
          clearcoat: 1,
        })
      );

      const pad = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.085, 0.095, 0.016, 28)),
        darkMetalMat
      );
      pad.position.y = 0.008;

      const orbGroup = new THREE.Group();
      orbGroup.position.y = 0.145;

      const core = new THREE.Mesh(
        track(new THREE.OctahedronGeometry(0.048, 1)),
        coreMat
      );
      core.castShadow = true;

      const ringA = new THREE.Mesh(
        track(new THREE.TorusGeometry(0.078, 0.006, 12, 36)),
        brassMat
      );
      const ringB = new THREE.Mesh(
        track(new THREE.TorusGeometry(0.094, 0.005, 12, 36)),
        coreMat
      );
      ringB.rotation.y = Math.PI / 2;

      orbGroup.add(core, ringA, ringB);
      root.add(pad, orbGroup);

      let bounceVelocity = 0;
      let lastVariant = 0;

      applyColor = (hex: string) => {
        coreMat.color.set(hex);
        coreMat.emissive.set(hex);
      };
      applyActive = (_active: boolean, variant: number) => {
        if (variant !== lastVariant) {
          lastVariant = variant;
          bounceVelocity = 0.42;
        }
      };
      update = (dt, elapsed, active) => {
        const spin = active ? 2.6 : 0.9;
        ringA.rotation.x += dt * spin;
        ringA.rotation.y += dt * spin * 0.6;
        ringB.rotation.z -= dt * spin * 1.2;
        core.rotation.y += dt * spin * 1.4;

        if (bounceVelocity > 0 || orbGroup.position.y > 0.146) {
          bounceVelocity -= dt * 2.2;
          orbGroup.position.y += bounceVelocity * dt * 2.4;
          if (orbGroup.position.y <= 0.145) {
            orbGroup.position.y = 0.145;
            bounceVelocity = 0;
          }
        } else {
          orbGroup.position.y = 0.145 + Math.sin(elapsed * 2.4) * 0.012;
        }
      };
      break;
    }

    case 'custom': {
      const spec = customSpec ?? DEFAULT_CUSTOM_SPEC;
      let patternTex = createPatternTexture(spec.pattern, initialColor);
      if (patternTex) track(patternTex);

      const mainMat = track(
        new THREE.MeshPhysicalMaterial({
          color: spec.pattern === 'solid' ? initialColor : 0xffffff,
          map: patternTex ?? null,
          emissive: new THREE.Color(initialColor),
          emissiveIntensity: spec.glowIntensity * 0.45,
          roughness: spec.pattern === 'solid' ? 0.24 : 0.34,
          metalness: 0.22,
          clearcoat: 0.85,
        })
      );
      const accentMat = track(
        new THREE.MeshStandardMaterial({
          color: initialColor,
          emissive: new THREE.Color(initialColor),
          emissiveIntensity: Math.max(0.2, spec.glowIntensity),
          roughness: 0.2,
          metalness: 0.6,
        })
      );

      // Plinth base common across custom sculptures
      const plinth = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.088, 0.102, 0.026, 28)),
        darkMetalMat
      );
      plinth.position.y = 0.013;
      plinth.castShadow = true;

      const trim = new THREE.Mesh(
        track(new THREE.TorusGeometry(0.088, 0.0055, 10, 32)),
        brassMat
      );
      trim.rotation.x = Math.PI / 2;
      trim.position.y = 0.026;
      root.add(plinth, trim);

      const kineticPivot = new THREE.Group();
      kineticPivot.position.y = 0.03;
      root.add(kineticPivot);

      let accentPivotY = 0.22;

      switch (spec.baseShape) {
        case 'crystal': {
          const coreCrystal = new THREE.Mesh(
            track(new THREE.OctahedronGeometry(0.072, 0)),
            mainMat
          );
          coreCrystal.scale.set(0.85, 1.65, 0.85);
          coreCrystal.position.y = 0.13;
          coreCrystal.castShadow = true;

          const shardL = new THREE.Mesh(
            track(new THREE.ConeGeometry(0.028, 0.12, 5)),
            accentMat
          );
          shardL.position.set(-0.055, 0.07, 0.02);
          shardL.rotation.z = 0.32;

          const shardR = new THREE.Mesh(
            track(new THREE.ConeGeometry(0.025, 0.11, 5)),
            accentMat
          );
          shardR.position.set(0.052, 0.065, -0.02);
          shardR.rotation.z = -0.28;

          kineticPivot.add(coreCrystal, shardL, shardR);
          accentPivotY = 0.16;
          break;
        }
        case 'pedestal': {
          const column = new THREE.Mesh(
            track(new THREE.CylinderGeometry(0.044, 0.056, 0.16, 16)),
            darkMetalMat
          );
          column.position.y = 0.08;
          column.castShadow = true;
          const capital = new THREE.Mesh(
            track(new THREE.BoxGeometry(0.14, 0.024, 0.14)),
            brassMat
          );
          capital.position.y = 0.165;
          const gem = new THREE.Mesh(
            track(new THREE.DodecahedronGeometry(0.058, 0)),
            mainMat
          );
          gem.position.y = 0.245;
          gem.castShadow = true;
          kineticPivot.add(column, capital, gem);
          accentPivotY = 0.245;
          break;
        }
        case 'vase': {
          const pts = [
            new THREE.Vector2(0.045, 0),
            new THREE.Vector2(0.078, 0.07),
            new THREE.Vector2(0.072, 0.14),
            new THREE.Vector2(0.036, 0.2),
            new THREE.Vector2(0.052, 0.24),
          ];
          const body = new THREE.Mesh(
            track(new THREE.LatheGeometry(pts, 28)),
            mainMat
          );
          body.castShadow = true;
          const collar = new THREE.Mesh(
            track(new THREE.TorusGeometry(0.04, 0.006, 10, 28)),
            brassMat
          );
          collar.rotation.x = Math.PI / 2;
          collar.position.y = 0.2;
          const pearl = new THREE.Mesh(
            track(new THREE.SphereGeometry(0.03, 18, 16)),
            accentMat
          );
          pearl.position.y = 0.27;
          kineticPivot.add(body, collar, pearl);
          accentPivotY = 0.25;
          break;
        }
        case 'totem': {
          for (let t = 0; t < 3; t++) {
            const box = new THREE.Mesh(
              track(new THREE.BoxGeometry(0.1 - t * 0.014, 0.062, 0.1 - t * 0.014)),
              t % 2 === 0 ? mainMat : accentMat
            );
            box.position.y = 0.035 + t * 0.076;
            box.rotation.y = t * 0.45;
            box.castShadow = true;
            const spacer = new THREE.Mesh(
              track(new THREE.CylinderGeometry(0.032, 0.032, 0.014, 16)),
              brassMat
            );
            spacer.position.y = 0.072 + t * 0.076;
            kineticPivot.add(box, spacer);
          }
          accentPivotY = 0.24;
          break;
        }
        case 'arch': {
          const pillarL = new THREE.Mesh(
            track(new THREE.CylinderGeometry(0.022, 0.026, 0.16, 16)),
            darkMetalMat
          );
          pillarL.position.set(-0.072, 0.08, 0);
          const pillarR = new THREE.Mesh(
            track(new THREE.CylinderGeometry(0.022, 0.026, 0.16, 16)),
            darkMetalMat
          );
          pillarR.position.set(0.072, 0.08, 0);
          const arch = new THREE.Mesh(
            track(new THREE.TorusGeometry(0.072, 0.022, 14, 28, Math.PI)),
            mainMat
          );
          arch.position.y = 0.16;
          const portal = new THREE.Mesh(
            track(new THREE.CircleGeometry(0.056, 28)),
            accentMat
          );
          portal.material.side = THREE.DoubleSide;
          portal.position.y = 0.145;
          kineticPivot.add(pillarL, pillarR, arch, portal);
          accentPivotY = 0.16;
          break;
        }
        case 'orbiter': {
          const sphere = new THREE.Mesh(
            track(new THREE.SphereGeometry(0.064, 28, 22)),
            mainMat
          );
          sphere.position.y = 0.16;
          sphere.castShadow = true;
          const trackRing = new THREE.Mesh(
            track(new THREE.TorusGeometry(0.1, 0.006, 10, 40)),
            brassMat
          );
          trackRing.position.y = 0.16;
          trackRing.rotation.x = Math.PI * 0.35;
          const satellite = new THREE.Mesh(
            track(new THREE.SphereGeometry(0.016, 14, 14)),
            accentMat
          );
          satellite.position.set(0.1, 0, 0);
          trackRing.add(satellite);
          kineticPivot.add(sphere, trackRing);
          accentPivotY = 0.16;
          break;
        }
      }

      const accentGroup = new THREE.Group();
      accentGroup.position.y = accentPivotY;
      kineticPivot.add(accentGroup);

      switch (spec.accentShape) {
        case 'ring': {
          const ring = new THREE.Mesh(
            track(new THREE.TorusGeometry(0.112, 0.007, 12, 40)),
            accentMat
          );
          ring.rotation.x = Math.PI / 2;
          accentGroup.add(ring);
          break;
        }
        case 'halo': {
          const r1 = new THREE.Mesh(
            track(new THREE.TorusGeometry(0.115, 0.005, 10, 40)),
            accentMat
          );
          r1.rotation.x = Math.PI * 0.32;
          const r2 = new THREE.Mesh(
            track(new THREE.TorusGeometry(0.125, 0.0045, 10, 40)),
            brassMat
          );
          r2.rotation.y = Math.PI * 0.38;
          accentGroup.add(r1, r2);
          break;
        }
        case 'crown': {
          for (let c = 0; c < 5; c++) {
            const a = (c / 5) * Math.PI * 2;
            const spire = new THREE.Mesh(
              track(new THREE.ConeGeometry(0.014, 0.055, 6)),
              accentMat
            );
            spire.position.set(Math.cos(a) * 0.055, 0.11, Math.sin(a) * 0.055);
            accentGroup.add(spire);
          }
          break;
        }
        case 'spikes': {
          for (let s = 0; s < 4; s++) {
            const a = (s / 4) * Math.PI * 2;
            const fin = new THREE.Mesh(
              track(new THREE.ConeGeometry(0.016, 0.075, 4)),
              accentMat
            );
            fin.position.set(Math.cos(a) * 0.09, 0, Math.sin(a) * 0.09);
            fin.rotation.z = -Math.cos(a) * 1.1;
            fin.rotation.x = Math.sin(a) * 1.1;
            accentGroup.add(fin);
          }
          break;
        }
        case 'wings': {
          for (const side of [-1, 1]) {
            const wing = new THREE.Mesh(
              track(new THREE.BoxGeometry(0.095, 0.028, 0.012)),
              accentMat
            );
            wing.position.set(side * 0.095, 0.02, 0);
            wing.rotation.z = side * 0.36;
            accentGroup.add(wing);
          }
          break;
        }
        case 'none':
          break;
      }

      applyColor = (hex: string) => {
        if (spec.pattern === 'solid') {
          mainMat.color.set(hex);
        } else {
          patternTex?.dispose();
          patternTex = createPatternTexture(spec.pattern, hex);
          if (patternTex) {
            track(patternTex);
            mainMat.map = patternTex;
            mainMat.needsUpdate = true;
          }
        }
        mainMat.emissive.set(hex);
        accentMat.color.set(hex);
        accentMat.emissive.set(hex);
      };
      applyActive = (active: boolean) => {
        const mult = active ? 1.45 : 0.45;
        mainMat.emissiveIntensity = spec.glowIntensity * 0.45 * mult;
        accentMat.emissiveIntensity = Math.max(0.15, spec.glowIntensity * mult);
      };
      update = (dt, elapsed, active) => {
        const speed = spec.spinSpeed * (active ? 1.7 : 0.45);
        kineticPivot.rotation.y += dt * speed * 0.55;
        accentGroup.rotation.y -= dt * speed * 1.1;
        accentGroup.position.y =
          accentPivotY + Math.sin(elapsed * 2.2) * (active ? 0.014 : 0.005);
      };
      break;
    }
  }

  return {
    root,
    applyColor,
    applyActive,
    update,
    dispose: () => {
      for (const item of disposables) {
        item.dispose();
      }
    },
  };
}
