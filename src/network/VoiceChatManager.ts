import type {
  RtcIceCandidatePayload,
  RtcSessionDescriptionPayload,
} from '../types';
import type {RoomSyncClient} from './RoomSyncClient';

export interface VoiceStatusSnapshot {
  active: boolean;
  muted: boolean;
  listenOnly: boolean;
  speaking: boolean;
  statusLabel: string;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [{urls: 'stun:stun.l.google.com:19302'}],
};

export class VoiceChatManager {
  private sync: RoomSyncClient;
  private onStatusChange: (status: VoiceStatusSnapshot) => void;

  private active = false;
  private muted = true;
  private listenOnly = false;
  private speaking = false;
  private localStream: MediaStream | null = null;
  private peers = new Map<
    string,
    {pc: RTCPeerConnection; audioEl: HTMLAudioElement}
  >();

  private audioCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private analyserData: Uint8Array<ArrayBuffer> | null = null;
  private vadTimer: number | null = null;

  constructor(
    sync: RoomSyncClient,
    onStatusChange: (status: VoiceStatusSnapshot) => void
  ) {
    this.sync = sync;
    this.onStatusChange = onStatusChange;
  }

  getSnapshot(): VoiceStatusSnapshot {
    let statusLabel = 'Voice: Off';
    if (this.active) {
      if (this.listenOnly) statusLabel = 'Voice: Listen-Only';
      else if (this.muted) statusLabel = 'Voice: Muted';
      else if (this.speaking) statusLabel = 'Voice: Speaking';
      else statusLabel = 'Voice: Live';
    }
    return {
      active: this.active,
      muted: this.muted,
      listenOnly: this.listenOnly,
      speaking: this.speaking,
      statusLabel,
    };
  }

  async enableVoice(peerIds: string[]): Promise<VoiceStatusSnapshot> {
    if (this.active) return this.getSnapshot();

    this.listenOnly = false;
    this.muted = false;

    if (navigator.mediaDevices?.getUserMedia) {
      try {
        this.localStream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
          video: false,
        });
        this.startVad();
      } catch {
        this.listenOnly = true;
        this.muted = true;
        this.localStream = null;
      }
    } else {
      this.listenOnly = true;
      this.muted = true;
    }

    this.active = true;
    this.sync.sendVoiceState(this.active, this.muted, this.speaking);
    this.emitSnapshot();

    for (const peerId of peerIds) {
      this.syncPeerConnection(peerId, true);
    }

    return this.getSnapshot();
  }

  toggleMute(): VoiceStatusSnapshot {
    if (!this.active || this.listenOnly) return this.getSnapshot();
    this.muted = !this.muted;
    if (this.localStream) {
      for (const track of this.localStream.getAudioTracks()) {
        track.enabled = !this.muted;
      }
    }
    if (this.muted) this.speaking = false;
    this.sync.sendVoiceState(this.active, this.muted, this.speaking);
    this.emitSnapshot();
    return this.getSnapshot();
  }

  disableVoice(): VoiceStatusSnapshot {
    if (!this.active) return this.getSnapshot();
    this.stopVad();
    if (this.localStream) {
      for (const track of this.localStream.getTracks()) {
        track.stop();
      }
      this.localStream = null;
    }
    this.closeAllPeerConnections();
    this.active = false;
    this.muted = true;
    this.listenOnly = false;
    this.speaking = false;
    this.sync.sendVoiceState(false, true, false);
    this.emitSnapshot();
    return this.getSnapshot();
  }

  resetRoomPeers(peerIds: string[]) {
    this.closeAllPeerConnections();
    if (!this.active) return;
    for (const peerId of peerIds) {
      this.syncPeerConnection(peerId, true);
    }
  }

  handlePeerJoined(peerId: string) {
    if (!this.active) return;
    this.syncPeerConnection(peerId, true);
  }

  handlePeerLeft(peerId: string) {
    const entry = this.peers.get(peerId);
    if (!entry) return;
    entry.pc.close();
    entry.audioEl.srcObject = null;
    entry.audioEl.remove();
    this.peers.delete(peerId);
  }

  async handleOffer(fromPeerId: string, sdp: RtcSessionDescriptionPayload) {
    if (!this.active) {
      // Auto-join listen-only if a peer starts talking so user hears friends
      await this.enableListenOnlyFallback();
    }
    const entry = this.getOrCreatePeerConnection(fromPeerId);
    try {
      if (entry.pc.signalingState !== 'stable') {
        const polite = this.sync.getSelfId() > fromPeerId;
        if (!polite) return;
        await entry.pc.setLocalDescription({type: 'rollback'});
      }
      await entry.pc.setRemoteDescription(sdp);
      const answer = await entry.pc.createAnswer();
      await entry.pc.setLocalDescription(answer);
      if (entry.pc.localDescription?.sdp) {
        this.sync.sendRtcAnswer(fromPeerId, {
          type: 'answer',
          sdp: entry.pc.localDescription.sdp,
        });
      }
    } catch (error) {
      console.warn('WebRTC offer handling error:', error);
    }
  }

  async handleAnswer(fromPeerId: string, sdp: RtcSessionDescriptionPayload) {
    const entry = this.peers.get(fromPeerId);
    if (!entry) return;
    try {
      await entry.pc.setRemoteDescription(sdp);
    } catch (error) {
      console.warn('WebRTC answer handling error:', error);
    }
  }

  async handleIce(fromPeerId: string, candidate: RtcIceCandidatePayload) {
    const entry = this.peers.get(fromPeerId);
    if (!entry) return;
    try {
      await entry.pc.addIceCandidate(candidate);
    } catch {
      // Ignore stale ICE candidates
    }
  }

  private async enableListenOnlyFallback() {
    if (this.active) return;
    this.active = true;
    this.listenOnly = true;
    this.muted = true;
    this.speaking = false;
    this.sync.sendVoiceState(true, true, false);
    this.emitSnapshot();
  }

  private syncPeerConnection(peerId: string, initiateIfLeader: boolean) {
    const entry = this.getOrCreatePeerConnection(peerId);
    const selfId = this.sync.getSelfId();
    if (initiateIfLeader && selfId && selfId < peerId) {
      void this.createAndSendOffer(peerId, entry.pc);
    }
  }

  private getOrCreatePeerConnection(peerId: string) {
    const existing = this.peers.get(peerId);
    if (existing) return existing;

    const pc = new RTCPeerConnection(RTC_CONFIG);
    const audioEl = document.createElement('audio');
    audioEl.autoplay = true;
    audioEl.setAttribute('playsinline', 'true');
    audioEl.style.display = 'none';
    document.body.appendChild(audioEl);

    if (this.localStream) {
      for (const track of this.localStream.getAudioTracks()) {
        pc.addTrack(track, this.localStream);
      }
    } else {
      pc.addTransceiver('audio', {direction: 'recvonly'});
    }

    pc.ontrack = (event) => {
      const [stream] = event.streams;
      if (stream) {
        audioEl.srcObject = stream;
        void audioEl.play().catch(() => {});
      }
    };

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        this.sync.sendRtcIce(peerId, {
          candidate: event.candidate.candidate,
          sdpMid: event.candidate.sdpMid,
          sdpMLineIndex: event.candidate.sdpMLineIndex,
        });
      }
    };

    const entry = {pc, audioEl};
    this.peers.set(peerId, entry);
    return entry;
  }

  private async createAndSendOffer(peerId: string, pc: RTCPeerConnection) {
    try {
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      if (pc.localDescription?.sdp) {
        this.sync.sendRtcOffer(peerId, {
          type: 'offer',
          sdp: pc.localDescription.sdp,
        });
      }
    } catch (error) {
      console.warn('WebRTC createOffer failed:', error);
    }
  }

  private startVad() {
    if (!this.localStream || typeof window === 'undefined') return;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as {webkitAudioContext?: typeof AudioContext})
          .webkitAudioContext;
      if (!AudioCtx) return;
      this.audioCtx = new AudioCtx();
      const source = this.audioCtx.createMediaStreamSource(this.localStream);
      this.analyser = this.audioCtx.createAnalyser();
      this.analyser.fftSize = 256;
      source.connect(this.analyser);
      this.analyserData = new Uint8Array(this.analyser.frequencyBinCount);

      this.vadTimer = window.setInterval(() => {
        if (!this.analyser || !this.analyserData || this.muted) {
          if (this.speaking) {
            this.speaking = false;
            this.sync.sendVoiceState(this.active, this.muted, false);
            this.emitSnapshot();
          }
          return;
        }
        this.analyser.getByteFrequencyData(this.analyserData);
        let sum = 0;
        for (let i = 0; i < this.analyserData.length; i++) {
          sum += this.analyserData[i];
        }
        const avg = sum / this.analyserData.length;
        const nextSpeaking = avg > 16;
        if (nextSpeaking !== this.speaking) {
          this.speaking = nextSpeaking;
          this.sync.sendVoiceState(this.active, this.muted, this.speaking);
          this.emitSnapshot();
        }
      }, 160);
    } catch {
      // VAD is optional; ignore if AudioContext unavailable
    }
  }

  private stopVad() {
    if (this.vadTimer !== null) {
      clearInterval(this.vadTimer);
      this.vadTimer = null;
    }
    this.analyser = null;
    this.analyserData = null;
    if (this.audioCtx) {
      void this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }
  }

  private closeAllPeerConnections() {
    for (const peerId of Array.from(this.peers.keys())) {
      this.handlePeerLeft(peerId);
    }
  }

  private emitSnapshot() {
    this.onStatusChange(this.getSnapshot());
  }

  dispose() {
    this.disableVoice();
  }
}
