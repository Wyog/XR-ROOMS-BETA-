import * as THREE from 'three';
import * as xb from 'xrblocks';
import type {PeerInfo, PeerPose} from '../types';

export class FriendAvatar extends xb.Script {
  readonly peerId: string;
  private peerInfo: PeerInfo;
  private headGroup = new THREE.Group();
  private visorMesh: THREE.Mesh<THREE.BoxGeometry, THREE.MeshStandardMaterial>;
  private haloRing: THREE.Mesh<THREE.TorusGeometry, THREE.MeshBasicMaterial>;
  private voiceWaveRing: THREE.Mesh<
    THREE.TorusGeometry,
    THREE.MeshBasicMaterial
  >;
  private leftHand: THREE.Mesh<THREE.SphereGeometry, THREE.MeshStandardMaterial>;
  private rightHand: THREE.Mesh<THREE.SphereGeometry, THREE.MeshStandardMaterial>;
  private nameCard: xb.UICard;
  private nameLabel: xb.UIText;
  private beamLine: THREE.Line<THREE.BufferGeometry, THREE.LineBasicMaterial>;
  private beamTimer = 0;
  private voiceClock = 0;
  private isSpeaking = false;

  private targetHeadPos = new THREE.Vector3(0, 1.5, -1.6);
  private targetHeadQuat = new THREE.Quaternion();
  private targetLeftPos = new THREE.Vector3();
  private targetRightPos = new THREE.Vector3();
  private hasPose = false;
  private hasLeftHand = false;
  private hasRightHand = false;

  constructor(peer: PeerInfo) {
    super();
    this.peerId = peer.id;
    this.peerInfo = {...peer};
    this.name = `friend-${peer.id}`;

    const accent = new THREE.Color(peer.color || '#4F8CFF');

    const headGeo = new THREE.SphereGeometry(0.085, 24, 18);
    const headMat = new THREE.MeshStandardMaterial({
      color: 0x1b2130,
      roughness: 0.32,
      metalness: 0.45,
    });
    const headCore = new THREE.Mesh(headGeo, headMat);
    headCore.xb = {pointerEvents: 'none'};

    const visorGeo = new THREE.BoxGeometry(0.135, 0.048, 0.065);
    const visorMat = new THREE.MeshStandardMaterial({
      color: accent,
      emissive: accent,
      emissiveIntensity: 0.75,
      roughness: 0.15,
      metalness: 0.25,
    });
    this.visorMesh = new THREE.Mesh(visorGeo, visorMat);
    this.visorMesh.position.set(0, 0.01, -0.058);
    this.visorMesh.xb = {pointerEvents: 'none'};

    const haloGeo = new THREE.TorusGeometry(0.11, 0.006, 10, 32);
    haloGeo.rotateX(Math.PI / 2);
    const haloMat = new THREE.MeshBasicMaterial({
      color: accent,
      transparent: true,
      opacity: 0.75,
    });
    this.haloRing = new THREE.Mesh(haloGeo, haloMat);
    this.haloRing.position.y = 0.095;
    this.haloRing.xb = {pointerEvents: 'none'};

    const waveGeo = new THREE.TorusGeometry(0.135, 0.005, 10, 36);
    waveGeo.rotateX(Math.PI / 2);
    const waveMat = new THREE.MeshBasicMaterial({
      color: 0x38d9a9,
      transparent: true,
      opacity: 0.0,
    });
    this.voiceWaveRing = new THREE.Mesh(waveGeo, waveMat);
    this.voiceWaveRing.position.y = -0.02;
    this.voiceWaveRing.visible = false;
    this.voiceWaveRing.xb = {pointerEvents: 'none'};

    this.headGroup.add(
      headCore,
      this.visorMesh,
      this.haloRing,
      this.voiceWaveRing
    );
    this.headGroup.position.copy(this.targetHeadPos);
    this.headGroup.xb = {pointerEvents: 'none'};

    const handGeo = new THREE.SphereGeometry(0.032, 16, 14);
    const handMatL = new THREE.MeshStandardMaterial({
      color: accent,
      emissive: accent,
      emissiveIntensity: 0.55,
      roughness: 0.3,
    });
    const handMatR = handMatL.clone();
    this.leftHand = new THREE.Mesh(handGeo, handMatL);
    this.rightHand = new THREE.Mesh(handGeo, handMatR);
    this.leftHand.visible = false;
    this.rightHand.visible = false;
    this.leftHand.xb = {pointerEvents: 'none'};
    this.rightHand.xb = {pointerEvents: 'none'};

    this.nameLabel = new xb.UIText({
      text: peer.name,
      pointerEvents: 'none',
      style: {
        fontSize: 18,
        fontWeight: 'bold',
        color: '#ffffff',
        textAlign: 'center',
      },
    });
    this.nameCard = new xb.UICard({
      size: {width: 0.28, height: 'auto'},
      pointerEvents: 'none',
      style: {
        padding: 8,
        borderRadius: 14,
        backgroundColor: 'rgba(16, 20, 30, 0.85)',
        borderColor: peer.color,
        borderWidth: 2,
      },
      children: [this.nameLabel],
    });
    this.nameCard.position.set(0, 0.22, 0);
    this.nameCard.add(new xb.FaceCamera({mode: 'spherical', smoothing: 1}));
    this.headGroup.add(this.nameCard);

    const beamGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(),
      new THREE.Vector3(0, 0, -0.5),
    ]);
    const beamMat = new THREE.LineBasicMaterial({
      color: accent,
      transparent: true,
      opacity: 0,
    });
    this.beamLine = new THREE.Line(beamGeo, beamMat);
    this.beamLine.visible = false;
    this.beamLine.xb = {pointerEvents: 'none'};

    this.add(this.headGroup, this.leftHand, this.rightHand, this.beamLine);

    if (peer.pose) {
      this.applyPose(peer.pose);
    }
    this.setVoiceState(
      Boolean(peer.voiceActive),
      Boolean(peer.voiceMuted),
      Boolean(peer.speaking)
    );
  }

  updatePeerInfo(peer: PeerInfo) {
    this.peerInfo = {...peer};
    this.refreshNameText();
    this.nameCard.style.borderColor = peer.color;
    const c = new THREE.Color(peer.color);
    this.visorMesh.material.color.copy(c);
    this.visorMesh.material.emissive.copy(c);
    this.haloRing.material.color.copy(c);
    this.leftHand.material.color.copy(c);
    this.leftHand.material.emissive.copy(c);
    this.rightHand.material.color.copy(c);
    this.rightHand.material.emissive.copy(c);
    this.beamLine.material.color.copy(c);
  }

  setVoiceState(voiceActive: boolean, voiceMuted: boolean, speaking: boolean) {
    this.peerInfo.voiceActive = voiceActive;
    this.peerInfo.voiceMuted = voiceMuted;
    this.peerInfo.speaking = speaking && !voiceMuted;
    this.isSpeaking = Boolean(this.peerInfo.speaking);
    this.voiceWaveRing.visible = this.isSpeaking;
    this.refreshNameText();
  }

  private refreshNameText() {
    if (this.peerInfo.speaking) {
      this.nameLabel.text = `${this.peerInfo.name} • Speaking`;
      this.nameCard.style.borderColor = '#38D9A9';
    } else if (this.peerInfo.voiceActive && !this.peerInfo.voiceMuted) {
      this.nameLabel.text = `${this.peerInfo.name} • Mic On`;
      this.nameCard.style.borderColor = this.peerInfo.color;
    } else if (this.peerInfo.voiceActive && this.peerInfo.voiceMuted) {
      this.nameLabel.text = `${this.peerInfo.name} • Muted`;
      this.nameCard.style.borderColor = this.peerInfo.color;
    } else {
      this.nameLabel.text = this.peerInfo.name;
      this.nameCard.style.borderColor = this.peerInfo.color;
    }
  }

  applyPose(pose: PeerPose) {
    this.hasPose = true;
    this.targetHeadPos.set(pose.headPos[0], pose.headPos[1], pose.headPos[2]);
    this.targetHeadQuat.set(
      pose.headQuat[0],
      pose.headQuat[1],
      pose.headQuat[2],
      pose.headQuat[3]
    );

    if (pose.leftHandPos) {
      this.hasLeftHand = true;
      this.targetLeftPos.set(
        pose.leftHandPos[0],
        pose.leftHandPos[1],
        pose.leftHandPos[2]
      );
      this.leftHand.visible = true;
    } else {
      this.hasLeftHand = false;
      this.leftHand.visible = false;
    }

    if (pose.rightHandPos) {
      this.hasRightHand = true;
      this.targetRightPos.set(
        pose.rightHandPos[0],
        pose.rightHandPos[1],
        pose.rightHandPos[2]
      );
      this.rightHand.visible = true;
    } else {
      this.hasRightHand = false;
      this.rightHand.visible = false;
    }
  }

  pulseBeamTo(targetWorldPos: THREE.Vector3) {
    const start = this.hasRightHand
      ? this.rightHand.position
      : this.headGroup.position;
    const positions = this.beamLine.geometry.attributes
      .position as THREE.BufferAttribute;
    positions.setXYZ(0, start.x, start.y, start.z);
    positions.setXYZ(1, targetWorldPos.x, targetWorldPos.y, targetWorldPos.z);
    positions.needsUpdate = true;
    this.beamLine.visible = true;
    this.beamLine.material.opacity = 0.95;
    this.beamTimer = 0.55;
  }

  override update() {
    const dt = Math.min(xb.getDeltaTime(), 0.1);
    if (this.hasPose) {
      const alpha = 1 - Math.exp(-12 * dt);
      this.headGroup.position.lerp(this.targetHeadPos, alpha);
      this.headGroup.quaternion.slerp(this.targetHeadQuat, alpha);
      if (this.hasLeftHand) {
        this.leftHand.position.lerp(this.targetLeftPos, alpha);
      }
      if (this.hasRightHand) {
        this.rightHand.position.lerp(this.targetRightPos, alpha);
      }
    }

    if (this.isSpeaking) {
      this.voiceClock += dt * 5.2;
      const pulse = 1 + (this.voiceClock % 1) * 0.45;
      this.voiceWaveRing.scale.setScalar(pulse);
      this.voiceWaveRing.material.opacity = 0.85 * (1 - (this.voiceClock % 1));
    }

    if (this.beamTimer > 0) {
      this.beamTimer = Math.max(0, this.beamTimer - dt);
      this.beamLine.material.opacity = (this.beamTimer / 0.55) * 0.95;
      if (this.beamTimer <= 0) {
        this.beamLine.visible = false;
      }
    }
  }

  override dispose() {
    this.headGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry?.dispose();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m.dispose());
        } else {
          obj.material?.dispose();
        }
      }
    });
    this.leftHand.geometry.dispose();
    this.leftHand.material.dispose();
    this.rightHand.material.dispose();
    this.beamLine.geometry.dispose();
    this.beamLine.material.dispose();
    super.dispose();
  }
}
