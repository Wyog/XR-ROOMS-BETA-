import * as THREE from 'three';
import * as xb from 'xrblocks';
import type {
  CatalogItemDef,
  RoomSurfaceStats,
  ScanOverlayMode,
} from '../types';

interface PlaneVisual {
  plane: xb.DetectedPlane;
  group: THREE.Group;
  fillMesh: THREE.Mesh;
  edgeMesh: THREE.LineSegments;
  category: 'floor' | 'furniture' | 'wall' | 'other';
  worldY: number;
}

interface ScanWave {
  mesh: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  age: number;
  maxAge: number;
}

const _worldPos = new THREE.Vector3();
const _worldNormal = new THREE.Vector3();
const _normalMatrix = new THREE.Matrix3();
const _up = new THREE.Vector3(0, 1, 0);
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _rotMatrix = new THREE.Matrix4();

export class RoomScannerScript extends xb.Script {
  private mode: ScanOverlayMode = 'mesh';
  private planeVisuals = new Map<xb.DetectedPlane, PlaneVisual>();
  private visualsRoot = new THREE.Group();
  private wavesRoot = new THREE.Group();
  private activeWaves: ScanWave[] = [];
  private placementReticle: THREE.Group;
  private reticleRing: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  private reticleDot: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>;
  private depthMeshConfigured = false;
  private mobileWebcamActive = false;
  private scanElapsed = 0;
  private lastStatsHash = '';
  private onStatsUpdate?: (stats: RoomSurfaceStats) => void;

  constructor(onStatsUpdate?: (stats: RoomSurfaceStats) => void) {
    super();
    this.onStatsUpdate = onStatsUpdate;
    this.visualsRoot.xb = {pointerEvents: 'none'};
    this.wavesRoot.xb = {pointerEvents: 'none'};

    this.placementReticle = new THREE.Group();
    this.placementReticle.visible = false;
    this.placementReticle.xb = {pointerEvents: 'none'};

    const outerGeo = new THREE.RingGeometry(0.085, 0.105, 36);
    outerGeo.rotateX(-Math.PI / 2);
    const outerMat = new THREE.MeshBasicMaterial({
      color: 0x00f5d4,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.reticleRing = new THREE.Mesh(outerGeo, outerMat);

    const innerGeo = new THREE.CircleGeometry(0.024, 24);
    innerGeo.rotateX(-Math.PI / 2);
    const innerMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.reticleDot = new THREE.Mesh(innerGeo, innerMat);
    this.placementReticle.add(this.reticleRing, this.reticleDot);

    this.add(this.visualsRoot, this.wavesRoot, this.placementReticle);
  }

  getOverlayMode(): ScanOverlayMode {
    return this.mode;
  }

  setOverlayMode(mode: ScanOverlayMode) {
    this.mode = mode;
    this.applyModeVisibility();
  }

  cycleOverlayMode(): ScanOverlayMode {
    const order: ScanOverlayMode[] = ['mesh', 'furniture', 'clean'];
    const next = order[(order.indexOf(this.mode) + 1) % order.length];
    this.setOverlayMode(next);
    return next;
  }

  setMobileWebcamActive(active: boolean) {
    this.mobileWebcamActive = active;
    if (active && this.mode !== 'clean') {
      this.setOverlayMode('clean');
    }
  }

  triggerScanWave(origin?: THREE.Vector3, colorHex = '#00F5D4') {
    const geo = new THREE.RingGeometry(0.08, 0.14, 48);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(colorHex),
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    if (origin) {
      mesh.position.copy(origin);
    } else {
      xb.core.camera.getWorldPosition(_worldPos);
      mesh.position.set(_worldPos.x, 0.04, _worldPos.z);
    }
    mesh.xb = {pointerEvents: 'none'};
    this.wavesRoot.add(mesh);
    this.activeWaves.push({mesh, age: 0, maxAge: 1.8});
  }

  private classifyPlane(plane: xb.DetectedPlane): PlaneVisual['category'] {
    const label = (plane.label || '').toLowerCase();
    plane.getWorldPosition(_worldPos);
    if (
      label.includes('table') ||
      label.includes('desk') ||
      label.includes('couch') ||
      label.includes('sofa') ||
      label.includes('bed') ||
      label.includes('chair') ||
      label.includes('shelf')
    ) {
      return 'furniture';
    }
    if (label.includes('floor')) return 'floor';
    if (label.includes('wall')) return 'wall';
    if (label.includes('ceiling')) return 'other';

    // Heuristic classification by orientation + elevation
    const upVec = new THREE.Vector3(0, 1, 0).applyQuaternion(plane.quaternion);
    if (Math.abs(upVec.y) > 0.75) {
      if (_worldPos.y > 0.25 && _worldPos.y < 1.55) return 'furniture';
      if (_worldPos.y <= 0.25) return 'floor';
      return 'other';
    }
    return 'wall';
  }

  private getCategoryColor(category: PlaneVisual['category']): number {
    switch (category) {
      case 'furniture':
        return 0xffb703;
      case 'floor':
        return 0x38d9a9;
      case 'wall':
        return 0x4f8cff;
      default:
        return 0x9b5de5;
    }
  }

  private syncPlanes() {
    const planes = xb.core.world?.planes?.get() ?? [];
    const activeSet = new Set(planes);

    for (const [plane, visual] of this.planeVisuals.entries()) {
      if (!activeSet.has(plane)) {
        this.visualsRoot.remove(visual.group);
        visual.fillMesh.geometry.dispose();
        (visual.fillMesh.material as THREE.Material).dispose();
        visual.edgeMesh.geometry.dispose();
        (visual.edgeMesh.material as THREE.Material).dispose();
        this.planeVisuals.delete(plane);
      }
    }

    for (const plane of planes) {
      if (!this.planeVisuals.has(plane)) {
        const category = this.classifyPlane(plane);
        const color = this.getCategoryColor(category);
        const group = new THREE.Group();
        group.xb = {pointerEvents: 'none'};

        const fillMat = new THREE.MeshBasicMaterial({
          color,
          transparent: true,
          opacity: category === 'furniture' ? 0.16 : 0.06,
          side: THREE.DoubleSide,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        });
        const fillMesh = new THREE.Mesh(plane.geometry.clone(), fillMat);
        fillMesh.xb = {pointerEvents: 'none'};

        const edgeGeo = new THREE.EdgesGeometry(plane.geometry, 12);
        const edgeMat = new THREE.LineBasicMaterial({
          color,
          transparent: true,
          opacity: category === 'furniture' ? 0.85 : 0.45,
        });
        const edgeMesh = new THREE.LineSegments(edgeGeo, edgeMat);
        edgeMesh.xb = {pointerEvents: 'none'};

        group.add(fillMesh, edgeMesh);
        this.visualsRoot.add(group);
        plane.getWorldPosition(_worldPos);

        this.planeVisuals.set(plane, {
          plane,
          group,
          fillMesh,
          edgeMesh,
          category,
          worldY: _worldPos.y,
        });
      }

      const visual = this.planeVisuals.get(plane)!;
      visual.group.position.copy(plane.position);
      visual.group.quaternion.copy(plane.quaternion);
    }

    this.applyModeVisibility();
    this.emitStats();
  }

  private applyModeVisibility() {
    for (const visual of this.planeVisuals.values()) {
      if (this.mode === 'clean') {
        visual.group.visible = false;
      } else if (this.mode === 'furniture') {
        visual.group.visible =
          visual.category === 'furniture' || visual.category === 'floor';
      } else {
        visual.group.visible = true;
      }
    }

    const depthMesh = xb.core.depth?.depthMesh;
    if (depthMesh) {
      if (!this.depthMeshConfigured) {
        depthMesh.renderOrder = -1;
        this.depthMeshConfigured = true;
      }
      const uniforms = (
        depthMesh.material as THREE.ShaderMaterial | undefined
      )?.uniforms;
      if (uniforms?.uOpacity) {
        uniforms.uOpacity.value = this.mode === 'mesh' ? 0.28 : 0.0;
      }
    }
  }

  private emitStats() {
    let floors = 0;
    let furniture = 0;
    let walls = 0;
    for (const visual of this.planeVisuals.values()) {
      if (visual.category === 'floor') floors++;
      else if (visual.category === 'furniture') furniture++;
      else if (visual.category === 'wall') walls++;
    }
    const meshes = xb.core.world?.meshes?.xrMeshToThreeMesh.size ?? 0;
    const depthReady = Boolean(xb.core.depth?.depthMesh);
    const hash = `${floors}:${furniture}:${walls}:${meshes}:${depthReady}`;
    if (hash !== this.lastStatsHash) {
      this.lastStatsHash = hash;
      this.onStatsUpdate?.({floors, furniture, walls, meshes, depthReady});
    }
  }

  getStats(): RoomSurfaceStats {
    let floors = 0;
    let furniture = 0;
    let walls = 0;
    for (const visual of this.planeVisuals.values()) {
      if (visual.category === 'floor') floors++;
      else if (visual.category === 'furniture') furniture++;
      else if (visual.category === 'wall') walls++;
    }
    return {
      floors,
      furniture,
      walls,
      meshes: xb.core.world?.meshes?.xrMeshToThreeMesh.size ?? 0,
      depthReady: Boolean(xb.core.depth?.depthMesh),
    };
  }

  updatePlacementPreview(
    active: boolean,
    itemDef?: CatalogItemDef
  ): {point: THREE.Vector3; normal: THREE.Vector3; surfaceLabel: string} | null {
    if (!active) {
      this.placementReticle.visible = false;
      return null;
    }

    const hit = this.findBestSurfaceHit(itemDef?.surfacePreference);
    if (!hit) {
      this.placementReticle.visible = false;
      return null;
    }

    this.placementReticle.visible = true;
    this.placementReticle.position.copy(hit.point);
    this.placementReticle.position.addScaledVector(hit.normal, 0.008);
    const alignQuat = new THREE.Quaternion().setFromUnitVectors(_up, hit.normal);
    this.placementReticle.quaternion.copy(alignQuat);
    this.reticleRing.material.color.set(itemDef?.defaultColor || '#00F5D4');
    return hit;
  }

  findBestSurfaceHit(
    surfacePreference?: CatalogItemDef['surfacePreference']
  ): {
    point: THREE.Vector3;
    normal: THREE.Vector3;
    surfaceLabel: string;
  } | null {
    const inHardwareXR = Boolean(xb.core.renderer?.xr?.isPresenting);

    if (!this.mobileWebcamActive || inHardwareXR) {
      const planes = xb.core.world?.planes?.get() ?? [];
      for (const plane of planes) {
        const hit = xb.user.getIntersectionAt(plane, 0);
        if (hit) {
          const normal = this.extractWorldNormal(hit);
          const visual = this.planeVisuals.get(plane);
          return {
            point: hit.point.clone(),
            normal,
            surfaceLabel: visual?.category || plane.label || 'surface',
          };
        }
      }

      const depthMesh = xb.core.depth?.depthMesh;
      if (depthMesh) {
        const hit = xb.user.getIntersectionAt(depthMesh, 0);
        if (hit) {
          const normal = this.extractWorldNormal(hit);
          const label =
            Math.abs(normal.y) > 0.72
              ? hit.point.y > 0.3
                ? 'furniture'
                : 'floor'
              : 'wall';
          return {
            point: hit.point.clone(),
            normal,
            surfaceLabel: label,
          };
        }
      }
    }

    const rayHit = xb.user.getRayIntersection(0);
    if (rayHit && rayHit.object) {
      const normal = this.extractWorldNormal(rayHit);
      const label =
        Math.abs(normal.y) > 0.72
          ? rayHit.point.y > 0.3
            ? 'furniture'
            : 'floor'
          : 'wall';
      return {
        point: rayHit.point.clone(),
        normal,
        surfaceLabel: label,
      };
    }

    if (this.mobileWebcamActive) {
      return this.getMobileWebcamFallbackHit(surfacePreference);
    }

    return null;
  }

  private getMobileWebcamFallbackHit(
    surfacePreference?: CatalogItemDef['surfacePreference']
  ): {
    point: THREE.Vector3;
    normal: THREE.Vector3;
    surfaceLabel: string;
  } {
    const controller = xb.core.input?.controllers?.[0];
    const rayOrigin = new THREE.Vector3();
    const rayDir = new THREE.Vector3(0, 0, -1);

    if (controller) {
      controller.getWorldPosition(rayOrigin);
      const q = new THREE.Quaternion();
      controller.getWorldQuaternion(q);
      rayDir.set(0, 0, -1).applyQuaternion(q);
    } else {
      xb.core.camera.getWorldPosition(rayOrigin);
      xb.core.camera.getWorldDirection(rayDir);
    }
    rayDir.normalize();

    if (surfacePreference === 'wall') {
      const point = rayOrigin.clone().addScaledVector(rayDir, 1.55);
      const normal = rayDir.clone().negate();
      normal.y = 0;
      if (normal.lengthSq() < 0.001) normal.set(0, 0, 1);
      normal.normalize();
      return {point, normal, surfaceLabel: 'wall'};
    }

    // Intersect virtual floor (y = 0) or desk plane (y = 0.78) depending on pitch
    const targetY = rayDir.y < -0.35 ? 0.0 : 0.78;
    const planeLabel = targetY < 0.1 ? 'floor' : 'furniture';

    if (rayDir.y < -0.04) {
      const t = (targetY - rayOrigin.y) / rayDir.y;
      if (t >= 0.5 && t <= 4.5) {
        return {
          point: rayOrigin.clone().addScaledVector(rayDir, t),
          normal: new THREE.Vector3(0, 1, 0),
          surfaceLabel: planeLabel,
        };
      }
    }

    // Gentle forward fallback when looking near/above horizon
    const flatDir = new THREE.Vector3(rayDir.x, 0, rayDir.z);
    if (flatDir.lengthSq() < 0.001) flatDir.set(0, 0, -1);
    flatDir.normalize();
    const fallbackPoint = rayOrigin.clone().addScaledVector(flatDir, 1.35);
    fallbackPoint.y = targetY;
    return {
      point: fallbackPoint,
      normal: new THREE.Vector3(0, 1, 0),
      surfaceLabel: planeLabel,
    };
  }

  private extractWorldNormal(hit: THREE.Intersection): THREE.Vector3 {
    const localNormal = hit.normal ?? hit.face?.normal;
    if (localNormal && hit.object) {
      _normalMatrix.getNormalMatrix(hit.object.matrixWorld);
      _worldNormal.copy(localNormal).applyMatrix3(_normalMatrix).normalize();
      if (_worldNormal.lengthSq() > 0.001) {
        return _worldNormal.clone();
      }
    }
    return new THREE.Vector3(0, 1, 0);
  }

  computePlacementTransform(
    point: THREE.Vector3,
    normal: THREE.Vector3,
    surfacePreference: CatalogItemDef['surfacePreference']
  ): {position: THREE.Vector3; quaternion: THREE.Quaternion} {
    xb.core.camera.getWorldPosition(_worldPos);
    const isWallHit = Math.abs(normal.y) < 0.5;

    if (surfacePreference === 'wall' || (surfacePreference === 'any' && isWallHit)) {
      // Orient object's +Z outward from the wall / toward viewer
      _forward.copy(normal).normalize();
      if (_forward.dot(_worldPos.clone().sub(point)) < 0) {
        _forward.negate();
      }
      _right.crossVectors(_up, _forward).normalize();
      if (_right.lengthSq() < 0.001) {
        _right.set(1, 0, 0);
      }
      const trueUp = new THREE.Vector3().crossVectors(_forward, _right).normalize();
      _rotMatrix.makeBasis(_right, trueUp, _forward);
      const quat = new THREE.Quaternion().setFromRotationMatrix(_rotMatrix);
      return {
        position: point.clone().addScaledVector(_forward, 0.015),
        quaternion: quat,
      };
    }

    // Horizontal upright placement facing camera horizontally
    const toCamX = _worldPos.x - point.x;
    const toCamZ = _worldPos.z - point.z;
    const yaw = Math.atan2(toCamX, toCamZ);
    const quat = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0));
    return {
      position: point.clone(),
      quaternion: quat,
    };
  }

  override update() {
    const dt = Math.min(xb.getDeltaTime(), 0.1);
    this.scanElapsed += dt;

    // Refresh scanned planes periodically and on new discoveries
    this.syncPlanes();

    // Animate placement reticle pulse
    if (this.placementReticle.visible) {
      const pulse = 1 + Math.sin(this.scanElapsed * 6) * 0.08;
      this.reticleRing.scale.setScalar(pulse);
    }

    // Animate expanding sonar scan waves
    for (let i = this.activeWaves.length - 1; i >= 0; i--) {
      const wave = this.activeWaves[i];
      wave.age += dt;
      const progress = wave.age / wave.maxAge;
      if (progress >= 1) {
        this.wavesRoot.remove(wave.mesh);
        wave.mesh.geometry.dispose();
        wave.mesh.material.dispose();
        this.activeWaves.splice(i, 1);
      } else {
        const s = 1 + progress * 26;
        wave.mesh.scale.setScalar(s);
        wave.mesh.material.opacity = (1 - progress) * 0.75;
      }
    }
  }

  override dispose() {
    for (const visual of this.planeVisuals.values()) {
      visual.fillMesh.geometry.dispose();
      (visual.fillMesh.material as THREE.Material).dispose();
      visual.edgeMesh.geometry.dispose();
      (visual.edgeMesh.material as THREE.Material).dispose();
    }
    this.planeVisuals.clear();
    for (const wave of this.activeWaves) {
      wave.mesh.geometry.dispose();
      wave.mesh.material.dispose();
    }
    this.activeWaves = [];
    this.reticleRing.geometry.dispose();
    this.reticleRing.material.dispose();
    this.reticleDot.geometry.dispose();
    this.reticleDot.material.dispose();
    super.dispose();
  }
}
