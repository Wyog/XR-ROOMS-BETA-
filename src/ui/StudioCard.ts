import * as xb from 'xrblocks';
import {
  CATALOG_ITEMS,
  CUSTOM_ACCENT_SHAPES,
  CUSTOM_BASE_SHAPES,
  CUSTOM_PATTERNS,
  DEFAULT_CUSTOM_SPEC,
  FINISH_SWATCHES,
} from '../constants';
import type {
  CatalogItemDef,
  CatalogItemId,
  CustomDecorationSpec,
  PeerInfo,
  PlacedObjectData,
  RoomLockMetadata,
  RoomSummary,
  RoomSurfaceStats,
  ScanOverlayMode,
} from '../types';
import type {VoiceStatusSnapshot} from '../network/VoiceChatManager';

export type StudioTab =
  | 'scan'
  | 'place'
  | 'create'
  | 'customize'
  | 'rooms'
  | 'optic';

export interface StudioCardCallbacks {
  onPulseScan: () => void;
  onCycleOverlay: () => void;
  onSpawnStarterPack: () => void;
  onClearRoom: () => void;
  onArmPlaceItem: (itemId: CatalogItemId) => void;
  onDropItemNearby: (itemId: CatalogItemId) => void;
  onCancelPlaceMode: () => void;
  onCreateCustomDecor: (
    spec: CustomDecorationSpec,
    colorHex: string,
    armForSurfaceTap: boolean
  ) => void;
  onSelectColorSwatch: (hex: string) => void;
  onScaleSelected: (delta: number) => void;
  onRotateSelected: () => void;
  onInteractSelected: () => void;
  onDeleteSelected: () => void;
  onJoinRoomCode: (code: string, retinaKey?: string) => void;
  onCreateNewRoom: (locked: boolean) => void;
  onRefreshRooms: () => void;
  onCopyInviteLink: () => void;
  onUpdatePlayerName: (name: string) => void;
  onToggleVoiceJoin: () => void;
  onToggleVoiceMute: () => void;
  onToggleRoomLock: () => void;
  onCopyMyRetinaKey: () => void;
  onPreviewMyOpticEye: () => void;
  onSubmitGateRetina: (roomCode: string, retinaKey: string) => void;
  onToggleMobileWebcam: () => void;
  onFlipMobileCamera: () => void;
  onTabChanged?: (tab: StudioTab) => void;
}

type ButtonTone = 'primary' | 'secondary' | 'accent' | 'danger';

const MAX_DIRECTORY_ROWS = 10;

const TONE_STYLES: Record<ButtonTone, xb.UIStyle> = {
  primary: {
    backgroundColor: '#00D9BE',
    borderColor: '#5CFFE8',
    borderWidth: 1,
    color: '#07131D',
    ':hover': {backgroundColor: '#36F5DE'},
    ':active': {backgroundColor: '#00BFA7'},
    ':disabled': {
      backgroundColor: 'rgba(255, 255, 255, 0.06)',
      color: '#64748B',
    },
  },
  secondary: {
    backgroundColor: 'rgba(255, 255, 255, 0.11)',
    borderColor: 'rgba(255, 255, 255, 0.16)',
    borderWidth: 1,
    color: '#F1F5FF',
    ':hover': {backgroundColor: 'rgba(255, 255, 255, 0.2)'},
    ':active': {backgroundColor: 'rgba(255, 255, 255, 0.28)'},
    ':disabled': {
      backgroundColor: 'rgba(255, 255, 255, 0.04)',
      color: '#64748B',
    },
  },
  accent: {
    backgroundColor: 'rgba(79, 140, 255, 0.34)',
    borderColor: 'rgba(120, 169, 255, 0.55)',
    borderWidth: 1,
    color: '#F5F8FF',
    ':hover': {backgroundColor: 'rgba(79, 140, 255, 0.5)'},
    ':active': {backgroundColor: 'rgba(79, 140, 255, 0.65)'},
    ':disabled': {
      backgroundColor: 'rgba(255, 255, 255, 0.05)',
      color: '#64748B',
    },
  },
  danger: {
    backgroundColor: 'rgba(255, 92, 108, 0.22)',
    borderColor: 'rgba(255, 118, 132, 0.45)',
    borderWidth: 1,
    color: '#FFD7DC',
    ':hover': {backgroundColor: 'rgba(255, 92, 108, 0.36)'},
    ':active': {backgroundColor: 'rgba(255, 92, 108, 0.5)'},
    ':disabled': {
      backgroundColor: 'rgba(255, 255, 255, 0.04)',
      color: '#64748B',
    },
  },
};

function makeStyledButton(
  opts: Omit<xb.UIButtonOptions, 'style'> & {style?: xb.UIStyle},
  tone: ButtonTone = 'secondary'
): xb.UIButton {
  return new xb.UIButton({
    ...opts,
    style: {
      height: 40,
      borderRadius: 11,
      paddingLeft: 10,
      paddingRight: 10,
      gap: 6,
      fontSize: 13,
      fontWeight: 'medium',
      whiteSpace: 'nowrap',
      ...TONE_STYLES[tone],
      ...opts.style,
    },
  });
}

function makeInfoBox(
  text: string,
  extraStyle?: xb.UIStyle
): xb.UIText {
  return new xb.UIText({
    text,
    style: {
      width: '100%',
      paddingTop: 9,
      paddingBottom: 9,
      paddingLeft: 11,
      paddingRight: 11,
      borderRadius: 11,
      backgroundColor: 'rgba(7, 11, 20, 0.52)',
      borderColor: 'rgba(255, 255, 255, 0.1)',
      borderWidth: 1,
      fontSize: 13,
      lineHeight: 1.35,
      whiteSpace: 'pre-line',
      color: '#E2E8F0',
      ...extraStyle,
    },
  });
}

function makeInputStyle(extraStyle?: xb.UIStyle): xb.UIStyle {
  return {
    minHeight: 40,
    height: 40,
    padding: 8,
    fontSize: 15,
    borderRadius: 10,
    backgroundColor: 'rgba(8, 13, 24, 0.88)',
    borderColor: 'rgba(255, 255, 255, 0.2)',
    borderWidth: 1,
    color: '#F1F5FF',
    ...extraStyle,
  };
}

function isLightHex(hex: string): boolean {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.62;
}

export class StudioCard extends xb.UICard {
  private callbacks: StudioCardCallbacks;
  private activeTab: StudioTab = 'place';

  private headerRoomBadge: xb.UIText;
  private statusBanner: xb.UIText;
  private bodyScroll: xb.UIScrollView;

  private tabButtons: Record<StudioTab, xb.UIButton>;
  private tabPanels: Record<StudioTab, xb.UIPanel>;

  // Scan tab refs
  private scanStatsText: xb.UIText;
  private overlayModeBtn: xb.UIButton;
  private mobileWebcamBtn: xb.UIButton;
  private flipCameraBtn: xb.UIButton;

  // Place tab refs
  private armedLabel: xb.UIText;
  private cancelPlaceBtn: xb.UIButton;
  private catalogButtons = new Map<CatalogItemId, xb.UIButton>();
  private selectedCatalogId: CatalogItemId = 'lamp';

  // Create custom decor refs
  private customNameInput: xb.UITextInput;
  private baseShapeIdx = 0;
  private accentShapeIdx = 0;
  private patternIdx = 0;
  private customColorIdx = 5; // Neon cyan
  private customGlow = true;
  private customSpin = true;
  private baseShapeBtn: xb.UIButton;
  private accentShapeBtn: xb.UIButton;
  private patternBtn: xb.UIButton;
  private customColorBtn: xb.UIButton;
  private glowToggleBtn: xb.UIButton;
  private spinToggleBtn: xb.UIButton;
  private customSummaryText: xb.UIText;

  // Customize tab refs
  private selectedInfoText: xb.UIText;

  // Rooms + Voice tab refs
  private voiceJoinBtn: xb.UIButton;
  private voiceMuteBtn: xb.UIButton;
  private voiceStatusText: xb.UIText;
  private roomCodeInput: xb.UITextInput;
  private playerNameInput: xb.UITextInput;
  private friendsListText: xb.UIText;
  private inviteFeedbackText: xb.UIText;
  private directoryStatusText: xb.UIText;
  private directoryButtons: xb.UIButton[] = [];
  private directoryEntries: RoomSummary[] = [];

  // Optic Eye tab refs
  private myRetinaText: xb.UIText;
  private roomLockStatusText: xb.UIText;
  private toggleLockBtn: xb.UIButton;
  private gateStatusText: xb.UIText;
  private gateRetinaInput: xb.UITextInput;
  private pendingLockedRoomCode = '';

  constructor(
    initialRoomCode: string,
    initialPlayerName: string,
    myRetinaKey: string,
    callbacks: StudioCardCallbacks
  ) {
    const headerRoomBadge = new xb.UIText({
      text: `${initialRoomCode} • 1 Online`,
      style: {
        fontSize: 12,
        fontWeight: 'bold',
        color: '#00F5D4',
        paddingTop: 4,
        paddingBottom: 4,
        paddingLeft: 10,
        paddingRight: 10,
        borderRadius: 999,
        backgroundColor: 'rgba(0, 245, 212, 0.14)',
        borderColor: 'rgba(0, 245, 212, 0.35)',
        borderWidth: 1,
        whiteSpace: 'nowrap',
      },
    });

    const statusBanner = new xb.UIText({
      text: 'Scan your room or place custom & classic objects together.',
      style: {
        width: '100%',
        flexShrink: 0,
        paddingTop: 8,
        paddingBottom: 8,
        paddingLeft: 10,
        paddingRight: 10,
        borderRadius: 10,
        backgroundColor: 'rgba(255, 255, 255, 0.07)',
        fontSize: 12,
        lineHeight: 1.3,
        color: '#DCE3F2',
        textAlign: 'center',
      },
    });

    const makeTabButton = (label: string, icon: string, tab: StudioTab) =>
      makeStyledButton(
        {
          label,
          icon,
          style: {
            flexGrow: 1,
            flexBasis: 0,
            height: 36,
            paddingLeft: 6,
            paddingRight: 6,
            borderRadius: 10,
            fontSize: 13,
          },
          onClick: () => this.setActiveTab(tab),
        },
        'secondary'
      );

    const scanTabBtn = makeTabButton('Scan', 'radar', 'scan');
    const placeTabBtn = makeTabButton('Place', 'add_box', 'place');
    const createTabBtn = makeTabButton('Create', 'auto_fix_high', 'create');
    const customizeTabBtn = makeTabButton('Style', 'palette', 'customize');
    const roomsTabBtn = makeTabButton('Rooms', 'meeting_room', 'rooms');
    const opticTabBtn = makeTabButton('Optic', 'visibility', 'optic');

    // --- SCAN TAB ---
    const scanStatsText = makeInfoBox(
      'Surfaces: Scanning IRL room...\nFurniture: 0 • Floors: 0 • Walls: 0'
    );
    const overlayModeBtn = makeStyledButton(
      {
        label: 'Overlay: Scan Mesh',
        icon: 'layers',
        style: {width: '100%'},
        onClick: () => callbacks.onCycleOverlay(),
      },
      'secondary'
    );
    const mobileWebcamBtn = makeStyledButton(
      {
        label: 'Mobile Cam: Off',
        icon: 'videocam',
        style: {flexGrow: 1, flexBasis: 0},
        onClick: () => callbacks.onToggleMobileWebcam(),
      },
      'secondary'
    );
    const flipCameraBtn = makeStyledButton(
      {
        label: 'Cam: Rear',
        icon: 'cameraswitch',
        style: {flexGrow: 1, flexBasis: 0},
        onClick: () => callbacks.onFlipMobileCamera(),
      },
      'secondary'
    );
    const scanPanel = new xb.UIPanel({
      visible: false,
      style: {width: '100%', display: 'none', flexDirection: 'column', gap: 8},
      children: [
        scanStatsText,
        makeStyledButton(
          {
            label: 'Pulse Room Scan',
            icon: 'sensors',
            style: {width: '100%'},
            onClick: () => callbacks.onPulseScan(),
          },
          'primary'
        ),
        overlayModeBtn,
        new xb.UIPanel({
          style: {width: '100%', flexDirection: 'row', gap: 8},
          children: [mobileWebcamBtn, flipCameraBtn],
        }),
        new xb.UIPanel({
          style: {width: '100%', flexDirection: 'row', gap: 8},
          children: [
            makeStyledButton(
              {
                label: 'Starter Pack',
                icon: 'auto_awesome',
                style: {flexGrow: 1, flexBasis: 0},
                onClick: () => callbacks.onSpawnStarterPack(),
              },
              'accent'
            ),
            makeStyledButton(
              {
                label: 'Clear Room',
                icon: 'delete_sweep',
                style: {flexGrow: 1, flexBasis: 0},
                onClick: () => callbacks.onClearRoom(),
              },
              'danger'
            ),
          ],
        }),
        new xb.UIText({
          text: 'Gestures: Open Palm = Menu • Fist = Scan • Thumbs Up = Color',
          style: {fontSize: 12, color: '#94A3B8', textAlign: 'center'},
        }),
      ],
    });

    // --- PLACE TAB ---
    const armedLabel = new xb.UIText({
      text: 'Pick an item below to place it in your room',
      style: {
        width: '100%',
        fontSize: 13,
        fontWeight: 'bold',
        color: '#00F5D4',
        textAlign: 'center',
      },
    });
    const catalogButtons = new Map<CatalogItemId, xb.UIButton>();
    const catalogRows: xb.UIPanel[] = [];
    for (let i = 0; i < CATALOG_ITEMS.length; i += 2) {
      const pair = CATALOG_ITEMS.slice(i, i + 2);
      catalogRows.push(
        new xb.UIPanel({
          style: {width: '100%', flexDirection: 'row', gap: 8},
          children: pair.map((item: CatalogItemDef) => {
            const btn = makeStyledButton(
              {
                label: item.name,
                icon: item.icon,
                style: {
                  flexGrow: 1,
                  flexBasis: 0,
                  height: 39,
                  paddingLeft: 8,
                  paddingRight: 8,
                },
                onClick: () => {
                  this.selectedCatalogId = item.id;
                  this.highlightCatalogButton(item.id);
                  callbacks.onArmPlaceItem(item.id);
                },
              },
              'secondary'
            );
            catalogButtons.set(item.id, btn);
            return btn;
          }),
        })
      );
    }

    const dropNowBtn = makeStyledButton(
      {
        label: 'Drop in Front',
        icon: 'place_item',
        style: {flexGrow: 1, flexBasis: 0},
        onClick: () => callbacks.onDropItemNearby(this.selectedCatalogId),
      },
      'primary'
    );
    const cancelPlaceBtn = makeStyledButton(
      {
        label: 'Tap Mode',
        icon: 'touch_app',
        style: {flexGrow: 1, flexBasis: 0},
        onClick: () => callbacks.onCancelPlaceMode(),
      },
      'secondary'
    );

    const placePanel = new xb.UIPanel({
      visible: true,
      style: {width: '100%', display: 'flex', flexDirection: 'column', gap: 8},
      children: [
        armedLabel,
        ...catalogRows,
        new xb.UIPanel({
          style: {width: '100%', flexDirection: 'row', gap: 8, marginTop: 2},
          children: [dropNowBtn, cancelPlaceBtn],
        }),
      ],
    });

    // --- CREATE CUSTOM DECOR TAB ---
    const customNameInput = new xb.UITextInput({
      ariaLabel: 'Custom decoration name',
      value: DEFAULT_CUSTOM_SPEC.label,
      placeholder: 'Decoration name',
      maxLength: 22,
      style: makeInputStyle({width: '100%'}),
    });

    const baseShapeBtn = makeStyledButton(
      {
        label: `Base: ${CUSTOM_BASE_SHAPES[0].label}`,
        icon: 'category',
        style: {flexGrow: 1, flexBasis: 0},
        onClick: () => {
          this.baseShapeIdx = (this.baseShapeIdx + 1) % CUSTOM_BASE_SHAPES.length;
          this.refreshCustomBuilderUI();
        },
      },
      'secondary'
    );
    const accentShapeBtn = makeStyledButton(
      {
        label: `Top: ${CUSTOM_ACCENT_SHAPES[0].label}`,
        icon: 'flare',
        style: {flexGrow: 1, flexBasis: 0},
        onClick: () => {
          this.accentShapeIdx =
            (this.accentShapeIdx + 1) % CUSTOM_ACCENT_SHAPES.length;
          this.refreshCustomBuilderUI();
        },
      },
      'secondary'
    );
    const patternBtn = makeStyledButton(
      {
        label: `Style: ${CUSTOM_PATTERNS[0].label}`,
        icon: 'texture',
        style: {flexGrow: 1, flexBasis: 0},
        onClick: () => {
          this.patternIdx = (this.patternIdx + 1) % CUSTOM_PATTERNS.length;
          this.refreshCustomBuilderUI();
        },
      },
      'secondary'
    );
    const customColorBtn = makeStyledButton(
      {
        label: `Color: ${FINISH_SWATCHES[5].label}`,
        icon: 'palette',
        style: {
          flexGrow: 1,
          flexBasis: 0,
          backgroundColor: FINISH_SWATCHES[5].hex,
          borderColor: 'rgba(255,255,255,0.35)',
          color: '#0B111E',
          ':hover': {backgroundColor: FINISH_SWATCHES[5].hex, opacity: 0.9},
        },
        onClick: () => {
          this.customColorIdx =
            (this.customColorIdx + 1) % FINISH_SWATCHES.length;
          this.refreshCustomBuilderUI();
        },
      },
      'secondary'
    );
    const glowToggleBtn = makeStyledButton(
      {
        label: 'Glow: High',
        icon: 'light_mode',
        style: {flexGrow: 1, flexBasis: 0},
        onClick: () => {
          this.customGlow = !this.customGlow;
          this.refreshCustomBuilderUI();
        },
      },
      'secondary'
    );
    const spinToggleBtn = makeStyledButton(
      {
        label: 'Motion: Orbit',
        icon: 'cyclone',
        style: {flexGrow: 1, flexBasis: 0},
        onClick: () => {
          this.customSpin = !this.customSpin;
          this.refreshCustomBuilderUI();
        },
      },
      'secondary'
    );
    const customSummaryText = makeInfoBox(
      'Design your own 3D sculpture and place it in any room.',
      {textAlign: 'center'}
    );
    const createPanel = new xb.UIPanel({
      visible: false,
      style: {width: '100%', display: 'none', flexDirection: 'column', gap: 8},
      children: [
        customNameInput,
        new xb.UIPanel({
          style: {width: '100%', flexDirection: 'row', gap: 8},
          children: [baseShapeBtn, accentShapeBtn],
        }),
        new xb.UIPanel({
          style: {width: '100%', flexDirection: 'row', gap: 8},
          children: [patternBtn, customColorBtn],
        }),
        new xb.UIPanel({
          style: {width: '100%', flexDirection: 'row', gap: 8},
          children: [glowToggleBtn, spinToggleBtn],
        }),
        customSummaryText,
        new xb.UIPanel({
          style: {width: '100%', flexDirection: 'row', gap: 8},
          children: [
            makeStyledButton(
              {
                label: 'Drop Custom',
                icon: 'place_item',
                style: {flexGrow: 1, flexBasis: 0},
                onClick: () =>
                  callbacks.onCreateCustomDecor(
                    this.buildCustomSpec(),
                    FINISH_SWATCHES[this.customColorIdx].hex,
                    false
                  ),
              },
              'primary'
            ),
            makeStyledButton(
              {
                label: 'Tap Surface',
                icon: 'touch_app',
                style: {flexGrow: 1, flexBasis: 0},
                onClick: () =>
                  callbacks.onCreateCustomDecor(
                    this.buildCustomSpec(),
                    FINISH_SWATCHES[this.customColorIdx].hex,
                    true
                  ),
              },
              'accent'
            ),
          ],
        }),
      ],
    });

    // --- CUSTOMIZE TAB ---
    const selectedInfoText = makeInfoBox(
      'Tap any object in your room to select and customize it together.',
      {textAlign: 'center'}
    );

    const swatchRows: xb.UIPanel[] = [];
    for (let i = 0; i < FINISH_SWATCHES.length; i += 4) {
      const slice = FINISH_SWATCHES.slice(i, i + 4);
      swatchRows.push(
        new xb.UIPanel({
          style: {width: '100%', flexDirection: 'row', gap: 6},
          children: slice.map((swatch) => {
            const darkFg = isLightHex(swatch.hex);
            return makeStyledButton(
              {
                label: swatch.label,
                style: {
                  flexGrow: 1,
                  flexBasis: 0,
                  height: 36,
                  paddingLeft: 4,
                  paddingRight: 4,
                  fontSize: 12,
                  fontWeight: 'bold',
                  backgroundColor: swatch.hex,
                  borderColor: 'rgba(255, 255, 255, 0.28)',
                  color: darkFg ? '#0B111E' : '#FFFFFF',
                  ':hover': {backgroundColor: swatch.hex, opacity: 0.88},
                  ':active': {backgroundColor: swatch.hex, opacity: 0.75},
                },
                onClick: () => callbacks.onSelectColorSwatch(swatch.hex),
              },
              'secondary'
            );
          }),
        })
      );
    }

    const customizePanel = new xb.UIPanel({
      visible: false,
      style: {width: '100%', display: 'none', flexDirection: 'column', gap: 8},
      children: [
        selectedInfoText,
        ...swatchRows,
        new xb.UIPanel({
          style: {width: '100%', flexDirection: 'row', gap: 8},
          children: [
            makeStyledButton(
              {
                label: 'Smaller',
                icon: 'remove',
                style: {flexGrow: 1, flexBasis: 0},
                onClick: () => callbacks.onScaleSelected(-0.15),
              },
              'secondary'
            ),
            makeStyledButton(
              {
                label: 'Bigger',
                icon: 'add',
                style: {flexGrow: 1, flexBasis: 0},
                onClick: () => callbacks.onScaleSelected(0.15),
              },
              'secondary'
            ),
            makeStyledButton(
              {
                label: 'Rotate',
                icon: 'rotate_right',
                style: {flexGrow: 1, flexBasis: 0},
                onClick: () => callbacks.onRotateSelected(),
              },
              'secondary'
            ),
          ],
        }),
        new xb.UIPanel({
          style: {width: '100%', flexDirection: 'row', gap: 8},
          children: [
            makeStyledButton(
              {
                label: 'Trigger',
                icon: 'bolt',
                style: {flexGrow: 1, flexBasis: 0},
                onClick: () => callbacks.onInteractSelected(),
              },
              'primary'
            ),
            makeStyledButton(
              {
                label: 'Remove',
                icon: 'delete',
                style: {flexGrow: 1, flexBasis: 0},
                onClick: () => callbacks.onDeleteSelected(),
              },
              'danger'
            ),
          ],
        }),
      ],
    });

    // --- ROOMS & VOICE TAB ---
    const voiceJoinBtn = makeStyledButton(
      {
        label: 'Join Voice',
        icon: 'mic',
        style: {flexGrow: 1, flexBasis: 0},
        onClick: () => callbacks.onToggleVoiceJoin(),
      },
      'primary'
    );
    const voiceMuteBtn = makeStyledButton(
      {
        label: 'Mute',
        icon: 'mic_off',
        disabled: true,
        style: {flexGrow: 1, flexBasis: 0},
        onClick: () => callbacks.onToggleVoiceMute(),
      },
      'secondary'
    );
    const voiceStatusText = new xb.UIText({
      text: 'Voice Chat: Off — Tap Join Voice to talk with friends.',
      style: {fontSize: 12, color: '#94A3B8', textAlign: 'center'},
    });

    const directoryStatusText = new xb.UIText({
      text: 'Other People’s Rooms',
      style: {fontSize: 13, fontWeight: 'bold', color: '#E2E8F0'},
    });
    const directoryButtons: xb.UIButton[] = [];
    for (let i = 0; i < MAX_DIRECTORY_ROWS; i++) {
      const idx = i;
      directoryButtons.push(
        makeStyledButton(
          {
            label: `Room ${i + 1}`,
            icon: 'meeting_room',
            visible: false,
            style: {
              width: '100%',
              display: 'none',
              height: 36,
              justifyContent: 'flex-start',
              fontSize: 12,
              textOverflow: 'ellipsis',
            },
            onClick: () => {
              const target = this.directoryEntries[idx];
              if (target) callbacks.onJoinRoomCode(target.code);
            },
          },
          'secondary'
        )
      );
    }
    const directoryScroll = new xb.UIScrollView({
      ariaLabel: 'Public and locked rooms directory',
      style: {
        width: '100%',
        height: 124,
        gap: 6,
        padding: 6,
        borderRadius: 11,
        backgroundColor: 'rgba(7, 11, 20, 0.5)',
        borderColor: 'rgba(255, 255, 255, 0.1)',
        borderWidth: 1,
      },
      children: directoryButtons,
    });

    const roomCodeInput = new xb.UITextInput({
      ariaLabel: 'Room code',
      value: initialRoomCode,
      placeholder: 'CODE',
      maxLength: 8,
      style: makeInputStyle({flexGrow: 1, flexBasis: 0}),
      onSubmit: (val) => callbacks.onJoinRoomCode(val),
    });
    const playerNameInput = new xb.UITextInput({
      ariaLabel: 'Your display name',
      value: initialPlayerName,
      placeholder: 'Your name',
      maxLength: 18,
      style: makeInputStyle({flexGrow: 1, flexBasis: 0}),
      onSubmit: (val) => callbacks.onUpdatePlayerName(val),
    });
    const inviteFeedbackText = new xb.UIText({
      text: 'Visit other rooms above or create your own!',
      style: {fontSize: 12, color: '#94A3B8', textAlign: 'center'},
    });
    const friendsListText = makeInfoBox(`• ${initialPlayerName} (You)`, {
      fontSize: 12,
    });

    const roomsPanel = new xb.UIPanel({
      visible: false,
      style: {width: '100%', display: 'none', flexDirection: 'column', gap: 8},
      children: [
        new xb.UIPanel({
          style: {width: '100%', flexDirection: 'row', gap: 8},
          children: [voiceJoinBtn, voiceMuteBtn],
        }),
        voiceStatusText,
        new xb.UIPanel({
          style: {
            width: '100%',
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
          },
          children: [
            directoryStatusText,
            makeStyledButton(
              {
                label: 'Refresh',
                icon: 'refresh',
                style: {height: 32, paddingLeft: 10, paddingRight: 10, fontSize: 12},
                onClick: () => callbacks.onRefreshRooms(),
              },
              'secondary'
            ),
          ],
        }),
        directoryScroll,
        new xb.UIPanel({
          style: {width: '100%', flexDirection: 'row', gap: 8},
          children: [
            roomCodeInput,
            makeStyledButton(
              {
                label: 'Visit',
                icon: 'login',
                onClick: () => callbacks.onJoinRoomCode(roomCodeInput.value),
              },
              'accent'
            ),
          ],
        }),
        new xb.UIPanel({
          style: {width: '100%', flexDirection: 'row', gap: 6},
          children: [
            makeStyledButton(
              {
                label: 'New Locked',
                icon: 'lock',
                style: {flexGrow: 1, flexBasis: 0, fontSize: 12, paddingLeft: 6, paddingRight: 6},
                onClick: () => callbacks.onCreateNewRoom(true),
              },
              'secondary'
            ),
            makeStyledButton(
              {
                label: 'New Open',
                icon: 'add_circle',
                style: {flexGrow: 1, flexBasis: 0, fontSize: 12, paddingLeft: 6, paddingRight: 6},
                onClick: () => callbacks.onCreateNewRoom(false),
              },
              'secondary'
            ),
            makeStyledButton(
              {
                label: 'Invite',
                icon: 'share',
                style: {flexGrow: 1, flexBasis: 0, fontSize: 12, paddingLeft: 6, paddingRight: 6},
                onClick: () => callbacks.onCopyInviteLink(),
              },
              'accent'
            ),
          ],
        }),
        new xb.UIPanel({
          style: {width: '100%', flexDirection: 'row', gap: 8},
          children: [
            playerNameInput,
            makeStyledButton(
              {
                label: 'Save',
                icon: 'check',
                onClick: () => callbacks.onUpdatePlayerName(playerNameInput.value),
              },
              'secondary'
            ),
          ],
        }),
        inviteFeedbackText,
        friendsListText,
      ],
    });

    // --- OPTIC EYE SYSTEM TAB ---
    const myRetinaText = makeInfoBox(`Your Retina Key:\n${myRetinaKey}`, {
      backgroundColor: 'rgba(0, 245, 212, 0.12)',
      borderColor: 'rgba(0, 245, 212, 0.3)',
      color: '#00F5D4',
      fontWeight: 'bold',
      textAlign: 'center',
    });
    const roomLockStatusText = makeInfoBox('Current Room: Open to Everyone', {
      textAlign: 'center',
    });
    const toggleLockBtn = makeStyledButton(
      {
        label: 'Lock Room with My Retina',
        icon: 'lock',
        style: {width: '100%'},
        onClick: () => callbacks.onToggleRoomLock(),
      },
      'accent'
    );
    const gateStatusText = new xb.UIText({
      text: 'To enter a locked room, enter or scan the owner’s Retina Key below:',
      style: {
        width: '100%',
        fontSize: 12,
        lineHeight: 1.35,
        color: '#94A3B8',
        textAlign: 'center',
      },
    });
    const gateRetinaInput = new xb.UITextInput({
      ariaLabel: 'Owner retina key',
      value: '',
      placeholder: 'RET-XXXX-XXXX-XXXX',
      maxLength: 32,
      style: makeInputStyle({width: '100%'}),
      onSubmit: (val) =>
        callbacks.onSubmitGateRetina(
          this.pendingLockedRoomCode || this.roomCodeInput.value,
          val
        ),
    });

    const opticPanel = new xb.UIPanel({
      visible: false,
      style: {width: '100%', display: 'none', flexDirection: 'column', gap: 8},
      children: [
        myRetinaText,
        new xb.UIPanel({
          style: {width: '100%', flexDirection: 'row', gap: 8},
          children: [
            makeStyledButton(
              {
                label: 'Copy Retina',
                icon: 'content_copy',
                style: {flexGrow: 1, flexBasis: 0},
                onClick: () => callbacks.onCopyMyRetinaKey(),
              },
              'secondary'
            ),
            makeStyledButton(
              {
                label: 'Preview Eye',
                icon: 'visibility',
                style: {flexGrow: 1, flexBasis: 0},
                onClick: () => callbacks.onPreviewMyOpticEye(),
              },
              'secondary'
            ),
          ],
        }),
        roomLockStatusText,
        toggleLockBtn,
        gateStatusText,
        gateRetinaInput,
        new xb.UIPanel({
          style: {width: '100%', flexDirection: 'row', gap: 8},
          children: [
            makeStyledButton(
              {
                label: 'Scan Retina',
                icon: 'center_focus_strong',
                style: {flexGrow: 1, flexBasis: 0},
                onClick: () =>
                  callbacks.onSubmitGateRetina(
                    this.pendingLockedRoomCode || this.roomCodeInput.value,
                    gateRetinaInput.value
                  ),
              },
              'primary'
            ),
            makeStyledButton(
              {
                label: 'Use Mine',
                icon: 'person_check',
                onClick: () => {
                  gateRetinaInput.value = myRetinaKey;
                  callbacks.onSubmitGateRetina(
                    this.pendingLockedRoomCode || this.roomCodeInput.value,
                    myRetinaKey
                  );
                },
              },
              'secondary'
            ),
          ],
        }),
      ],
    });

    const bodyScroll = new xb.UIScrollView({
      ariaLabel: 'Studio controls',
      style: {
        width: '100%',
        flexGrow: 1,
        flexBasis: 0,
        minHeight: 180,
        gap: 8,
      },
      children: [
        scanPanel,
        placePanel,
        createPanel,
        customizePanel,
        roomsPanel,
        opticPanel,
      ],
    });

    super({
      size: {width: 0.68, height: 0.66},
      manipulation: true,
      edge: true,
      style: {
        flexDirection: 'column',
        justifyContent: 'flex-start',
        gap: 10,
        padding: 14,
        borderRadius: 22,
        backgroundColor: 'rgba(13, 18, 30, 0.92)',
        borderColor: 'rgba(255, 255, 255, 0.16)',
        borderWidth: 1.5,
      },
      children: [
        new xb.UIPanel({
          style: {
            width: '100%',
            flexShrink: 0,
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
          },
          children: [
            new xb.UIText({
              text: 'XR Rooms',
              style: {fontSize: 20, fontWeight: 'bold', color: '#FFFFFF'},
            }),
            headerRoomBadge,
          ],
        }),
        new xb.UIPanel({
          style: {width: '100%', flexShrink: 0, flexDirection: 'column', gap: 6},
          children: [
            new xb.UIPanel({
              style: {width: '100%', flexDirection: 'row', gap: 6},
              children: [scanTabBtn, placeTabBtn, createTabBtn],
            }),
            new xb.UIPanel({
              style: {width: '100%', flexDirection: 'row', gap: 6},
              children: [customizeTabBtn, roomsTabBtn, opticTabBtn],
            }),
          ],
        }),
        bodyScroll,
        statusBanner,
        new xb.UIExitButton(),
      ],
    });

    this.name = 'XR Rooms Studio';
    this.callbacks = callbacks;
    this.headerRoomBadge = headerRoomBadge;
    this.statusBanner = statusBanner;
    this.bodyScroll = bodyScroll;
    this.tabButtons = {
      scan: scanTabBtn,
      place: placeTabBtn,
      create: createTabBtn,
      customize: customizeTabBtn,
      rooms: roomsTabBtn,
      optic: opticTabBtn,
    };
    this.tabPanels = {
      scan: scanPanel,
      place: placePanel,
      create: createPanel,
      customize: customizePanel,
      rooms: roomsPanel,
      optic: opticPanel,
    };
    this.scanStatsText = scanStatsText;
    this.overlayModeBtn = overlayModeBtn;
    this.mobileWebcamBtn = mobileWebcamBtn;
    this.flipCameraBtn = flipCameraBtn;
    this.armedLabel = armedLabel;
    this.cancelPlaceBtn = cancelPlaceBtn;
    this.catalogButtons = catalogButtons;

    this.customNameInput = customNameInput;
    this.baseShapeBtn = baseShapeBtn;
    this.accentShapeBtn = accentShapeBtn;
    this.patternBtn = patternBtn;
    this.customColorBtn = customColorBtn;
    this.glowToggleBtn = glowToggleBtn;
    this.spinToggleBtn = spinToggleBtn;
    this.customSummaryText = customSummaryText;

    this.selectedInfoText = selectedInfoText;

    this.voiceJoinBtn = voiceJoinBtn;
    this.voiceMuteBtn = voiceMuteBtn;
    this.voiceStatusText = voiceStatusText;
    this.roomCodeInput = roomCodeInput;
    this.playerNameInput = playerNameInput;
    this.friendsListText = friendsListText;
    this.inviteFeedbackText = inviteFeedbackText;
    this.directoryStatusText = directoryStatusText;
    this.directoryButtons = directoryButtons;

    this.myRetinaText = myRetinaText;
    this.roomLockStatusText = roomLockStatusText;
    this.toggleLockBtn = toggleLockBtn;
    this.gateStatusText = gateStatusText;
    this.gateRetinaInput = gateRetinaInput;

    this.setActiveTab('place');
    this.highlightCatalogButton('lamp');
    this.refreshCustomBuilderUI();
  }

  private buildCustomSpec(): CustomDecorationSpec {
    const base = CUSTOM_BASE_SHAPES[this.baseShapeIdx].id;
    const accent = CUSTOM_ACCENT_SHAPES[this.accentShapeIdx].id;
    const pattern = CUSTOM_PATTERNS[this.patternIdx].id;
    const label =
      this.customNameInput.value.trim().slice(0, 22) || 'Custom Decor';
    return {
      label,
      baseShape: base,
      accentShape: accent,
      pattern,
      glowIntensity: this.customGlow ? 0.9 : 0.15,
      spinSpeed: this.customSpin ? 0.85 : 0,
    };
  }

  private refreshCustomBuilderUI() {
    const base = CUSTOM_BASE_SHAPES[this.baseShapeIdx];
    const accent = CUSTOM_ACCENT_SHAPES[this.accentShapeIdx];
    const pattern = CUSTOM_PATTERNS[this.patternIdx];
    const swatch = FINISH_SWATCHES[this.customColorIdx];
    const darkFg = isLightHex(swatch.hex);

    this.baseShapeBtn.label = `Base: ${base.label}`;
    this.accentShapeBtn.label = `Top: ${accent.label}`;
    this.patternBtn.label = `Style: ${pattern.label}`;
    this.customColorBtn.label = `Color: ${swatch.label}`;
    this.customColorBtn.style.backgroundColor = swatch.hex;
    this.customColorBtn.style.color = darkFg ? '#0B111E' : '#FFFFFF';
    this.customColorBtn.style[':hover'] = {
      backgroundColor: swatch.hex,
      opacity: 0.9,
    };
    this.glowToggleBtn.label = this.customGlow ? 'Glow: High' : 'Glow: Soft';
    this.spinToggleBtn.label = this.customSpin ? 'Motion: Orbit' : 'Motion: Still';
    this.customSummaryText.text = `${swatch.label} ${pattern.label} ${base.label} + ${accent.label}`;
  }

  setActiveTab(tab: StudioTab) {
    this.activeTab = tab;
    (Object.keys(this.tabPanels) as StudioTab[]).forEach((key) => {
      const active = key === tab;
      this.tabPanels[key].visible = active;
      this.tabPanels[key].style.display = active ? 'flex' : 'none';
      const btn = this.tabButtons[key];
      btn.style.backgroundColor = active
        ? 'rgba(0, 245, 212, 0.22)'
        : 'rgba(255, 255, 255, 0.08)';
      btn.style.borderColor = active
        ? '#00F5D4'
        : 'rgba(255, 255, 255, 0.14)';
      btn.style.color = active ? '#FFFFFF' : '#CBD5E1';
    });
    this.bodyScroll.scrollTo(0);
    this.callbacks.onTabChanged?.(tab);
  }

  private highlightCatalogButton(itemId: CatalogItemId) {
    for (const [id, btn] of this.catalogButtons.entries()) {
      const selected = id === itemId;
      btn.style.backgroundColor = selected
        ? 'rgba(0, 245, 212, 0.24)'
        : 'rgba(255, 255, 255, 0.1)';
      btn.style.borderColor = selected
        ? '#00F5D4'
        : 'rgba(255, 255, 255, 0.15)';
      btn.style.color = selected ? '#FFFFFF' : '#E2E8F0';
    }
  }

  setStatusMessage(message: string) {
    this.statusBanner.text = message;
  }

  setArmedPlaceItem(itemName: string | null) {
    if (itemName) {
      this.armedLabel.text = `Tap scanned furniture or wall to place: ${itemName}`;
      this.armedLabel.style.color = '#00F5D4';
      this.cancelPlaceBtn.label = 'Done Placing';
    } else {
      this.armedLabel.text = 'Pick an item below to place it in your room';
      this.armedLabel.style.color = '#94A3B8';
      this.cancelPlaceBtn.label = 'Tap Mode';
    }
  }

  updateScanStats(stats: RoomSurfaceStats) {
    const depthText = stats.depthReady ? 'Active' : 'Initializing';
    this.scanStatsText.text =
      `Furniture Zones: ${stats.furniture} • Floors: ${stats.floors} • Walls: ${stats.walls}\n` +
      `Room Meshes: ${stats.meshes} • Depth Sensor: ${depthText}`;
  }

  updateOverlayMode(mode: ScanOverlayMode) {
    const labels: Record<ScanOverlayMode, string> = {
      mesh: 'Overlay: Scan Mesh',
      furniture: 'Overlay: Furniture Only',
      clean: 'Overlay: Clean AR',
    };
    this.overlayModeBtn.label = labels[mode];
  }

  updateMobileWebcamState(active: boolean, facing: 'environment' | 'user') {
    this.mobileWebcamBtn.label = active
      ? 'Mobile Cam: On'
      : 'Mobile Cam: Off';
    this.mobileWebcamBtn.style.backgroundColor = active
      ? 'rgba(0, 245, 212, 0.24)'
      : 'rgba(255, 255, 255, 0.1)';
    this.mobileWebcamBtn.style.borderColor = active
      ? '#00F5D4'
      : 'rgba(255, 255, 255, 0.16)';
    this.flipCameraBtn.label =
      facing === 'environment' ? 'Cam: Rear' : 'Cam: Front';
  }

  updateSelectedObject(data: PlacedObjectData | null, labelName?: string) {
    if (!data) {
      this.selectedInfoText.text =
        'Tap any object in your room to select and customize it together.';
      return;
    }
    const status = data.active ? 'ON' : 'OFF';
    this.selectedInfoText.text =
      `${labelName || data.itemId} • Scale ${data.scale.toFixed(2)}x • State: ${status}\n` +
      `Surface: ${data.surfaceLabel} • Last edited by ${data.updatedBy}`;
  }

  updateVoiceStatus(snapshot: VoiceStatusSnapshot) {
    this.voiceJoinBtn.label = snapshot.active ? 'Leave Voice' : 'Join Voice';
    this.voiceJoinBtn.icon = snapshot.active ? 'call_end' : 'mic';
    this.voiceJoinBtn.style.backgroundColor = snapshot.active
      ? 'rgba(255, 92, 108, 0.28)'
      : '#00D9BE';
    this.voiceJoinBtn.style.borderColor = snapshot.active
      ? 'rgba(255, 118, 132, 0.5)'
      : '#5CFFE8';
    this.voiceJoinBtn.style.color = snapshot.active ? '#FFD7DC' : '#07131D';

    this.voiceMuteBtn.disabled = !snapshot.active || snapshot.listenOnly;
    this.voiceMuteBtn.label = snapshot.muted ? 'Unmute' : 'Mute';
    this.voiceMuteBtn.icon = snapshot.muted ? 'mic_off' : 'mic';
    this.voiceStatusText.text = snapshot.active
      ? `${snapshot.statusLabel} — Peer audio synced live.`
      : 'Voice Chat: Off — Tap Join Voice to talk with friends.';
    this.voiceStatusText.style.color = snapshot.speaking
      ? '#38D9A9'
      : snapshot.active
        ? '#00F5D4'
        : '#94A3B8';
  }

  updateRoomsDirectory(rooms: RoomSummary[], currentRoomCode: string) {
    this.directoryEntries = rooms.slice(0, MAX_DIRECTORY_ROWS);
    this.directoryStatusText.text = `Other People’s Rooms (${rooms.length})`;

    for (let i = 0; i < MAX_DIRECTORY_ROWS; i++) {
      const btn = this.directoryButtons[i];
      const room = this.directoryEntries[i];
      if (!room) {
        btn.visible = false;
        btn.style.display = 'none';
        continue;
      }
      const isCurrent = room.code === currentRoomCode;
      const lockLabel = room.locked ? 'LOCKED' : 'OPEN';
      const shortOwner =
        room.ownerName.length > 11
          ? `${room.ownerName.slice(0, 10)}…`
          : room.ownerName;
      btn.visible = true;
      btn.style.display = 'flex';
      btn.icon = room.locked ? 'lock' : 'meeting_room';
      btn.label = `[${lockLabel}] ${room.code} • ${shortOwner} (${room.objectCount} obj, ${room.peerCount} on)`;
      btn.style.backgroundColor = isCurrent
        ? 'rgba(0, 245, 212, 0.22)'
        : room.locked
          ? 'rgba(255, 183, 3, 0.16)'
          : 'rgba(255, 255, 255, 0.09)';
      btn.style.borderColor = isCurrent
        ? '#00F5D4'
        : room.locked
          ? 'rgba(255, 183, 3, 0.4)'
          : 'rgba(255, 255, 255, 0.14)';
      btn.style.color = '#F1F5FF';
    }
  }

  updateRoomMeta(meta: RoomLockMetadata) {
    if (meta.locked) {
      this.roomLockStatusText.text = `Locked by ${meta.ownerName}'s Retina`;
      this.roomLockStatusText.style.color = '#FFB703';
      this.toggleLockBtn.label = meta.isOwner
        ? 'Unlock Room (Owner)'
        : 'Locked by Owner';
      this.toggleLockBtn.icon = 'lock_open';
      this.toggleLockBtn.disabled = !meta.isOwner;
    } else {
      this.roomLockStatusText.text = `Room ${meta.code} • Open (${meta.ownerName})`;
      this.roomLockStatusText.style.color = '#38D9A9';
      this.toggleLockBtn.label = 'Lock Room with My Retina';
      this.toggleLockBtn.icon = 'lock';
      this.toggleLockBtn.disabled = false;
    }
  }

  promptLockedRoomGate(
    roomCode: string,
    title: string,
    ownerName: string,
    reason: string
  ) {
    this.pendingLockedRoomCode = roomCode;
    this.gateStatusText.text = `LOCKED: ${roomCode} (${title}) belongs to ${ownerName}.\n${reason}`;
    this.gateStatusText.style.color = '#FFB703';
    this.setActiveTab('optic');
  }

  clearLockedRoomGate(message?: string) {
    this.pendingLockedRoomCode = '';
    this.gateStatusText.text =
      message ||
      'To enter a locked room, enter or scan the owner’s Retina Key below:';
    this.gateStatusText.style.color = '#94A3B8';
  }

  updateRoomAndPeers(
    roomCode: string,
    selfName: string,
    peers: PeerInfo[],
    connected: boolean,
    locked = false
  ) {
    const count = peers.length + 1;
    const lockTag = locked ? ' • Lock' : '';
    this.headerRoomBadge.text = connected
      ? `${roomCode}${lockTag} • ${count} On`
      : `${roomCode} • Offline`;
    this.roomCodeInput.value = roomCode;
    const lines = [`• ${selfName} (You)`];
    for (const peer of peers) {
      const voiceTag = peer.speaking
        ? ' [Speaking]'
        : peer.voiceActive && !peer.voiceMuted
          ? ' [Mic On]'
          : '';
      lines.push(`• ${peer.name}${voiceTag}`);
    }
    this.friendsListText.text = lines.join('\n');
  }

  setInviteFeedback(message: string) {
    this.inviteFeedbackText.text = message;
  }

  setMyRetinaKey(retinaKey: string) {
    this.myRetinaText.text = `Your Retina Key:\n${retinaKey}`;
  }
}
