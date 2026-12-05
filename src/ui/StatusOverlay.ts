import * as xb from 'xrblocks';

export class StatusOverlay extends xb.UIOverlay {
  private roomText: xb.UIText;
  private voiceText: xb.UIText;
  private modeText: xb.UIText;
  private gestureText: xb.UIText;

  constructor() {
    const roomText = new xb.UIText({
      text: 'NOVA • Open • 1 On',
      style: {
        fontSize: 13,
        fontWeight: 'bold',
        color: '#F1F5FF',
        whiteSpace: 'nowrap',
      },
    });
    const voiceText = new xb.UIText({
      text: 'Voice: Off',
      style: {
        fontSize: 12,
        fontWeight: 'medium',
        color: '#94A3B8',
        whiteSpace: 'nowrap',
      },
    });
    const modeText = new xb.UIText({
      text: 'Interact Objects',
      style: {
        fontSize: 12,
        fontWeight: 'medium',
        color: '#00F5D4',
        whiteSpace: 'nowrap',
      },
    });
    const gestureText = new xb.UIText({
      text: 'Gesture: Ready',
      style: {
        fontSize: 12,
        color: '#CBD5E1',
        whiteSpace: 'nowrap',
      },
    });

    super({
      pointerEvents: 'none',
      style: {
        position: 'absolute',
        top: 12,
        left: '50%',
        transform: {translateX: '-50%'},
        width: 'auto',
        paddingTop: 7,
        paddingBottom: 7,
        paddingLeft: 14,
        paddingRight: 14,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: 'rgba(255, 255, 255, 0.16)',
        backgroundColor: 'rgba(11, 16, 28, 0.84)',
        flexDirection: 'column',
        justifyContent: 'center',
        alignItems: 'center',
        gap: 3,
      },
      children: [
        new xb.UIPanel({
          style: {
            flexDirection: 'row',
            justifyContent: 'center',
            alignItems: 'center',
            gap: 8,
          },
          children: [
            roomText,
            new xb.UIPanel({
              style: {
                width: 1,
                height: 11,
                backgroundColor: 'rgba(255, 255, 255, 0.22)',
              },
            }),
            voiceText,
          ],
        }),
        new xb.UIPanel({
          style: {
            flexDirection: 'row',
            justifyContent: 'center',
            alignItems: 'center',
            gap: 8,
          },
          children: [
            modeText,
            new xb.UIPanel({
              style: {
                width: 1,
                height: 11,
                backgroundColor: 'rgba(255, 255, 255, 0.18)',
              },
            }),
            gestureText,
          ],
        }),
      ],
    });

    this.roomText = roomText;
    this.voiceText = voiceText;
    this.modeText = modeText;
    this.gestureText = gestureText;
  }

  setRoomStatus(
    roomCode: string,
    peerCount: number,
    connected: boolean,
    locked = false
  ) {
    const stateLabel = connected ? `${peerCount} On` : 'Offline';
    const lockTag = locked ? 'Eye Lock' : 'Open';
    this.roomText.text = `${roomCode} • ${lockTag} • ${stateLabel}`;
  }

  setModeLabel(label: string, accentColor = '#00F5D4') {
    this.modeText.text = label.length > 22 ? `${label.slice(0, 21)}…` : label;
    this.modeText.style.color = accentColor;
  }

  setGestureLabel(label: string) {
    this.gestureText.text = `Gesture: ${label}`;
  }

  setVoiceLabel(label: string, active: boolean, speaking: boolean) {
    this.voiceText.text = label;
    if (speaking) {
      this.voiceText.style.color = '#38D9A9';
    } else if (active) {
      this.voiceText.style.color = '#00F5D4';
    } else {
      this.voiceText.style.color = '#94A3B8';
    }
  }
}
