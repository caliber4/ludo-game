/**
 * Ludo Pro application controller.
 * Coordinates pure Ludo engine, SVG board renderer, Web Audio feedback,
 * and Free4Talk OWNER-authoritative TCP synchronization.
 */

import {
  ENDING_TEXT,
  describeMoment,
  COLORS,
  COLOR_META,
  DEFAULT_RULES,
  FINISH_POS,
  TOKENS_PER_PLAYER,
  TEAM_PARTNER,
  RUSH_DURATION_SEC,
  cloneState,
  createLobbyState,
  createFreshTokens,
  startGame,
  resetToLobby,
  finishRushMatch,
  finishInactiveMatch,
  getLegalMoves,
  getMoveLegs,
  getFormatTokenCount,
  getSprintPieceCount,
  getFinishedTokenCount,
  getGlobalTrackIndex,
  STAR_TRACK_INDICES,
  applyRoll,
  applyChoiceRoll,
  selectChoiceDie,
  applyMove,
  skipTurn,
  removePlayer,
  chooseBotMove,
  chooseBotDieOption,
  shouldBotUseCharge,
  MAX_CHARGE,
  activeSeatColors,
} from './ludo-engine.js?v=20261230s';
import { createBoardRenderer } from './ui-board.js?v=20261230s';
import { createFree4TalkBridge, ROLE, DISPLAY_MODE } from './free4talk.js?v=20261230s';
import { createSoundEngine } from './sound.js?v=20261230s';
import { createDiceRenderer } from './dice-canvas.js?v=20261230s';

import {
  MODES, NUMBERS, strategyBoard, startStrategy, strategyMoves, playStrategy, automaticAction,
  removeStrategySeat, restoreStrategyAuthority, seatFor, privateView, contenders, ringCells, moveLimit,
} from './strategy.js?v=20261230s';

const STORAGE_PERFORMANCE_SHORTCUT = 'royal_ludo_performance_shortcut';
const STORAGE_PERFORMANCE = 'royal_ludo_performance';
const THEMES = ['dark', 'light', 'wood', 'midnight', 'oled'];
const darkTheme = theme => ['dark','midnight','oled'].includes(theme);
const STORAGE_THEME = 'royal_ludo_theme';
const STORAGE_MUTED = 'royal_ludo_muted';
const STORAGE_VOLUME = 'royal_ludo_volume';
const STORAGE_ROTATION = 'royal_ludo_rotation';
const STORAGE_CALLOUTS = 'royal_ludo_callouts';
const STORAGE_RULES = 'royal_ludo_rules_v3';
const STORAGE_STATS = 'royal_ludo_stats';
const STORAGE_HOST_SNAPSHOT = 'royal_ludo_host_snapshot';
const STORAGE_ROLLED_ONCE = 'royal_ludo_rolled_once';
const STORAGE_MOVED_ONCE = 'royal_ludo_moved_once';
const HOST_SNAPSHOT_TTL_MS = 20 * 60 * 1000;

// A disconnected player has this long to come back before their turns are skipped.
const RECONNECT_GRACE_MS = 20_000;
/** The "Relaxed" setting. Long enough not to rush anyone, but one idle player can never freeze a match. */
const RELAXED_TURN_SEC = 120;
/** 5-minute games: the match clock waits once a decision takes longer than this, so stalling gains nothing. */
const RUSH_FREE_DECISION_MS = 4_000;
/** How long the host may be gone before a player takes over, and the wait before the next one tries. */
const HOST_TAKEOVER_MS = 20_000;
const HOST_TAKEOVER_STEP_MS = 10_000;
/** How long guests hold out for the newer match after the host returns, before trusting the host's copy. */
const HANDBACK_WAIT_MS = 5_000;
// Minimum time to act for a player who reconnects during their own turn.
const REJOIN_MIN_MS = 8_000;
const SKIP_DELAY_MS = 900;
/** How long both Focus Roll numbers stay up when a bot, or nobody, has to decide between them. */
const DIE_CHOICE_DELAY_MS = 800;

const PIP_LAYOUTS = {
  1: [[50, 50]],
  2: [[28, 28], [72, 72]],
  3: [[28, 28], [50, 50], [72, 72]],
  4: [[28, 28], [72, 28], [28, 72], [72, 72]],
  5: [[28, 28], [72, 28], [50, 50], [28, 72], [72, 72]],
  6: [[28, 24], [72, 24], [28, 50], [72, 50], [28, 76], [72, 76]],
};

function renderDieSvg(value) {
  const safeVal = value >= 1 && value <= 6 ? value : 0;
  if (safeVal === 0) {
    return `<svg viewBox="0 0 100 100" aria-hidden="true">
      <rect x="20" y="20" width="60" height="60" rx="12" fill="none" stroke="#6D7B8C" stroke-width="6" stroke-dasharray="10 8"/>
      <circle cx="50" cy="50" r="8" fill="#6D7B8C"/>
    </svg>`;
  }
  const pips = PIP_LAYOUTS[safeVal]
    .map(([cx, cy]) => `<circle cx="${cx}" cy="${cy}" r="9.5" fill="#16202E"/>`)
    .join('');
  return `<svg viewBox="0 0 100 100" aria-hidden="true">${pips}</svg>`;
}

const DIE_FACE_ANGLES = {
  1: [0, 0],
  2: [0, -90],
  3: [-90, 0],
  4: [90, 0],
  5: [0, 90],
  6: [0, 180],
};

function renderDieCubeHtml() {
  const faces = [1, 2, 3, 4, 5, 6]
    .map((v) => `<div class="die-cube-face die-cube-face--${v}">${renderDieSvg(v)}</div>`)
    .join('');
  return `<div class="die-cube">${faces}</div>`;
}

function renderShapeSvg(shape) {
  if (shape === 'diamond') {
    return `<svg viewBox="0 0 24 24" aria-hidden="true"><polygon points="12,3 20,12 12,21 4,12" fill="currentColor"/></svg>`;
  }
  if (shape === 'triangle') {
    return `<svg viewBox="0 0 24 24" aria-hidden="true"><polygon points="12,4 21,19 3,19" fill="currentColor"/></svg>`;
  }
  if (shape === 'square') {
    return `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="5" width="14" height="14" rx="2.5" fill="currentColor"/></svg>`;
  }
  return `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="7.5" fill="currentColor"/></svg>`;
}

function renderIconSvg(name) {
  if (name === 'sound-on') {
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M19 5a9 9 0 0 1 0 14"/></svg>`;
  }
  if (name === 'sound-off') {
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>`;
  }
  if (name === 'moon') {
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>`;
  }
  if (name === 'sun') {
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><line x1="12" y1="2" x2="12" y2="4"/><line x1="12" y1="20" x2="12" y2="22"/><line x1="4.9" y1="4.9" x2="6.3" y2="6.3"/><line x1="17.7" y1="17.7" x2="19.1" y2="19.1"/><line x1="2" y1="12" x2="4" y2="12"/><line x1="20" y1="12" x2="22" y2="12"/><line x1="4.9" y1="19.1" x2="6.3" y2="17.7"/><line x1="17.7" y1="6.3" x2="19.1" y2="4.9"/></svg>`;
  }
  if (name === 'lobby') {
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>`;
  }
  if (name === 'rotate') {
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><polyline points="21 3 21 9 15 9"/></svg>`;
  }
  if (name === 'supporters') {
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>`;
  }
  if (name === 'settings') {
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>`;
  }
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M9.5 9.2a2.5 2.5 0 0 1 4.9.8c0 1.8-2.4 2.2-2.4 3.8"/><circle cx="12" cy="17.2" r="0.8" fill="currentColor"/></svg>`;
}

const CROWN_SVG = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 18L2 8l5.5 4L12 5l4.5 7L22 8l-1 10H3z" fill="#F8DA16" stroke="#16202E" stroke-width="1.8" stroke-linejoin="round"/><rect x="3" y="18" width="18" height="3" rx="1" fill="#E6B800" stroke="#16202E" stroke-width="1.6"/></svg>`;

const SUPPORTER_STAR_SVG = `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><polygon points="12,2.5 14.9,8.5 21.5,9.4 16.7,14 17.8,20.5 12,17.4 6.2,20.5 7.3,14 2.5,9.4 9.1,8.5"/></svg>`;

// Players who helped improve Ludo Pro with bug reports and feedback.
// Optional `note` property can be added per supporter later if needed.
const SUPPORTERS = [
  { name: 'Passenger', color: 'saffron', featured: true, note: 'Top supporter' },
  { name: 'Pakhi', color: 'sapphire' },
  { name: 'Vector', color: 'ruby' },
  { name: 'Evolet', color: 'emerald' },
  { name: 'Virtuoso', color: 'saffron' },
  { name: 'Tulip', color: 'sapphire' },
  { name: 'TC', color: 'ruby' },
  { name: 'Sultan', color: 'emerald' },
];

const REACTION_LABELS = {
  nice: 'Flex!',
  oops: 'Oops!',
  revenge: 'Payback!',
  clutch: 'Clutch!',
  hurry: 'Hurry!',
  gg: 'GG!',
};

const REACTION_SVGS = {
  // Golden flexing crown with sparkles
  nice: `<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M5 23L3.5 11l6.8 5L16 8l5.7 8 6.8-5L27 23H5z" fill="#F8DA16" stroke="#16202E" stroke-width="2" stroke-linejoin="round"/><rect x="5" y="23" width="22" height="4" rx="1.5" fill="#E6B800" stroke="#16202E" stroke-width="2"/><circle cx="16" cy="7.5" r="2" fill="#EE1D17" stroke="#16202E" stroke-width="1.5"/><path d="M16 2v2M27 5l-1.5 1.5M5 5l1.5 1.5" stroke="#16202E" stroke-width="1.8" stroke-linecap="round"/></svg>`,
  // Dizzy panic face with sweat drop
  oops: `<svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="17" r="11" fill="#F8DA16" stroke="#16202E" stroke-width="2"/><path d="M10 14l4 3m0-3l-4 3M18 14l4 3m0-3l-4 3" stroke="#16202E" stroke-width="2" stroke-linecap="round"/><ellipse cx="16" cy="22.5" rx="3.2" ry="2.2" fill="#16202E"/><path d="M26 6c2 3 3.5 5 3.5 7a3.5 3.5 0 0 1-7 0c0-2 1.5-4 3.5-7z" fill="#1EA7F2" stroke="#16202E" stroke-width="1.6"/></svg>`,
  // Locked-on red crosshair with spark
  revenge: `<svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="10.5" fill="#FFE4E2" stroke="#EE1D17" stroke-width="2.4"/><circle cx="16" cy="16" r="5" fill="#EE1D17" stroke="#16202E" stroke-width="1.8"/><circle cx="16" cy="16" r="1.6" fill="#FFFFFF"/><path d="M16 2.5v6M16 23.5v6M2.5 16h6M23.5 16h6" stroke="#16202E" stroke-width="2.2" stroke-linecap="round"/></svg>`,
  // Electric 6-pip die
  clutch: `<svg viewBox="0 0 32 32" aria-hidden="true"><rect x="4" y="5" width="22" height="22" rx="5" fill="#FFFFFF" stroke="#16202E" stroke-width="2.2"/><circle cx="10" cy="11" r="1.9" fill="#EE1D17"/><circle cx="20" cy="11" r="1.9" fill="#EE1D17"/><circle cx="10" cy="16" r="1.9" fill="#EE1D17"/><circle cx="20" cy="16" r="1.9" fill="#EE1D17"/><circle cx="10" cy="21" r="1.9" fill="#EE1D17"/><circle cx="20" cy="21" r="1.9" fill="#EE1D17"/><path d="M25 2l-4 7h4l-3 8 8-10h-4l3-5z" fill="#F8DA16" stroke="#16202E" stroke-width="1.5" stroke-linejoin="round"/></svg>`,
  // Turbo ringing stopwatch
  hurry: `<svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="18" r="10" fill="#FFFFFF" stroke="#16202E" stroke-width="2.2"/><path d="M12.5 4h7M16 4v4" stroke="#16202E" stroke-width="2.2" stroke-linecap="round"/><path d="M16 18l5-4M16 18v-5.5" stroke="#EE1D17" stroke-width="2.2" stroke-linecap="round"/><path d="M4 13l-2-1.5M5 9L3 6.5M28 13l2-1.5M27 9l2-2.5" stroke="#1EA7F2" stroke-width="2" stroke-linecap="round"/></svg>`,
  // Playful golden trophy with green star glint
  gg: `<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M9 6h14v7a7 7 0 0 1-14 0V6z" fill="#F8DA16" stroke="#16202E" stroke-width="2" stroke-linejoin="round"/><path d="M9 8H5v2.5A4 4 0 0 0 9 14.5M23 8h4v2.5a4 4 0 0 1-4 4" fill="none" stroke="#16202E" stroke-width="2" stroke-linecap="round"/><path d="M16 20v5M11 25h10v3H11z" fill="#E6B800" stroke="#16202E" stroke-width="2" stroke-linejoin="round"/><path d="M16 9.5l1 2.2 2.4.2-1.8 1.6.5 2.3-2.1-1.2-2.1 1.2.5-2.3-1.8-1.6 2.4-.2z" fill="#009B3F"/></svg>`,
};

const dom = {
  matchModeBadge: document.getElementById('match-mode-badge'),
  connStatus: document.getElementById('conn-status'),
  btnPerformance: document.getElementById('btn-performance'),
  setPerformanceShortcut: document.getElementById('set-performance-shortcut'),
  btnSound: document.getElementById('btn-sound'),
  soundIcon: document.getElementById('sound-icon'),
  soundLabel: document.getElementById('sound-label'),
  btnRules: document.getElementById('btn-rules'),
  rulesIcon: document.getElementById('rules-icon'),
  btnSupporters: document.getElementById('btn-supporters'),
  supportersIcon: document.getElementById('supporters-icon'),
  btnSettings: document.getElementById('btn-settings'),
  settingsIcon: document.getElementById('settings-icon'),
  btnResync: document.getElementById('btn-resync'),
  btnLobby: document.getElementById('btn-lobby'),
  lobbyIcon: document.getElementById('lobby-icon'),
  noticeBanner: document.getElementById('notice-banner'),
  noticeText: document.getElementById('notice-text'),
  noticeAction: document.getElementById('notice-action'),
  noticeDismiss: document.getElementById('notice-dismiss'),
  minimizedView: document.getElementById('minimized-view'),
  minEmblem: document.getElementById('min-emblem'),
  minTitle: document.getElementById('min-title'),
  minSub: document.getElementById('min-sub'),
  minDie: document.getElementById('min-die'),
  appMain: document.getElementById('app-main'),
  boardPodsTop: document.getElementById('board-pods-top'),
  boardPodsBottom: document.getElementById('board-pods-bottom'),
  boardMount: document.getElementById('board-mount'),
  tableRail: document.getElementById('table-rail'),
  loadingPanel: document.getElementById('loading-panel'),
  connectTitle: document.getElementById('connect-title'),
  connectNote: document.getElementById('connect-note'),
  btnRetryConnect: document.getElementById('btn-retry-connect'),
  btnOpenF4t: document.getElementById('btn-open-f4t'),
  turnPanel: document.getElementById('turn-panel'),
  turnEmblem: document.getElementById('turn-emblem'),
  turnAvatar: document.getElementById('turn-avatar'),
  turnPlayer: document.getElementById('turn-player'),
  turnBadge: document.getElementById('turn-badge'),
  rushClock: document.getElementById('rush-clock'),
  rushClockVal: document.getElementById('rush-clock-val'),
  diceZone: document.getElementById('dice-zone'),
  btnRoll: document.getElementById('btn-roll'),
  dieFace: document.getElementById('die-face'),
  rollHandCue: document.getElementById('roll-hand-cue'),
  rollPrimary: document.getElementById('roll-primary'),
  rollSecondary: document.getElementById('roll-secondary'),
  movePicker: document.getElementById('move-picker'),
  turnStatus: document.getElementById('turn-status'),
  turnTimer: document.getElementById('turn-timer'),
  turnTimerVal: document.getElementById('turn-timer-val'),
  turnTimerFill: document.getElementById('turn-timer-fill'),
  turnHint: document.getElementById('turn-hint'),
  reactPicker: document.getElementById('react-picker'),
  btnReactToggle: document.getElementById('btn-react-toggle'),
  reactionsRow: document.getElementById('reactions-row'),
  lobbyPanel: document.getElementById('lobby-panel'),
  btnSeatRoom: document.getElementById('btn-seat-room'),
  lobbyNote: document.getElementById('lobby-note'),
  waitingRoomGroup: document.getElementById('waiting-room-group'),
  waitingRoomList: document.getElementById('waiting-room-list'),
  playerCountGroup: document.getElementById('player-count-group'),
  playerCountRow: document.getElementById('player-count-row'),
  formatPresetRow: document.getElementById('format-preset-row'),
  lobbySeats: document.getElementById('lobby-seats'),
  rulesAccordion: document.getElementById('rules-accordion'),
  rulesSummaryPill: document.getElementById('rules-summary-pill'),
  rulesFieldset: document.getElementById('rules-fieldset'),
  optCaptureToHome: document.getElementById('opt-capture-to-home'),
  optTripleSix: document.getElementById('opt-triple-six'),
  optTeamMode: document.getElementById('opt-team-mode'),
  optFirstWinner: document.getElementById('opt-first-winner'),
  optSeatsLocked: document.getElementById('opt-seats-locked'),
  rowEnableBots: document.getElementById('row-enable-bots'),
  optEnableBots: document.getElementById('opt-enable-bots'),
  optTurnTimer: document.getElementById('opt-turn-timer'),
  lobbyError: document.getElementById('lobby-error'),
  btnJoinMatch: document.getElementById('btn-join-match'),
  btnHow: document.getElementById('btn-how'),
  guideName: document.getElementById('guide-name'),
  guideMeta: document.getElementById('guide-meta'),
  guideGoal: document.getElementById('guide-goal'),
  guideAction: document.getElementById('guide-action'),
  guideDemo: document.getElementById('guide-demo'),
  guideExample: document.getElementById('guide-example'),
  guideMore: document.getElementById('guide-more'),
  appGuide: document.getElementById('app-guide'),
  btnAppGuide: document.getElementById('btn-app-guide'),
  btnStart: document.getElementById('btn-start'),
  btnQuickBot: document.getElementById('btn-quick-bot'),
  playersPanel: document.getElementById('players-panel'),
  playerList: document.getElementById('player-list'),
  roomRosterCount: document.getElementById('room-roster-count'),
  roomRosterNote: document.getElementById('room-roster-note'),
  roomRosterList: document.getElementById('room-roster-list'),
  moveLogCount: document.getElementById('move-log-count'),
  moveLog: document.getElementById('move-log'),
  victoryDialog: document.getElementById('victory-dialog'),
  victorySpotlight: document.getElementById('victory-spotlight'),
  victoryTitle: document.getElementById('victory-title'),
  victorySub: document.getElementById('victory-sub'),
  standingsList: document.getElementById('standings-list'),
  btnPlayAgain: document.getElementById('btn-play-again'),
  btnVictoryLobby: document.getElementById('btn-victory-lobby'),
  btnVictoryClose: document.getElementById('btn-victory-close'),
  rulesDialog: document.getElementById('rules-dialog'),
  btnRulesClose: document.getElementById('btn-rules-close'),
  supportersDialog: document.getElementById('supporters-dialog'),
  btnSupportersClose: document.getElementById('btn-supporters-close'),
  supportersList: document.getElementById('supporters-list'),
  settingsDialog: document.getElementById('settings-dialog'),
  btnSettingsClose: document.getElementById('btn-settings-close'),
  setTheme: document.getElementById('set-theme'),
  setRotation: document.getElementById('set-rotation'),
  setPerformance: document.getElementById('set-performance'),
  strategyMode: document.getElementById('strategy-mode'),
  strategyControls: document.getElementById('strategy-controls'),
  strategyPrompt: document.getElementById('strategy-prompt'),
  strategyActions: document.getElementById('strategy-actions'),
  strategyGuide: document.getElementById('strategy-guide'),
  strategyTitle: document.getElementById('strategy-title'),
  strategyInstructions: document.getElementById('strategy-instructions'),
  diceGuide: document.getElementById('dice-guide'),
  diceNote: document.getElementById('dice-note'),
  setCallouts: document.getElementById('set-callouts'),
  setMuted: document.getElementById('set-muted'),
  setVolume: document.getElementById('set-volume'),
  setVolumeVal: document.getElementById('set-volume-val'),
  settingsMatchRules: document.getElementById('settings-match-rules'),
  settingsRulesSummary: document.getElementById('settings-rules-summary'),
  btnResetPrefs: document.getElementById('btn-reset-prefs'),
  settingsNote: document.getElementById('settings-note'),
  confirmLobbyDialog: document.getElementById('confirm-lobby-dialog'),
  confirmLobbyTitle: document.getElementById('confirm-lobby-title'),
  confirmLobbySub: document.getElementById('confirm-lobby-sub'),
  confirmLobbyPlayers: document.getElementById('confirm-lobby-players'),
  confirmLobbyWatchers: document.getElementById('confirm-lobby-watchers'),
  confirmLobbyWatchersCount: document.getElementById('confirm-lobby-watchers-count'),
  confirmLobbyWatchersEmpty: document.getElementById('confirm-lobby-watchers-empty'),
  confirmLobbyWatchersList: document.getElementById('confirm-lobby-watchers-list'),
  btnConfirmLobbyYes: document.getElementById('btn-confirm-lobby-yes'),
  btnConfirmLobbyNo: document.getElementById('btn-confirm-lobby-no'),
  formatNote: document.getElementById('format-note'),
  hostAwayPanel: document.getElementById('host-away-panel'),
  hostAwayNote: document.getElementById('host-away-note'),
  btnCardPlayAgain: document.getElementById('btn-card-play-again'),
  cardRematchStatus: document.getElementById('card-rematch-status'),
  btnShowResults: document.getElementById('btn-show-results'),
  rematchStatus: document.getElementById('rematch-status'),
  btnRematch: document.getElementById('btn-rematch'),
  turnTimerLabel: document.getElementById('turn-timer-label'),
  rulesTurn: document.getElementById('rules-turn'),
  rulesTurnText: document.getElementById('rules-turn-text'),
  btnRulesTurn: document.getElementById('btn-rules-turn'),
  supportersTurn: document.getElementById('supporters-turn'),
  supportersTurnText: document.getElementById('supporters-turn-text'),
  btnSupportersTurn: document.getElementById('btn-supporters-turn'),
  settingsTurn: document.getElementById('settings-turn'),
  settingsTurnText: document.getElementById('settings-turn-text'),
  btnSettingsTurn: document.getElementById('btn-settings-turn'),
  rosterDetails: document.getElementById('room-roster-details'),
  settingsRoom: document.getElementById('settings-room'),
  settingsHistory: document.getElementById('settings-history'),
  settingsStats: document.getElementById('settings-stats'),
  removeDialog: document.getElementById('remove-dialog'),
  removeTitle: document.getElementById('remove-title'),
  btnRemoveYes: document.getElementById('btn-remove-yes'),
  btnRemoveNo: document.getElementById('btn-remove-no'),
  leaveDialog: document.getElementById('leave-dialog'),
  leaveTitle: document.getElementById('leave-title'),
  leaveSub: document.getElementById('leave-sub'),
  btnLeaveYes: document.getElementById('btn-leave-yes'),
  btnLeaveNo: document.getElementById('btn-leave-no'),
  transferDialog: document.getElementById('transfer-dialog'),
  transferTitle: document.getElementById('transfer-title'),
  transferSub: document.getElementById('transfer-sub'),
  transferOptionsList: document.getElementById('transfer-options-list'),
  btnTransferYes: document.getElementById('btn-transfer-yes'),
  btnTransferNo: document.getElementById('btn-transfer-no'),
  liveAnnouncer: document.getElementById('live-announcer'),
};

const diceCanvas = createDiceRenderer(dom.dieFace);

function setDieFaceValue(val) {
  if (diceCanvas) {
    diceCanvas.setFace(val);
  } else {
    dom.dieFace.innerHTML = renderDieSvg(val);
  }
}

function createCleanUiLobbyState() {
  const s = createLobbyState('local-owner');
  s.seats.saffron.type = 'empty';
  s.seats.saffron.ownerId = null;
  s.seats.saffron.label = '';
  s.rules.allowBots = false;
  return s;
}

const sound = createSoundEngine();

const app = {
  mode: 'connecting', // 'connecting' | 'noanswer' | 'outside' | 'f4t'
  me: { id: 'local-owner', role: ROLE.OWNER },
  rawParticipants: [],
  participants: [],
  participantsReceived: false,
  declinedAutoSeatIds: new Set(),
  hadSeatInMatch: false,
  lastPresentIds: new Set(),
  helloRetryTimers: [],
  restoredSnapshotChecked: false,
  browserOffline: false,
  displayMode: DISPLAY_MODE.NORMAL,
  ownerMissing: false, // Nobody is running the match: the host is gone and no player has taken over
  hostGoneAt: 0,
  hostBackAt: 0,
  actingHostId: null, // The player running the match while the host is away
  takeoverTimer: null,
  lastHosted: null, // Host only: { matchId, hostEpoch } of the match this device started
  offlineSince: 0,
  aloneSince: 0,
  contactGap: null, // Host only: set after this device really lost touch with the room { until, state }
  pausedRushMs: 0,
  rushTickAt: 0,
  removedIds: new Set(),
  state: createCleanUiLobbyState(),
  moveHistory: [],
  botTimer: null,
  autoMoveTimer: null,
  turnTimerInterval: null,
  turnDeadline: 0,
  turnDurationMs: 0,
  // One deadline per turn, kept across tab switches, refreshes and reconnects.
  turnClock: null,
  awayUntil: {},
  rematchReady: new Set(),
  pendingRemoveColor: null,
  pendingLeaveColor: null,
  pendingTransfer: null,
  hasRolledOnce: (() => {
    try {
      return localStorage.getItem(STORAGE_ROLLED_ONCE) === '1';
    } catch {
      return false;
    }
  })(),
  hasMovedOnce: (() => {
    try {
      return localStorage.getItem(STORAGE_MOVED_ONCE) === '1';
    } catch {
      return false;
    }
  })(),
  lastInputWasKey: false,
  restoreRollFocus: false,
  lastTickSec: -1,
  turnTimerLastScale: '',
  turnTimerLastTier: '',
  rushTimerInterval: null,
  rushEndsAt: 0,
  rushLastSec: -1,
  rushLastDouble: false,
  rushLastRoundText: false,
  rushLastUrgent: null,
  minLastColor: '',
  minLastDie: -1,
  rollingAnim: false,
  diceRollToken: 0,
  moveAnimToken: 0,
  displayDice: 0,
  lastVictorySeq: -1,
  lastNoticeAction: null,
  theme: 'dark',
  boardRotation: 0,
  rotationOffset: 0,
  calloutsEnabled: true,
  botsEnabled: false,
  autoDefaultBotColor: null,
  consecutiveTimeouts: {},
  stats: { games: 0, wins: 0, captures: 0 },
  champion: { ownerId: null, streak: 0 },
  lastChampionSeq: -1,
  lastTurnSoundSeq: -1,
  meReceived: false,
  readyPending: false,
  hostSessionId: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
  lastSyncedSessionId: '',
  syncedFromOwner: false,
  guestReceivedRollStart: false,
  guestSentRoll: false,
  guestPreview: null,
  guestDecisionPending: false,
  latestGuestState: null,
  bufferedRollAt: 0,
  guestSyncQueue: Promise.resolve(),
  lastQueuedSyncSeq: -1,
  lastQueuedSyncPhase: '',
  lastProcessedRollKey: '',
  rollRecoveryTimer: null,
  deferredOwnerActions: [],
  lastReactionSentAt: 0,
  reactionCooldownByPeer: new Map(),
};

const iframeCache = new Map();

function readStorage(key, fallback) {
  try {
    const val = window.localStorage.getItem(key);
    return val === null ? fallback : val;
  } catch {
    return fallback;
  }
}

function writeStorage(key, value) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore storage quota / iframe restrictions.
  }
}

function readJsonStorage(key, fallback) {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJsonStorage(key, value) {
  writeStorage(key, JSON.stringify(value));
}

function loadSavedRules() {
  const saved = readJsonStorage(STORAGE_RULES, null);
  if (!saved || typeof saved !== 'object') return { ...DEFAULT_RULES };
  return {
    ...DEFAULT_RULES,
    matchFormat: ['classic', 'open', 'sprint', 'rush', ...Object.keys(MODES)].includes(saved.matchFormat) ? saved.matchFormat : DEFAULT_RULES.matchFormat,
    captureToHome: Boolean(saved.captureToHome),
    tripleSixForfeit: typeof saved.tripleSixForfeit === 'boolean' ? saved.tripleSixForfeit : DEFAULT_RULES.tripleSixForfeit,
    teamMode: Boolean(saved.teamMode),
    firstWinnerEnds: Boolean(saved.firstWinnerEnds),
    knockoutTimerSec: [8,10,12,15,20,30].includes(saved.knockoutTimerSec) ? saved.knockoutTimerSec : 12,
    turnTimerSec: [0, 10, 12, 15, 20, 30].includes(Number(saved.turnTimerSec)) ? Number(saved.turnTimerSec) : DEFAULT_RULES.turnTimerSec,
  };
}

function isBotsEnabled() {
  return Boolean(app.botsEnabled || app.state.rules?.allowBots);
}

function saveRulesToStorage() {
  if (!isAuthority()) return;
  const { seatsLocked: _ignoredLocked, allowBots: _ignoredBots, ...persistable } = app.state.rules;
  writeJsonStorage(STORAGE_RULES, persistable);
}

function applySavedRulesToLobby(state) {
  state.rules = loadSavedRules();
  state.tokens = createFreshTokens(state.rules.matchFormat);
  return state;
}

function recordMatchStats(state) {
  if (!state || state.phase !== 'finished') return;
  const winner = state.rankings?.[0];
  let myWon = false;
  let myCaps = 0;
  for (const c of COLORS) {
    const seat = state.seats?.[c];
    if (!seat || seat.type !== 'human') continue;
    if (seat.ownerId === app.me.id) {
      myCaps += state.capturesCount?.[c] || 0;
      if (state.strategy?.winners?.includes(c) || winner === c || (state.rules?.teamMode && state.rankings?.slice(0, 2).includes(c))) {
        myWon = true;
      }
    }
  }
  app.stats = {
    games: (app.stats.games || 0) + 1,
    wins: (app.stats.wins || 0) + (myWon ? 1 : 0),
    captures: (app.stats.captures || 0) + myCaps,
  };
  writeJsonStorage(STORAGE_STATS, app.stats);
}

function applyTheme(theme) {
  app.theme = THEMES.includes(theme) ? theme : 'dark';
  document.documentElement.setAttribute('data-theme', app.theme);
  writeStorage(STORAGE_THEME, app.theme);
  iframeCache.clear(); // Refresh Free4Talk profile text contrast.
  app.turnTimerLastTier = '';
  updateToolbarButtons();
  renderAll();
  updateTurnTimerBar();
}

function updateToolbarButtons() {
  const userMuted = sound.isUserMuted();
  const minMuted = app.displayMode === DISPLAY_MODE.MINIMIZED;
  dom.soundIcon.innerHTML = renderIconSvg(userMuted || minMuted ? 'sound-off' : 'sound-on');
  dom.soundLabel.textContent = userMuted ? 'Muted' : 'Sound';
  dom.btnSound.setAttribute('aria-pressed', String(userMuted));
  dom.btnSound.setAttribute('aria-label', 'Mute sound');
  dom.rulesIcon.innerHTML = renderIconSvg('help');
  if (dom.supportersIcon) dom.supportersIcon.innerHTML = renderIconSvg('supporters');
  dom.lobbyIcon.innerHTML = renderIconSvg('lobby');
  dom.settingsIcon.innerHTML = renderIconSvg('settings');
  const volPct = Math.round(sound.getVolume() * 100);
  dom.setTheme.value = app.theme;
  dom.setRotation.value = String(getEffectiveBoardRotation());
  dom.setPerformance.checked = !!app.performanceMode;
  dom.setPerformanceShortcut.checked = app.showPerformanceShortcut;
  dom.btnPerformance.hidden = !app.showPerformanceShortcut;
  dom.btnPerformance.setAttribute('aria-pressed', String(!!app.performanceMode));
  dom.btnPerformance.title = app.performanceMode ? 'Turn off performance mode' : 'Turn on performance mode';
  if (dom.setCallouts) dom.setCallouts.checked = app.calloutsEnabled;
  dom.setMuted.checked = userMuted;
  dom.setVolume.value = String(volPct);
  dom.setVolumeVal.textContent = `${volPct}%`;
}

function renderSupportersList() {
  if (!dom.supportersList) return;
  if (dom.supportersList.children && dom.supportersList.children.length > 0) return;
  dom.supportersList.innerHTML = '';
  SUPPORTERS.forEach((supporter, index) => {
    const color = supporter.color || COLORS[index % COLORS.length];
    const item = document.createElement('li');
    item.className = `supporter-card supporter-card--${color}${supporter.featured ? ' supporter-card--featured' : ''}`;

    const badge = document.createElement('span');
    badge.className = 'supporter-badge';
    badge.setAttribute('aria-hidden', 'true');
    badge.innerHTML = supporter.featured ? CROWN_SVG : SUPPORTER_STAR_SVG;

    const meta = document.createElement('span');
    meta.className = 'supporter-meta';

    const name = document.createElement('span');
    name.className = 'supporter-name';
    name.textContent = supporter.name;
    meta.appendChild(name);

    if (supporter.note) {
      const note = document.createElement('span');
      note.className = 'supporter-note';
      note.textContent = supporter.note;
      meta.appendChild(note);
    }

    item.appendChild(badge);
    item.appendChild(meta);
    dom.supportersList.appendChild(item);
  });
}

function syncTurnTimerSetting() {
  const knockout = app.state.rules.matchFormat === 'knockout';
  const value = knockout ? String(turnLimitMs() / 1000) : String(app.state.rules.turnTimerSec ?? DEFAULT_RULES.turnTimerSec);
  for (const option of dom.optTurnTimer.options || []) {
    option.hidden = option.disabled = knockout ? option.value === '0' : option.value === '8';
  }
  if (dom.optTurnTimer.value !== value) dom.optTurnTimer.value = value;
  dom.optTurnTimer.disabled = !isAuthority();
}

function renderSettingsDialog() {
  syncTurnTimerSetting();
  updateToolbarButtons();
  const isActive = app.state.phase === 'playing' || app.state.phase === 'finished';
  dom.settingsMatchRules.hidden = !isActive;
  dom.settingsHistory.hidden = !isActive;
  if (isActive) {
    const r = app.state.rules;
    const parts = [
      FORMAT_NOTES[r.matchFormat] || FORMAT_NOTES.open,
      r.turnTimerSec > 0 ? `${r.turnTimerSec} seconds per turn.` : 'Relaxed: up to 2 minutes per turn.',
    ];
    if (r.captureToHome) parts.push('Capture a piece before going home.');
    if (r.teamMode) parts.push('Teams: Red and Yellow against Green and Blue.');
    if (r.firstWinnerEnds) parts.push('The match ends at first place.');
    if (r.tripleSixForfeit) parts.push('Three 6s in a row lose the turn.');
    const mode = MODES[r.matchFormat];
    dom.settingsRulesSummary.textContent = mode
      ? mode.name + '. ' + mode.note + (r.matchFormat === 'knockout' ? ' ' + turnLimitMs() / 1000 + 's rounds.' : ' ' + parts[1])
      : parts.join(' ');
  }
  const { games, wins, captures } = app.stats;
  dom.settingsStats.textContent = `Your record on this device: ${games} played, ${wins} won, ${captures} captured.`;
}

function announce(text) {
  if (!text) return;
  dom.liveAnnouncer.textContent = '';
  window.setTimeout(() => {
    dom.liveAnnouncer.textContent = text;
  }, 20);
}

function pushLog(message) {
  if (!message) return;
  if (app.moveHistory[0] === message) return;
  app.moveHistory.unshift(message);
  if (app.moveHistory.length > 30) {
    app.moveHistory.length = 30;
  }
}

function saveHostMatchSnapshot(state = app.state) {
  if (app.me.role !== ROLE.OWNER || app.mode !== 'f4t') return;
  if (state.phase !== 'playing') {
    clearHostMatchSnapshot();
    return;
  }
  writeJsonStorage(STORAGE_HOST_SNAPSHOT, {
    hostId: app.me.id,
    savedAt: Date.now(),
    sessionId: app.hostSessionId,
    state,
    moveHistory: app.moveHistory.slice(0, 30),
    rushEndsAt: app.rushEndsAt || 0,
    turnClock: app.turnClock,
  });
}

function clearHostMatchSnapshot() {
  try {
    window.localStorage.removeItem(STORAGE_HOST_SNAPSHOT);
  } catch {
    // Ignore storage restrictions.
  }
}

function tryRestoreHostMatchSnapshot(hostId) {
  if (app.restoredSnapshotChecked) return false;
  app.restoredSnapshotChecked = true;
  const snap = readJsonStorage(STORAGE_HOST_SNAPSHOT, null);
  if (!snap || typeof snap !== 'object') return false;
  if (String(snap.hostId || '') !== String(hostId)) return false;
  if (snap.state?.strategy && !snap.state.strategy.roundMoves) {
    clearHostMatchSnapshot();
    return false;
  }
  if (snap.state?.matchId) {
    app.lastHosted = { matchId: snap.state.matchId, hostEpoch: snap.state.hostEpoch || 0 };
    noteContactGap(Number(snap.savedAt) || 0, snap.state);
  }
  if (typeof snap.savedAt !== 'number' || Date.now() - snap.savedAt > HOST_SNAPSHOT_TTL_MS) {
    clearHostMatchSnapshot();
    return false;
  }
  const rules = snap.state?.rules;
  const usesRetiredRules = rules?.diceMode === 'director' || rules?.bountyEnabled ||
    rules?.mysteryTilesEnabled || rules?.greedPenaltyEnabled;
  if (!snap.state || snap.state.phase !== 'playing' || !snap.state.seats || usesRetiredRules) {
    clearHostMatchSnapshot();
    return false;
  }
  app.state = snap.state;
  app.moveHistory = Array.isArray(snap.moveHistory) ? snap.moveHistory.slice(0, 30) : [];
  app.botsEnabled = Boolean(snap.state.rules?.allowBots);
  app.displayDice = snap.state.dice || 0;
  app.rushEndsAt = Number(snap.rushEndsAt) || 0;
  app.consecutiveTimeouts = {};
  app.awayUntil = {};
  for (const color of COLORS) delete app.state.seats[color].away;
  // The host's own clock keeps running through a refresh. Guests could not act
  // while the host was gone, so their turn starts with full time again.
  const current = app.state.seats[app.state.currentColor];
  app.turnClock = (app.state.strategy || current?.ownerId === String(hostId)) && snap.turnClock ? snap.turnClock : null;
  if (snap.state.rules?.matchFormat === 'rush' && app.rushEndsAt) {
    startRushTimer(app.rushEndsAt);
  }
  showNotice('Resumed your match.', {
    tone: 'info',
    actionLabel: 'Back to lobby',
    onAction: performReturnToLobby,
  });
  return true;
}

function clearHelloRetryTimers() {
  if (!Array.isArray(app.helloRetryTimers) || app.helloRetryTimers.length === 0) return;
  for (const id of app.helloRetryTimers) {
    window.clearTimeout(id);
  }
  app.helloRetryTimers = [];
}

function requestResyncFromOwner({ retry = true, passive = false } = {}) {
  if (app.mode !== 'f4t' || isAuthority()) return;
  clearHelloRetryTimers();
  const sendHello = () => {
    if (app.mode !== 'f4t' || isAuthority() || app.ownerMissing) return;
    const ownerId = findOwnerId();
    if (ownerId) {
      bridge.sendTcp(ownerId, { type: passive ? 'STATE_REQUEST' : 'HELLO_REQUEST' });
    }
  };
  sendHello();
  if (retry) {
    for (const delay of [1800, 3800, 6500]) {
      app.helloRetryTimers.push(window.setTimeout(sendHello, delay));
    }
  }
}

function clearTimers() {
  clearHelloRetryTimers();
  app.diceRollToken += 1;
  app.rollingAnim = false;
  app.guestReceivedRollStart = false;
  dom.dieFace.classList.remove('is-rolling', 'is-waiting-roll');
  if (app.botTimer !== null) {
    window.clearTimeout(app.botTimer);
    app.botTimer = null;
  }
  if (app.autoMoveTimer !== null) {
    window.clearTimeout(app.autoMoveTimer);
    app.autoMoveTimer = null;
  }
  stopTurnTimer();
}

function cancelAnimations() {
  app.diceRollToken += 1;
  diceCanvas?.cancel();
  app.moveAnimToken += 1;
  app.rollingAnim = false;
  app.guestReceivedRollStart = false;
  app.guestSentRoll = false;
  app.bufferedRollAt = 0;
  app.deferredOwnerActions = [];
  clearRollRecoveryTimer();
  dom.dieFace.classList.remove('is-rolling', 'is-waiting-roll', 'is-six', 'is-miss');
  board.cancelAnimation();
}

function stopTurnTimer() {
  if (app.turnTimerInterval !== null) {
    window.clearInterval(app.turnTimerInterval);
    app.turnTimerInterval = null;
  }
  app.turnDeadline = 0;
  app.turnDurationMs = 0;
  app.lastTickSec = -1;
  app.turnTimerLastScale = '';
  app.turnTimerLastTier = '';
  dom.turnTimer.hidden = true;
  dom.turnTimer.classList.remove('is-warning', 'is-urgent');
  renderTurnReminders();
}

function secondsLeft() {
  return app.turnDeadline ? Math.max(0, Math.ceil((app.turnDeadline - Date.now()) / 1000)) : null;
}

// Keeps the running clock visible wherever the board is covered: Rules, Settings, minimized.
function renderTurnReminders() {
  const mine = isLocalUsersTurn();
  const sec = secondsLeft();
  const text = sec === null ? 'Your turn' : `Your turn: ${sec}s left`;
  for (const [bar, label] of [
    [dom.rulesTurn, dom.rulesTurnText],
    [dom.supportersTurn, dom.supportersTurnText],
    [dom.settingsTurn, dom.settingsTurnText],
  ]) {
    if (!bar || !label) continue;
    bar.hidden = !mine;
    label.textContent = mine ? text : '';
  }
  renderMinimized();
}

function updateTurnTimerBar() {
  if (!app.turnDeadline || !app.turnDurationMs) {
    if (app.turnTimerLastTier !== 'off') {
      app.turnTimerLastTier = 'off';
      app.turnTimerLastScale = '';
      dom.turnTimer.hidden = true;
      dom.boardMount?.classList?.remove('is-time-low');
      for (const ref of cornerPodRefs.values()) {
        ref.timerTrack.hidden = true;
        ref.timerTrack.classList.remove('is-warning', 'is-urgent');
        ref.pod.classList.remove('is-time-low');
      }
    }
    return;
  }
  const remainMs = Math.max(0, app.turnDeadline - Date.now());
  const remainSec = Math.ceil(remainMs / 1000);
  const pct = Math.max(0, Math.min(100, (remainMs / app.turnDurationMs) * 100));
  const scaleStr = `scaleX(${(pct / 100).toFixed(3)})`;
  const isWarn = remainSec <= 6 && remainSec > 3;
  const isUrgent = remainSec <= 3;
  const isLowTime = remainSec > 0 && remainSec <= 5;
  const activeColor = app.state.phase === 'playing' ? app.state.currentColor : null;
  const simultaneous = app.state.strategy?.simultaneous;
  const isPodsMode = app.state.phase === 'playing' && !(app.mode === 'f4t' && app.ownerMissing);
  const tierKey = `${simultaneous ? app.state.strategy.locked.join(',') : ''}:${activeColor || ''}:${isWarn ? 1 : 0}:${isUrgent ? 1 : 0}:${isLowTime ? 1 : 0}`;
  const tierChanged = tierKey !== app.turnTimerLastTier;
  const secChanged = app.turnTimerVal !== remainSec;
  const scaleChanged = scaleStr !== app.turnTimerLastScale;

  if (tierChanged) {
    app.turnTimerLastTier = tierKey;
    dom.turnTimer.hidden = false;
    dom.turnTimer.classList.toggle('is-warning', isWarn);
    dom.turnTimer.classList.toggle('is-urgent', isUrgent);
    dom.boardMount?.classList?.toggle('is-time-low', Boolean(activeColor && isLowTime));
    for (const [color, ref] of cornerPodRefs.entries()) {
      const show = simultaneous ? !app.state.strategy.out.includes(color) && !app.state.strategy.locked.includes(color) : color === activeColor;
      ref.timerTrack.hidden = !show;
      ref.pod.classList.toggle('is-time-low', show && isLowTime);
      ref.timerTrack.classList.toggle('is-warning', show && isWarn);
      ref.timerTrack.classList.toggle('is-urgent', show && isUrgent);
    }
  }
  if (secChanged) {
    app.turnTimerVal = remainSec;
    dom.turnTimerVal.textContent = remainSec + 's';
    renderTurnReminders();
  }
  if (scaleChanged || tierChanged) {
    app.turnTimerLastScale = scaleStr;
    if (!isPodsMode) dom.turnTimerFill.style.transform = scaleStr;
  }
  for (const ref of cornerPodRefs.values()) {
    if (ref.timerTrack.hidden) {
      if (tierChanged) ref.timerSec.textContent = '';
      continue;
    }
    if (secChanged || tierChanged) ref.timerSec.textContent = remainSec + 's';
    if (scaleChanged || tierChanged) ref.timerFill.style.transform = scaleStr;
  }

  if (remainSec > 0 && remainSec <= 5 && remainSec !== app.lastTickSec) {
    app.lastTickSec = remainSec;
    if (isLocalUsersTurn()) {
      sound.playTick(remainSec <= 3);
    }
  }

  if (remainMs <= 0) {
    if (isAuthority() && app.state.phase === 'playing' && (app.rollingAnim || board.isAnimating())) {
      return;
    }
    stopTurnTimer();
    if (app.state.phase !== 'playing') return;
    if (!isAuthority()) {
      // Allow the host to resolve the timeout before asking for a lost update.
      app.helloRetryTimers.push(window.setTimeout(() => {
        if (!app.turnDeadline && !app.rollingAnim && !board.isAnimating() && app.state.phase === 'playing') {
          requestResyncFromOwner({ passive: true });
        }
      }, 1200));
      return;
    }
    const color = app.state.currentColor;
    const seat = app.state.seats[color];
    if (app.state.strategy) {
      expireStrategyTurn();
      return;
    }
    if (seat?.away) {
      executeSkip(color);
      return;
    }
    app.consecutiveTimeouts[color] = (app.consecutiveTimeouts[color] || 0) + 1;
    if (
      app.mode === 'f4t' &&
      isBotsEnabled() &&
      seat?.type === 'human' &&
      seat.ownerId &&
      seat.ownerId !== app.me.id &&
      app.consecutiveTimeouts[color] >= 2
    ) {
      replaceSeatWithBot(color, { reason: 'AFK' });
      return;
    }
    if (app.state.turnPhase === 'roll') {
      board.showCallout('Time up. Rolled for them', 'miss');
      executeRoll();
    } else if (app.state.turnPhase === 'choose_die') {
      board.showCallout('Time up. Chose for them', 'miss');
      executeChooseDie(chooseBotDieOption(app.state));
    } else if (app.state.turnPhase === 'move') {
      const choice = chooseBotMove(app.state);
      if (choice !== null) {
        board.showCallout('Time up. Moved for them', 'miss');
        executeMove(choice);
      }
    }
  }
}

function clearRollRecoveryTimer() {
  app.guestDecisionPending = false;
  if (app.guestPreview) {
    app.guestPreview = null;
    app.diceRollToken += 1;
    diceCanvas?.cancel();
  }
  if (app.rollRecoveryTimer !== null) {
    window.clearTimeout(app.rollRecoveryTimer);
    app.rollRecoveryTimer = null;
  }
}

function startGuestRollRecovery() {
  clearRollRecoveryTimer();
  app.rollRecoveryTimer = window.setTimeout(() => {
    app.rollRecoveryTimer = null;
    clearRollRecoveryTimer();
    if (app.mode !== 'f4t' || isAuthority()) return;
    app.rollingAnim = false;
    app.guestReceivedRollStart = false;
    app.guestSentRoll = false;
    dom.dieFace.classList.remove('is-rolling', 'is-waiting-roll');
    renderAll();
    requestResyncFromOwner({ passive: true });
  }, 3500);
}

function turnLimitMs() {
  if (app.state.rules.matchFormat === 'knockout') return (app.state.rules.knockoutTimerSec || 12) * 1000;
  return (Number(app.state.rules.turnTimerSec) || RELAXED_TURN_SEC) * 1000;
}

/** Missed enough turns that the host may remove them. A relaxed turn is long, so one is enough. */
function isIdlePlayer(color) {
  return (app.consecutiveTimeouts[color] || 0) >= (Number(app.state.rules.turnTimerSec) > 0 ? 2 : 1);
}

function turnKey(state) {
  if (state.strategy) return state.matchId + '/' + state.rollCount;
  return [state.rollCount, state.skipCount || 0, state.turnPhase, state.currentColor, state.lastMove?.seq ?? 0].join(':');
}

// Host only. Returns the fixed deadline for this turn, creating it once. `capAt` bounds
// how far disconnects can stretch a turn, so leaving and rejoining cannot buy more time.
function resolveTurnDeadline(color, limitMs) {
  const now = Date.now();
  const key = turnKey(app.state);
  if (app.turnClock?.key !== key) {
    app.turnClock = {
      key,
      endsAt: limitMs ? now + limitMs : 0,
      capAt: limitMs ? now + limitMs + RECONNECT_GRACE_MS : 0,
    };
    saveHostMatchSnapshot();
  }
  const { endsAt, capAt } = app.turnClock;
  if (app.state.strategy || !app.state.seats[color].away) return endsAt;
  const until = app.awayUntil[color] || now;
  return capAt ? Math.min(until, capAt) : until;
}

/** Host: starts or resumes the clock for the current turn. Guests pass the deadline they were sent. */
function startTurnTimer(syncedDeadlineMs = 0) {
  stopTurnTimer();
  if (app.state.phase !== 'playing' || app.ownerMissing) return;
  if (app.rollingAnim || board.isAnimating()) return;
  const color = app.state.currentColor;
  const seat = app.state.seats[color];
  if (!seat || (seat.type !== 'human' && !app.state.strategy)) return;
  const limitMs = turnLimitMs();

  const deadline = isAuthority() ? resolveTurnDeadline(color, limitMs) : syncedDeadlineMs;
  if (!deadline) return;
  if (!isAuthority() && app.state.strategy) {
    // Retain the deadline if this guest takes over while the owner is away.
    app.turnClock = { key: turnKey(app.state), endsAt: deadline, capAt: deadline };
  }
  app.turnDeadline = deadline;
  app.turnDurationMs = seat.away && !app.state.strategy ? RECONNECT_GRACE_MS : Math.max(limitMs, 1);
  app.turnTimerVal = null;
  dom.turnTimerLabel.textContent = seat.away ? 'Reconnecting' : 'Time left';
  app.turnTimerInterval = window.setInterval(updateTurnTimerBar, 200);
  updateTurnTimerBar();
}

/** True on the one device that runs the match: the host, or the player covering for an absent host. */
function isAuthority() {
  return app.mode === 'f4t' && (app.me.role === ROLE.OWNER || (Boolean(app.actingHostId) && app.actingHostId === app.me.id));
}

function getOtherParticipants() {
  return app.participants.map((p) => p.id).filter((id) => id && id !== app.me.id);
}

function findOwnerId() {
  const owner = app.participants.find((p) => p.role === ROLE.OWNER);
  return owner ? owner.id : app.actingHostId;
}

/** Seated players still here, in turn order. The first one covers for an absent host. */
function getHostCandidates(state = app.state) {
  const presentIds = getPresentParticipantIds();
  return COLORS.map((c) => state.seats?.[c])
    .filter((seat) => seat?.type === 'human' && presentIds.has(seat.ownerId))
    .map((seat) => seat.ownerId);
}

/** Guests: notices the host leaving or returning, and who runs the match in between. */
function trackHostPresence() {
  const hasOwner = app.participants.some((p) => p.role === ROLE.OWNER);
  if (hasOwner) {
    if (app.takeoverTimer !== null) window.clearTimeout(app.takeoverTimer);
    app.takeoverTimer = null;
    if (app.hostGoneAt) app.hostBackAt = Date.now();
    app.hostGoneAt = 0;
    const wasActing = app.actingHostId === app.me.id;
    app.actingHostId = null;
    if (wasActing) handMatchBack();
    return;
  }
  if (!app.hostGoneAt) app.hostGoneAt = Date.now();
  if (app.actingHostId && !getPresentParticipantIds().has(app.actingHostId)) {
    app.actingHostId = null;
    app.hostGoneAt = Date.now();
  }
  if (!app.actingHostId) scheduleTakeover();
}

function scheduleTakeover() {
  if (app.takeoverTimer !== null || app.state.phase !== 'playing') return;
  const place = getHostCandidates().indexOf(app.me.id);
  if (place === -1) return;
  const dueAt = app.hostGoneAt + HOST_TAKEOVER_MS + place * HOST_TAKEOVER_STEP_MS;
  app.takeoverTimer = window.setTimeout(() => {
    app.takeoverTimer = null;
    if (app.ownerMissing && app.state.phase === 'playing') becomeActingHost();
  }, Math.max(0, dueAt - Date.now()));
}

function becomeActingHost() {
  cancelAnimations();
  app.actingHostId = app.me.id;
  app.ownerMissing = false;
  app.hostSessionId = `${app.hostSessionId}+`;
  app.state.hostEpoch = (app.state.hostEpoch || 0) + 1;
  app.state.seq += 1;
  app.botsEnabled = Boolean(app.state.rules.allowBots);
  app.consecutiveTimeouts = {};
  app.awayUntil = {};
  if (!app.state.strategy) app.turnClock = null;
  if (app.state.rules.matchFormat === 'rush') startRushTimer(Date.now() + Math.max(1, app.pausedRushMs));
  pushLog(`${getSeatName(COLORS.find((c) => app.state.seats[c].ownerId === app.me.id))} is running the match while the host is away.`);
  showNotice('The host is away, so your device is running the match. Keep Ludo Pro open.', { tone: 'info' });
  updateConnectionLabel();
  ensureStrategyAuthority();
  syncF4tPresenceAndSeats(); // Marks the host's own seat away, like anyone else who leaves
  broadcastState({ forceSync: true });
  renderAll();
  scheduleAutomation();
}

/** The covering player returns the match. Repeated, because the host may still be loading. */
function handMatchBack() {
  const owner = app.participants.find((p) => p.role === ROLE.OWNER);
  const { state } = app;
  const endsAt = state.strategy ? app.turnClock?.endsAt : 0;
  const message = {
    type: 'HOST_HANDBACK',
    state: { ...sanitizeStateForGuest(state) },
    history: app.moveHistory.slice(0, 30),
    rushLeftMs: state.rules?.matchFormat === 'rush' ? remainingMs(app.rushEndsAt) : 0,
  };
  cancelAnimations();
  clearTimers();
  stopRushTimer();
  app.deferredOwnerActions = [];
  app.syncedFromOwner = true;
  app.lastQueuedSyncSeq = -1;
  showNotice('');
  updateConnectionLabel();
  for (const delay of [0, 1000, 2500]) {
    window.setTimeout(() => {
      if (!isAuthority() && app.state.hostEpoch === state.hostEpoch) {
        bridge.sendTcp(owner.id, endsAt ? { ...message, turnLeftMs: remainingMs(endsAt) } : message);
      }
    }, delay);
  }
}

/** Host: a real absence, not a claim by a player, is what allows a newer match to be accepted. */
function noteContactGap(from, state = app.state) {
  if (Date.now() - from < HOST_TAKEOVER_MS - 5_000) return;
  app.contactGap = { until: Date.now() + 30_000, state: cloneState(state) };
}

/**
 * Checks a returned match against `ours`, the host's own last copy. Who may return it
 * is decided by our seats, never by the seats in the message.
 */
function isTrustedHandback(from, incoming, ours) {
  if (!incoming || typeof incoming !== 'object' || incoming.matchId !== ours?.matchId) return false;
  const ownsSeat = (id) => COLORS.some((c) => ours.seats?.[c]?.type === 'human' && ours.seats[c].ownerId === id);
  if (!ownsSeat(from)) return false;
  const areColors = (list) => Array.isArray(list) && new Set(list).size === list.length && list.every((c) => COLORS.includes(c));
  if (incoming.strategyPrivate || !!incoming.strategy !== !!ours.strategy) return false;
  if (incoming.strategy) {
    const g = incoming.strategy;
    if (g.pieces !== ours.strategy.pieces || g.arena !== ours.strategy.arena ||
        !areColors(g.tired) || !g.stars || !g.firstHome || !g.lastHit || !g.roundMoves || !g.kept || !areColors(g.hitColors) || !areColors(g.played) || !areColors(g.shields) || g.simultaneous !== ours.strategy.simultaneous ||
        ![52,28,16,8,4].includes(g.ring) || !g.blocked || !areColors(g.out) || !areColors(g.locked) || !areColors(g.penalties) ||
        !areColors(incoming.turnOrder) || !Number.isSafeInteger(incoming.rollCount) ||
        (incoming.phase === 'playing' && (incoming.turnPhase !== 'strategy' ||
          !incoming.turnOrder.includes(incoming.currentColor) || g.out.includes(incoming.currentColor))) ||
        ![g.hands, g.offers, g.allies, g.reveal].every(v => v && typeof v === 'object') ||
        !Object.values(g.hands).every(hand => Array.isArray(hand) && hand.length <= 6 && hand.every(n => NUMBERS.includes(n))) ||
        !Object.values(g.offers).every(c => COLORS.includes(c)) ||
        !Object.values(g.allies).every(p => COLORS.includes(p?.color))) return false;
  }
  return Number.isSafeInteger(incoming.hostEpoch) && Number.isSafeInteger(incoming.seq) &&
    ['lobby', 'playing', 'finished'].includes(incoming.phase) &&
    (incoming.turnPhase === 'strategy' ? Boolean(ours.strategy && incoming.strategy) :
      ['roll', 'choose_die', 'move'].includes(incoming.turnPhase)) &&
    COLORS.includes(incoming.currentColor) &&
    (!incoming.dice || [1, 2, 3, 4, 5, 6].includes(incoming.dice)) &&
    areColors(incoming.rankings) &&
    areColors(incoming.turnOrder) && incoming.turnOrder.every((c) => ours.turnOrder?.includes(c)) &&
    COLORS.every((c) => {
      const seat = incoming.seats?.[c];
      const tokens = incoming.tokens?.[c];
      if (!Array.isArray(tokens) || tokens.length !== 4) return false;
      if (!tokens.every((t) => Number.isInteger(t) && t >= -1 && t <= FINISH_POS)) return false;
      if (seat?.type === 'human') return ownsSeat(seat.ownerId) || app.participants.some((p) => p.id === seat.ownerId);
      return seat?.type === 'bot' || seat?.type === 'empty';
    });
}

function acceptHandback(from, msg) {
  const incoming = msg.state;
  if (!app.contactGap || Date.now() > app.contactGap.until) return;
  const ours = app.contactGap.state;
  if (!isTrustedHandback(from, incoming, ours)) return;
  const mine = app.lastHosted;
  if (!mine || incoming.matchId !== mine.matchId || !(incoming.hostEpoch > (mine.hostEpoch || 0))) return;
  app.contactGap = null;
  cancelAnimations();
  clearTimers();
  stopRushTimer();
  app.state = incoming;
  app.state.rules = ours.rules; // The host's settings, whatever the message says
  app.state.sprintPieces = ours.sprintPieces;
  app.moveHistory = Array.isArray(msg.history) ? msg.history.slice(0, 30) : [];
  app.botsEnabled = Boolean(incoming.rules?.allowBots);
  app.hostSessionId = `${app.hostSessionId}+`;
  app.consecutiveTimeouts = {};
  app.awayUntil = {};
  app.turnClock = null;
  if (incoming.strategy && incoming.phase === 'playing' && Number.isFinite(msg.turnLeftMs)) {
    const endsAt = Date.now() + Math.max(0, Math.min(msg.turnLeftMs, turnLimitMs()));
    app.turnClock = { key: turnKey(incoming), endsAt, capAt: endsAt };
  }
  app.displayDice = incoming.dice || 0;
  app.state.seq += 1;
  for (const color of COLORS) {
    const seat = incoming.seats[color];
    if (seat.ownerId === app.me.id) delete seat.away;
    if (seat.away) app.awayUntil[color] = Date.now();
    if (seat.type === 'bot' && seat.replacedOwnerId === app.me.id) reclaimSeatFromBot(color, app.me.id);
  }
  if (incoming.phase === 'playing' && incoming.rules?.matchFormat === 'rush') {
    startRushTimer(Date.now() + Math.max(1, Number(msg.rushLeftMs) || 0));
  }
  app.lastHosted = { matchId: incoming.matchId, hostEpoch: incoming.hostEpoch };
  showNotice('Welcome back. The match carried on while you were away.', { tone: 'info' });
  ensureStrategyAuthority();
  pushLog('The host is back.');
  syncF4tPresenceAndSeats();
  broadcastState({ forceSync: true });
  renderAll();
  scheduleAutomation();
}

function sanitizeStateForGuest(state, recipient) {
  if (!state || typeof state !== 'object') return state;
  const { diceBags, director, strategyPrivate, myTarget, myPick, ...publicState } = state;
  if (strategyPrivate && recipient) Object.assign(publicState, privateView(state, recipient));
  return publicState;
}

function stopRushTimer() {
  if (app.rushTimerInterval !== null) {
    window.clearInterval(app.rushTimerInterval);
    app.rushTimerInterval = null;
  }
  app.rushEndsAt = 0;
  app.rushTickAt = 0;
  app.rushLastSec = -1;
  app.rushLastDouble = false;
  app.rushLastRoundText = false;
  app.rushLastUrgent = null;
  dom.rushClock.hidden = true;
  dom.rushClock.classList.remove('is-urgent');
}

/** True while one player has used up their share of match time on a single decision. */
function isRushClockWaiting() {
  if (!app.turnDeadline || app.rollingAnim || board.isAnimating()) return false;
  const usedMs = app.turnDurationMs - (app.turnDeadline - Date.now());
  return usedMs > RUSH_FREE_DECISION_MS;
}

function updateRushClockDisplay() {
  if (app.state.phase !== 'playing' || app.state.rules?.matchFormat !== 'rush' || !app.rushEndsAt) {
    dom.rushClock.hidden = true;
    return;
  }
  const now = Date.now();
  if (app.rushTickAt && isRushClockWaiting()) app.rushEndsAt += now - app.rushTickAt;
  app.rushTickAt = now;
  const remainMs = Math.max(0, app.rushEndsAt - now);
  const remainSec = Math.ceil(remainMs / 1000);
  const isDouble = Boolean(app.state.rushDoublePoints);
  const isLastRound = Boolean(app.state.rushLastRound);
  const isUrgent = remainSec <= 60;
  dom.rushClock.hidden = false;
  if (
    remainSec !== app.rushLastSec ||
    isDouble !== app.rushLastDouble ||
    isLastRound !== app.rushLastRoundText
  ) {
    app.rushLastSec = remainSec;
    app.rushLastDouble = isDouble;
    app.rushLastRoundText = isLastRound;
    if (isLastRound) {
      dom.rushClockVal.textContent = 'Last round';
    } else {
      const mins = Math.floor(remainSec / 60);
      const secs = remainSec % 60;
      dom.rushClockVal.textContent = isDouble
        ? `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')} 2x`
        : `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    }
  }
  if (isUrgent !== app.rushLastUrgent) {
    app.rushLastUrgent = isUrgent;
    dom.rushClock.classList.toggle('is-urgent', isUrgent);
  }

  if (remainSec <= 60 && remainMs > 0 && isAuthority() && !app.state.rushDoublePoints) {
    app.state.rushDoublePoints = true;
    app.state.seq += 1;
    board.showCallout('Final minute! 2x points', 'six');
    pushLog('Final minute: points count double.');
    announce('Final minute started: double points.');
    broadcastState();
  }

  if (remainMs <= 0 && isAuthority() && !app.rollingAnim && !board.isAnimating()) {
    // Finish the round first, so everyone has had the same number of turns.
    const canSomeonePlay = app.state.turnOrder.some((c) => !app.state.rankings.includes(c) && !app.state.seats[c].away);
    if (app.state.roundStart === false && canSomeonePlay) {
      if (app.state.rushLastRound) return;
      app.state.rushLastRound = true;
      app.state.seq += 1;
      dom.rushClockVal.textContent = 'Last round';
      board.showCallout('Last round', 'six');
      pushLog('Time is up. The match ends when this round does.');
      announce('Time is up. The match ends when this round does.');
      broadcastState();
      return;
    }
    clearTimers();
    stopRushTimer();
    const ended = finishRushMatch(app.state);
    if (!ended.error) {
      app.state = ended.state;
      app.displayDice = 0;
      pushLog(ended.event ? ended.event.message : '');
      announce(ended.event ? ended.event.message : '');
      sound.playVictory();
      broadcastState();
      renderAll();
    }
  }
}

function startRushTimer(syncedRushEndsAt = 0) {
  if (app.state.phase !== 'playing' || app.state.rules?.matchFormat !== 'rush' || app.ownerMissing) {
    stopRushTimer();
    return;
  }
  if (syncedRushEndsAt > Date.now()) {
    app.rushEndsAt = syncedRushEndsAt;
  } else if (isAuthority() && !app.rushEndsAt) {
    app.rushEndsAt = Date.now() + RUSH_DURATION_SEC * 1000;
  } else if (!app.rushEndsAt) {
    if (!app.state.rushLastRound) return;
    app.rushEndsAt = Date.now(); // Joined during the last round
  }
  updateRushClockDisplay();
  if (app.rushTimerInterval === null) {
    app.rushTimerInterval = window.setInterval(updateRushClockDisplay, 250);
  }
}

function remainingMs(deadline) {
  return deadline > Date.now() ? deadline - Date.now() : 0;
}

function updateChampionFromFinishedState(state) {
  if (!isAuthority() || !state || state.phase !== 'finished') return;
  if (app.lastChampionSeq === state.seq) return;
  app.lastChampionSeq = state.seq;
  const winnerColor = state.strategy?.winners?.length > 1 ? null : state.rankings?.[0];
  const winnerSeat = winnerColor ? state.seats?.[winnerColor] : null;
  if (winnerSeat?.type === 'human' && winnerSeat.ownerId) {
    if (app.champion.ownerId === winnerSeat.ownerId) {
      app.champion = { ownerId: winnerSeat.ownerId, streak: (app.champion.streak || 1) + 1 };
    } else {
      app.champion = { ownerId: winnerSeat.ownerId, streak: 1 };
    }
  } else {
    app.champion = { ownerId: null, streak: 0 };
  }
}

function buildSyncMessage(forceSync, recipient) {
  updateChampionFromFinishedState(app.state);
  return {
    type: 'STATE_SYNC',
    sessionId: app.hostSessionId,
    forceSync: Boolean(forceSync),
    state: sanitizeStateForGuest(app.state, recipient),
    history: app.moveHistory.slice(0, 30),
    turnLeftMs: remainingMs(app.turnDeadline),
    rushLeftMs: app.state.phase === 'playing' && app.state.rules?.matchFormat === 'rush' ? remainingMs(app.rushEndsAt) : 0,
    champion: { ownerId: app.champion.ownerId || null, streak: Number(app.champion.streak) || 0 },
  };
}

function broadcastState({ forceSync = false, targetIds = null } = {}) {
  if (app.mode !== 'f4t' || !isAuthority()) return;
  saveHostMatchSnapshot();
  const targets = Array.isArray(targetIds) ? targetIds.filter((id) => id && id !== app.me.id) : getOtherParticipants();
  if (targets.length === 0) return;
  if (app.state.strategyPrivate && app.state.strategy.simultaneous) {
    for (const id of targets) bridge.sendTcp(id, buildSyncMessage(forceSync, id));
  } else bridge.sendTcp(targets, buildSyncMessage(forceSync));
}

function broadcastTurnTimer() {
  if (app.mode !== 'f4t' || !isAuthority()) return;
  if (app.state.phase !== 'playing' || app.turnDeadline <= Date.now()) return;
  const targets = getOtherParticipants();
  if (targets.length === 0) return;
  bridge.sendTcp(targets, {
    type: 'TURN_TIMER',
    seq: app.state.seq,
    turnLeftMs: remainingMs(app.turnDeadline),
  });
}

function getProfileElement(type, id, styleKey) {
  const isMine = type === 'name' && app.mode === 'f4t' && Boolean(app.me?.id) && id === app.me.id;
  const cacheKey = `${type}:${id}:${app.theme}:${styleKey}${isMine ? ':mine' : ''}`;
  if (iframeCache.has(cacheKey)) {
    return iframeCache.get(cacheKey);
  }
  const isCorner = styleKey === 'corner';
  const isPod = styleKey === 'pod';
  const isTurn = styleKey === 'turn';
  const color = isMine
    ? isCorner || darkTheme(app.theme)
      ? '#5CE1E6'
      : '#0A6E75'
    : isCorner
      ? '#FFFFFF'
      : darkTheme(app.theme)
        ? '#F5F2F0'
        : '#16202E';
  const isVictory = styleKey === 'victory';
  const isWaiting = styleKey === 'waiting';
  const avatarPx = isVictory ? '80px' : isPod ? '44px' : isWaiting ? '24px' : '28px';
  const node =
    type === 'avatar'
      ? bridge.createClientIframe('avatar', id, { width: avatarPx, height: avatarPx })
      : bridge.createClientIframe('name', id, {
          fontSize: isTurn ? '18px' : isCorner || isPod ? '13px' : isWaiting ? '12px' : '13px',
          fontWeight: isCorner || isMine ? '800' : isTurn || isPod ? '700' : '600',
          color,
          lineHeight: isTurn ? '24px' : isCorner || isPod ? '18px' : isWaiting ? '16px' : '20px',
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          maxWidth: isTurn ? '190px' : isPod ? '128px' : isCorner ? '108px' : isWaiting ? '110px' : '140px',
        });
  iframeCache.set(cacheKey, node);
  return node;
}

function sanitizeSeatLabel(raw) {
  if (typeof raw !== 'string') return '';
  return raw.replace(/\s+/g, ' ').trim().slice(0, 16);
}

function getSeatName(color) {
  const seat = app.state.seats[color];
  const custom = sanitizeSeatLabel(seat?.label);
  return custom || COLOR_META[color].name;
}

function seatDisplayName(color) {
  const seat = app.state.seats[color];
  const base = getSeatName(color);
  if (seat.type === 'empty') return `${COLOR_META[color].name} (Open)`;
  if (seat.type === 'bot') return sanitizeSeatLabel(seat.label) || `${COLOR_META[color].name} bot`;
  if (seat.ownerId === app.me.id) return `${base} (You)`;
  return base;
}

function isLocalUsersTurn() {
  if (app.state.phase !== 'playing') return false;
  if (app.ownerMissing) return false;
  if (app.state.strategy?.simultaneous) {
    const c = seatFor(app.state, app.me.id);
    return !!c && !app.state.strategy.out.includes(c) && !app.state.strategy.locked.includes(c);
  }
  const seat = app.state.seats[app.state.currentColor];
  if (!seat || seat.type !== 'human') return false;
  return seat.ownerId === app.me.id;
}

function playEventSound(ev, { skipRollFeedback = false } = {}) {
  if (!ev) return;
  switch (ev.type) {
    case 'capture':
      sound.playCapture(ev.captureStreak || 1, ev.captureLevel || 1);
      break;
    case 'safe':
      sound.playSafe();
      break;
    case 'home':
    case 'player_finished':
      sound.playHome();
      break;
    case 'match_finished':
      sound.playVictory();
      break;
    case 'triple_six':
      if (!skipRollFeedback) sound.playForfeit();
      break;
    case 'no_moves':
      if (ev.nearMiss) {
        if (!skipRollFeedback) sound.playNearMiss();
      }
      break;
    case 'rolled':
      if (ev.nearMiss && !skipRollFeedback) sound.playNearMiss();
      break;
    case 'moved':
      if (ev.leadChanged) sound.playLeadChange();
      break;
    default:
      break;
  }
}

function showNotice(
  text,
  { isError = false, tone = '', dismissible = true, actionLabel = '', onAction = null } = {}
) {
  if (!text) {
    dom.noticeBanner.hidden = true;
    dom.noticeBanner.classList.remove('is-error', 'is-info');
    if (dom.noticeDismiss) dom.noticeDismiss.hidden = true;
    app.lastNoticeAction = null;
    return;
  }
  const effectiveTone = tone || (isError ? 'error' : 'warn');
  dom.noticeText.textContent = text;
  dom.noticeBanner.classList.toggle('is-error', effectiveTone === 'error');
  dom.noticeBanner.classList.toggle('is-info', effectiveTone === 'info');
  if (actionLabel && typeof onAction === 'function') {
    dom.noticeAction.textContent = actionLabel;
    dom.noticeAction.hidden = false;
    app.lastNoticeAction = onAction;
  } else {
    dom.noticeAction.hidden = true;
    app.lastNoticeAction = null;
  }
  if (dom.noticeDismiss) {
    dom.noticeDismiss.hidden = !dismissible;
  }
  dom.noticeBanner.hidden = false;
}

function showLobbyError(msg) {
  if (!msg) {
    dom.lobbyError.hidden = true;
    dom.lobbyError.textContent = '';
    return;
  }
  dom.lobbyError.textContent = msg;
  dom.lobbyError.hidden = false;
}

const POV_BASE_ROTATION = {
  ruby: 3,
  emerald: 2,
  saffron: 1,
  sapphire: 0,
};

function getPovColor() {
  const mine = COLORS.find((c) => {
    const s = app.state.seats[c];
    return (s.type === 'human' && s.ownerId === app.me.id) || s.replacedOwnerId === app.me.id;
  });
  return mine || 'ruby';
}

function getEffectiveBoardRotation() {
  const base = POV_BASE_ROTATION[getPovColor()] ?? 3;
  return (((base + app.rotationOffset) % 4) + 4) % 4;
}

function shortCornerSeatLabel(color) {
  const seat = app.state.seats[color];
  const meta = COLOR_META[color];
  if (!seat || seat.type === 'empty') return meta.name;
  const custom = sanitizeSeatLabel(seat.label);
  if (custom) return custom;
  if (seat.type === 'bot') return `${meta.name} Bot`;
  if (app.mode === 'f4t' && seat.ownerId === app.me.id) return 'You';
  return meta.name;
}

function getCornerSeatLabelNode(color) {
  const seat = app.state.seats[color];
  if (!seat || seat.type !== 'human' || app.mode !== 'f4t' || !seat.ownerId) return null;
  if (sanitizeSeatLabel(seat.label)) return null;
  return getProfileElement('name', seat.ownerId, 'corner');
}

function isSeatChampion(color) {
  const seat = app.state.seats[color];
  return Boolean(
    seat &&
    seat.type === 'human' &&
    seat.ownerId &&
    app.champion.ownerId &&
    seat.ownerId === app.champion.ownerId
  );
}

const board = createBoardRenderer(
  dom.boardMount,
  (tokenIndex) => {
    if (app.state.strategy) playSelectedPiece(tokenIndex);
    else handleMoveRequest(tokenIndex);
  },
  {
    getSeatLabel: shortCornerSeatLabel,
    getSeatLabelNode: getCornerSeatLabelNode,
    getCornerCrownSvg: (color) => (isSeatChampion(color) ? CROWN_SVG : ''),
    isSeatMine: (color) => {
      const seat = app.state.seats[color];
      return Boolean(app.mode === 'f4t' && app.me?.id && seat?.type === 'human' && seat.ownerId === app.me.id);
    },
  }
);

function syncNormalizedParticipants() {
  const seen = new Set();
  const list = [];
  for (const raw of app.rawParticipants) {
    if (!raw || raw.id === undefined || raw.id === null) continue;
    const id = String(raw.id);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    list.push({ ...raw, id, role: raw.role || ROLE.GUEST });
  }
  if (app.mode === 'f4t' && app.meReceived && app.me.id) {
    const myId = String(app.me.id);
    if (!seen.has(myId)) {
      list.unshift({ id: myId, role: app.me.role || ROLE.OWNER });
    }
  }
  app.participants = list;
  pruneIframeCache();
}

function pruneIframeCache() {
  if (iframeCache.size === 0) return;
  const keepIds = getPresentParticipantIds();
  for (const c of COLORS) {
    const seat = app.state.seats[c];
    if (seat?.ownerId) keepIds.add(seat.ownerId);
    if (seat?.replacedOwnerId) keepIds.add(seat.replacedOwnerId);
  }
  if (app.champion?.ownerId) keepIds.add(app.champion.ownerId);
  for (const key of [...iframeCache.keys()]) {
    const parts = key.split(':');
    const id = parts[1];
    if (id && !keepIds.has(id)) {
      iframeCache.delete(key);
    }
  }
}

function getPresentParticipantIds() {
  const presentIds = new Set(app.participants.map((p) => p.id));
  if (app.mode === 'f4t' && app.meReceived && app.me.id) {
    presentIds.add(String(app.me.id));
  }
  return presentIds;
}

function autoSeatNewParticipants() {
  if (!isAuthority() || app.mode !== 'f4t' || !app.meReceived || app.state.phase !== 'lobby') return false;
  if (app.state.rules?.seatsLocked) return false;
  const seated = new Set();
  for (const c of COLORS) {
    const seat = app.state.seats[c];
    if (seat.type === 'human' && seat.ownerId) {
      seated.add(seat.ownerId);
    }
  }
  const preferredOrder = ['ruby', 'saffron', 'emerald', 'sapphire'];
  let seatedAny = false;
  for (const p of app.participants) {
    if (!p || typeof p.id !== 'string') continue;
    if (seated.has(p.id) || app.declinedAutoSeatIds.has(p.id)) continue;
    const openColor =
      preferredOrder.find((c) => app.state.seats[c].type === 'empty') ||
      (app.autoDefaultBotColor && app.state.seats[app.autoDefaultBotColor]?.type === 'bot' ? app.autoDefaultBotColor : null);
    if (!openColor) break;
    if (app.autoDefaultBotColor === openColor) {
      app.autoDefaultBotColor = null;
    }
    const seat = app.state.seats[openColor];
    seat.type = 'human';
    seat.ownerId = p.id;
    seat.ready = false;
    seat.replacedOwnerId = null;
    seated.add(p.id);
    seatedAny = true;
  }
  if (seatedAny) {
    clearDefaultBotIfMultiPlayer();
  }
  return seatedAny;
}

function pruneDepartedSeats(state) {
  if (app.mode !== 'f4t') return false;
  const presentIds = getPresentParticipantIds();
  for (const declinedId of [...app.declinedAutoSeatIds]) {
    if (!presentIds.has(declinedId)) {
      app.declinedAutoSeatIds.delete(declinedId);
    }
  }
  let changed = false;
  for (const color of COLORS) {
    const seat = state.seats[color];
    if (seat.type === 'human' && seat.ownerId && seat.ownerId !== app.me.id && !presentIds.has(seat.ownerId)) {
      seat.type = 'empty';
      seat.ownerId = null;
      changed = true;
    }
  }
  return changed;
}

function syncF4tPresenceAndSeats() {
  if (app.mode !== 'f4t' || !app.meReceived) return;
  if (app.me.role === ROLE.GUEST && app.participantsReceived) trackHostPresence();
  const presentIds = getPresentParticipantIds();
  if (isAuthority()) {
    let changed = false;
    let departed = false;
    const rejoinedIds = [];
    if (app.state.phase === 'lobby') {
      departed = pruneDepartedSeats(app.state);
      changed = departed;
      if (autoSeatNewParticipants()) {
        changed = true;
      }
      if (clearDefaultBotIfMultiPlayer()) {
        changed = true;
      }
    } else if (app.state.phase === 'playing' && app.participantsReceived) {
      let reclaimedAny = false;
      for (const color of COLORS) {
        const seat = app.state.seats[color];
        if (!seat) continue;
        if (seat.type === 'human' && seat.ownerId && seat.ownerId !== app.me.id) {
          const here = presentIds.has(seat.ownerId);
          if (!here && !seat.away) {
            markSeatAway(color);
            changed = true;
          } else if (here && seat.away) {
            markSeatBack(color);
            rejoinedIds.push(seat.ownerId);
            changed = true;
          }
        } else if (seat.type === 'bot' && seat.replacedOwnerId && seat.replacedOwnerId !== app.me.id) {
          if (presentIds.has(seat.replacedOwnerId) && !app.lastPresentIds.has(seat.replacedOwnerId)) {
            reclaimSeatFromBot(color, seat.replacedOwnerId);
            rejoinedIds.push(seat.replacedOwnerId);
            reclaimedAny = true;
          }
        }
      }
      if (reclaimedAny && !changed) {
        app.lastPresentIds = new Set(presentIds);
        if (rejoinedIds.length > 0) {
          broadcastState({ forceSync: true, targetIds: rejoinedIds });
        }
        return;
      }
    }
    const prevPresentIds = app.lastPresentIds;
    const newIds = [...presentIds].filter((id) => !prevPresentIds.has(id));
    app.lastPresentIds = new Set(presentIds);
    if (changed) {
      app.state.seq += 1;
      if (departed) {
        pushLog('A player left. Their seat is open.');
      }
      if (app.state.phase === 'playing') scheduleAutomation();
      broadcastState();
    } else if (newIds.length > 0) {
      broadcastState({ targetIds: newIds });
    }
    if (rejoinedIds.length > 0) {
      broadcastState({ forceSync: true, targetIds: rejoinedIds });
    }
    return;
  }
  app.lastPresentIds = new Set(presentIds);
  if (app.me.role === ROLE.GUEST && app.participantsReceived) {
    const wasOwnerMissing = app.ownerMissing;
    app.ownerMissing = !findOwnerId();
    if (app.ownerMissing) {
      if (wasOwnerMissing) return;
      app.pausedRushMs = remainingMs(app.rushEndsAt);
      clearHelloRetryTimers();
      clearRollRecoveryTimer();
      stopTurnTimer();
      stopRushTimer();
      app.rollingAnim = false;
      app.guestReceivedRollStart = false;
      app.guestSentRoll = false;
      dom.dieFace.classList.remove('is-rolling', 'is-waiting-roll');
      app.lastQueuedSyncSeq = -1;
      app.lastQueuedSyncPhase = '';
      showNotice('');
      announce('The host left. Waiting for them to come back.');
    } else if (wasOwnerMissing) {
      showNotice('');
      requestResyncFromOwner({ retry: true });
    }
  }
}

function markSeatAway(color) {
  const name = COLOR_META[color].name;
  app.state.seats[color].away = true;
  app.awayUntil[color] = Date.now() + RECONNECT_GRACE_MS;
  pushLog(`${name} lost connection.`);
  announce(`${name} lost connection.`);
}

function markSeatBack(color) {
  const name = COLOR_META[color].name;
  delete app.state.seats[color].away;
  delete app.awayUntil[color];
  app.consecutiveTimeouts[color] = 0;
  const clock = app.turnClock;
  if (!app.state.strategy && app.state.currentColor === color && clock?.endsAt && clock.key === turnKey(app.state)) {
    clock.endsAt = Math.min(Math.max(clock.endsAt, Date.now() + REJOIN_MIN_MS), clock.capAt);
  }
  pushLog(`${name} is back.`);
  board.showCallout(`${name} is back`, 'safe');
}

/** Between matches: clears per-match flags and gives bot-covered seats back to players still here. */
function resetMatchSeatFlags() {
  const presentIds = getPresentParticipantIds();
  app.awayUntil = {};
  app.turnClock = null;
  app.rematchReady.clear();
  for (const color of COLORS) {
    const seat = app.state.seats[color];
    if (seat.type === 'bot' && presentIds.has(seat.replacedOwnerId)) {
      seat.type = 'human';
      seat.ownerId = seat.replacedOwnerId;
    }
    seat.ready = false;
    seat.replacedOwnerId = null;
    delete seat.away;
  }
}

function executeSkip(color) {
  if (!isAuthority() || app.rollingAnim || board.isAnimating()) return;
  if (app.state.currentColor !== color || !app.state.seats[color]?.away) return;
  const activeUnfinished = app.state.turnOrder.filter(
    (c) => !app.state.rankings.includes(c) && !app.state.seats[c]?.away
  );
  if (
    !app.state.rules?.teamMode &&
    (activeUnfinished.length === 0 || (app.state.rankings.length > 0 && activeUnfinished.length <= 1))
  ) {
    finishForInactivity();
    return;
  }
  clearTimers();
  const res = skipTurn(app.state);
  if (res.error) return;
  app.state = res.state;
  app.displayDice = 0;
  pushLog(res.event.message);
  announce(res.event.message);
  renderAll();
  scheduleAutomation();
  broadcastState();
}

/** 2v2: a bot plays on for someone who leaves, so their teammate does not lose with them. */
function coverForTeammate(color) {
  const partner = app.state.seats[TEAM_PARTNER[color]];
  if (!app.state.rules.teamMode || partner?.type !== 'human' || partner.away) return false;
  const seat = app.state.seats[color];
  delete seat.away;
  delete app.awayUntil[color];
  replaceSeatWithBot(color, { reason: 'teammate' });
  seat.replacedOwnerId = null; // They chose to go, or were removed, so the seat is not held for them
  broadcastState({ forceSync: true });
  return true;
}

function executeRemovePlayer(color, { reason = 'removed' } = {}) {
  if (!isAuthority() || app.state.phase !== 'playing') return;
  // Let a roll or move in progress finish first; it belongs to the current state.
  if (app.rollingAnim || board.isAnimating()) {
    enqueueDeferredOwnerAction(() => executeRemovePlayer(color, { reason }));
    return;
  }
  const seat = app.state.seats[color];
  const ownerId = seat?.ownerId;
  const name = getSeatName(color);
  if (reason === 'removed' && ownerId) app.removedIds.add(ownerId);
  if (coverForTeammate(color)) {
    if (reason === 'left' && ownerId !== app.me.id) app.declinedAutoSeatIds.add(ownerId);
    return;
  }
  const res = app.state.strategy ? removeStrategySeat(app.state, color) : removePlayer(app.state, color);
  if (res.error) return;
  clearTimers();
  if (ownerId) {
    delete app.awayUntil[color];
    if (reason === 'left' && ownerId !== app.me.id) {
      app.declinedAutoSeatIds.add(ownerId);
    }
  }
  if (reason === 'left' && res.event.type === 'player_removed') {
    res.event.message = `${name} left the match.`;
    res.state.lastEvent = res.event;
  }
  app.state = res.state;
  app.displayDice = 0;
  pushLog(res.event.message);
  announce(res.event.message);
  if (res.event.type === 'match_finished') sound.playVictory();
  renderAll();
  scheduleAutomation();
  broadcastState();
}

function clearDefaultBotIfMultiPlayer() {
  if (app.state.phase !== 'lobby' || !app.autoDefaultBotColor) return false;
  const botColor = app.autoDefaultBotColor;
  const seat = app.state.seats[botColor];
  if (!seat || seat.type !== 'bot') {
    app.autoDefaultBotColor = null;
    return false;
  }
  let humanCount = 0;
  for (const color of COLORS) {
    if (app.state.seats[color].type === 'human') humanCount += 1;
  }
  const hasMultiplePlayers =
    humanCount >= 2 || (app.mode === 'f4t' && app.participants.length >= 2);
  if (!hasMultiplePlayers) return false;
  seat.type = 'empty';
  seat.ownerId = null;
  seat.ready = false;
  seat.replacedOwnerId = null;
  app.autoDefaultBotColor = null;
  return true;
}

const bridge = createFree4TalkBridge({
  onMe(me) {
    const prevRole = app.me.role;
    const wasConnectedF4t = app.mode === 'f4t';
    const wasOwnerMissing = app.ownerMissing;
    app.me = { id: String(me.id), role: me.role || ROLE.GUEST };
    app.meReceived = true;
    app.mode = 'f4t';
    app.ownerMissing = false;
    syncNormalizedParticipants();
    if (wasOwnerMissing || me.role === ROLE.OWNER) {
      showNotice('');
    }
    if (me.role === ROLE.OWNER) ensureStrategyAuthority();
    if (me.role === ROLE.OWNER && app.state.seats.ruby.ownerId === 'local-owner') {
      if (!tryRestoreHostMatchSnapshot(app.me.id)) {
        app.botsEnabled = false;
        app.declinedAutoSeatIds.clear();
        applySavedRulesToLobby(app.state);
        app.state.rules.allowBots = false;
        app.state.seats.ruby.ownerId = app.me.id;
        app.state.seats.ruby.type = 'human';
        app.state.seats.saffron.type = 'empty';
        app.state.seats.saffron.ownerId = null;
        app.state.seats.saffron.label = '';
        app.autoDefaultBotColor = null;
        app.state.seq += 1;
      }
    } else if (me.role === ROLE.GUEST && !app.syncedFromOwner) {
      // Clear local preview seat IDs so guests see waiting state until OWNER sync arrives.
      app.state.seats.ruby.type = 'empty';
      app.state.seats.ruby.ownerId = null;
      app.state.seats.saffron.type = 'empty';
      app.state.seats.saffron.ownerId = null;
      app.autoDefaultBotColor = null;
    }
    updateConnectionLabel();
    syncF4tPresenceAndSeats();
    if (app.readyPending) {
      app.readyPending = false;
      if (app.me.role === ROLE.OWNER) {
        broadcastState({ forceSync: true });
      } else {
        requestResyncFromOwner({ retry: true });
      }
      scheduleAutomation();
    }
    renderAll();
    // If Free4Talk promotes a guest to OWNER mid-match, resume authority cleanly.
    if (wasConnectedF4t && prevRole === ROLE.GUEST && me.role === ROLE.OWNER && app.state.phase === 'playing') {
      clearRollRecoveryTimer();
      app.rollingAnim = false;
      app.guestReceivedRollStart = false;
      app.guestSentRoll = false;
      dom.dieFace.classList.remove('is-rolling', 'is-waiting-roll');
      scheduleAutomation();
      broadcastState();
    }
  },

  onParticipantList(list) {
    // Losing everyone at once, or being missing from the list, means this device dropped out.
    if (app.me.role === ROLE.OWNER && app.state.phase === 'playing') {
      const ids = (Array.isArray(list) ? list : []).map((p) => String(p?.id));
      const isAlone = !ids.includes(app.me.id) || ids.length < 2;
      if (isAlone) app.aloneSince ||= Date.now();
      else if (app.aloneSince) {
        noteContactGap(app.aloneSince);
        app.aloneSince = 0;
      }
    }
    const prevKey = app.participants.map((p) => `${p.id}:${p.role}`).join('|');
    const wasReceived = app.participantsReceived;
    app.rawParticipants = Array.isArray(list) ? list : [];
    app.participantsReceived = true;
    syncNormalizedParticipants();
    const nextKey = app.participants.map((p) => `${p.id}:${p.role}`).join('|');
    if (wasReceived && prevKey === nextKey) {
      return;
    }
    syncF4tPresenceAndSeats();
    renderAll();
  },

  onDisplayMode(displayMode) {
    app.displayMode = displayMode;
    const isMin = displayMode === DISPLAY_MODE.MINIMIZED;
    document.body.classList.toggle('is-minimized', isMin);
    dom.minimizedView.hidden = !isMin;
    sound.setMinimizedMuted(isMin);
    if (isMin) {
      if (dom.rulesDialog.open) dom.rulesDialog.close();
      if (dom.supportersDialog?.open) dom.supportersDialog.close();
      if (dom.settingsDialog.open) dom.settingsDialog.close();
      if (dom.victoryDialog.open) dom.victoryDialog.close();
      if (dom.confirmLobbyDialog.open) dom.confirmLobbyDialog.close();
      if (dom.removeDialog.open) dom.removeDialog.close();
      if (dom.leaveDialog.open) dom.leaveDialog.close();
      if (dom.transferDialog?.open) dom.transferDialog.close();
    } else {
      renderAll();
    }
    updateToolbarButtons();
    renderMinimized();
  },

  onReady() {
    app.mode = 'f4t';
    updateConnectionLabel();
    if (!app.meReceived) {
      app.readyPending = true;
      renderAll();
      return;
    }
    if (app.me.role === ROLE.OWNER) {
      broadcastState({ forceSync: true });
    } else {
      requestResyncFromOwner({ retry: true });
    }
    renderAll();
    scheduleAutomation();
  },

  onMessage(from, data) {
    if (!data || typeof data !== 'object') return;
    if (app.mode !== 'f4t') return;

    if (isAuthority()) {
      handleOwnerMessage(from, data);
    } else {
      handleGuestMessage(from, data);
    }
  },

  onUnavailable(reason) {
    if (app.mode !== 'connecting') return;
    app.mode = reason;
    updateConnectionLabel();
    renderAll();
  },
});

function updateConnectionLabel() {
  if (app.mode === 'connecting') {
    dom.connStatus.textContent = 'Connecting…';
  } else if (app.mode !== 'f4t') {
    dom.connStatus.textContent = 'Not connected';
  } else if (app.me.role === ROLE.OWNER) {
    dom.connStatus.textContent = 'You are the host';
  } else if (isAuthority()) {
    dom.connStatus.textContent = 'Hosting for now';
  } else {
    dom.connStatus.textContent = 'Playing as guest';
  }
}

function handleOwnerMessage(from, msg) {
  // Always trust `from` from Free4Talk postMessage, never any sender ID inside `msg`.
  if (msg.type === 'HOST_HANDBACK') {
    if (app.me.role === ROLE.OWNER) acceptHandback(from, msg);
    return;
  }

  if (msg.type === 'STRATEGY_ACTION') {
    receiveStrategy(from, msg);
    return;
  }
  if (msg.type === 'STATE_REQUEST') {
    bridge.sendTcp(from, buildSyncMessage(true, from));
    return;
  }
  if (msg.type === 'HELLO_REQUEST') {
    let clearedAway = false;
    if (app.state.phase === 'playing') {
      for (const color of COLORS) {
        const seat = app.state.seats[color];
        if (!seat) continue;
        if (seat.type === 'bot' && seat.replacedOwnerId === from) {
          reclaimSeatFromBot(color, from);
          return;
        }
        if (seat.type === 'human' && seat.ownerId === from && seat.away) {
          markSeatBack(color);
          app.state.seq += 1;
          clearedAway = true;
        }
      }
    }
    if (clearedAway) {
      scheduleAutomation();
      renderAll();
      const others = getOtherParticipants().filter((id) => id !== from);
      if (others.length > 0) {
        broadcastState({ targetIds: others });
      }
      saveHostMatchSnapshot();
    }
    bridge.sendTcp(from, buildSyncMessage(true, from));
    return;
  }

  if (msg.type === 'JOIN_SEAT' && app.state.phase === 'lobby') {
    if (app.state.rules?.seatsLocked) return;
    const color = msg.color;
    if (!COLORS.includes(color)) return;
    const seat = app.state.seats[color];
    if (seat.type !== 'empty') return;
    // Remove player from any previous seat first.
    for (const c of COLORS) {
      if (app.state.seats[c].type === 'human' && app.state.seats[c].ownerId === from) {
        app.state.seats[c].type = 'empty';
        app.state.seats[c].ownerId = null;
        app.state.seats[c].ready = false;
      }
    }
    seat.type = 'human';
    seat.ownerId = from;
    seat.ready = false;
    app.declinedAutoSeatIds.delete(from);
    clearDefaultBotIfMultiPlayer();
    app.state.seq += 1;
    pushLog(`A player joined the ${COLOR_META[color].name} seat.`);
    broadcastState();
    renderAll();
    return;
  }

  if (msg.type === 'LEAVE_SEAT' && app.state.phase === 'lobby') {
    const color = msg.color;
    if (!COLORS.includes(color)) return;
    const seat = app.state.seats[color];
    if (seat.type === 'human' && seat.ownerId === from) {
      seat.type = 'empty';
      seat.ownerId = null;
      seat.ready = false;
      seat.label = '';
      app.declinedAutoSeatIds.add(from);
      app.state.seq += 1;
      broadcastState();
      renderAll();
    }
    return;
  }

  if (msg.type === 'LEAVE_MATCH' && app.state.phase === 'playing') {
    const color = msg.color;
    if (!COLORS.includes(color)) return;
    const seat = app.state.seats[color];
    if (seat && seat.type === 'human' && seat.ownerId === from) {
      executeRemovePlayer(color, { reason: 'left' });
    }
    return;
  }

  if (msg.type === 'REMATCH' && app.state.phase === 'finished') {
    const color = COLORS.find((c) => app.state.seats[c].type === 'human' && app.state.seats[c].ownerId === from);
    if (!color) return;
    if (msg.ready) app.rematchReady.add(color);
    else app.rematchReady.delete(color);
    bridge.sendTcp(getOtherParticipants(), { type: 'REMATCH_STATUS', ready: [...app.rematchReady] });
    renderRematch();
    return;
  }

  if (msg.type === 'RECLAIM_SEAT' && app.state.phase === 'playing') {
    const color = msg.color;
    if (!COLORS.includes(color)) return;
    const seat = app.state.seats[color];
    if (seat && seat.type === 'bot' && seat.replacedOwnerId === from) {
      reclaimSeatFromBot(color, from);
    }
    return;
  }

  if (msg.type === 'TAKE_OVER_BOT' && app.state.phase === 'playing') {
    const color = msg.color;
    if (!COLORS.includes(color)) return;
    takeOverBotSeat(color, from);
    return;
  }

  if (msg.type === 'HAND_TO_BOT' && app.state.phase === 'playing' && isBotsEnabled()) {
    const color = msg.color;
    if (!COLORS.includes(color)) return;
    const seat = app.state.seats[color];
    if (seat && seat.type === 'human' && seat.ownerId === from) {
      replaceSeatWithBot(color, { reason: 'voluntary' });
    }
    return;
  }

  if (msg.type === 'TRANSFER_SEAT' && app.state.phase === 'playing') {
    const { color, targetId } = msg;
    if (!COLORS.includes(color) || typeof targetId !== 'string' || !targetId) return;
    transferSeatToViewer(color, targetId, { actorId: from });
    return;
  }

  const runOrDeferOwnerTurnAction = (fn) => {
    if (app.rollingAnim || board.isAnimating()) {
      enqueueDeferredOwnerAction(fn);
    } else {
      fn();
    }
  };

  if (msg.type === 'ROLL_DICE' && app.state.phase === 'playing') {
    const seat = app.state.seats[app.state.currentColor];
    if (seat.type === 'human' && seat.ownerId === from && app.state.turnPhase === 'roll') {
      runOrDeferOwnerTurnAction(() => {
        const curSeat = app.state.seats[app.state.currentColor];
        if (app.state.phase !== 'playing' || app.state.turnPhase !== 'roll') return;
        if (curSeat?.type !== 'human' || curSeat.ownerId !== from) return;
        app.consecutiveTimeouts[app.state.currentColor] = 0;
        executeRoll({ focus: msg.focus === true });
      });
    }
    return;
  }

  if (msg.type === 'CHOOSE_DIE' && app.state.phase === 'playing') {
    const seat = app.state.seats[app.state.currentColor];
    const { index } = msg;
    if (
      seat.type === 'human' &&
      seat.ownerId === from &&
      app.state.turnPhase === 'choose_die' &&
      (index === 0 || index === 1)
    ) {
      runOrDeferOwnerTurnAction(() => {
        const curSeat = app.state.seats[app.state.currentColor];
        if (app.state.phase !== 'playing' || app.state.turnPhase !== 'choose_die') return;
        if (curSeat?.type !== 'human' || curSeat.ownerId !== from) return;
        app.consecutiveTimeouts[app.state.currentColor] = 0;
        executeChooseDie(index);
      });
    }
    return;
  }

  if (msg.type === 'REACTION' && typeof msg.reactionId === 'string') {
    if (!REACTION_LABELS[msg.reactionId]) return;
    const now = Date.now();
    const last = app.reactionCooldownByPeer.get(from) || 0;
    if (now - last < 1500) return;
    app.reactionCooldownByPeer.set(from, now);
    const seatColor = COLORS.find(
      (c) => app.state.seats[c].type === 'human' && app.state.seats[c].ownerId === from
    ) || null;
    showIncomingReaction(seatColor, msg.reactionId);
    const targets = getOtherParticipants().filter((id) => id !== from);
    if (targets.length > 0) {
      bridge.sendUdp(targets, {
        type: 'REACTION',
        color: seatColor,
        reactionId: msg.reactionId,
      });
    }
    return;
  }

  if (msg.type === 'MOVE_TOKEN' && app.state.phase === 'playing') {
    const seat = app.state.seats[app.state.currentColor];
    const idx = Number(msg.tokenIndex);
    if (
      seat.type === 'human' &&
      seat.ownerId === from &&
      app.state.turnPhase === 'move' &&
      Number.isInteger(idx) &&
      idx >= 0 &&
      idx < TOKENS_PER_PLAYER
    ) {
      runOrDeferOwnerTurnAction(() => {
        const curSeat = app.state.seats[app.state.currentColor];
        if (app.state.phase !== 'playing' || app.state.turnPhase !== 'move') return;
        if (curSeat?.type !== 'human' || curSeat.ownerId !== from) return;
        app.consecutiveTimeouts[app.state.currentColor] = 0;
        executeMove(idx);
      });
    }
  }
}

function handleGuestMessage(from, msg) {
  if (msg.type === 'STATE_SYNC' && app.hostGoneAt && !app.actingHostId) {
    // While the host is away, a seated player may take over. Everyone then follows only that player.
    const goneLongEnough = Date.now() - app.hostGoneAt >= HOST_TAKEOVER_MS - 5_000;
    const isCandidate = getHostCandidates(app.syncedFromOwner ? app.state : msg.state).includes(from);
    if (!isCandidate || !goneLongEnough) return;
    app.actingHostId = from;
    app.ownerMissing = false;
    if (app.takeoverTimer !== null) window.clearTimeout(app.takeoverTimer);
    app.takeoverTimer = null;
    showNotice('Another player is running the match until the host is back.', { tone: 'info' });
  }
  if (msg.type === 'STATE_SYNC' && Date.now() - app.hostBackAt < HANDBACK_WAIT_MS
    && (msg.state?.hostEpoch || 0) < (app.state.hostEpoch || 0)) {
    return; // The host has not received the newer match yet.
  }
  const ownerId = findOwnerId();
  if (!ownerId && app.participantsReceived) return;
  if (ownerId && from !== ownerId) return; // Only accept authoritative state from OWNER.

  if (msg.type === 'REACTION' && typeof msg.reactionId === 'string' && REACTION_LABELS[msg.reactionId]) {
    const c = COLORS.includes(msg.color) ? msg.color : null;
    showIncomingReaction(c, msg.reactionId);
    return;
  }

  if (msg.type === 'TURN_TIMER') {
    const deadline = msg.turnLeftMs > 0 ? Date.now() + Number(msg.turnLeftMs) : 0;
    // Queued behind any move still animating here, so a fast message is not dropped.
    app.guestSyncQueue = app.guestSyncQueue.then(() => {
      if (deadline && msg.seq === app.state.seq) {
        clearHelloRetryTimers();
        startTurnTimer(deadline);
      }
    });
    return;
  }

  if (msg.type === 'REMATCH_STATUS' && Array.isArray(msg.ready)) {
    app.rematchReady = new Set(msg.ready.filter((c) => COLORS.includes(c)));
    renderRematch();
    return;
  }

  if (msg.type === 'ROLL_START' && app.state.phase === 'playing') {
    // A new roll can arrive while a slow client is still drawing the previous turn.
    // In that case let the ordered state queue handle the result.
    // Focus Roll increments the count when a number is kept.
    const expectedCount = app.state.rollCount + (msg.preview?.type === 'choice_roll' ? 0 : 1);
    if (msg.preview && (board.isAnimating() || msg.rollCount !== expectedCount ||
        msg.preview.color !== app.state.currentColor || app.guestPreview)) return;
    stopTurnTimer();
    app.rollingAnim = true;
    app.guestReceivedRollStart = true;
    const alreadyShook = app.guestSentRoll;
    app.guestSentRoll = false;
    dom.btnRoll.disabled = true;
    dom.turnStatus.textContent = 'Rolling…';
    dom.rollPrimary.textContent = 'Rolling…';
    dom.dieFace.classList.remove('is-six', 'is-miss');
    dom.dieFace.classList.add('is-rolling');
    startGuestRollRecovery();
    if (msg.preview) {
      // Only animate the host's saved result. Controls stay locked until STATE_SYNC.
      app.guestPreview = {
        key: rollEventKey(msg.rollCount, msg.preview),
        done: runDiceTumble(msg.preview, { preview: true, alreadyShook }).catch(() => false),
      };
    } else if (!alreadyShook) {
      sound.playDiceShake(msg.suspense || 'normal');
    }
    return;
  }

  if (msg.type === 'STATE_SYNC' && msg.state && typeof msg.state === 'object') {
    const incoming = msg.state;
    const isForceSync = Boolean(msg.forceSync);
    const incomingSessionId = typeof msg.sessionId === 'string' ? msg.sessionId : '';
    const isNewHostSession =
      Boolean(incomingSessionId) &&
      Boolean(app.lastSyncedSessionId) &&
      incomingSessionId !== app.lastSyncedSessionId;
    if (isNewHostSession) {
      app.syncedFromOwner = false;
      app.lastQueuedSyncSeq = -1;
      app.lastQueuedSyncPhase = '';
      app.lastProcessedRollKey = '';
    }
    if (
      !isForceSync &&
      app.syncedFromOwner &&
      incoming.seq <= app.lastQueuedSyncSeq &&
      incoming.phase === app.lastQueuedSyncPhase
    ) {
      return;
    }
    clearHelloRetryTimers();
    const skipStaleAnim = isForceSync && (incoming.seq <= app.lastQueuedSyncSeq || app.rollingAnim || board.isAnimating());
    if (isNewHostSession || skipStaleAnim) {
      cancelAnimations();
    }
    if (incomingSessionId) {
      app.lastSyncedSessionId = incomingSessionId;
    }
    app.lastQueuedSyncSeq = Math.max(app.lastQueuedSyncSeq, incoming.seq);
    app.lastQueuedSyncPhase = incoming.phase;
    const historyCopy = Array.isArray(msg.history) ? msg.history.slice(0, 30) : null;
    const syncedTurnEndsAt = msg.turnLeftMs > 0 ? Date.now() + Number(msg.turnLeftMs) : 0;
    const syncedRushEndsAt = msg.rushLeftMs > 0 ? Date.now() + Number(msg.rushLeftMs) : 0;
    if (msg.champion && typeof msg.champion === 'object') {
      const ownerId = typeof msg.champion.ownerId === 'string' && msg.champion.ownerId ? msg.champion.ownerId : null;
      const streak = ownerId ? Math.max(1, Number(msg.champion.streak) || 1) : 0;
      app.champion = { ownerId, streak };
    }

    app.latestGuestState = incoming;
    app.guestSyncQueue = app.guestSyncQueue
      .then(() => {
        // A burst after a network stall can contain several entire turns.
        // Avoid replaying obsolete turns while the current player's clock runs.
        const latest = app.latestGuestState;
        if (!isForceSync && !isNewHostSession && incoming.phase === 'playing' &&
            latest.matchId === incoming.matchId && latest.rollCount > incoming.rollCount) return;
        return applyGuestStateSync(incoming, historyCopy, syncedTurnEndsAt, isNewHostSession || skipStaleAnim, syncedRushEndsAt);
      })
      .catch(() => {
        clearRollRecoveryTimer();
        app.rollingAnim = false;
        app.guestReceivedRollStart = false;
        app.guestSentRoll = false;
        dom.dieFace.classList.remove('is-rolling', 'is-waiting-roll');
        renderAll();
      });
  }
}

async function applyGuestStateSync(incoming, historyCopy, syncedTurnEndsAt, isNewHostSession = false, syncedRushEndsAt = 0) {
  const preview = app.guestPreview;
  if (preview && incoming.lastEvent && preview.key === rollEventKey(incoming.rollCount, incoming.lastEvent)) {
    app.guestPreview = null;
  }
  clearRollRecoveryTimer();
  const prevPhase = app.state.phase;
  const prevMoveSeq = app.state.lastMove ? app.state.lastMove.seq : -1;
  const nextMove = incoming.lastMove;
  const isInitialGuestSync = !app.syncedFromOwner || isNewHostSession;
  // Seat changes also sync state. Without this check they would replay the last roll.
  const eventKey = (st) => `${st.phase}:${st.rollCount}:${st.skipCount || 0}:${st.lastMove?.seq ?? 0}:${st.lastEvent?.type}:${st.lastEvent?.message}`;
  const isNewEvent = eventKey(incoming) !== eventKey(app.state);
  if (isNewHostSession) {
    cancelAnimations();
  }
  app.syncedFromOwner = true;

  if (historyCopy) {
    app.moveHistory = historyCopy;
  }

  // Close stale dialogs automatically when host starts a new game or returns to lobby.
  if (incoming.phase !== 'finished') {
    if (dom.victoryDialog.open) dom.victoryDialog.close();
    app.rematchReady.clear();
    if (prevPhase !== 'playing') app.lastProcessedRollKey = '';
    if (prevPhase === 'finished' || incoming.phase === 'lobby' || isNewHostSession) {
      app.lastVictorySeq = -1;
    }
  }
  if (incoming.phase === 'lobby' && dom.confirmLobbyDialog.open) {
    dom.confirmLobbyDialog.close();
  }
  if (incoming.phase !== 'playing' && dom.transferDialog?.open) {
    app.pendingTransfer = null;
    dom.transferDialog.close();
  }

  const ev = incoming.lastEvent;
  const isRollEventType =
    Boolean(ev) &&
    (ev.type === 'rolled' || ev.type === 'no_moves' || ev.type === 'triple_six' || ev.type === 'choice_roll');
  const shownDie = isRollEventType ? getShownDie(ev) : 0;
  const rollKey = isRollEventType
    ? rollEventKey(incoming.rollCount, ev)
    : '';
  const isNewRollEvent =
    !isInitialGuestSync &&
    isRollEventType &&
    Boolean(shownDie) &&
    rollKey !== app.lastProcessedRollKey;

  let moveResult = null;
  if (isNewRollEvent) {
    app.lastProcessedRollKey = rollKey;
    const quickFinish = Boolean(app.guestReceivedRollStart || app.guestSentRoll);
    app.guestReceivedRollStart = false;
    app.guestSentRoll = false;
    let rollGuardTimer = null;
    try {
      await Promise.race([
        preview?.key === rollKey ? preview.done : runDiceTumble(ev, { quickFinish }),
        new Promise((resolve) => {
          rollGuardTimer = window.setTimeout(() => {
            app.diceRollToken += 1;
            diceCanvas?.cancel();
            app.rollingAnim = false;
            dom.dieFace.classList.remove('is-rolling', 'is-waiting-roll');
            resolve(false);
          }, 3000);
        }),
      ]);
    } finally {
      if (rollGuardTimer !== null) window.clearTimeout(rollGuardTimer);
      app.rollingAnim = false;
      dom.dieFace.classList.remove('is-rolling', 'is-waiting-roll');
    }
  } else {
    if (app.rollingAnim || app.guestReceivedRollStart || app.guestSentRoll) {
      app.rollingAnim = false;
      app.guestReceivedRollStart = false;
      app.guestSentRoll = false;
    }
    dom.dieFace.classList.remove('is-rolling', 'is-waiting-roll');
    if (isInitialGuestSync && isRollEventType) {
      app.lastProcessedRollKey = rollKey;
    }
    if (!incoming.strategy && !isInitialGuestSync && nextMove && nextMove.seq > prevMoveSeq && incoming.phase !== 'lobby') {
      let guardTimer = null;
      try {
        moveResult = await Promise.race([
          animateCompletedMove(nextMove, ev),
          new Promise((resolve) => {
            guardTimer = window.setTimeout(() => {
              board.cancelAnimation();
              resolve(false);
            }, 6000);
          }),
        ]);
      } finally {
        if (guardTimer !== null) window.clearTimeout(guardTimer);
      }
      if (ev && ev.type !== 'enter') {
        showEventCallout(ev);
      }
    }
  }

  pendingStrategy = null;
  if (incoming.strategy && !isInitialGuestSync && isNewEvent && ev?.type === 'strategy' && nextMove?.seq === incoming.seq && nextMove.captures.length) {
    board.showCallout(ev.message, 'capture');
  }
  if (incoming.strategy && !isInitialGuestSync && isNewEvent && ['reveal', 'pact'].includes(ev?.type)) {
    board.showCallout(ev.message, 'safe');
  }
  app.state = incoming;
  app.displayDice = incoming.dice || (ev?.type !== 'choice_roll' && shownDie) || 0;
  if (isNewEvent || isInitialGuestSync) {
    if (!moveResult?.captureSoundPlayed) playEventSound(ev, { skipRollFeedback: isNewRollEvent });
    announce(ev ? ev.message : '');
  }
  noteSeatRemoval();
  renderAll();
  if (app.state.phase === 'playing' && !app.rollingAnim && !board.isAnimating()) {
    startTurnTimer(syncedTurnEndsAt);
  } else {
    stopTurnTimer();
  }
  if (app.state.phase === 'playing' && app.state.rules?.matchFormat === 'rush') {
    startRushTimer(syncedRushEndsAt);
  } else {
    stopRushTimer();
  }
}

// Tells a guest why they can no longer play when the host takes them out of the match.
function noteSeatRemoval() {
  const seated = COLORS.some((c) => {
    const seat = app.state.seats[c];
    return seat.ownerId === app.me.id || seat.replacedOwnerId === app.me.id;
  });
  if (app.state.phase === 'playing' && app.hadSeatInMatch && !seated) {
    showNotice('You were removed from this match. You can watch, and join the next one.', { tone: 'info' });
  }
  app.hadSeatInMatch = app.state.phase === 'playing' && seated;
}

function showIncomingReaction(color, reactionId) {
  const label = REACTION_LABELS[reactionId];
  if (!label) return;
  const prefix = color && COLOR_META[color] ? COLOR_META[color].name : 'Spectator';
  const text = `${prefix}: ${label}`;
  board.showReaction(text, color && COLOR_META[color] ? color : 'neutral', REACTION_SVGS[reactionId] || '');
  sound.playReaction();
  announce(text);
}

/** Plays every leg of a completed move. Resolves false if a newer animation replaced it. */
async function animateCompletedMove(move, ev) {
  if (app.displayMode === DISPLAY_MODE.MINIMIZED) return { completed: true, captureSoundPlayed: false };
  let captureSoundPlayed = false;
  const legs = getMoveLegs(move);
  for (const [i, leg] of legs.entries()) {
    const isLast = i === legs.length - 1;
    const completed = await board.animateMove(
      move.color,
      move.tokenIndex,
      leg.fromPos,
      leg.toPos,
      (stepIdx) => sound.playStep(stepIdx),
      {
        captured: leg.captured,
        capturedFrom: move.capturedFrom,
        direct: leg.direct,
        captureLevel: ev?.captureLevel,
        winsMatch: isLast && ev?.type === 'match_finished',
        finishedToken: isLast && move.finishedToken,
        landedSafe: isLast && Boolean(ev?.landedSafe),
        suspense: move.isRevenge || ev?.type === 'match_finished' ? 'clutch' : 'normal',
        onCapture: () => {
          captureSoundPlayed = true;
          sound.playCapture(ev?.captureStreak || 1, ev?.captureLevel || 1);
        },
      }
    );
    if (!completed) return false;
  }
  return { completed: true, captureSoundPlayed };
}

function showEventCallout(ev) {
  if (!ev) return;
  const bonusText = ev.bonus ? ' Roll again' : '';
  const victims = [...new Set((ev.captured || []).map((hit) => COLOR_META[hit.color].name))].join(' and ');
  const moment = describeMoment(ev);
  if (moment) {
    const tone = ev.type === 'capture' ? 'capture' : ev.type === 'home' ? 'home' : 'safe';
    board.showCallout(`${moment}${ev.type === 'capture' || ev.hunted ? '' : bonusText}`, tone);
  } else if (ev.type === 'capture') {
    if (ev.isRevenge) {
      board.showCallout(`Revenge on ${victims}!`, 'capture');
    } else if ((ev.captureStreak || 0) >= 2) {
      board.showCallout(`${ev.captureStreak} captures in a row`, 'capture');
    } else {
      const caught = ev.overstayed ? `${victims} stayed too long!` : ev.longCatch ? `Big jump! ${victims} caught!` : `${COLOR_META[ev.color].name} caught ${victims}!`;
      board.showCallout(ev.captureLevel >= 3 ? `${victims} caught near home!` : caught, 'capture');
    }
  } else if (ev.type === 'player_finished') {
    board.showCallout('All pieces home!', 'home');
  } else if (ev.type === 'home') {
    board.showCallout(`Home!${bonusText}`, 'home');
  } else if (ev.type === 'safe') {
    board.showCallout('Safe star', 'safe');
  } else if (ev.type === 'triple_six') {
    board.showCallout('Three 6s. Turn lost', 'miss');
  } else if (ev.type === 'no_moves') {
    board.showCallout('No moves', 'miss');
  } else if (ev.type === 'enter') {
    board.showCallout('In play! Roll again', 'six');
  } else if (ev.type === 'moved' && ev.leadChanged) {
    board.showCallout('New leader!', 'safe');
  }
}

function rollEventKey(count, ev) {
  return `${count || 0}:${ev.type}:${getShownDie(ev)}`;
}

/** The number the die lands on. A Focus Roll lands on its first number, then shows both to pick from. */
function getShownDie(ev) {
  return (ev.type === 'choice_roll' ? ev.diceOptions[0] : ev.dice) || 0;
}

/** Shows a roll on the die. A number picked from a Focus Roll was already rolled, so it is set without a tumble. */
async function runDiceTumble(ev, { quickFinish = false, preview = false, alreadyShook = false } = {}) {
  const finalValue = getShownDie(ev);
  const outcomeType = ev.type;
  const suspense = ev.suspense || 'normal';
  const nearMiss = ev.nearMiss || null;
  const isPicked = Boolean(ev.fromChoice);
  const token = ++app.diceRollToken;
  board.clearCallout();
  const reduced =
    app.performanceMode || app.displayMode === DISPLAY_MODE.MINIMIZED || document.hidden ||
    (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  app.rollingAnim = true;
  dom.btnRoll.disabled = true;
  for (const ref of cornerPodRefs.values()) {
    ref.pod.classList.remove('is-ready-roll');
  }
  dom.dieFace.classList.remove('is-six', 'is-miss', 'is-land', 'is-flip-a', 'is-flip-b', 'is-cube-active', 'is-waiting-roll');
  dom.dieFace.classList.add('is-rolling');
  if (!quickFinish && !isPicked && !alreadyShook) {
    sound.playDiceShake(suspense);
  }

  dom.turnStatus.textContent = isPicked ? '' : 'Rolling…';
  dom.rollPrimary.textContent = isPicked ? `Kept ${finalValue}` : 'Rolling…';
  dom.rollSecondary.textContent = '';

  let landSoundPlayed = false;
  const playLandOnce = () => {
    if (landSoundPlayed) return;
    landSoundPlayed = true;
    sound.playDiceLand(finalValue, { suppressSixChime: outcomeType === 'triple_six' || outcomeType === 'choice_roll' });
  };

  try {
    if (isPicked) {
      await new Promise((r) => window.setTimeout(r, 20));
    } else if (diceCanvas) {
      const isTense = suspense === 'high' || suspense === 'clutch';
      const tossMs = quickFinish ? (isTense ? 150 : 120) : { high: 210, clutch: 240 }[suspense] || 180;
      const ok = await diceCanvas.roll(finalValue, {
        durationMs: tossMs,
        isSix: finalValue === 6 && outcomeType !== 'triple_six' && outcomeType !== 'choice_roll',
        isMiss: outcomeType === 'triple_six' || outcomeType === 'no_moves',
        reduced,
        onImpact: playLandOnce,
      });
      if (!ok || token !== app.diceRollToken) return false;
    } else if (!reduced) {
      await new Promise((r) => window.setTimeout(r, quickFinish ? 120 : 180));
    }

    if (token !== app.diceRollToken) return false;

    playLandOnce();
    app.displayDice = finalValue;
    dom.dieFace.classList.remove('is-rolling', 'is-cube-active');
    setDieFaceValue(finalValue);
    dom.turnStatus.textContent = `Rolled ${finalValue}`;

    if (outcomeType === 'choice_roll') {
      const [first, second] = ev.diceOptions;
      board.showCallout(`${first} or ${second}`, 'safe');
      await new Promise((r) => window.setTimeout(r, reduced ? 30 : 90));
    } else if (outcomeType === 'triple_six') {
      sound.playForfeit();
      board.showCallout('Three 6s. Turn lost', 'miss');
      await new Promise((r) => window.setTimeout(r, reduced ? 50 : 110));
    } else if (outcomeType === 'no_moves') {
      if (nearMiss) {
        sound.playNearMiss();
        board.showCallout(nearMiss.kind === 'match_point' ? 'Missed win by 1!' : 'Missed capture by 1!', 'miss');
      } else {
        board.showCallout(ev.chargeReady ? 'Focus Roll ready' : `${finalValue}: no moves`, 'miss');
      }
      await new Promise((r) => window.setTimeout(r, reduced ? 40 : 90));
    } else if (finalValue === 6) {
      const isDoubleSix = app.state.consecutiveSixes === 2;
      board.showCallout(isDoubleSix ? 'Double 6! Roll again' : '6! Roll again', 'six');
      await new Promise((r) => window.setTimeout(r, reduced ? 30 : isDoubleSix ? 90 : 50));
    } else if (nearMiss) {
      sound.playNearMiss();
      board.showCallout(nearMiss.kind === 'match_point' ? 'Missed win by 1!' : 'Missed capture by 1!', 'miss');
      await new Promise((r) => window.setTimeout(r, reduced ? 30 : 80));
    } else if (!reduced) {
      await new Promise((r) => window.setTimeout(r, 20));
    }

    if (token !== app.diceRollToken) {
      return false;
    }
    window.setTimeout(() => {
      if (token === app.diceRollToken) {
        dom.dieFace.classList.remove('is-six', 'is-miss', 'is-land');
      }
    }, 420);
    return true;
  } finally {
    if (!preview && token === app.diceRollToken) {
      app.rollingAnim = false;
      dom.dieFace.classList.remove('is-rolling', 'is-waiting-roll');
    }
  }
}

function maybePlayTurnAlert() {
  if (app.mode === 'f4t' && isLocalUsersTurn() && app.state.turnPhase === 'roll') {
    if (app.lastTurnSoundSeq !== app.state.seq) {
      app.lastTurnSoundSeq = app.state.seq;
      sound.playTurnAlert();
    }
  }
}

function canUseFocusRoll() {
  const { state } = app;
  return Boolean(state.rules?.chargeEnabled) && (state.charge?.[state.currentColor] || 0) >= MAX_CHARGE;
}

function handleRollRequest({ focus = false } = {}) {
  sound.unlock();
  if (app.state.phase !== 'playing' || app.state.turnPhase !== 'roll') return;
  if (!isLocalUsersTurn()) return;
  if (board.isAnimating()) {
    // Remember a quick tap/key pressed during the tail end of the prior move handoff.
    if (!app.rollingAnim) app.bufferedRollAt = Date.now();
    return;
  }
  if (app.rollingAnim) return;
  if (focus && !canUseFocusRoll()) return;
  app.bufferedRollAt = 0;
  if (!app.hasRolledOnce) {
    app.hasRolledOnce = true;
    if (dom.rollHandCue) dom.rollHandCue.hidden = true;
    try {
      localStorage.setItem(STORAGE_ROLLED_ONCE, '1');
    } catch {}
  }
  app.restoreRollFocus = app.lastInputWasKey;

  if (app.mode === 'f4t' && !isAuthority()) {
    const ownerId = findOwnerId();
    if (ownerId && bridge.sendTcp(ownerId, focus ? { type: 'ROLL_DICE', focus: true } : { type: 'ROLL_DICE' })) {
      stopTurnTimer();
      app.rollingAnim = true;
      app.guestSentRoll = true;
      dom.btnRoll.disabled = true;
      dom.turnStatus.textContent = 'Rolling…';
      dom.rollPrimary.textContent = 'Rolling…';
      dom.dieFace.classList.add('is-rolling', 'is-waiting-roll');
      sound.playDiceShake('normal');
      startGuestRollRecovery();
      hideMovePicker();
    }
    return;
  }

  app.consecutiveTimeouts[app.state.currentColor] = 0;
  executeRoll({ focus });
}

function waitForGuestDecision() {
  startGuestRollRecovery();
  app.guestDecisionPending = true;
  hideMovePicker();
  dom.turnStatus.textContent = app.state.turnPhase === 'move' ? 'Moving…' : 'Keeping die…';
}

function handleChooseDieRequest(index) {
  sound.unlock();
  if (app.guestDecisionPending) return;
  if (app.state.phase !== 'playing' || app.state.turnPhase !== 'choose_die') return;
  if (board.isAnimating() || app.rollingAnim) return;
  if (!isLocalUsersTurn()) return;
  app.restoreRollFocus = app.lastInputWasKey;

  if (app.mode === 'f4t' && !isAuthority()) {
    const ownerId = findOwnerId();
    if (ownerId && bridge.sendTcp(ownerId, { type: 'CHOOSE_DIE', index })) {
      waitForGuestDecision();
    }
    return;
  }

  app.consecutiveTimeouts[app.state.currentColor] = 0;
  executeChooseDie(index);
}

function handleMoveRequest(tokenIndex) {
  sound.unlock();
  if (app.guestDecisionPending) return;
  if (app.state.phase !== 'playing' || app.state.turnPhase !== 'move') return;
  if (board.isAnimating() || app.rollingAnim) return;
  if (!isLocalUsersTurn()) return;
  if (!app.hasMovedOnce) {
    app.hasMovedOnce = true;
    writeStorage(STORAGE_MOVED_ONCE, '1');
  }

  if (app.mode === 'f4t' && !isAuthority()) {
    const ownerId = findOwnerId();
    if (ownerId && bridge.sendTcp(ownerId, { type: 'MOVE_TOKEN', tokenIndex })) {
      waitForGuestDecision();
    }
    return;
  }

  app.consecutiveTimeouts[app.state.currentColor] = 0;
  executeMove(tokenIndex);
}

function handleReactionClick(reactionId) {
  sound.unlock();
  if (!REACTION_LABELS[reactionId]) return;
  if (app.mode !== 'f4t') return;
  const now = Date.now();
  if (now - app.lastReactionSentAt < 1500) return;
  app.lastReactionSentAt = now;

  const mySeatColor = COLORS.find(
    (c) => app.state.seats[c].type === 'human' && app.state.seats[c].ownerId === app.me.id
  ) || null;

  showIncomingReaction(mySeatColor, reactionId);

  if (app.mode === 'f4t') {
    if (isAuthority()) {
      const targets = getOtherParticipants();
      if (targets.length > 0) {
        bridge.sendUdp(targets, {
          type: 'REACTION',
          color: mySeatColor,
          reactionId,
        });
      }
    } else {
      const ownerId = findOwnerId();
      if (ownerId) {
        bridge.sendUdp(ownerId, { type: 'REACTION', reactionId });
      }
    }
  }
}

/**
 * Applies a roll that was computed before its animation, keeping seat and scoring changes
 * made while the die was tumbling. Guests ignore reused sequence numbers, so stay ahead.
 */
function commitRolledState(rolled) {
  const current = app.state;
  app.state = {
    ...rolled,
    seats: current.seats,
    rushDoublePoints: current.rushDoublePoints || rolled.rushDoublePoints,
    seq: Math.max(rolled.seq, current.seq + 1),
  };
}

function executeRoll({ focus = false } = {}) {
  if (app.rollingAnim || board.isAnimating()) return;
  playRollResult(focus ? applyChoiceRoll(app.state) : applyRoll(app.state));
}

function executeChooseDie(index) {
  if (app.rollingAnim || board.isAnimating()) return;
  playRollResult(selectChoiceDie(app.state, index));
}

/** Host only: shows a finished roll to everyone, then makes it the current state. */
async function playRollResult(res) {
  if (res.error) return;
  const ev = res.event;
  clearTimers();
  hideMovePicker();
  // Save the result before showing it, so refreshing mid-roll cannot buy a new number.
  saveHostMatchSnapshot(res.state);

  if (app.mode === 'f4t' && isAuthority() && !ev.fromChoice) {
    const targets = getOtherParticipants();
    if (targets.length > 0) {
      const { type, color, dice, diceOptions, suspense, nearMiss, chargeReady } = ev;
      bridge.sendTcp(targets, {
        type: 'ROLL_START', suspense: suspense || 'normal', rollCount: res.state.rollCount,
        preview: { type, color, dice, diceOptions, suspense, nearMiss: nearMiss && { kind: nearMiss.kind }, chargeReady },
      });
    }
  }

  // Run dramatic dice tumble while showing current player's card before advancing turn.
  const tumble = runDiceTumble(ev);
  const rollToken = app.diceRollToken;
  // A rendering failure must not discard a roll already saved by this host.
  try {
    await tumble;
  } catch (error) {
    if (rollToken !== app.diceRollToken) return;
    console.warn('Skipping dice animation', error);
    app.rollingAnim = false;
    dom.dieFace.classList.remove('is-rolling', 'is-waiting-roll');
  }
  if (rollToken !== app.diceRollToken || !isAuthority()) return;

  commitRolledState(res.state);
  app.displayDice = ev.type === 'choice_roll' ? 0 : ev.dice;
  pushLog(ev.message);
  announce(ev.message);
  renderAll();
  scheduleAutomation();
  broadcastState();
  flushDeferredOwnerAction();
}

function enqueueDeferredOwnerAction(fn) {
  if (!Array.isArray(app.deferredOwnerActions)) {
    app.deferredOwnerActions = [];
  }
  if (app.deferredOwnerActions.length >= 8) {
    app.deferredOwnerActions.shift();
  }
  app.deferredOwnerActions.push(fn);
}

function flushDeferredOwnerAction() {
  if (Array.isArray(app.deferredOwnerActions)) {
    while (app.deferredOwnerActions.length > 0 && !app.rollingAnim && !board.isAnimating()) {
      const next = app.deferredOwnerActions.shift();
      next();
    }
  }
  if (app.bufferedRollAt && !app.rollingAnim && !board.isAnimating()) {
    const fresh = Date.now() - app.bufferedRollAt <= 1200;
    app.bufferedRollAt = 0;
    if (fresh && app.state.phase === 'playing' && app.state.turnPhase === 'roll' && isLocalUsersTurn()) {
      handleRollRequest();
    }
  }
}

async function executeMove(tokenIndex) {
  if (app.rollingAnim || board.isAnimating()) return;
  const res = applyMove(app.state, tokenIndex);
  if (res.error) return;
  clearTimers();
  board.clearCallout();
  const ev = res.event;

  app.state = res.state;
  app.displayDice = 0;
  pushLog(ev ? ev.message : '');
  broadcastState();

  const moveToken = ++app.moveAnimToken;
  let animRes;
  try {
    animRes = await animateCompletedMove(res.state.lastMove, ev);
  } catch (error) {
    if (moveToken !== app.moveAnimToken) return;
    console.warn('Skipping move animation', error);
    board.cancelAnimation();
  }
  // The move was already broadcast. Always hand off unless superseded.
  if (moveToken !== app.moveAnimToken || !isAuthority()) return;

  if (ev && ev.type !== 'enter') {
    showEventCallout(ev);
  }
  if (!animRes?.captureSoundPlayed || ev?.type !== 'capture') {
    playEventSound(ev);
  }
  announce(ev ? ev.message : '');
  renderAll();
  scheduleAutomation();
  broadcastTurnTimer();
  if (ev?.type === 'match_finished') showNotice('');
  flushDeferredOwnerAction();
}

/** Ends the match when remaining unfinished players stay offline past the reconnect grace period. */
function finishForInactivity() {
  if (!isAuthority() || app.state.phase !== 'playing') return;
  if (app.rollingAnim || board.isAnimating()) {
    enqueueDeferredOwnerAction(finishForInactivity);
    return;
  }
  const res = finishInactiveMatch(app.state);
  if (res.error) return;
  clearTimers();
  app.state = res.state;
  app.displayDice = 0;
  showNotice('');
  pushLog(res.event.message);
  announce(res.event.message);
  sound.playVictory();
  renderAll();
  broadcastState({ forceSync: true });
}

/** Host only: picks a Focus Roll number after a pause long enough to read both. */
function scheduleDieChoice(isStillValid = () => true) {
  const run = () => {
    if (!isAuthority() || app.state.phase !== 'playing' || app.state.turnPhase !== 'choose_die' || !isStillValid()) return;
    if (app.rollingAnim || board.isAnimating()) {
      app.autoMoveTimer = window.setTimeout(run, 120);
      return;
    }
    executeChooseDie(chooseBotDieOption(app.state));
  };
  app.autoMoveTimer = window.setTimeout(run, DIE_CHOICE_DELAY_MS);
}

// Strategy turns use the same authority, snapshot, timer and state queue as dice turns.
let selectedNumber = 0;
let selectionKey = '';
let pendingStrategy = null;

function nextContractRotation() {
  const key = 'royal_ludo_contract_rotation';
  const rotation = (Number(readStorage(key, '0')) || 0) % 6;
  writeStorage(key, String(rotation + 1));
  return rotation;
}

function createMatch() {
  const id = app.state.rules.matchFormat;
  return MODES[id] ? startStrategy(app.state, id === 'assassin' ? nextContractRotation() : 0) : startGame(app.state);
}

function commitStrategy(res) {
  if (!res) return;
  const previous = app.state.rollCount;
  app.state = res.state;
  if (res.event.type !== 'locked') pushLog(res.event.message);
  announce(res.event.message);
  if (['reveal', 'pact'].includes(res.event.type)) board.showCallout(res.event.message, 'safe');
  else if (res.event.type === 'strategy' && app.state.lastMove?.seq === app.state.seq && app.state.lastMove.captures.length) board.showCallout(res.event.message, 'capture');
  if (app.state.phase === 'finished') sound.playVictory();
  else if (previous !== app.state.rollCount) sound.playStep();
  renderAll();
  scheduleAutomation();
  broadcastState();
}

function receiveStrategy(from, msg) {
  const s = app.state;
  if (!isAuthority() || s.phase !== 'playing' || !s.strategy || msg.matchId !== s.matchId ||
      msg.turn !== s.rollCount || msg.epoch !== s.hostEpoch || !s.strategyPrivate) return;
  const c = seatFor(s, from);
  if (!c || s.seats[c].away) return;
  if (app.turnClock?.key === turnKey(s) && Date.now() >= app.turnClock.endsAt) {
    expireStrategyTurn();
    return;
  }
  const res = playStrategy(s, c, msg.action);
  if (!res) {
    if (from !== app.me.id) broadcastState({ forceSync: true, targetIds: [from] });
    return;
  }
  app.consecutiveTimeouts[c] = 0;
  commitStrategy(res);
}

function sendStrategy(action) {
  const s = app.state;
  if (pendingStrategy || !s.strategy || app.ownerMissing || s.phase !== 'playing') return;
  const msg = { type: 'STRATEGY_ACTION', matchId: s.matchId, epoch: s.hostEpoch, turn: s.rollCount, action };
  if (isAuthority()) return receiveStrategy(app.me.id, msg);
  const owner = findOwnerId();
  if (!owner || !bridge.sendTcp(owner, msg)) {
    showNotice('Could not send. Reconnecting to the host.', { tone: 'info' });
    requestResyncFromOwner({ retry: true });
    return;
  }
  pendingStrategy = msg;
  renderAll();
  window.setTimeout(() => {
    if (pendingStrategy !== msg) return;
    pendingStrategy = null;
    renderAll();
    requestResyncFromOwner({ retry: true });
  }, 2500);
}

function expireStrategyTurn() {
  const s = app.state;
  if (!isAuthority() || !s.strategy || s.phase !== 'playing') return;
  if (s.strategy.simultaneous) {
    let res;
    for (const c of contenders(s)) {
      if (!s.strategy.locked.includes(c)) res = playStrategy(res?.state || s, c, automaticAction(s, c), true);
    }
    commitStrategy(res);
  } else {
    const c = s.currentColor;
    const action = s.seats[c].away ? { kind: 'skip' } : automaticAction(s, c);
    commitStrategy(playStrategy(s, c, action, true));
  }
}

function ensureStrategyAuthority() {
  const s = app.state;
  if (!s.strategy || s.strategyPrivate || !isAuthority() || s.phase !== 'playing') return;
  restoreStrategyAuthority(s, s.rules.matchFormat === 'assassin' ? nextContractRotation() : 0);
  if (s.strategy.simultaneous) pushLog('Host changed. Lock in again before time runs out.');
}

function scheduleStrategy() {
  const s = app.state;
  ensureStrategyAuthority();
  const alive = contenders(s);
  if (alive.every(c => s.seats[c].away)) {
    app.botTimer = window.setTimeout(finishForInactivity, RECONNECT_GRACE_MS);
    return;
  }
  startTurnTimer();
  if (app.state !== s) return; // An expired restored clock already advanced play.
  const simultaneous = s.strategy.simultaneous;
  const bot = alive.find(c => s.seats[c].type === 'bot' &&
    (simultaneous ? !s.strategy.locked.includes(c) : c === s.currentColor));
  const accept = Object.entries(s.strategy.offers).find(([, c]) => s.seats[c].type === 'bot');
  if (!bot && !accept) return;
  app.botTimer = window.setTimeout(() => {
    if (!isAuthority() || app.state !== s || s.phase !== 'playing') return;
    if (accept) {
      const res = playStrategy(s, accept[1], { kind: 'accept', other: accept[0] });
      if (res) return commitStrategy(res);
    }
    if (bot) commitStrategy(playStrategy(s, bot, automaticAction(s, bot), true));
  }, 650);
}

function playSelectedPiece(tokenIndex) {
  if (isLocalUsersTurn() && selectedNumber) sendStrategy({ kind: 'move', n: selectedNumber, tokenIndex });
}

function chooseStrategyNumber(n) {
  const s = app.state;
  if (!isLocalUsersTurn() || pendingStrategy) return;
  if (s.rules.matchFormat === 'mind' || s.strategy.dealing) {
    if (s.strategy.dealing && contenders(s).length === 3 && n > 2) return;
    if (s.strategy.blocked[seatFor(s,app.me.id)] !== n) sendStrategy({ kind: 'pick', n });
    return;
  }
  if (!strategyMoves(s, seatFor(s,app.me.id), n).length) {
    const hand = s.strategy.hands[s.currentColor];
    if (hand?.includes(n) && !hand.some(k => strategyMoves(s, s.currentColor, k).length)) {
      sendStrategy({ kind: 'discard', n });
    }
    return;
  }
  selectedNumber = n;
  renderAll();
  if (app.lastInputWasKey) dom.boardMount.querySelector?.('.token-hit-btn')?.focus();
}

function renderStrategyScore(el, c) {
  const s = app.state;
  const g = s.strategy;
  const hand = g.hands[c];
  const remaining = s.tokens[c].filter(p => p >= 0 && p < FINISH_POS).length;
  const mind = s.rules.matchFormat === 'mind';
  el.className = 'strategy-score' + (hand ? ' has-hand' : '');
  if (g.out.includes(c)) {
    el.className = 'strategy-score is-out';
    el.textContent = 'Out';
  } else if (mind) {
    const pick = g.reveal[c];
    if (!g.locked.includes(c) && pick && Object.values(g.reveal).filter(n => n === pick).length > 1) el.className += ' cancelled';
    el.textContent = g.locked.includes(c) ? 'Set' : pick ? pick + ' → ' + g.gains[c] : '–';
  }
  else if (hand) {
    el.textContent = '';
    for (const n of NUMBERS) {
      const pip = document.createElement('span');
      pip.textContent = String(n);
      pip.className = hand.includes(n) ? 'available' : 'spent';
      el.appendChild(pip);
    }
    el.setAttribute('aria-label', 'Cards left: ' + hand.join(', '));
  } else if (g.shields.includes(c) && !g.allies[c]) {
    el.textContent = 'Shield';
  } else if (g.allies[c]) {
    el.className += ' ally';
    el.textContent = COLOR_META[g.allies[c].color].name;
  }
  else el.textContent = g.arena ? remaining + ' left' : (g.pieces - remaining) + '/2';
}

function pactMenu(s, c) {
  const g = s.strategy;
  const choices = [];
  const add = (kind, other, verb) => choices.push({ kind, other, label: verb + ' ' + COLOR_META[other].name });
  if (g.allies[c]) add('break', g.allies[c].color, 'Break with');
  else if (!g.penalties.includes(c)) {
    for (const other of s.turnOrder) {
      if (g.offers[other] === c) add('accept', other, 'Accept');
      else if (c === s.currentColor && c !== other && !g.offered && !g.allies[other] &&
               !s.seats[other].away && !g.penalties.includes(other)) add('offer', other, 'Ally with');
    }
  }
  if (!choices.length) return;
  const select = document.createElement('select');
  select.setAttribute('aria-label', 'Alliance actions');
  const incoming = choices.some(choice => choice.kind === 'accept');
  const title = incoming ? 'Offer' : g.allies[c] ? 'Allied' : 'Pact';
  select.className = 'pact-select' + (incoming ? ' has-offer' : '');
  for (const label of [title, ...choices.map(choice => choice.label)]) {
    const option = document.createElement('option');
    option.textContent = label;
    select.appendChild(option);
  }
  select.addEventListener('change', () => {
    const choice = choices[select.selectedIndex - 1];
    if (choice) sendStrategy({ kind: choice.kind, other: choice.other });
  });
  dom.strategyActions.appendChild(select);
}

// Local spectator picks never enter match state or affect play.
let prediction = null;
function scorePrediction(s, c) {
  const g = s.strategy;
  if (prediction?.match !== s.matchId || prediction?.seat !== c) {
    prediction = { match: s.matchId, seat: c, round: g.round, hits: 0, tries: 0 };
  }
  const p = prediction;
  if (p.round !== g.round) {
    if (p.choice && g.round === p.round + 1) {
      p.tries++;
      if (g.hitColors.includes(p.choice)) p.hits++;
    }
    p.choice = null;
    p.round = g.round;
  }
  return p;
}

function renderPrediction(s, c) {
  const p = scorePrediction(s, c);
  const prefix = p.choice ? 'Watching ' + COLOR_META[p.choice].name : 'Who gets hit next?';
  dom.strategyPrompt.textContent = prefix + ' · ' + p.hits + '/' + p.tries;
  for (const color of contenders(s)) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'strategy-number strategy-text';
    btn.textContent = COLOR_META[color].name;
    btn.disabled = !!p.choice && p.choice !== color;
    btn.setAttribute('aria-pressed', String(p.choice === color));
    btn.addEventListener('click', () => {
      if (app.state !== s || p.choice) return;
      p.choice = color;
      dom.strategyActions.textContent = '';
      renderPrediction(s, c);
    });
    dom.strategyActions.appendChild(btn);
  }
}

function renderStrategyControls(playing) {
  const s = app.state;
  const id = s.rules.matchFormat;
  const mode = MODES[id];
  const g = s.strategy;
  const visible = Boolean(playing && g);
  dom.strategyControls.hidden = !visible;
  dom.btnRoll.hidden = visible;
  dom.appMain.classList.toggle('strategy-match', visible);
  if (dom.rulesDialog.open) renderPlayGuide();
  dom.strategyGuide.hidden = !mode;
  dom.diceGuide.hidden = !!mode;
  if (mode) {
    dom.strategyTitle.textContent = mode.name;
    dom.strategyInstructions.textContent = mode.rules +
      (mode.arena ? ' Lock in together. Round one is protected. Land on a stationary piece to hit it.' +
        (id === 'assassin' ? ' Hunters can also hit moving targets. Mutual elimination can tie.' : ' If movers meet, the higher number wins. Equal movers are safe.') +
        ' After four quiet rounds the ring shrinks. Skip shaded squares. Pieces on closed squares slide forward safely. On the smallest ring, four quiet rounds end play. Most lives wins, then most captures, then the earliest round reaching that total. Exact ties share first.'
        : id === 'mind' ? '' : ' Everyone completes the final round. After 60 rounds total progress decides. Exact ties share first.') +
      (id === 'mind' ? '' : ' Choose a number, then tap a highlighted piece. You can change the number before moving. Timeouts auto-move.');
  }
  if (!visible) {
    dom.strategyPrompt.textContent = '';
    dom.strategyActions.textContent = '';
    selectionKey = '';
    selectedNumber = 0;
    return null;
  }
  dom.turnStatus.hidden = true;
  const c = seatFor(s, app.me.id);
  const key = turnKey(s) + '/' + c;
  if (selectionKey !== key) {
    selectedNumber = 0;
    selectionKey = key;
  }
  const mine = isLocalUsersTurn();
  const mind = id === 'mind' || g.dealing;
  const hunt = g.dealing && contenders(s).length === 3;
  const rivals = hunt ? contenders(s).filter(x => x !== c) : [];
  const locked = g.locked.includes(c);
  const target = s.strategyPrivate?.targets[c] || s.myTarget;
  const hand = g.hands[c] || NUMBERS;
  const allowed = mine && !mind ? hand.filter(n => strategyMoves(s, c, n).length) : [];
  const discard = mine && !mind && !allowed.length;
  if (!allowed.includes(selectedNumber)) selectedNumber = 0;
  let prompt = COLOR_META[s.currentColor].name + ' to move';
  if (mine) prompt = discard ? 'No move. Discard a card' : selectedNumber ? 'Move ' + selectedNumber + ' · Pick a piece' : 'Choose ' + (mode.cards ? 'a card' : 'a number');
  if (g.simultaneous) {
    const pick = s.strategyPrivate?.picks[c]?.n ?? s.strategyPrivate?.picks[c] ?? s.myPick;
    if (locked) prompt = 'Locked ' + (hunt ? COLOR_META[rivals[pick - 1]]?.name || '' : pick || '');
    else if (!mine) prompt = 'Choosing';
    else if (mind) prompt = hunt ? 'Choose your target' : g.dealing ? 'Secret code' : g.blocked[c] ? 'Pick except ' + g.blocked[c] : g.reveal[c] ? 'Repeat ' + g.reveal[c] + ' earns 1' : 'Pick in secret';
    if (locked || !mine || mind) prompt += ' · ' + g.locked.length + '/' + contenders(s).length;
    if (g.arena && !g.dealing && !selectedNumber) prompt += g.round === 0 ? ' · Safe' : g.ring < 52 ? ' · Ring ' + g.ring : '';
  } else if (g.played.some(x => getFinishedTokenCount(s,x) === g.pieces) || g.round === 59) prompt = 'Final round · ' + prompt;
  if (g.out.includes(c)) prompt = 'Out · ' + prompt;
  if (target && !g.out.includes(c)) prompt = 'Hunt ' + COLOR_META[target].name + ' · ' + prompt;
  if (mine && id === 'chess' && !discard && !selectedNumber) {
    prompt = prompt.replace('Choose a card', 'Card · ' + g.stars[c].length + '/4 stars');
  }
  if (mine && g.tired.includes(c) && !selectedNumber) prompt = 'Recovering · Move 1–' + moveLimit(g, c);
  if (mine && id === 'betrayal' && selectedNumber >= 5) prompt = 'Pick a piece · Next move 1–' + (g.allies[c] ? 4 : 2);
  if (g.penalties.includes(c) && mine && !selectedNumber) prompt = 'Pact broken · Move 1–2';
  if (g.offers[c]) prompt = 'Offered ' + COLOR_META[g.offers[c]].name + ' · ' + prompt;
  if (Object.values(g.offers).includes(c)) prompt = 'Pact offered · ' + prompt;
  dom.strategyPrompt.textContent = pendingStrategy ? 'Waiting for host…' : prompt;
  dom.strategyActions.textContent = '';
  if (id === 'life' && g.out.includes(c)) {
    renderPrediction(s, c);
    return [];
  }
  if (mine && !pendingStrategy) {
    for (const n of hunt ? [1,2] : NUMBERS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'strategy-number';
      if (hunt) btn.classList.add('strategy-text');
      btn.textContent = hunt ? COLOR_META[rivals[n - 1]].name : String(n);
      btn.disabled = mind ? g.blocked[c] === n : !(discard ? hand.includes(n) : allowed.includes(n));
      btn.setAttribute('aria-label', hunt ? 'Hunt ' + btn.textContent : (mind ? 'Lock in ' : discard ? 'Discard ' : 'Move ') + n);
      if (!mind) btn.setAttribute('aria-pressed', String(selectedNumber === n));
      btn.addEventListener('click', () => chooseStrategyNumber(n));
      dom.strategyActions.appendChild(btn);
    }
  }
  if (c && id === 'betrayal' && !pendingStrategy) pactMenu(s, c);
  return selectedNumber && mine && !pendingStrategy ? strategyMoves(s, c, selectedNumber) : [];
}

function scheduleAutomation() {
  // A roll or move in progress schedules the next step itself when it lands.
  if (app.rollingAnim || board.isAnimating()) return;
  clearTimers();
  if (!isAuthority() || app.state.phase !== 'playing') return;

  if (app.state.strategy) {
    scheduleStrategy();
    return;
  }
  const seat = app.state.seats[app.state.currentColor];
  if (seat.away) {
    const color = app.state.currentColor;
    const someoneCanPlay = app.state.turnOrder.some((c) => !app.state.rankings.includes(c) && !app.state.seats[c].away);
    if (!someoneCanPlay) {
      if (!app.state.rules?.teamMode) {
        const awayUnfinished = app.state.turnOrder.filter(
          (c) => !app.state.rankings.includes(c) && app.state.seats[c]?.away
        );
        const deadline = awayUnfinished.reduce(
          (max, c) => Math.max(max, app.awayUntil[c] || 0),
          Date.now()
        );
        const waitMs = Math.max(SKIP_DELAY_MS, deadline - Date.now());
        app.botTimer = window.setTimeout(() => finishForInactivity(), waitMs);
      }
      return;
    }
    const limitMs = turnLimitMs();
    if (resolveTurnDeadline(color, limitMs) - Date.now() <= SKIP_DELAY_MS) {
      app.botTimer = window.setTimeout(() => executeSkip(color), SKIP_DELAY_MS);
    } else {
      startTurnTimer();
    }
    return;
  }
  if (seat.type === 'bot') {
    if (app.state.turnPhase === 'roll') {
      const runBotRoll = () => {
        if (!isAuthority() || app.state.phase !== 'playing' || app.state.turnPhase !== 'roll') return;
        if (app.state.seats[app.state.currentColor]?.type !== 'bot') return;
        if (app.rollingAnim || board.isAnimating()) {
          app.botTimer = window.setTimeout(runBotRoll, 120);
          return;
        }
        executeRoll({ focus: shouldBotUseCharge(app.state) });
      };
      app.botTimer = window.setTimeout(runBotRoll, 320);
    } else if (app.state.turnPhase === 'choose_die') {
      scheduleDieChoice(() => app.state.seats[app.state.currentColor]?.type === 'bot');
    } else if (app.state.turnPhase === 'move') {
      const runBotMove = () => {
        if (!isAuthority() || app.state.phase !== 'playing' || app.state.turnPhase !== 'move') return;
        if (app.state.seats[app.state.currentColor]?.type !== 'bot') return;
        if (app.rollingAnim || board.isAnimating()) {
          app.botTimer = window.setTimeout(runBotMove, 120);
          return;
        }
        const choice = chooseBotMove(app.state);
        if (choice !== null) executeMove(choice);
      };
      app.botTimer = window.setTimeout(runBotMove, 280);
    }
    return;
  }

  // Nothing to decide when at most one of the two numbers can move.
  if (app.state.turnPhase === 'choose_die' && app.state.pendingChoice.legalCounts.filter((n) => n > 0).length < 2) {
    scheduleDieChoice();
    return;
  }

  // Optional auto-move when human has exactly 1 legal move.
  if (seat.type === 'human' && app.state.turnPhase === 'move' && app.state.rules.autoMoveSingle) {
    const legal = getLegalMoves(app.state, app.state.currentColor, app.state.dice);
    if (legal.length === 1) {
      const targetToken = legal[0].tokenIndex;
      const runAutoMove = () => {
        if (
          !isAuthority() ||
          app.state.phase !== 'playing' ||
          app.state.turnPhase !== 'move' ||
          getLegalMoves(app.state, app.state.currentColor, app.state.dice).length !== 1
        ) {
          return;
        }
        if (app.rollingAnim || board.isAnimating()) {
          app.autoMoveTimer = window.setTimeout(runAutoMove, 120);
          return;
        }
        executeMove(targetToken);
      };
      app.autoMoveTimer = window.setTimeout(runAutoMove, 240);
      return;
    }
  }

  startTurnTimer();
}

function applyPlayerCountPreset(count) {
  if (!isAuthority() || app.state.phase !== 'lobby') return;
  app.autoDefaultBotColor = null;
  const targetsByCount = {
    2: ['ruby', 'saffron'],
    3: ['ruby', 'emerald', 'saffron'],
    4: ['ruby', 'emerald', 'saffron', 'sapphire'],
  };
  const targets = targetsByCount[count] || targetsByCount[2];
  const targetSet = new Set(targets);

  if (count < 4 && app.state.rules.teamMode) {
    app.state.rules.teamMode = false;
    saveRulesToStorage();
  }

  // Preserve seated humans (host first, then guests) across active corners.
  const humans = [];
  for (const color of COLORS) {
    const seat = app.state.seats[color];
    if (seat.type === 'human' && seat.ownerId) {
      humans.push({ color, ownerId: seat.ownerId, ready: Boolean(seat.ready) });
    }
  }
  humans.sort((a, b) => (a.ownerId === app.me.id ? -1 : b.ownerId === app.me.id ? 1 : 0));

  const keptByTarget = new Map();
  const overflowHumans = [];
  for (const h of humans) {
    if (targetSet.has(h.color) && !keptByTarget.has(h.color)) {
      keptByTarget.set(h.color, h);
    } else {
      overflowHumans.push(h);
    }
  }
  for (const color of targets) {
    if (!keptByTarget.has(color) && overflowHumans.length > 0 && keptByTarget.size < targets.length) {
      keptByTarget.set(color, overflowHumans.shift());
    }
  }

  const hasMultiplePlayers = app.participants.length >= 2 || humans.length >= 2;
  const botsOn = isBotsEnabled();
  const fillUnfilledWithBot =
    botsOn && (!hasMultiplePlayers || (count === 4 && app.state.rules.teamMode && app.participants.length < 4));
  app.autoDefaultBotColor = botsOn && !hasMultiplePlayers && count === 2 ? 'saffron' : null;

  for (const color of COLORS) {
    const seat = app.state.seats[color];
    seat.replacedOwnerId = null;
    if (!targetSet.has(color)) {
      seat.type = 'empty';
      seat.ownerId = null;
      seat.ready = false;
    } else if (keptByTarget.has(color)) {
      const h = keptByTarget.get(color);
      seat.type = 'human';
      seat.ownerId = h.ownerId;
      seat.ready = h.ready;
    } else {
      seat.type = fillUnfilledWithBot ? 'bot' : 'empty';
      seat.ownerId = null;
      seat.ready = false;
    }
  }

  showLobbyError('');
  app.state.seq += 1;
  broadcastState();
  renderAll();
}

const FORMAT_NOTES = {
  classic: 'Bring all 4 pieces home. The longest game: almost 3 times a Sprint with 4 players.',
  open: 'Like Full game, but one piece starts on the track.',
  sprint: 'A shorter game with 2 pieces each, or 3 each with 2 players.',
  rush: 'Score points for 5 minutes. Highest score wins.',
};

function updateRulesSummaryPill() {
  const r = app.state.rules || DEFAULT_RULES;
  dom.rulesSummaryPill.textContent = r.matchFormat === 'knockout' ? (turnLimitMs() / 1000) + 's rounds' : r.turnTimerSec ? `${r.turnTimerSec}s turns` : 'Relaxed turns';
}

function getUnseatedParticipants() {
  if (app.mode !== 'f4t') return [];
  const seated = new Set();
  for (const c of COLORS) {
    const seat = app.state.seats[c];
    if (seat.type === 'human' && seat.ownerId) {
      seated.add(seat.ownerId);
    }
  }
  return app.participants.filter((p) => p && typeof p.id === 'string' && !seated.has(p.id));
}

function getSpectatorParticipants() {
  if (app.mode !== 'f4t') return [];
  const active = activeSeatColors(app.state);
  const seated = new Set();
  const botReplaced = new Set();
  for (const c of active) {
    const seat = app.state.seats[c];
    if (seat.type === 'human' && seat.ownerId) {
      seated.add(seat.ownerId);
    } else if (seat.type === 'bot' && seat.replacedOwnerId) {
      botReplaced.add(seat.replacedOwnerId);
    }
  }
  return app.participants
    .filter((p) => p && typeof p.id === 'string' && !seated.has(p.id))
    .map((p) => ({ ...p, replacedByBot: botReplaced.has(p.id) }));
}

function seatParticipant(pid) {
  if (!isAuthority() || app.mode !== 'f4t' || app.state.phase !== 'lobby') return false;
  if (!pid || typeof pid !== 'string') return false;
  const alreadySeated = COLORS.some(
    (c) => app.state.seats[c].type === 'human' && app.state.seats[c].ownerId === pid
  );
  if (alreadySeated) return false;
  const preferredOrder = ['ruby', 'saffron', 'emerald', 'sapphire'];
  const openColor =
    preferredOrder.find((c) => app.state.seats[c].type === 'empty') ||
    (app.autoDefaultBotColor && app.state.seats[app.autoDefaultBotColor]?.type === 'bot' ? app.autoDefaultBotColor : null);
  if (!openColor) return false;
  if (app.autoDefaultBotColor === openColor) {
    app.autoDefaultBotColor = null;
  }
  const seat = app.state.seats[openColor];
  seat.type = 'human';
  seat.ownerId = pid;
  seat.ready = false;
  seat.replacedOwnerId = null;
  app.declinedAutoSeatIds.delete(pid);
  clearDefaultBotIfMultiPlayer();
  showLobbyError('');
  app.state.seq += 1;
  broadcastState();
  renderAll();
  return true;
}

function seatWaitingParticipants() {
  if (!isAuthority() || app.mode !== 'f4t' || app.state.phase !== 'lobby') return;
  app.declinedAutoSeatIds.clear();
  if (autoSeatNewParticipants()) {
    showLobbyError('');
    app.state.seq += 1;
    broadcastState();
    renderAll();
  }
}

function renderLobbyPanel() {
  const isHost = isAuthority();
  const activeCountNow = activeSeatColors(app.state).length;
  dom.playerCountGroup.hidden = !isHost;
  dom.formatPresetRow?.classList?.toggle('is-locked', !isHost);
  dom.lobbyPanel?.classList?.toggle('is-guest-view', !isHost);
  for (const btn of dom.playerCountRow.querySelectorAll('button[data-players]')) {
    const isSel = Number(btn.dataset.players) === (app.state.rules.teamMode ? 4 : activeCountNow);
    btn.classList.toggle('is-active', isSel);
    btn.setAttribute('aria-pressed', String(isSel));
  }
  const currentFmt = app.state.rules.matchFormat || DEFAULT_RULES.matchFormat;
  for (const btn of dom.formatPresetRow?.querySelectorAll?.('button[data-format]') || []) {
    const isSel = !app.state.rules.teamMode && btn.dataset.format === currentFmt;
    btn.classList.toggle('is-active', isSel);
    btn.setAttribute('aria-pressed', String(isSel));
    btn.disabled = !isHost;
  }
  const mode = MODES[currentFmt];
  dom.strategyMode.value = app.state.rules.teamMode ? 'teams' : mode ? currentFmt : '';
  dom.strategyMode.disabled = !isHost;
  dom.diceNote.hidden = !!mode || app.state.rules.teamMode;
  dom.formatNote.textContent = app.state.rules.teamMode ? 'Red and Yellow vs Green and Blue. Four seats are needed. ' + (app.state.rules.firstWinnerEnds ? 'The first player home wins for their team.' : 'Both partners must finish to win.') : mode ? mode.note : FORMAT_NOTES[currentFmt];
  dom.formatNote.hidden = !app.state.rules.teamMode && !mode && currentFmt !== 'classic';
  dom.rulesFieldset.classList.toggle('is-strategy', !!mode);
  dom.rulesFieldset.disabled = !isHost;
  dom.optCaptureToHome.checked = Boolean(app.state.rules.captureToHome);
  dom.optTripleSix.checked = app.state.rules.tripleSixForfeit;
  dom.optTeamMode.checked = Boolean(app.state.rules.teamMode);
  dom.optFirstWinner.checked = Boolean(app.state.rules.firstWinnerEnds);
  const botsOn = isBotsEnabled();
  dom.optSeatsLocked.checked = Boolean(app.state.rules.seatsLocked);
  if (dom.rowEnableBots) dom.rowEnableBots.hidden = !isHost;
  if (dom.optEnableBots) dom.optEnableBots.checked = botsOn;
  updateRulesSummaryPill();

  const waitingGuests = isHost ? getUnseatedParticipants() : [];
  const hasOpenCorner = COLORS.some((c) => app.state.seats[c].type === 'empty');
  if (dom.btnSeatRoom) {
    const showSeatBtn = isHost && waitingGuests.length > 0 && hasOpenCorner;
    dom.btnSeatRoom.hidden = !showSeatBtn;
    if (showSeatBtn) {
      dom.btnSeatRoom.textContent = waitingGuests.length === 1 ? 'Give seat' : `Give seats (${waitingGuests.length})`;
    }
  }

  if (dom.waitingRoomGroup && dom.waitingRoomList) {
    const showWaiting = isHost && waitingGuests.length > 0;
    dom.waitingRoomGroup.hidden = !showWaiting;
    if (showWaiting) {
      const waitKey = `${app.theme}:${hasOpenCorner || (app.autoDefaultBotColor && app.state.seats[app.autoDefaultBotColor]?.type === 'bot') ? 1 : 0}:${waitingGuests.map((p) => p.id).join(',')}`;
      if (dom.waitingRoomList.dataset?.identity !== waitKey) {
        dom.waitingRoomList.innerHTML = '';
        dom.waitingRoomList.dataset.identity = waitKey;
        const canSeatAny = hasOpenCorner || Boolean(app.autoDefaultBotColor && app.state.seats[app.autoDefaultBotColor]?.type === 'bot');
        for (const p of waitingGuests) {
          const chip = document.createElement('button');
          chip.type = 'button';
          chip.className = 'waiting-guest-chip';
          chip.disabled = !canSeatAny;
          chip.setAttribute('aria-label', canSeatAny ? 'Seat this player in the next open corner' : 'No empty seat left');
          const av = document.createElement('span');
          av.className = 'waiting-guest-avatar';
          av.appendChild(getProfileElement('avatar', p.id, 'waiting'));
          const nm = document.createElement('span');
          nm.className = 'waiting-guest-name';
          nm.appendChild(getProfileElement('name', p.id, 'waiting'));
          const add = document.createElement('span');
          add.className = 'waiting-guest-add';
          add.textContent = canSeatAny ? '+ Seat' : 'Full';
          chip.appendChild(av);
          chip.appendChild(nm);
          chip.appendChild(add);
          chip.addEventListener('click', () => {
            seatParticipant(p.id);
          });
          dom.waitingRoomList.appendChild(chip);
        }
      }
    } else if (dom.waitingRoomList.dataset?.identity) {
      dom.waitingRoomList.innerHTML = '';
      dom.waitingRoomList.dataset.identity = '';
    }
  }

  if (isHost) {
    dom.lobbyNote.hidden = false;
    dom.lobbyNote.textContent =
      waitingGuests.length > 0
        ? `${waitingGuests.length} in the room without a seat.`
        : activeCountNow >= 2
          ? 'Everyone is seated. Start when you are ready.'
          : botsOn
            ? 'Waiting for players. You can also give a seat to a bot.'
            : 'Waiting for someone in the room to open Ludo Pro.';
  } else {
    dom.lobbyNote.hidden = false;
    const mine = COLORS.find((c) => app.state.seats[c].type === 'human' && app.state.seats[c].ownerId === app.me.id);
    const hasOpenSeat = COLORS.some((c) => app.state.seats[c].type === 'empty');
    dom.lobbyNote.textContent = mine
      ? `You're ${COLOR_META[mine].name}. Waiting for the host to start.`
      : app.state.rules.seatsLocked
        ? 'The host has locked the seats. You can watch this match.'
        : hasOpenSeat
          ? 'Pick an empty seat to join.'
          : 'All seats are taken. You can watch this match.';
  }

  const mySeatColor = COLORS.find(
    (c) => app.state.seats[c].type === 'human' && app.state.seats[c].ownerId === app.me.id
  );
  const participantsKey = isHost ? app.participants.map((p) => p.id).join(',') : '';
  const seatsLocked = Boolean(app.state.rules?.seatsLocked);
  const existingRows = new Map();
  for (const row of [...dom.lobbySeats.children]) {
    if (row.dataset?.color) existingRows.set(row.dataset.color, row);
  }

  for (const color of COLORS) {
    const meta = COLOR_META[color];
    const seat = app.state.seats[color];
    const seatLabel = sanitizeSeatLabel(seat.label);
    const identityKey = `${isHost ? 1 : 0}:${seat.type}:${seat.ownerId || ''}:${seat.botStyle || ''}:${seatLabel}:${seatsLocked ? 1 : 0}:${botsOn ? 1 : 0}:${app.mode}:${app.theme}:${mySeatColor || ''}:${participantsKey}`;
    const prevRow = existingRows.get(color);
    if (prevRow && prevRow.dataset.identity === identityKey) {
      continue;
    }

    const isMineSeat = seat.type === 'human' && seat.ownerId === app.me.id;
    const row = document.createElement('div');
    row.className = `seat-setup-row seat-setup-row--${color}${seat.type === 'empty' ? ' is-empty' : ''}${isMineSeat ? ' is-mine' : ''}`;
    row.dataset.color = color;
    row.dataset.identity = identityKey;

    const head = document.createElement('div');
    head.className = 'seat-card-head';

    const emblem = document.createElement('span');
    emblem.className = `seat-emblem seat-emblem--${color}`;
    emblem.setAttribute('aria-hidden', 'true');
    emblem.innerHTML = renderShapeSvg(meta.shape);
    head.appendChild(emblem);

    const title = document.createElement('span');
    title.className = 'seat-setup-title';
    title.textContent = meta.name;
    head.appendChild(title);

    if (app.mode === 'f4t') {
      if (seat.type === 'human') {
        const badge = document.createElement('span');
        badge.className = 'seat-kind-pill';
        if (isMineSeat) {
          badge.textContent = 'You';
          badge.classList.add('is-you');
        } else {
          const ownerId = findOwnerId();
          badge.textContent = seat.ownerId === ownerId ? 'Host' : 'Player';
          badge.classList.add('is-human');
        }
        head.appendChild(badge);
      } else if (seat.type === 'bot') {
        const badge = document.createElement('span');
        badge.className = 'seat-kind-pill is-bot';
        badge.textContent = 'Bot';
        head.appendChild(badge);
      }
    }
    row.appendChild(head);

    if (app.mode === 'f4t' && seat.type === 'human' && seat.ownerId) {
      const sub = document.createElement('div');
      sub.className = 'seat-setup-sub';
      const avSlot = document.createElement('span');
      avSlot.className = 'player-avatar-slot';
      avSlot.appendChild(getProfileElement('avatar', seat.ownerId, 'lobby'));
      const nmSlot = document.createElement('span');
      nmSlot.className = 'player-name-slot';
      nmSlot.appendChild(getProfileElement('name', seat.ownerId, 'lobby'));
      sub.appendChild(avSlot);
      sub.appendChild(nmSlot);
      row.appendChild(sub);
    }

    const actions = document.createElement('div');
    actions.className = 'seat-card-actions';

    if (isHost) {
      const select = document.createElement('select');
      select.className = 'seat-select';
      select.id = `seat-select-${color}`;
      select.name = `seat-${color}`;
      select.setAttribute('aria-label', `${meta.name} seat assignment`);

      select.add(new Option('Empty', 'empty'));
      if (botsOn || seat.type === 'bot') {
        select.add(new Option('Bot', 'bot'));
      }

      let guestNum = 0;
      let hasMe = false;
      app.participants.forEach((p) => {
        const isMe = p.id === app.me.id;
        if (isMe) hasMe = true;
        else guestNum += 1;
        const label = isMe ? 'You (Host)' : `Guest ${guestNum}`;
        select.add(new Option(label, `p:${p.id}`));
      });
      if (!hasMe && app.me.id) {
        select.add(new Option('You (Host)', `p:${app.me.id}`));
      }
      if (seat.type === 'human' && seat.ownerId) {
        const val = `p:${seat.ownerId}`;
        if (![...select.options].some((o) => o.value === val)) {
          select.add(new Option(seat.ownerId === app.me.id ? 'You (Host)' : 'Seated Guest', val));
        }
        select.value = val;
      } else {
        select.value = seat.type;
      }

      select.addEventListener('change', () => {
        if (app.state.phase !== 'lobby') return;
        showLobbyError('');
        if (app.autoDefaultBotColor === color) {
          app.autoDefaultBotColor = null;
        }
        const val = select.value;
        const prevOwnerId = seat.type === 'human' ? seat.ownerId : null;
        if (val === 'empty' || val === 'bot') {
          if (prevOwnerId) app.declinedAutoSeatIds.add(prevOwnerId);
          seat.type = val;
          seat.ownerId = null;
        } else if (val.startsWith('p:')) {
          const pid = val.slice(2);
          app.declinedAutoSeatIds.delete(pid);
          if (prevOwnerId && prevOwnerId !== pid) {
            app.declinedAutoSeatIds.add(prevOwnerId);
          }
          for (const other of COLORS) {
            if (other !== color && app.state.seats[other].type === 'human' && app.state.seats[other].ownerId === pid) {
              app.state.seats[other].type = 'empty';
              app.state.seats[other].ownerId = null;
            }
          }
          seat.type = 'human';
          seat.ownerId = pid;
          clearDefaultBotIfMultiPlayer();
        }
        app.state.seq += 1;
        broadcastState();
        renderAll();
        document.getElementById(`seat-select-${color}`)?.focus();
      });
      actions.appendChild(select);
    } else {
      // Guest controls: 1-tap sit/switch or leave own seat
      if (seat.type === 'human' && seat.ownerId === app.me.id) {
        const actionBtn = document.createElement('button');
        actionBtn.type = 'button';
        actionBtn.className = 'seat-action-btn';
        actionBtn.textContent = 'Leave seat';
        actionBtn.addEventListener('click', () => {
          const ownerId = findOwnerId();
          if (ownerId) bridge.sendTcp(ownerId, { type: 'LEAVE_SEAT', color });
        });
        actions.appendChild(actionBtn);
      } else if (seat.type === 'empty' && !seatsLocked) {
        const actionBtn = document.createElement('button');
        actionBtn.type = 'button';
        actionBtn.className = `seat-action-btn${mySeatColor ? '' : ' seat-action-btn--sit'}`;
        actionBtn.textContent = mySeatColor ? 'Switch here' : 'Sit here';
        actionBtn.addEventListener('click', () => {
          const ownerId = findOwnerId();
          if (ownerId) bridge.sendTcp(ownerId, { type: 'JOIN_SEAT', color });
        });
        actions.appendChild(actionBtn);
      }
    }

    if (actions.children.length > 0) {
      row.appendChild(actions);
    }

    if (prevRow) {
      dom.lobbySeats.replaceChild(row, prevRow);
    } else {
      dom.lobbySeats.appendChild(row);
    }
  }

  if (dom.lobbySeats?.dataset) {
    dom.lobbySeats.dataset.povRot = String(getEffectiveBoardRotation());
  }

  const activeCount = activeSeatColors(app.state).length;
  const botCount = COLORS.filter((c) => app.state.seats[c].type === 'bot').length;
  const minNeeded = mode?.min || (app.state.rules?.teamMode ? 4 : 2);
  if (dom.btnJoinMatch) {
    const showJoin = !isHost && app.mode === 'f4t' && !mySeatColor && !seatsLocked && hasOpenCorner;
    dom.btnJoinMatch.hidden = !showJoin;
  }
  dom.btnStart.hidden = !isHost;
  dom.btnStart.disabled = !botsOn && activeCount < minNeeded;
  if (dom.btnQuickBot) {
    const showQuickBot = isHost && !botsOn && activeCount < minNeeded && !app.state.rules?.teamMode;
    dom.btnQuickBot.hidden = !showQuickBot;
  }
  if (isHost) {
    if (!botsOn) {
      if (activeCount < minNeeded) {
        dom.btnStart.textContent = app.state.rules?.teamMode ? 'Teams need 4 players' : 'Waiting for players';
      } else {
        dom.btnStart.textContent = `Start match (${activeCount} players)`;
      }
    } else if (activeCount < 2) {
      dom.btnStart.textContent = activeCount === 0 ? 'Start vs bot' : 'Start vs bot';
    } else if (app.state.rules.teamMode && activeCount < 4) {
      dom.btnStart.textContent = 'Fill with bots and start';
    } else if (botCount > 0 && activeCount === 2) {
      dom.btnStart.textContent = 'Start match (2 players)';
    } else {
      dom.btnStart.textContent = `Start match (${activeCount} players)`;
    }
  }
  if (mode && activeCount < minNeeded) {
    dom.btnStart.textContent = botsOn ? 'Fill with bots and start' : 'Needs ' + minNeeded + ' players';
    if (dom.btnQuickBot) dom.btnQuickBot.textContent = 'Fill with bots and start';
  } else if (dom.btnQuickBot) dom.btnQuickBot.textContent = 'Play with bot';
  showLobbyError('');
}

function formatWinnerHeading(state) {
  const winnerColor = state?.rankings?.[0];
  if (!winnerColor || !COLOR_META[winnerColor]) return 'Match complete';
  const nameOf = (c) => sanitizeSeatLabel(state?.seats?.[c]?.label) || COLOR_META[c].name;
  if (state.strategy?.winners?.length > 1) return state.strategy.winners.map(nameOf).join(' & ') + ' tie';
  const winnerName = nameOf(winnerColor);
  const partnerColor = state.rules?.teamMode ? TEAM_PARTNER[winnerColor] : null;
  if (partnerColor && COLOR_META[partnerColor]) {
    return `${winnerName} & ${nameOf(partnerColor)} win`;
  }
  return `${winnerName} wins`;
}

function renderTurnCard(isPodsMode) {
  const isFinished = app.state.phase === 'finished';
  const color = (isFinished && app.state.rankings[0]) || app.state.currentColor;
  const meta = COLOR_META[color];
  const seat = app.state.seats[color];
  const myTurn = isLocalUsersTurn();
  const isMove = app.state.turnPhase === 'move';
  const isChoosingDie = app.state.turnPhase === 'choose_die';

  dom.turnPanel.className = `rail-card turn-card turn-card--${color}${myTurn ? ' is-mine' : ''}`;
  dom.turnEmblem.className = `seat-emblem seat-emblem--${color}`;
  dom.turnEmblem.innerHTML = renderShapeSvg(meta.shape);

  const seatLabel = sanitizeSeatLabel(seat?.label);
  // The pod layout hides the turn header. Its profiles would reload on every turn.
  const showAvatar = !isPodsMode && !isFinished && app.mode === 'f4t' && seat?.type === 'human' && seat.ownerId;
  const useTurnProfile = showAvatar && !seatLabel;
  if (dom.turnAvatar) {
    dom.turnAvatar.hidden = !showAvatar;
    if (showAvatar) {
      const avKey = `av:${seat.ownerId}:${app.theme}`;
      if (dom.turnAvatar.dataset?.key !== avKey) {
        if (dom.turnAvatar.dataset) dom.turnAvatar.dataset.key = avKey;
        dom.turnAvatar.textContent = '';
        dom.turnAvatar.appendChild(getProfileElement('avatar', seat.ownerId, 'turn'));
      }
    } else if (dom.turnAvatar.dataset?.key) {
      dom.turnAvatar.dataset.key = '';
      dom.turnAvatar.textContent = '';
    }
  }
  if (dom.turnBadge) {
    dom.turnBadge.hidden = isFinished;
    if (!isFinished) {
      dom.turnBadge.textContent = myTurn
        ? 'Your turn'
        : seat?.away
          ? 'Away'
          : seat?.type === 'bot'
            ? 'Bot turn'
            : 'Their turn';
      dom.turnBadge.className = `turn-badge${myTurn ? ' is-mine' : ''}`;
    }
  }
  const turnKey = isFinished
    ? `fin:${app.state.seq}:${formatWinnerHeading(app.state)}`
    : useTurnProfile
      ? `p:${seat.ownerId}:${app.theme}${myTurn ? ':me' : ''}`
      : `t:${seatLabel || getSeatName(color)}${myTurn ? ':me' : ''}`;
  dom.turnPlayer.classList.toggle('is-mine', !isFinished && myTurn);
  if (dom.turnPlayer.dataset?.key !== turnKey) {
    if (dom.turnPlayer.dataset) dom.turnPlayer.dataset.key = turnKey;
    if (useTurnProfile) {
      dom.turnPlayer.textContent = '';
      const slot = document.createElement('span');
      slot.className = 'player-name-slot';
      slot.appendChild(getProfileElement('name', seat.ownerId, 'turn'));
      dom.turnPlayer.appendChild(slot);
    } else if (isFinished) {
      dom.turnPlayer.textContent = formatWinnerHeading(app.state);
    } else {
      dom.turnPlayer.textContent = seatLabel || getSeatName(color);
    }
  }

  const lastMessage = app.state.lastEvent?.message || '';
  dom.turnHint.textContent = lastMessage;

  dom.btnRoll.className = `roll-btn roll-btn--${color}`;
  const canRoll =
    !isFinished && myTurn && app.state.turnPhase === 'roll' && !board.isAnimating() && !app.rollingAnim;
  if (!app.rollingAnim) {
    setDieFaceValue(canRoll && !app.state.dice ? 0 : app.state.dice || app.displayDice || 0);
  }
  dom.btnRoll.disabled = !canRoll;
  for (const [podColor, ref] of cornerPodRefs.entries()) {
    ref.pod.classList.toggle('is-ready-roll', canRoll && podColor === color);
  }
  if (dom.rollHandCue) {
    dom.rollHandCue.hidden = !(canRoll && !app.hasRolledOnce);
  }
  dom.diceZone.hidden = isFinished;
  dom.btnShowResults.hidden = !isFinished;
  if (!isFinished) {
    if (dom.btnCardPlayAgain) dom.btnCardPlayAgain.hidden = true;
    if (dom.cardRematchStatus) dom.cardRematchStatus.hidden = true;
  } else {
    renderRematch();
  }

  let secondary = '';
  let status = ''; // Visible line under the die. The same facts reach screen readers through the button.
  if (app.guestDecisionPending) {
    status = isMove ? 'Moving…' : 'Keeping die…';
  } else if (app.rollingAnim) {
    dom.rollPrimary.textContent = 'Rolling…';
    status = 'Rolling…';
  } else if (isMove) {
    dom.rollPrimary.textContent = `Rolled ${app.state.dice}`;
    secondary = myTurn ? 'Tap a ringed piece to move' : 'Choosing a piece';
    status = secondary;
  } else if (isChoosingDie) {
    dom.rollPrimary.textContent = `Rolled ${app.state.pendingChoice.dice.join(' and ')}`;
    secondary = myTurn ? 'Choose the number to keep' : 'Choosing a number';
    status = secondary;
  } else if (canRoll) {
    dom.rollPrimary.textContent = 'Roll';
    if (app.state.consecutiveSixes > 0) secondary = 'You rolled a 6, so you go again';
    status = app.state.consecutiveSixes > 0 ? 'You rolled a 6. Roll again' : 'Tap the die to roll';
  } else if (myTurn) {
    dom.rollPrimary.textContent = 'Roll'; // Your piece is still moving; the die unlocks when it lands.
  } else if (seat.away) {
    dom.rollPrimary.textContent = `${meta.name} is away`;
    secondary = 'Their turn will be skipped';
    status = 'Away. Their turn will be skipped';
  } else {
    dom.rollPrimary.textContent = seat.type === 'bot' ? 'Bot is playing' : 'Waiting for their roll';
    status = dom.rollPrimary.textContent;
  }
  dom.turnStatus.textContent = status;
  dom.turnStatus.hidden = isFinished;
  dom.rollSecondary.textContent = secondary;
  dom.rollSecondary.hidden = !secondary;

}

function transferSeatToViewer(color, targetId, { actorId = app.me.id } = {}) {
  if (!isAuthority() || app.mode !== 'f4t' || app.state.phase !== 'playing') return false;
  if (!COLORS.includes(color) || !targetId || typeof targetId !== 'string') return false;
  if (app.state.rankings.includes(color) || app.state.strategy?.out.includes(color)) return false;
  const seat = app.state.seats[color];
  if (!seat || seat.type === 'empty') return false;
  const isHostActor = actorId === app.me.id;
  const canTransfer =
    (seat.type === 'human' && seat.ownerId === actorId) ||
    (isHostActor && (seat.type === 'bot' || Boolean(seat.away)));
  if (!canTransfer) return false;
  if (seat.type === 'human' && seat.ownerId === targetId) return false;
  const presentIds = getPresentParticipantIds();
  if (!presentIds.has(targetId)) return false;
  const alreadySeated = COLORS.some(
    (c) => app.state.seats[c].type === 'human' && app.state.seats[c].ownerId === targetId
  );
  if (alreadySeated) return false;

  const hadHumanOwner = seat.type === 'human' && Boolean(seat.ownerId);
  const wasBot = seat.type === 'bot';
  seat.type = 'human';
  seat.ownerId = targetId;
  seat.replacedOwnerId = null;
  seat.label = '';
  delete seat.away;
  delete app.awayUntil[color];
  app.consecutiveTimeouts[color] = 0;
  if (!app.state.strategy && app.state.currentColor === color) {
    const clock = app.turnClock;
    if (wasBot || !clock || clock.key !== turnKey(app.state)) {
      app.turnClock = null;
    } else if (clock.endsAt) {
      clock.endsAt = Math.min(Math.max(clock.endsAt, Date.now() + REJOIN_MIN_MS), clock.capAt || clock.endsAt);
    }
  }
  app.state.seq += 1;
  const note = hadHumanOwner
    ? `${COLOR_META[color].name} transferred their seat to a viewer.`
    : `A viewer took over the ${COLOR_META[color].name} seat.`;
  pushLog(note);
  announce(note);
  renderAll();
  if (app.state.currentColor === color && !app.rollingAnim && !board.isAnimating()) {
    scheduleAutomation();
  }
  broadcastState();
  return true;
}

function getTransferableSeatColors() {
  if (app.mode !== 'f4t' || app.state.phase !== 'playing') return [];
  const isHost = isAuthority();
  return activeSeatColors(app.state).filter((c) => {
    if (app.state.rankings.includes(c) || app.state.strategy?.out.includes(c)) return false;
    const seat = app.state.seats[c];
    if (!seat || seat.type === 'empty') return false;
    if (seat.type === 'human' && seat.ownerId === app.me.id) return true;
    return isHost && (seat.type === 'bot' || Boolean(seat.away));
  });
}

function sendOrTransferSeat(color, targetId) {
  if (!isAuthority()) {
    const ownerId = findOwnerId();
    if (ownerId) bridge.sendTcp(ownerId, { type: 'TRANSFER_SEAT', color, targetId });
    return;
  }
  const ok = transferSeatToViewer(color, targetId, { actorId: app.me.id });
  if (!ok) {
    showNotice('That viewer is no longer available to take this seat.', { tone: 'warn' });
  }
}

function openTransferConfirm(color, targetId) {
  if (!dom.transferDialog) {
    sendOrTransferSeat(color, targetId);
    return;
  }
  const seat = app.state.seats[color];
  const isMine = seat?.type === 'human' && seat.ownerId === app.me.id;
  app.pendingTransfer = { color, targetId };
  dom.transferTitle.textContent = `Transfer ${COLOR_META[color].name} seat?`;
  dom.transferSub.textContent = isMine
    ? 'This viewer takes over your pieces and you switch to watching.'
    : 'This viewer takes over the seat and plays from here.';
  dom.transferOptionsList.textContent = '';
  const row = document.createElement('li');
  row.className = 'transfer-option-row';
  const av = document.createElement('span');
  av.className = 'player-avatar-slot';
  av.appendChild(getProfileElement('avatar', targetId, 'watcher'));
  const nm = document.createElement('span');
  nm.className = 'player-name-slot lobby-watcher-name';
  nm.appendChild(getProfileElement('name', targetId, 'watcher'));
  row.appendChild(av);
  row.appendChild(nm);
  dom.transferOptionsList.appendChild(row);
  dom.btnTransferYes.hidden = false;
  if (dom.confirmLobbyDialog?.open) dom.confirmLobbyDialog.close();
  dom.transferDialog.showModal();
}

function openTransferDialogForColor(color) {
  const watchers = getSpectatorParticipants();
  if (watchers.length === 0) {
    showNotice('No viewers are watching right now.', { tone: 'info' });
    return;
  }
  if (watchers.length === 1) {
    openTransferConfirm(color, watchers[0].id);
    return;
  }
  if (!dom.transferDialog) return;
  const seat = app.state.seats[color];
  const isMine = seat?.type === 'human' && seat.ownerId === app.me.id;
  app.pendingTransfer = null;
  dom.transferTitle.textContent = `Transfer ${COLOR_META[color].name} seat`;
  dom.transferSub.textContent = isMine
    ? 'Choose a viewer to take over your pieces. You will switch to watching.'
    : 'Choose a viewer to take over this seat.';
  dom.transferOptionsList.textContent = '';
  for (const p of watchers) {
    const row = document.createElement('li');
    row.className = 'transfer-option-row';
    const av = document.createElement('span');
    av.className = 'player-avatar-slot';
    av.appendChild(getProfileElement('avatar', p.id, 'watcher'));
    const nm = document.createElement('span');
    nm.className = 'player-name-slot lobby-watcher-name';
    nm.appendChild(getProfileElement('name', p.id, 'watcher'));
    const giveBtn = document.createElement('button');
    giveBtn.type = 'button';
    giveBtn.className = 'seat-action-btn seat-action-btn--sit lobby-watcher-action';
    giveBtn.textContent = 'Give seat';
    giveBtn.setAttribute('aria-label', `Give ${COLOR_META[color].name} seat to viewer`);
    giveBtn.addEventListener('click', () => {
      dom.transferDialog.close();
      app.pendingTransfer = null;
      sendOrTransferSeat(color, p.id);
    });
    row.appendChild(av);
    row.appendChild(nm);
    row.appendChild(giveBtn);
    dom.transferOptionsList.appendChild(row);
  }
  dom.btnTransferYes.hidden = true;
  if (dom.confirmLobbyDialog?.open) dom.confirmLobbyDialog.close();
  dom.transferDialog.showModal();
}

function openTransferDialogForViewer(targetId, colors) {
  if (!colors || colors.length === 0) return;
  if (colors.length === 1) {
    openTransferConfirm(colors[0], targetId);
    return;
  }
  if (!dom.transferDialog) return;
  app.pendingTransfer = null;
  dom.transferTitle.textContent = 'Choose a seat to transfer';
  dom.transferSub.textContent = 'Select which seat this viewer should take over.';
  dom.transferOptionsList.textContent = '';
  for (const color of colors) {
    const seat = app.state.seats[color];
    const meta = COLOR_META[color];
    const row = document.createElement('li');
    row.className = 'transfer-option-row';
    const dot = document.createElement('span');
    dot.className = `seat-emblem seat-emblem--${color}`;
    dot.setAttribute('aria-hidden', 'true');
    dot.innerHTML = renderShapeSvg(meta.shape);
    const info = document.createElement('div');
    info.className = 'transfer-option-info';
    const nameEl = document.createElement('div');
    nameEl.className = 'transfer-option-name';
    nameEl.textContent = `${meta.name} seat`;
    const subEl = document.createElement('div');
    subEl.className = 'transfer-option-sub';
    subEl.textContent =
      seat.type === 'bot' ? 'Bot playing' : seat.ownerId === app.me.id ? 'Your seat' : 'Away player';
    info.appendChild(nameEl);
    info.appendChild(subEl);
    const giveBtn = document.createElement('button');
    giveBtn.type = 'button';
    giveBtn.className = 'seat-action-btn seat-action-btn--sit lobby-watcher-action';
    giveBtn.textContent = `Give ${meta.name}`;
    giveBtn.addEventListener('click', () => {
      dom.transferDialog.close();
      app.pendingTransfer = null;
      sendOrTransferSeat(color, targetId);
    });
    row.appendChild(dot);
    row.appendChild(info);
    row.appendChild(giveBtn);
    dom.transferOptionsList.appendChild(row);
  }
  dom.btnTransferYes.hidden = true;
  if (dom.confirmLobbyDialog?.open) dom.confirmLobbyDialog.close();
  dom.transferDialog.showModal();
}

function takeOverBotSeat(color, ownerId) {
  if (!isAuthority() || app.state.phase !== 'playing') return false;
  if (!ownerId || typeof ownerId !== 'string') return false;
  const seat = app.state.seats[color];
  if (!seat || seat.type !== 'bot' || app.removedIds.has(ownerId)) return false;
  const alreadySeated = COLORS.some(
    (c) => app.state.seats[c].type === 'human' && app.state.seats[c].ownerId === ownerId
  );
  if (alreadySeated) return false;
  const presentIds = getPresentParticipantIds();
  if (seat.replacedOwnerId && seat.replacedOwnerId !== ownerId && presentIds.has(seat.replacedOwnerId)) {
    return false;
  }
  seat.type = 'human';
  seat.ownerId = ownerId;
  seat.replacedOwnerId = null;
  seat.away = false;
  app.consecutiveTimeouts[color] = 0;
  app.state.seq += 1;
  pushLog(`A player took over the ${COLOR_META[color].name} seat.`);
  announce(`A player took over the ${COLOR_META[color].name} seat.`);
  renderAll();
  if (app.state.currentColor === color && !app.rollingAnim && !board.isAnimating()) {
    scheduleAutomation();
  }
  broadcastState();
  return true;
}

function reclaimSeatFromBot(color, ownerId) {
  if (!isAuthority() || app.state.phase !== 'playing') return;
  const seat = app.state.seats[color];
  if (!seat || seat.type !== 'bot' || seat.replacedOwnerId !== ownerId) return;
  seat.type = 'human';
  seat.ownerId = ownerId;
  seat.replacedOwnerId = null;
  app.consecutiveTimeouts[color] = 0;
  app.state.seq += 1;
  pushLog(`${COLOR_META[color].name} reclaimed their seat.`);
  announce(`${COLOR_META[color].name} reclaimed their seat.`);
  renderAll();
  if (app.state.currentColor === color && !app.rollingAnim && !board.isAnimating()) {
    scheduleAutomation();
  }
  broadcastState();
}

function replaceSeatWithBot(color, { reason = 'offline' } = {}) {
  if (!isAuthority() || app.state.phase !== 'playing') return;
  const seat = app.state.seats[color];
  if (!seat || seat.type !== 'human') return;
  seat.replacedOwnerId = seat.ownerId || null;
  seat.type = 'bot';
  seat.ownerId = null;
  seat.botStyle = seat.botStyle || 'hunter';
  app.consecutiveTimeouts[color] = 0;
  app.state.seq += 1;
  const note = reason === 'AFK'
    ? `${COLOR_META[color].name} timed out twice and switched to a bot.`
    : reason === 'teammate'
      ? `${COLOR_META[color].name} left. A bot plays on for their teammate.`
    : reason === 'voluntary'
      ? `${COLOR_META[color].name} handed their seat to a bot.`
      : `${COLOR_META[color].name} switched to a bot.`;
  pushLog(note);
  announce(note);
  renderAll();
  if (app.state.currentColor === color && !app.rollingAnim && !board.isAnimating()) {
    scheduleAutomation();
  }
  broadcastState();
}

/** Rush places are decided on points at the end, so finishing early is not a rank yet. */
function finishedLabel(rankIdx) {
  const isOpenRush = app.state.phase === 'playing' && app.state.rules?.matchFormat === 'rush';
  return isOpenRush ? 'Done' : `#${rankIdx + 1}`;
}

const YARD_CENTERS = {
  ruby: [3, 3],
  emerald: [12, 3],
  saffron: [12, 12],
  sapphire: [3, 12],
};
const cornerPodRefs = new Map();

function getRotatedCorner(color) {
  const [x, y] = YARD_CENTERS[color];
  const r = ((app.boardRotation % 4) + 4) % 4;
  let rx = x;
  let ry = y;
  if (r === 1) {
    rx = 15 - y;
    ry = x;
  } else if (r === 2) {
    rx = 15 - x;
    ry = 15 - y;
  } else if (r === 3) {
    rx = y;
    ry = 15 - x;
  }
  return { isLeft: rx < 7.5, isTop: ry < 7.5 };
}

function getPodSpacer(existing, slotKey) {
  if (existing?.className === 'corner-pod-spacer' && existing.dataset.slot === slotKey) return existing;
  const spacer = document.createElement('div');
  spacer.className = 'corner-pod-spacer';
  spacer.dataset.slot = slotKey;
  spacer.setAttribute('aria-hidden', 'true');
  return spacer;
}

function renderCornerPods() {
  const isPodsMode = app.state.phase === 'playing' && !(app.mode === 'f4t' && app.ownerMissing);
  if (!dom.boardPodsTop || !dom.boardPodsBottom) return;
  if (!isPodsMode) {
    dom.boardPodsTop.hidden = true;
    dom.boardPodsBottom.hidden = true;
    if (dom.btnRoll && dom.diceZone && dom.btnRoll.parentElement !== dom.diceZone) {
      dom.diceZone.appendChild(dom.btnRoll);
    }
    if (cornerPodRefs.size) {
      dom.boardPodsTop.textContent = '';
      dom.boardPodsBottom.textContent = '';
      cornerPodRefs.clear();
    }
    return;
  }

  dom.boardPodsTop.hidden = false;
  dom.boardPodsBottom.hidden = false;

  const active = activeSeatColors(app.state);
  const presentIds = getPresentParticipantIds();
  const totalTokens = getFormatTokenCount(app.state);
  const isViewerSeated =
    app.mode === 'f4t' &&
    COLORS.some((c) => app.state.seats[c].type === 'human' && app.state.seats[c].ownerId === app.me.id);

  const slots = { tl: null, tr: null, bl: null, br: null };
  const activeSet = new Set(active);
  for (const [color, ref] of [...cornerPodRefs.entries()]) {
    if (!activeSet.has(color)) {
      if (dom.btnRoll && dom.diceZone && dom.btnRoll.parentElement === ref.dieSlot) {
        dom.diceZone.appendChild(dom.btnRoll);
      }
      ref.pod.remove();
      cornerPodRefs.delete(color);
    }
  }

  for (const color of active) {
    const seat = app.state.seats[color];
    const meta = COLOR_META[color];
    const { isLeft, isTop } = getRotatedCorner(color);
    const slotKey = `${isTop ? 't' : 'b'}${isLeft ? 'l' : 'r'}`;
    const isCurrent = app.state.strategy?.simultaneous
      ? !app.state.strategy.out.includes(color) && !app.state.strategy.locked.includes(color)
      : app.state.currentColor === color;
    const isMine = isCurrent && isLocalUsersTurn() && seat.ownerId === app.me.id;
    const isMe = app.mode === 'f4t' && seat.type === 'human' && seat.ownerId === app.me.id;
    const isOffline = Boolean(seat.away);
    const rankIdx = app.state.strategy?.winners?.includes(color) ? 0 : app.state.rankings.indexOf(color);
    const homeCount = getFinishedTokenCount(app.state, color);
    const showRemoveBtn =
      app.mode === 'f4t' &&
      isAuthority() &&
      seat.type === 'human' &&
      !isMe &&
      rankIdx === -1 &&
      (isOffline || isIdlePlayer(color));
    const showLeaveBtn = rankIdx === -1 && isMe;
    const canReclaim = seat.type === 'bot' && seat.replacedOwnerId === app.me.id;
    const canTakeOver =
      app.mode === 'f4t' &&
      seat.type === 'bot' &&
      !canReclaim &&
      !isViewerSeated &&
      (!seat.replacedOwnerId || !presentIds.has(seat.replacedOwnerId));
    const isChamp = isSeatChampion(color);
    const champStreak = isChamp ? app.champion.streak || 1 : 0;
    const seatLabel = sanitizeSeatLabel(seat.label);
    const identityKey = `${app.performanceMode}:${seat.type}:${seat.ownerId || ''}:${seatLabel}:${app.mode}:${app.theme}:${isLeft ? 'L' : 'R'}`;

    let ref = cornerPodRefs.get(color);
    if (!ref || ref.pod.dataset.identity !== identityKey) {
      if (ref) {
        if (dom.btnRoll && dom.diceZone && dom.btnRoll.parentElement === ref.dieSlot) {
          dom.diceZone.appendChild(dom.btnRoll);
        }
        ref.pod.remove();
      }
      const pod = document.createElement('div');
      pod.dataset.color = color;
      pod.dataset.identity = identityKey;

      const topRow = document.createElement('div');
      topRow.className = 'pod-top';

      const avatarWrap = document.createElement('div');
      avatarWrap.className = 'pod-avatar-wrap';
      avatarWrap.title = seatLabel || getSeatName(color);
      if (!app.performanceMode && seat.type === 'human' && app.mode === 'f4t' && seat.ownerId) {
        const avSlot = document.createElement('span');
        avSlot.className = 'player-avatar-slot pod-avatar-slot';
        avSlot.appendChild(getProfileElement('avatar', seat.ownerId, 'pod'));
        avatarWrap.appendChild(avSlot);
      } else {
        const fallback = document.createElement('span');
        fallback.className = `pod-avatar-fallback pod-avatar-fallback--${color}`;
        fallback.setAttribute('aria-hidden', 'true');
        const labelForInit = seatLabel || getSeatName(color);
        fallback.textContent = seat.type === 'bot' ? 'BOT' : labelForInit.slice(0, 1).toUpperCase();
        avatarWrap.appendChild(fallback);
      }

      const dieSlot = document.createElement('div');
      dieSlot.className = 'pod-die-slot';

      const rollArrow = document.createElement('span');
      rollArrow.className = 'pod-roll-arrow';
      rollArrow.setAttribute('aria-hidden', 'true');
      rollArrow.innerHTML =
        '<svg viewBox="0 0 28 28" aria-hidden="true">' +
        '<polygon points="3,14 16,4 16,9.5 25,9.5 25,18.5 16,18.5 16,24" fill="#FBBF24" stroke="#23190B" stroke-width="2" stroke-linejoin="round"/>' +
        '<polygon points="6.5,14 15,7.2 15,11 23,11 23,14" fill="#FEF08A" opacity="0.72"/>' +
        '</svg>';

      const meter = document.createElement('span');
      meter.className = 'pod-focus-meter';
      meter.setAttribute('role', 'img');
      for (let i = 0; i < MAX_CHARGE; i += 1) meter.appendChild(document.createElement('span'));
      avatarWrap.appendChild(meter);

      topRow.appendChild(avatarWrap);
      topRow.appendChild(dieSlot);

      const timerSec = document.createElement('span');
      timerSec.className = 'pod-timer-sec';

      const progress = document.createElement('div');
      progress.className = 'pod-progress';

      const timerTrack = document.createElement('div');
      timerTrack.className = 'pod-timer-track';
      timerTrack.hidden = true;
      const timerFill = document.createElement('div');
      timerFill.className = 'pod-timer-fill';
      timerTrack.appendChild(timerFill);

      pod.appendChild(topRow);
      pod.appendChild(rollArrow);
      pod.appendChild(timerSec);
      pod.appendChild(progress);
      pod.appendChild(timerTrack);

      ref = { pod, avatarWrap, meter, dieSlot, progress, timerTrack, timerFill, timerSec, rankBadge: null };
      cornerPodRefs.set(color, ref);
    }

    const badgeKey = `${isChamp ? champStreak : 0}:${isOffline ? 1 : 0}`;
    if (ref.avatarWrap && ref.avatarWrap.dataset?.badgeKey !== badgeKey) {
      if (ref.avatarWrap.dataset) ref.avatarWrap.dataset.badgeKey = badgeKey;
      ref.avatarWrap.querySelector?.('.avatar-crown')?.remove();
      ref.avatarWrap.querySelector?.('.pod-away-dot')?.remove();
      if (isChamp) {
        const crown = document.createElement('span');
        crown.className = 'avatar-crown';
        crown.setAttribute('aria-label', champStreak >= 2 ? `Champion, ${champStreak} wins in a row` : 'Reigning champion');
        crown.innerHTML = CROWN_SVG;
        ref.avatarWrap.appendChild(crown);
      }
      if (isOffline) {
        const offDot = document.createElement('span');
        offDot.className = 'pod-away-dot';
        offDot.setAttribute('title', 'Away');
        offDot.setAttribute('aria-label', 'Away');
        ref.avatarWrap.appendChild(offDot);
      }
    }

    const charge = app.state.charge?.[color] || 0;
    ref.meter.hidden = !!app.state.strategy || !app.state.rules.chargeEnabled || rankIdx !== -1;
    ref.meter.classList.toggle('is-full', charge >= MAX_CHARGE);
    ref.meter.setAttribute('aria-label', charge >= MAX_CHARGE ? 'Focus Roll ready' : `Focus Roll ${charge} of ${MAX_CHARGE}`);
    [...ref.meter.children].forEach((pip, i) => pip.classList.toggle('is-on', i < charge));

    const isFinished = rankIdx !== -1;
    const isOpenRush = app.state.phase === 'playing' && app.state.rules?.matchFormat === 'rush';
    const rankLabel = isFinished ? finishedLabel(rankIdx) : '';
    const showRankInDie = isFinished && !isCurrent;
    const readyToRoll =
      isCurrent && isMine && app.state.turnPhase === 'roll' && !board.isAnimating() && !app.rollingAnim;
    const keepTimeLow = isCurrent && ref.pod.classList.contains('is-time-low');
    ref.pod.dataset.slot = slotKey;
    ref.pod.className = `corner-pod corner-pod--${color} corner-pod--${isLeft ? 'left' : 'right'} corner-pod--${slotKey}${isCurrent ? ' is-active' : ''}${isMine ? ' is-mine' : ''}${readyToRoll ? ' is-ready-roll' : ''}${isOffline ? ' is-away' : ''}${showRankInDie ? ' is-finished' : ''}${keepTimeLow ? ' is-time-low' : ''}`;
    if (!isCurrent) {
      ref.timerSec.textContent = '';
    }

    const teamLabel = app.state.rules.teamMode ? (color === 'ruby' || color === 'saffron' ? 'Team A' : 'Team B') : '';
    const progKey = `${homeCount}:${totalTokens}:${rankIdx}:${teamLabel}`;
    if (ref.progress.dataset.key !== progKey) {
      ref.progress.dataset.key = progKey;
      ref.progress.textContent = teamLabel;
    }

    const rankKey = showRankInDie ? `${rankIdx + 1}:${rankLabel}` : '';
    if (isCurrent && !app.state.strategy) {
      if (ref.rankBadge) {
        ref.rankBadge.remove();
        ref.rankBadge = null;
      }
      ref.dieSlot.dataset.rankKey = '';
      if (dom.btnRoll && dom.btnRoll.parentElement !== ref.dieSlot) {
        ref.dieSlot.appendChild(dom.btnRoll);
        if (!app.rollingAnim) {
          setDieFaceValue(readyToRoll && !app.state.dice ? 0 : app.state.dice || app.displayDice || 0);
        }
      }
    } else {
      if (dom.btnRoll && dom.btnRoll.parentElement === ref.dieSlot) {
        dom.diceZone.appendChild(dom.btnRoll);
      }
      if ((ref.dieSlot.dataset.rankKey || '') !== rankKey) {
        ref.dieSlot.dataset.rankKey = rankKey;
        if (ref.rankBadge) {
          ref.rankBadge.remove();
          ref.rankBadge = null;
        }
        if (rankKey) {
          const rankNum = rankIdx + 1;
          const placeText = isOpenRush
            ? 'Finished'
            : ['1st place', '2nd place', '3rd place', '4th place'][rankIdx] || `Place ${rankNum}`;
          const badge = document.createElement('span');
          badge.className = isOpenRush
            ? 'pod-rank-badge is-text'
            : `pod-rank-badge pod-rank-badge--${rankNum}`;
          badge.setAttribute('aria-label', placeText);
          badge.title = placeText;
          if (isOpenRush) {
            badge.textContent = rankLabel;
          } else {
            const hash = document.createElement('span');
            hash.className = 'pod-rank-hash';
            hash.setAttribute('aria-hidden', 'true');
            hash.textContent = '#';
            const num = document.createElement('span');
            num.className = 'pod-rank-num';
            num.setAttribute('aria-hidden', 'true');
            num.textContent = String(rankNum);
            badge.appendChild(hash);
            badge.appendChild(num);
          }
          ref.rankBadge = badge;
          ref.dieSlot.appendChild(badge);
        }
      }
    }

    if (app.state.strategy) {
      if (!ref.summary) {
        ref.summary = document.createElement('span');
        ref.summary.className = 'strategy-score';
        ref.dieSlot.appendChild(ref.summary);
      }
      renderStrategyScore(ref.summary, color);
    }
    slots[slotKey] = ref.pod;
  }

  const syncRow = (rowEl, leftKey, leftNode, rightKey, rightNode) => {
    // Replacing even an empty spacer detaches its sibling's avatar iframe.
    const desired = [
      leftNode || getPodSpacer(rowEl.children[0], leftKey),
      rightNode || getPodSpacer(rowEl.children[1], rightKey),
    ];
    const same =
      rowEl.children.length === 2 &&
      rowEl.children[0] === desired[0] &&
      rowEl.children[1] === desired[1];
    if (!same) {
      rowEl.textContent = '';
      rowEl.appendChild(desired[0]);
      rowEl.appendChild(desired[1]);
    }
  };

  syncRow(dom.boardPodsTop, 'tl', slots.tl, 'tr', slots.tr);
  syncRow(dom.boardPodsBottom, 'bl', slots.bl, 'br', slots.br);
}

function renderPlayersList() {
  const showProfiles = !dom.playersPanel.hidden;
  const active = activeSeatColors(app.state);
  const presentIds = getPresentParticipantIds();
  const existing = new Map();
  for (const li of [...dom.playerList.children]) {
    existing.set(li.dataset.color, li);
  }
  const activeSet = new Set(active);
  for (const [color, li] of existing.entries()) {
    if (!activeSet.has(color)) li.remove();
  }

  active.forEach((color, idx) => {
    const seat = app.state.seats[color];
    const meta = COLOR_META[color];
    const totalTokens = getFormatTokenCount(app.state);
    const homeCount = getFinishedTokenCount(app.state, color);
    const rankIdx = app.state.strategy?.winners?.includes(color) ? 0 : app.state.rankings.indexOf(color);
    const isCurrent = app.state.phase === 'playing' && app.state.currentColor === color;
    const isOffline = app.state.phase === 'playing' && Boolean(seat.away);
    const isMe = app.mode === 'f4t' && seat.type === 'human' && seat.ownerId === app.me.id;
    const showBotBtn = isOffline && isAuthority() && isBotsEnabled();
    const showHandToBot =
      app.mode === 'f4t' &&
      app.state.phase === 'playing' &&
      !showBotBtn &&
      isBotsEnabled() &&
      seat.type === 'human' &&
      seat.ownerId === app.me.id;
    const showRemoveBtn =
      app.mode === 'f4t' &&
      app.state.phase === 'playing' &&
      isAuthority() &&
      seat.type === 'human' &&
      !isMe &&
      rankIdx === -1 &&
      (isOffline || isIdlePlayer(color));
    const showLeaveBtn =
      app.state.phase === 'playing' &&
      rankIdx === -1 &&
      isMe;
    const canReclaim =
      app.state.phase === 'playing' &&
      seat.type === 'bot' &&
      seat.replacedOwnerId === app.me.id;
    const isViewerSeated =
      app.mode === 'f4t' &&
      COLORS.some((c) => app.state.seats[c].type === 'human' && app.state.seats[c].ownerId === app.me.id);
    const canTakeOver =
      app.mode === 'f4t' &&
      app.state.phase === 'playing' &&
      seat.type === 'bot' &&
      !canReclaim &&
      !isViewerSeated &&
      (!seat.replacedOwnerId || !presentIds.has(seat.replacedOwnerId));
    const isChamp = isSeatChampion(color);
    const champStreak = isChamp ? app.champion.streak || 1 : 0;
    const seatLabel = sanitizeSeatLabel(seat.label);
    const identityKey = `${showProfiles}:${seat.type}:${seat.ownerId || ''}:${seat.replacedOwnerId || ''}:${seat.botStyle || ''}:${seatLabel}:${app.mode}:${app.theme}:${isMe ? 1 : 0}:${isOffline ? 1 : 0}:${showBotBtn ? 1 : 0}:${showHandToBot ? 1 : 0}:${canReclaim ? 1 : 0}:${canTakeOver ? 1 : 0}:${showRemoveBtn ? 1 : 0}:${showLeaveBtn ? 1 : 0}:${isChamp ? champStreak : 0}`;

    let li = existing.get(color);
    if (!li || li.dataset.identity !== identityKey) {
      if (li) li.remove();
      li = document.createElement('li');
      li.dataset.color = color;
      li.dataset.identity = identityKey;

      const emblem = document.createElement('span');
      emblem.className = `seat-emblem seat-emblem--${color}`;
      emblem.setAttribute('aria-hidden', 'true');
      emblem.innerHTML = renderShapeSvg(meta.shape);
      li.appendChild(emblem);

      if (showProfiles && seat.type === 'human' && app.mode === 'f4t' && seat.ownerId) {
        const wrap = document.createElement('span');
        wrap.className = 'player-avatar-wrap';
        const av = document.createElement('span');
        av.className = 'player-avatar-slot';
        av.appendChild(getProfileElement('avatar', seat.ownerId, 'score'));
        wrap.appendChild(av);
        if (isChamp) {
          const crown = document.createElement('span');
          crown.className = 'avatar-crown';
          crown.setAttribute('aria-label', champStreak >= 2 ? `Champion, ${champStreak} wins in a row` : 'Reigning champion');
          crown.innerHTML = CROWN_SVG;
          wrap.appendChild(crown);
        }
        li.appendChild(wrap);
      }

      const body = document.createElement('div');
      body.className = 'player-body';
      const nameRow = document.createElement('div');
      nameRow.className = 'player-name-row';

      if (showProfiles && seat.type === 'human' && app.mode === 'f4t' && seat.ownerId && !seatLabel) {
        const nm = document.createElement('span');
        nm.className = 'player-name-slot';
        nm.appendChild(getProfileElement('name', seat.ownerId, 'score'));
        nameRow.appendChild(nm);
      } else {
        const nm = document.createElement('span');
        nm.className = 'player-label';
        nm.textContent = seatDisplayName(color);
        nameRow.appendChild(nm);
      }

      if (isMe) {
        const youPill = document.createElement('span');
        youPill.className = 'player-you-pill';
        youPill.textContent = 'You';
        nameRow.appendChild(youPill);
      }

      if (isChamp && champStreak >= 2) {
        const streakPill = document.createElement('span');
        streakPill.className = 'champ-streak-pill';
        streakPill.textContent = `x${champStreak}`;
        streakPill.setAttribute('aria-label', `${champStreak} win streak`);
        nameRow.appendChild(streakPill);
      }

      if (isOffline) {
        const offPill = document.createElement('span');
        offPill.className = 'player-offline-pill';
        offPill.textContent = 'Away';
        nameRow.appendChild(offPill);
      }

      const tag = document.createElement('span');
      tag.className = 'player-role-tag';
      nameRow.appendChild(tag);
      body.appendChild(nameRow);

      const prog = document.createElement('div');
      prog.className = 'player-progress';
      const pips = document.createElement('span');
      pips.className = 'player-pips';
      pips.setAttribute('aria-hidden', 'true');
      const progText = document.createElement('span');
      progText.className = 'player-progress-text';
      prog.appendChild(pips);
      const progWord = document.createElement('span');
      progWord.className = 'player-progress-word';
      prog.appendChild(progText);
      prog.appendChild(progWord);
      body.appendChild(prog);

      li.appendChild(body);

      const actionButtons = [];
      if (showRemoveBtn) {
        const removeBtn = document.createElement('button');
        removeBtn.type = 'button';
        removeBtn.className = 'seat-action-btn player-replace-btn';
        removeBtn.textContent = 'Remove';
        removeBtn.setAttribute('aria-label', `Remove ${getSeatName(color)} from the match`);
        removeBtn.addEventListener('click', () => {
          app.pendingRemoveColor = color;
          dom.removeTitle.textContent = `Remove ${getSeatName(color)}?`;
          dom.removeDialog.showModal();
        });
        actionButtons.push(removeBtn);
      }
      if (showBotBtn) {
        const botBtn = document.createElement('button');
        botBtn.type = 'button';
        botBtn.className = 'seat-action-btn player-replace-btn';
        botBtn.textContent = 'Use Bot';
        botBtn.setAttribute('aria-label', `Replace offline ${getSeatName(color)} player with a bot`);
        botBtn.addEventListener('click', () => replaceSeatWithBot(color));
        actionButtons.push(botBtn);
      } else if (showHandToBot) {
        const handBtn = document.createElement('button');
        handBtn.type = 'button';
        handBtn.className = 'seat-action-btn player-replace-btn';
        handBtn.textContent = 'To Bot';
        handBtn.setAttribute('aria-label', `Hand ${getSeatName(color)} seat over to a bot`);
        handBtn.addEventListener('click', () => {
          if (app.mode === 'f4t' && !isAuthority()) {
            const ownerId = findOwnerId();
            if (ownerId) bridge.sendTcp(ownerId, { type: 'HAND_TO_BOT', color });
          } else {
            replaceSeatWithBot(color, { reason: 'voluntary' });
          }
        });
        actionButtons.push(handBtn);
      } else if (canReclaim) {
        const reclaimBtn = document.createElement('button');
        reclaimBtn.type = 'button';
        reclaimBtn.className = 'seat-action-btn player-replace-btn';
        reclaimBtn.textContent = 'Reclaim';
        reclaimBtn.setAttribute('aria-label', `Reclaim ${getSeatName(color)} seat from bot`);
        reclaimBtn.addEventListener('click', () => {
          if (app.mode === 'f4t' && !isAuthority()) {
            const ownerId = findOwnerId();
            if (ownerId) bridge.sendTcp(ownerId, { type: 'RECLAIM_SEAT', color });
          } else {
            reclaimSeatFromBot(color, app.me.id);
          }
        });
        actionButtons.push(reclaimBtn);
      } else if (canTakeOver) {
        const takeBtn = document.createElement('button');
        takeBtn.type = 'button';
        takeBtn.className = 'seat-action-btn player-replace-btn seat-action-btn--sit';
        takeBtn.textContent = 'Take over';
        takeBtn.setAttribute('aria-label', `Take over ${getSeatName(color)} bot seat`);
        takeBtn.addEventListener('click', () => {
          if (app.mode === 'f4t' && !isAuthority()) {
            const ownerId = findOwnerId();
            if (ownerId) bridge.sendTcp(ownerId, { type: 'TAKE_OVER_BOT', color });
          } else {
            takeOverBotSeat(color, app.me.id);
          }
        });
        actionButtons.push(takeBtn);
      }
      if (showLeaveBtn) {
        const leaveBtn = document.createElement('button');
        leaveBtn.type = 'button';
        leaveBtn.className = 'seat-action-btn player-replace-btn player-leave-btn';
        leaveBtn.textContent = 'Leave';
        leaveBtn.setAttribute('aria-label', `${getSeatName(color)} leave match`);
        leaveBtn.addEventListener('click', () => {
          app.pendingLeaveColor = color;
          dom.leaveTitle.textContent = 'Leave this match?';
          dom.leaveSub.textContent = app.state.rules?.teamMode
            ? 'A bot takes your place if your teammate is still playing. Otherwise the other team wins.'
            : 'Your pieces leave the board and you cannot rejoin this match.';
          dom.leaveDialog.showModal();
        });
        actionButtons.push(leaveBtn);
      }
      for (const btn of actionButtons) {
        li.appendChild(btn);
      }
    }

    li.className = `player-item player-item--${color}${isCurrent ? ' is-active' : ''}${isMe ? ' is-mine' : ''}`;
    const tag = li.querySelector('.player-role-tag');
    if (tag) {
      tag.textContent = isCurrent ? 'Turn' : rankIdx !== -1 ? finishedLabel(rankIdx) : '';
      tag.hidden = tag.textContent === '';
    }
    const prog = li.querySelector?.('.player-progress');
    if (prog) {
      const pipsEl = prog.querySelector?.('.player-pips');
      const progTextEl = prog.querySelector?.('.player-progress-text') || prog;
      if (pipsEl) {
        if (pipsEl.children.length !== totalTokens) {
          pipsEl.innerHTML = '';
          for (let i = 0; i < totalTokens; i += 1) {
            const pip = document.createElement('span');
            pip.className = 'player-pip';
            pipsEl.appendChild(pip);
          }
        }
        [...pipsEl.children].forEach((pip, idxPip) => {
          pip.classList.toggle('is-home', idxPip < homeCount);
        });
      }
      const isRush = app.state.rules.matchFormat === 'rush';
      progTextEl.textContent = isRush
        ? String(app.state.telemetry?.score?.[color] || 0)
        : `${homeCount}/${totalTokens}`;
      const progWordEl = prog.querySelector?.('.player-progress-word');
      if (progWordEl) progWordEl.textContent = isRush ? 'points' : 'home';
    }

    if (dom.playerList.children[idx] !== li) {
      dom.playerList.insertBefore(li, dom.playerList.children[idx] || null);
    }
  });
}

function renderRoomRoster() {
  if (app.mode !== 'f4t') {
    dom.settingsRoom.hidden = true;
    return;
  }
  dom.settingsRoom.hidden = false;
  if (dom.roomRosterCount) {
    dom.roomRosterCount.textContent = String(app.participants.length);
  }
  if (!dom.settingsDialog.open || !dom.rosterDetails.open) {
    if (dom.roomRosterList.children.length) dom.roomRosterList.textContent = '';
    return;
  }
  dom.roomRosterNote.textContent = 'Everyone here has Ludo Pro open.';

  const existing = new Map();
  for (const li of [...dom.roomRosterList.children]) {
    existing.set(li.dataset.pid, li);
  }
  const activeIds = new Set(app.participants.map((p) => p.id));
  for (const [pid, li] of existing.entries()) {
    if (!activeIds.has(pid)) li.remove();
  }

  const isMatchActive = app.state.phase === 'playing' || app.state.phase === 'finished';
  const seatedIds = new Set(
    activeSeatColors(app.state)
      .map((c) => app.state.seats[c])
      .filter((seat) => seat.type === 'human' && seat.ownerId)
      .map((seat) => seat.ownerId)
  );

  for (const p of app.participants) {
    const statusLabel = isMatchActive
      ? seatedIds.has(p.id)
        ? 'Playing'
        : 'Watching'
      : p.role === ROLE.OWNER
        ? 'Host'
        : 'Guest';
    const roleLabel = p.role === ROLE.OWNER && isMatchActive ? `Host · ${statusLabel}` : statusLabel;
    const isMe = app.mode === 'f4t' && Boolean(app.me?.id) && p.id === app.me.id;
    const identityKey = `${p.id}:${roleLabel}:${app.theme}:${isMe ? 1 : 0}`;
    let li = existing.get(p.id);
    if (!li || li.dataset.identity !== identityKey) {
      if (li) li.remove();
      li = document.createElement('li');
      li.className = `roster-item${isMe ? ' is-mine' : ''}`;
      li.dataset.pid = p.id;
      li.dataset.identity = identityKey;
      const av = document.createElement('span');
      av.className = 'player-avatar-slot';
      av.appendChild(getProfileElement('avatar', p.id, 'roster'));
      const nm = document.createElement('span');
      nm.className = 'player-name-slot';
      nm.appendChild(getProfileElement('name', p.id, 'roster'));
      const roleTag = document.createElement('span');
      roleTag.className = 'player-role-tag';
      roleTag.textContent = roleLabel;
      li.appendChild(av);
      li.appendChild(nm);
      li.appendChild(roleTag);
      if (isMe) {
        const youPill = document.createElement('span');
        youPill.className = 'player-you-pill';
        youPill.textContent = 'You';
        li.appendChild(youPill);
      }
      dom.roomRosterList.appendChild(li);
    }
  }
}

function renderMoveLog() {
  const len = app.moveHistory.length;
  const logKey = `${len}:${app.moveHistory[0] || ''}:${app.moveHistory[len - 1] || ''}`;
  if (dom.moveLog.dataset?.key === logKey) return;
  if (dom.moveLog.dataset) dom.moveLog.dataset.key = logKey;
  dom.moveLog.innerHTML = '';
  if (dom.moveLogCount) {
    dom.moveLogCount.textContent = String(len);
  }
  if (len === 0) {
    const li = document.createElement('li');
    li.textContent = 'No moves yet. Roll the die to begin.';
    dom.moveLog.appendChild(li);
    return;
  }
  for (const entry of app.moveHistory) {
    const li = document.createElement('li');
    li.textContent = entry;
    dom.moveLog.appendChild(li);
  }
}

function renderVictoryDialog() {
  if (
    app.state.phase !== 'finished' ||
    app.lastVictorySeq === app.state.seq ||
    board.isAnimating() ||
    app.displayMode === DISPLAY_MODE.MINIMIZED
  ) {
    return;
  }
  app.lastVictorySeq = app.state.seq;
  updateChampionFromFinishedState(app.state);
  recordMatchStats(app.state);

  if (dom.victorySpotlight) {
    dom.victorySpotlight.innerHTML = '';
    const winColor = app.state.strategy?.winners?.length > 1 ? null : app.state.rankings?.[0];
    const winSeat = winColor ? app.state.seats?.[winColor] : null;
    if (winSeat?.type === 'human' && app.mode === 'f4t' && winSeat.ownerId) {
      const wrap = document.createElement('span');
      wrap.className = 'victory-avatar-wrap';
      const av = document.createElement('span');
      av.className = 'player-avatar-slot victory-avatar-slot';
      av.appendChild(getProfileElement('avatar', winSeat.ownerId, 'victory'));
      const crown = document.createElement('span');
      crown.className = 'victory-crown';
      crown.setAttribute('aria-hidden', 'true');
      crown.innerHTML = CROWN_SVG;
      wrap.appendChild(crown);
      wrap.appendChild(av);
      dom.victorySpotlight.appendChild(wrap);

      const badge = document.createElement('span');
      badge.className = 'victory-champ-badge';
      const st = app.champion.ownerId === winSeat.ownerId ? app.champion.streak || 1 : 1;
      badge.textContent = st >= 2 ? `Champion · x${st} streak` : 'Champion';
      dom.victorySpotlight.appendChild(badge);
      dom.victorySpotlight.hidden = false;
    } else {
      dom.victorySpotlight.hidden = true;
    }
  }

  const isRush = app.state.rules?.matchFormat === 'rush';
  dom.victoryTitle.textContent = formatWinnerHeading(app.state);
  dom.victorySub.textContent = [ENDING_TEXT[app.state.lastEvent?.ending], isRush && 'Ranked by points.'].filter(Boolean).join('. ');
  if (app.state.rules.matchFormat === 'chess') {
    dom.victorySub.textContent = 'Ties go to the most stars, then the earliest first piece home.';
  }
  if (app.state.rules.matchFormat === 'betrayal') {
    dom.victorySub.textContent = 'Pacts kept break a tie on distance.';
  }
  if (app.state.rules.matchFormat === 'life' && prediction?.match === app.state.matchId) {
    const p = scorePrediction(app.state, prediction.seat);
    dom.victorySub.textContent = 'Your predictions · ' + p.hits + ' of ' + p.tries + ' correct';
  }
  dom.victorySub.hidden = !dom.victorySub.textContent;

  dom.standingsList.innerHTML = '';
  app.state.rankings.forEach((color, position) => {
    const idx = app.state.strategy?.winners?.includes(color) ? 0 : position;
    const meta = COLOR_META[color];
    const seat = app.state.seats[color];
    const isMe = app.mode === 'f4t' && Boolean(app.me?.id) && seat?.type === 'human' && seat.ownerId === app.me.id;
    const li = document.createElement('li');
    li.className = `standing-row${idx === 0 ? ' is-winner' : ''}${isMe ? ' is-mine' : ''}`;

    const rank = document.createElement('span');
    rank.className = 'standing-rank';
    rank.textContent = `#${idx + 1}`;
    const emblem = document.createElement('span');
    emblem.className = `seat-emblem seat-emblem--${color}`;
    emblem.setAttribute('aria-hidden', 'true');
    emblem.innerHTML = renderShapeSvg(meta.shape);

    li.appendChild(rank);
    li.appendChild(emblem);
    if (seat?.type === 'human' && app.mode === 'f4t' && seat.ownerId) {
      const av = document.createElement('span');
      av.className = 'player-avatar-slot';
      av.appendChild(getProfileElement('avatar', seat.ownerId, 'standing'));
      li.appendChild(av);
      const name = document.createElement('span');
      name.className = 'standing-name player-name-slot';
      name.appendChild(getProfileElement('name', seat.ownerId, 'standing'));
      li.appendChild(name);
    } else {
      const name = document.createElement('span');
      name.className = 'standing-name';
      name.textContent = seatDisplayName(color);
      li.appendChild(name);
    }
    if (isMe) {
      const youPill = document.createElement('span');
      youPill.className = 'player-you-pill';
      youPill.textContent = 'You';
      li.appendChild(youPill);
    }
    const caps = document.createElement('span');
    caps.className = 'standing-captures';
    const capNum = app.state.capturesCount[color] || 0;
    const scoreVal = app.state.telemetry?.score?.[color] || 0;
    caps.textContent = isRush
      ? `${scoreVal} pts · ${capNum} capture${capNum === 1 ? '' : 's'}`
      : `${capNum} capture${capNum === 1 ? '' : 's'}`;

    if (app.state.rules.matchFormat === 'betrayal') {
      caps.textContent = app.state.strategy.kept[color] + ' pacts kept';
    }
    if (app.state.rules.matchFormat === 'chess') {
      const g = app.state.strategy;
      caps.textContent = g.stars[color].length + ' stars · First home ' + (g.firstHome[color] || '–');
    }
    li.appendChild(caps);
    dom.standingsList.appendChild(li);
  });

  dom.btnPlayAgain.hidden = !isAuthority();
  dom.btnVictoryLobby.hidden = !isAuthority();
  renderRematch();
  board.fireVictoryConfetti();
  if (!dom.victoryDialog.open) {
    dom.victoryDialog.showModal();
  }
}

function renderRematch() {
  if (app.state.phase !== 'finished') return;
  const guests = COLORS.filter((c) => app.state.seats[c].type === 'human' && app.state.seats[c].ownerId !== findOwnerId());
  const ready = guests.filter((c) => app.rematchReady.has(c));
  const mine = guests.find((c) => app.state.seats[c].ownerId === app.me.id);
  const isGuest = app.mode === 'f4t' && !isAuthority();
  const amReady = Boolean(mine) && app.rematchReady.has(mine);

  dom.btnRematch.hidden = !isGuest || !mine;
  dom.btnRematch.setAttribute('aria-pressed', String(amReady));
  dom.btnRematch.textContent = amReady ? "I'm in" : 'Play again';
  dom.btnRematch.classList.toggle('is-active', amReady);

  let text = '';
  if (isGuest) {
    text = amReady ? 'Waiting for the host to start the next match.' : 'The host starts the next match.';
  } else if (app.mode === 'f4t' && guests.length > 0) {
    text = `${ready.length} of ${guests.length} ready for another match.`;
  }
  dom.rematchStatus.textContent = text;
  dom.rematchStatus.hidden = !text;
  if (dom.btnCardPlayAgain) {
    const showCardBtn = isAuthority() || (isGuest && Boolean(mine));
    dom.btnCardPlayAgain.hidden = !showCardBtn;
    dom.btnCardPlayAgain.setAttribute('aria-pressed', String(amReady));
    dom.btnCardPlayAgain.textContent = isAuthority() ? 'Play again' : amReady ? "I'm in" : 'Play again';
    dom.btnCardPlayAgain.classList.toggle('is-active', isGuest && amReady);
  }
  if (dom.cardRematchStatus) {
    dom.cardRematchStatus.textContent = text;
    dom.cardRematchStatus.hidden = !text;
  }
}

function renderMinimized() {
  if (app.displayMode !== DISPLAY_MODE.MINIMIZED) return;
  const color = app.state.currentColor;
  const meta = COLOR_META[color];
  const isPlaying = app.state.phase === 'playing';
  const mine = isPlaying && isLocalUsersTurn();
  const sec = secondsLeft();
  if (app.minLastColor !== color) {
    app.minLastColor = color;
    dom.minEmblem.className = `seat-emblem seat-emblem--${color}`;
    dom.minEmblem.innerHTML = renderShapeSvg(meta.shape);
  }
  dom.minimizedView.classList.toggle('is-mine', mine);
  if (app.ownerMissing) {
    dom.minTitle.textContent = 'Waiting for the host';
    dom.minSub.textContent = 'The match is paused';
  } else if (mine) {
    dom.minTitle.textContent = sec === null ? 'Your turn' : `Your turn: ${sec}s`;
    dom.minSub.textContent = 'Open Ludo Pro to play';
  } else {
    dom.minTitle.textContent = isPlaying
      ? `${meta.name}'s turn`
      : app.state.phase === 'finished'
        ? formatWinnerHeading(app.state)
        : 'Ludo Pro';
    dom.minSub.textContent = app.state.phase === 'lobby' ? 'In the lobby' : 'Sound is off while minimized';
  }
  const dieVal = app.state.dice || 0;
  if (app.minLastDie !== dieVal) {
    app.minLastDie = dieVal;
    dom.minDie.innerHTML = renderDieSvg(dieVal);
  }
}

// Rolling disables the Roll button, which drops focus. Keep keyboard players in the flow:
// Roll, then the first movable piece, then Roll again on their next turn.
function restoreKeyboardFocus(hasMoves) {
  if (!app.restoreRollFocus || !app.lastInputWasKey) return;
  const active = document.activeElement;
  if (active && active !== document.body && active !== dom.btnRoll) return;
  if (hasMoves) dom.boardMount.querySelector('.token-hit-btn')?.focus();
  else if (app.state.turnPhase === 'choose_die') dom.movePicker?.querySelector('button:not(:disabled)')?.focus();
  else if (!dom.btnRoll.disabled) dom.btnRoll.focus();
}

const CONNECT_COPY = {
  connecting: ['Connecting to the room', 'This usually takes a couple of seconds.'],
  noanswer: [
    'The room is not answering',
    'Still trying to connect. If this stays here, close Ludo Pro in the room and open it again.',
  ],
  outside: [
    'Play inside a Free4Talk room',
    'Ludo Pro is online only. Join or create a room on Free4Talk, then open Ludo Pro there to play with the people in it.',
  ],
};

function renderConnectPanel() {
  const [title, note] = CONNECT_COPY[app.mode];
  dom.connectTitle.textContent = title;
  dom.connectNote.textContent = note;
  dom.btnRetryConnect.hidden = app.mode !== 'noanswer';
  dom.btnOpenF4t.hidden = app.mode !== 'outside';
}

function formatMoveTag(state, color, move) {
  if (move.captures && move.captures.length > 0) return { text: 'Cut!', tone: 'capture' };
  if (move.finishes) return { text: 'Home', tone: 'home' };
  if (move.entersPlay) return { text: 'Out', tone: 'enter' };
  const gIdx = getGlobalTrackIndex(color, move.toPos);
  if (gIdx !== null && (STAR_TRACK_INDICES.has(gIdx) || gIdx % 13 === 0)) {
    return { text: 'Safe', tone: 'safe' };
  }
  return { text: `+${state.dice}`, tone: 'normal' };
}

function describeMoveTag(tag, dice) {
  const words = {
    capture: 'capture opponent',
    home: 'reach home',
    enter: 'enter the track',
    safe: 'land on safe square',
  };
  return words[tag.tone] || `advance ${dice} squares`;
}

function getMoveOptions(legalMoves) {
  const color = app.state.currentColor;
  return legalMoves.map((move) => {
    const tag = formatMoveTag(app.state, color, move);
    return {
      key: `${move.tokenIndex}-${move.fromPos}-${move.toPos}-${tag.tone}`,
      tone: tag.tone,
      num: move.tokenIndex + 1,
      text: tag.text,
      label: `Move ${COLOR_META[color].name} piece ${move.tokenIndex + 1}: ${describeMoveTag(tag, app.state.dice)}`,
      tokenIndex: move.tokenIndex,
      onPick: () => handleMoveRequest(move.tokenIndex),
    };
  });
}

/** The two numbers of a Focus Roll, each with the best thing it can do. */
function getDieOptions() {
  const { currentColor: color, pendingChoice } = app.state;
  const tones = ['capture', 'home', 'enter', 'safe', 'normal'];
  return pendingChoice.dice.map((dice, index) => {
    const canMove = pendingChoice.legalCounts[index] > 0;
    const tags = !canMove
      ? []
      : getLegalMoves(app.state, color, dice).map((move) => formatMoveTag({ ...app.state, dice }, color, move));
    const best = tags.sort((a, b) => tones.indexOf(a.tone) - tones.indexOf(b.tone))[0];
    return {
      key: `die-${index}-${dice}-${best?.tone || 'none'}`,
      tone: best?.tone || 'normal',
      dice,
      text: best?.text || 'No move',
      label: best ? `Keep ${dice}: ${describeMoveTag(best, dice)}` : `${dice}: no move`,
      disabled: !canMove,
      onPick: () => handleChooseDieRequest(index),
    };
  });
}

function hideMovePicker() {
  if (!dom.movePicker) return;
  dom.movePicker.hidden = true;
  dom.turnPanel?.classList?.remove('is-choosing-move');
  if (dom.movePicker.dataset) dom.movePicker.dataset.key = '';
  if (dom.movePicker.children?.length) dom.movePicker.textContent = '';
}

/** Buttons for the current decision: use a full Focus Roll meter, keep a number, or move a piece. */
function renderMovePicker(legalMoves) {
  if (!dom.movePicker) return;
  const { turnPhase, currentColor: color } = app.state;
  const isMyDecision =
    !app.guestDecisionPending && app.state.phase === 'playing' && isLocalUsersTurn() && !app.rollingAnim && !board.isAnimating();
  let options = [];
  let groupLabel = 'Choose a piece to move';
  if (isMyDecision && turnPhase === 'move') {
    options = getMoveOptions(legalMoves);
  } else if (isMyDecision && turnPhase === 'choose_die') {
    options = getDieOptions();
    groupLabel = 'Choose the number to keep';
  } else if (isMyDecision && turnPhase === 'roll' && canUseFocusRoll()) {
    options = [{
      key: 'focus',
      tone: 'focus',
      text: 'Focus Roll: roll 2, keep 1',
      label: 'Focus Roll: roll two numbers and keep one',
      onPick: () => handleRollRequest({ focus: true }),
    }];
    groupLabel = 'Focus Roll';
  }
  if (options.length === 0) {
    hideMovePicker();
    return;
  }

  dom.movePicker.hidden = false;
  dom.turnPanel?.classList?.add('is-choosing-move');
  const key = `${app.state.seq}:${color}:${turnPhase}:${options.map((o) => o.key).join(',')}`;
  if (dom.movePicker.dataset?.key === key) return;
  if (dom.movePicker.dataset) dom.movePicker.dataset.key = key;
  dom.movePicker.setAttribute('aria-label', groupLabel);
  dom.movePicker.textContent = '';

  for (const option of options) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `move-pick-btn move-pick-btn--${color} is-${option.tone}`;
    btn.disabled = Boolean(option.disabled);
    btn.setAttribute('aria-label', option.label);

    if (option.num || option.dice) {
      const icon = document.createElement('span');
      icon.className = option.dice ? 'move-pick-die' : 'move-pick-num';
      icon.setAttribute('aria-hidden', 'true');
      if (option.dice) icon.innerHTML = renderDieSvg(option.dice);
      else icon.textContent = String(option.num);
      btn.appendChild(icon);
    }

    const label = document.createElement('span');
    label.className = 'move-pick-tag';
    label.setAttribute('aria-hidden', 'true');
    label.textContent = option.text;
    btn.appendChild(label);

    if (option.tokenIndex !== undefined) {
      btn.dataset.tokenIndex = String(option.tokenIndex);
      btn.addEventListener('mouseenter', () => board.previewMove?.(option.tokenIndex));
      btn.addEventListener('focus', () => board.previewMove?.(option.tokenIndex));
      btn.addEventListener('mouseleave', () => board.clearPreview?.());
      btn.addEventListener('blur', () => board.clearPreview?.());
    }
    btn.addEventListener('click', () => {
      board.clearPreview?.();
      option.onPick();
    });
    dom.movePicker.appendChild(btn);
  }
}

function renderAll() {
  const isConnecting = app.mode !== 'f4t';
  const isLobby = app.state.phase === 'lobby';
  const isActive = app.state.phase === 'playing' || app.state.phase === 'finished';

  if (document.body?.dataset) {
    document.body.dataset.phase = isConnecting ? 'connecting' : app.state.phase;
    document.body.dataset.mode = app.mode;
  }

  const effectiveRot = getEffectiveBoardRotation();
  if (board.getRotation() !== effectiveRot) {
    board.setRotation(effectiveRot);
  }
  app.boardRotation = effectiveRot;

  dom.loadingPanel.hidden = !isConnecting;
  if (isConnecting) renderConnectPanel();
  const hostAway = app.mode === 'f4t' && app.ownerMissing;
  dom.hostAwayPanel.hidden = !hostAway;
  dom.hostAwayNote.textContent = isActive
    ? 'The match is paused. If they are not back in about 20 seconds, a player takes over and it carries on.'
    : 'You can start once they reopen Ludo Pro.';
  const isPodsMode = !isConnecting && !hostAway && app.state.phase === 'playing';
  if (dom.appMain) {
    dom.appMain.classList.toggle('is-pods-layout', isPodsMode);
  }
  dom.lobbyPanel.hidden = isConnecting || !isLobby || hostAway;
  dom.turnPanel.hidden = isConnecting || !isActive || hostAway;
  dom.playersPanel.hidden = isConnecting || !isActive || isPodsMode;
  dom.btnLobby.hidden = isConnecting || !isActive || (app.state.phase !== 'playing' && !isAuthority());
  if (dom.confirmLobbyDialog?.open && app.state.phase === 'playing') {
    renderLobbyDialogPlayers();
  }
  if (dom.transferDialog?.open && app.state.phase !== 'playing') {
    app.pendingTransfer = null;
    dom.transferDialog.close();
  }
  dom.btnResync.hidden = isConnecting || app.mode !== 'f4t' || isAuthority();

  if (isActive && !isConnecting) {
    const labels = { classic: 'Full game', sprint: 'Sprint', rush: '5 minutes' };
    const parts = [MODES[app.state.rules.matchFormat]?.name || labels[app.state.rules.matchFormat], app.state.rules.teamMode ? 'Teams' : ''].filter(Boolean);
    dom.matchModeBadge.textContent = parts.join(', ');
    dom.matchModeBadge.hidden = parts.length === 0;
  } else {
    dom.matchModeBadge.hidden = true;
  }

  // A hidden iframe still runs its own Free4Talk client. Release inactive panels.
  if (!isLobby && dom.lobbySeats.children.length) dom.lobbySeats.textContent = '';
  if (!isLobby && dom.waitingRoomList?.children.length) {
    dom.waitingRoomList.textContent = '';
    dom.waitingRoomList.dataset.identity = '';
  }
  if (isLobby && dom.playerList.children.length) dom.playerList.textContent = '';
  if (app.state.phase !== 'finished' && dom.standingsList.children.length) {
    dom.standingsList.textContent = '';
    if (dom.victorySpotlight) dom.victorySpotlight.textContent = '';
  }
  if (dom.settingsDialog.open) renderSettingsDialog();
  else syncTurnTimerSetting();
  if (!isConnecting) {
    if (isLobby) {
      renderLobbyPanel();
    } else {
      renderTurnCard(isPodsMode);
      renderPlayersList();
      renderMoveLog();
    }
    renderCornerPods();
    renderRoomRoster();
  } else {
    renderCornerPods();
  }

  let legalMoves =
    app.state.phase === 'playing' && app.state.turnPhase === 'move' && isLocalUsersTurn()
      ? getLegalMoves(app.state, app.state.currentColor, app.state.dice)
      : [];
  // Preview seat changes without mutating the host's state or a guest snapshot.
  let boardState = app.state;
  if (isLobby && app.state.rules.matchFormat === 'sprint') {
    const sprintPieces = getSprintPieceCount(activeSeatColors(app.state).length);
    boardState = { ...app.state, sprintPieces, tokens: createFreshTokens('sprint', sprintPieces) };
  }
  if (isLobby && MODES[app.state.rules.matchFormat]) boardState = strategyBoard(app.state);
  const strategyMovesNow = renderStrategyControls(isPodsMode);
  if (strategyMovesNow) {
    legalMoves = strategyMovesNow;
    boardState = { ...app.state, dice: selectedNumber };
    const g = app.state.strategy;
    if (g.simultaneous) boardState.currentColor = seatFor(app.state, app.me.id) || app.state.currentColor;
    if (g.arena && g.ring < 52) boardState.openCells = ringCells(g.ring);
  }
  board.render(boardState, legalMoves, isLocalUsersTurn(), {
    showFirstMoveCoach: !app.state.strategy && !app.hasMovedOnce && !app.rollingAnim,
  });
  renderMovePicker(legalMoves);
  if (!app.state.strategy) restoreKeyboardFocus(legalMoves.length > 0);

  if (app.state.phase !== 'playing' || app.state.rules?.matchFormat !== 'rush') {
    stopRushTimer();
  } else {
    updateRushClockDisplay();
  }

  renderTurnReminders();
  maybePlayTurnAlert();
  renderVictoryDialog();
}

/* Event Bindings */
dom.btnRoll.addEventListener('click', () => handleRollRequest());
function setReactPickerOpen(open) {
  if (!dom.reactPicker || !dom.btnReactToggle) return;
  dom.reactPicker.classList.toggle('is-open', open);
  dom.btnReactToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
}

dom.btnReactToggle?.addEventListener('click', (event) => {
  event.stopPropagation();
  const isOpen = dom.reactPicker?.classList.contains('is-open');
  setReactPickerOpen(!isOpen);
});

document.addEventListener?.('click', (event) => {
  if (!dom.reactPicker?.classList.contains('is-open')) return;
  if (dom.reactPicker.contains?.(event.target)) return;
  setReactPickerOpen(false);
});

document.addEventListener?.('keydown', (event) => {
  if (event.key === 'Escape' && dom.reactPicker?.classList.contains('is-open')) {
    setReactPickerOpen(false);
  }
});

dom.reactionsRow.addEventListener('click', (event) => {
  const btn = event.target.closest('button[data-react]');
  if (!btn) return;
  handleReactionClick(btn.dataset.react);
  setReactPickerOpen(false);
});
for (const btn of dom.reactionsRow.querySelectorAll('button[data-react]')) {
  const svg = REACTION_SVGS[btn.dataset.react];
  if (svg) btn.innerHTML = svg;
}

dom.btnSound.addEventListener('click', () => {
  const nextMuted = !sound.isUserMuted();
  sound.setUserMuted(nextMuted);
  writeStorage(STORAGE_MUTED, String(nextMuted));
  updateToolbarButtons();
});

dom.btnResync.addEventListener('click', () => {
  if (app.mode !== 'f4t' || isAuthority()) return;
  requestResyncFromOwner({ retry: true });
  dom.settingsNote.textContent = 'Asked the host for the latest board.';
  dom.settingsNote.hidden = false;
});

dom.btnRetryConnect.addEventListener('click', () => window.location.reload());
dom.btnShowResults.addEventListener('click', () => dom.victoryDialog.showModal());
dom.btnCardPlayAgain?.addEventListener('click', () => {
  if (isAuthority()) {
    dom.btnPlayAgain.click();
  } else {
    dom.btnRematch.click();
  }
});
dom.btnRulesTurn.addEventListener('click', () => dom.rulesDialog.close());
dom.btnSupportersTurn?.addEventListener('click', () => dom.supportersDialog?.close());
dom.btnSettingsTurn.addEventListener('click', () => dom.settingsDialog.close());
dom.btnRemoveNo.addEventListener('click', () => dom.removeDialog.close());
dom.btnRemoveYes.addEventListener('click', () => {
  dom.removeDialog.close();
  if (app.pendingRemoveColor) executeRemovePlayer(app.pendingRemoveColor);
  app.pendingRemoveColor = null;
});
dom.btnLeaveNo.addEventListener('click', () => dom.leaveDialog.close());
dom.btnLeaveYes.addEventListener('click', () => {
  dom.leaveDialog.close();
  const color = app.pendingLeaveColor;
  app.pendingLeaveColor = null;
  if (!color) return;
  if (app.mode === 'f4t' && !isAuthority()) {
    const ownerId = findOwnerId();
    if (ownerId) bridge.sendTcp(ownerId, { type: 'LEAVE_MATCH', color });
  } else {
    executeRemovePlayer(color, { reason: 'left' });
  }
});
dom.btnRematch.addEventListener('click', () => {
  const ownerId = findOwnerId();
  const mine = COLORS.find((c) => app.state.seats[c].ownerId === app.me.id);
  if (!ownerId || !mine) return;
  const ready = !app.rematchReady.has(mine);
  if (ready) app.rematchReady.add(mine);
  else app.rematchReady.delete(mine);
  bridge.sendTcp(ownerId, { type: 'REMATCH', ready });
  renderRematch();
});

window.addEventListener?.('offline', () => {
  if (app.mode !== 'f4t') return;
  app.browserOffline = true;
  app.offlineSince = Date.now();
  showNotice('Connection lost. Waiting to reconnect...', {
    isError: true,
    dismissible: false,
  });
});

window.addEventListener?.('online', () => {
  if (app.mode !== 'f4t') return;
  app.browserOffline = false;
  if (app.offlineSince) noteContactGap(app.offlineSince);
  app.offlineSince = 0;
  if (!app.ownerMissing) {
    showNotice('');
  }
  if (isAuthority()) {
    broadcastState({ forceSync: true });
  } else {
    requestResyncFromOwner({ retry: true });
  }
});

if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
  document.addEventListener('visibilitychange', () => {
    if (document.hidden || app.mode !== 'f4t') return;
    if (isAuthority()) {
      // A roll or move in progress broadcasts its own result when it lands.
      if (app.rollingAnim || board.isAnimating()) return;
      if (app.state.phase === 'playing') scheduleAutomation();
      broadcastState({ forceSync: true });
    } else if (!app.ownerMissing) {
      requestResyncFromOwner({ retry: true });
    }
  });
}

// The lobby and in-game Rules button share one guide. Examples use public,
// illustrative positions only, never a player's hidden choice or contract.
const PLAY_GUIDES = {
  mind: {
    goal: 'Get your runner home first.',
    steps: ['Everyone secretly picks a number from 1 to 6.', 'Matching picks cancel. Those players cannot pick that number next round.', 'A new, unique pick moves that many spaces. Repeating your own last pick moves only 1 space.'],
    demo: ['You pick 5', '→', 'Rival picks 6'],
    example: 'If both picks are new and unique, your 5 takes 2 steps from their 6. You move 7 spaces and they move 4.',
  },
  life: {
    goal: 'Be the last player with a piece on the board.',
    steps: ['Choose a number and a piece. Everyone moves at the same time.', 'The first round is safe. After that, landing on a stationary rival captures it.', 'Captured pieces are out for the rest of the match. Stars offer no protection.'],
    demo: ['4 pieces', '→', '3 pieces'],
    example: 'A rival lands on your stationary piece. That piece is removed, leaving you with 3.',
  },
  assassin: {
    goal: 'Eliminate your targets and be the last player standing.',
    steps: ['With 3 players, secretly choose one opponent. With 4, everyone picks a secret code to assign targets.', 'Choose a number and a piece. Everyone moves together. The first round is safe.', 'Land on your target after the moves resolve to eliminate them. You then get a new target.'],
    demo: ['You', '→', 'Your target'],
    example: 'You are hunting Green. Land on Green after the moves resolve and Green is out. Other opponents are safe from you.',
  },
  betrayal: {
    goal: 'Get both of your pieces home first. You must land exactly on home.',
    steps: ['Choose a number and move one piece. A move of 5 or 6 slows your next turn to 1 or 2.', 'Offer a pact on your turn. If another player accepts, you cannot capture each other for two rounds, and your slow move can be up to 4.', 'Keep the pact to earn a shield. Break it and your next move is limited to 1 or 2.'],
    demo: ['Offer pact', '→', 'Accept', '→', 'Shield'],
    example: 'You move 6. On your next turn you may move at most 2, or at most 4 if you are allied.',
  },
  chess: {
    goal: 'Get both pieces home first. You must land exactly on home.',
    steps: ['Choose a card from 1 to 6, then tap a piece to move.', 'Each card can be used once. After you use all six, they return.', 'Everyone completes the final round. If players tie, the most distinct stars visited breaks the tie.'],
    demo: ['1', '2', '3', '4', '5', '6'], spent: [3],
    example: 'You played 4. It is unavailable until you have used your other five cards.',
  },
  knockout: {
    goal: 'Keep at least one of your three pieces alive.',
    steps: ['Pick a card and a piece before the timer ends. Everyone moves together.', 'The first round is safe. After that, captured pieces are permanently removed.', 'Use each card once to refill your hand. The last player with a piece wins.'],
    demo: ['Move 5', 'vs', 'Move 3'], spent: [2],
    example: 'Two moving pieces meet on one square. The 5 beats the 3. Equal moves are safe.',
  },
  classic: {
    name: 'Full game', goal: 'Bring all four pieces home.',
    steps: ['Roll a 6 to bring a piece out of the yard.', 'Roll and tap a highlighted piece to move it clockwise.', 'Land exactly on home. Bring all four pieces home to finish.'],
    demo: ['Roll 6', '→', 'Enter board'],
    example: 'You roll a 6, bring a piece out, and get another roll. Stars and starting squares are safe.',
  },
  open: {
    name: 'Fast start', goal: 'Bring all four pieces home.',
    steps: ['One of your pieces starts on the board.', 'Roll and tap a highlighted piece. Roll a 6 to bring another piece out.', 'Land exactly on home to finish a piece.'],
    demo: ['Roll 3', '→', 'Move 3'],
    example: 'Your first roll is 3. Move your starting piece three spaces.',
  },
  sprint: {
    name: 'Sprint', goal: 'Bring all your pieces home in a shorter race.',
    steps: ['There are 3 pieces each with 2 players, or 2 pieces each with 3 or 4 players.', 'Roll a 6 to bring a piece out, then tap a highlighted piece to move.', 'Land exactly on home to finish each piece.'],
    demo: ['2 spaces left', '→', 'Roll 2'],
    example: 'Your piece is 2 spaces from home. A roll of 2 finishes it. A 3 is too far.',
  },
  rush: {
    name: '5 minutes', goal: 'Score the most points before the clock runs out.',
    steps: ['One piece starts on the board. Roll and tap a piece to move.', 'Earn points for moving, capturing rivals and getting pieces home.', 'When time runs out, the highest score wins.'],
    demo: ['4 steps', '+', 'capture', '→', '19 points'],
    example: 'At normal scoring, a move of 4 earns 4 points. Capturing a rival adds 15.',
  },
};

let guideKey = '';
function renderPlayGuide() {
  const { matchFormat: id, teamMode, captureToHome, firstWinnerEnds } = app.state.rules;
  const guide = PLAY_GUIDES[id];
  const mode = MODES[id];
  const seconds = turnLimitMs() / 1000;
  const key = [id, seconds, teamMode, captureToHome, firstWinnerEnds].join('/');
  if (!guide || key === guideKey) return;
  guideKey = key;
  dom.guideMore.open = false;
  dom.rulesDialog.scrollTop = 0;
  dom.guideName.textContent = teamMode ? 'Team match' : mode?.name || guide.name;
  const players = (mode?.min === 4 || teamMode) ? '4' : (mode?.min || 2) + '–4';
  const together = mode?.arena || id === 'mind';
  dom.guideMeta.textContent = players + ' players · ' + seconds + 's per ' + (together ? 'round' : 'turn');
  dom.guideGoal.textContent = teamMode
    ? (firstWinnerEnds ? 'Get one player from your team home first.' : 'Get both teammates home before the other team.')
    : guide.goal;
  const steps = teamMode
    ? ['Red and Yellow are teammates. Green and Blue are teammates.', 'Roll and tap a highlighted piece. Roll a 6 to bring a piece out.', firstWinnerEnds ? 'The first player home wins for their team.' : 'Both teammates must finish their pieces to win.']
    : [...guide.steps];
  if (!mode && captureToHome) steps.push('Capture an opponent before entering your home lane.');
  dom.guideAction.textContent = '';
  for (const text of steps) {
    const item = document.createElement('li');
    item.textContent = text;
    dom.guideAction.appendChild(item);
  }
  dom.guideDemo.textContent = '';
  const demo = teamMode ? ['Red + Yellow', 'vs', 'Green + Blue'] : guide.demo;
  demo.forEach((text, i) => {
    const part = document.createElement('span');
    part.textContent = text;
    if (['→','vs','+'].includes(text)) part.className = 'guide-operator';
    else if (!teamMode && guide.spent?.includes(i)) part.className = 'guide-spent';
    dom.guideDemo.appendChild(part);
  });
  dom.guideExample.textContent = teamMode ? (firstWinnerEnds ? 'If Red finishes first, Red and Yellow win together.' : 'Red and Yellow win when all pieces from both colours are home.') : guide.example;
}

function openPlayGuide() {
  renderPlayGuide();
  dom.guideMore.open = false;
  dom.appGuide.open = false;
  dom.rulesDialog.showModal();
  dom.rulesDialog.scrollTop = 0;
}
dom.btnHow.addEventListener('click', openPlayGuide);
dom.btnRules.addEventListener('click', openPlayGuide);
dom.btnAppGuide.addEventListener('click', () => {
  dom.settingsDialog.close();
  openPlayGuide();
  dom.appGuide.open = true;
  dom.appGuide.scrollIntoView?.({ block: 'start' });
});

dom.btnRulesClose.addEventListener('click', () => {
  dom.rulesDialog.close();
});

dom.btnSupporters?.addEventListener('click', () => {
  renderSupportersList();
  dom.supportersDialog?.showModal();
});

dom.btnSupportersClose?.addEventListener('click', () => {
  dom.supportersDialog?.close();
});

dom.btnSettings.addEventListener('click', () => {
  dom.settingsNote.hidden = true;
  dom.settingsNote.textContent = '';
  renderSettingsDialog();
  dom.settingsDialog.showModal();
  renderRoomRoster();
});

dom.rosterDetails.addEventListener('toggle', renderRoomRoster);
dom.settingsDialog.addEventListener('close', renderRoomRoster);
dom.confirmLobbyDialog.addEventListener('close', () => {
  if (dom.confirmLobbyDialog.open) return;
  for (const list of [dom.confirmLobbyPlayers, dom.confirmLobbyWatchersList]) {
    list.textContent = '';
    list.dataset.identity = '';
  }
});
dom.transferDialog.addEventListener('close', () => {
  if (!dom.transferDialog.open) dom.transferOptionsList.textContent = '';
});

dom.btnSettingsClose.addEventListener('click', () => {
  dom.settingsDialog.close();
  renderRoomRoster();
});

dom.setTheme.addEventListener('change', () => {
  applyTheme(dom.setTheme.value);
});

dom.setRotation.addEventListener('change', () => {
  const rot = Number(dom.setRotation.value);
  if (!Number.isInteger(rot)) return;
  const base = POV_BASE_ROTATION[getPovColor()] ?? 3;
  app.rotationOffset = (((rot - base) % 4) + 4) % 4;
  updateToolbarButtons();
  renderAll();
});

function setPerformanceMode(enabled) {
  app.performanceMode = enabled;
  document.documentElement.dataset.performance = app.performanceMode ? 'on' : 'off';
  writeStorage(STORAGE_PERFORMANCE, String(app.performanceMode));
  app.turnTimerLastTier = '';
  updateToolbarButtons();
  renderAll();
  updateTurnTimerBar();
}

dom.btnPerformance.addEventListener('click', () => setPerformanceMode(!app.performanceMode));
dom.setPerformance.addEventListener('change', () => setPerformanceMode(dom.setPerformance.checked));
dom.setPerformanceShortcut.addEventListener('change', () => {
  app.showPerformanceShortcut = dom.setPerformanceShortcut.checked;
  writeStorage(STORAGE_PERFORMANCE_SHORTCUT, String(app.showPerformanceShortcut));
  updateToolbarButtons();
});

dom.setCallouts?.addEventListener('change', () => {
  app.calloutsEnabled = Boolean(dom.setCallouts.checked);
  board.setCalloutsEnabled(app.calloutsEnabled);
  writeStorage(STORAGE_CALLOUTS, String(app.calloutsEnabled));
  updateToolbarButtons();
});

dom.setMuted.addEventListener('change', () => {
  const nextMuted = dom.setMuted.checked;
  sound.setUserMuted(nextMuted);
  writeStorage(STORAGE_MUTED, String(nextMuted));
  updateToolbarButtons();
});

dom.setVolume.addEventListener('input', () => {
  const pct = Number(dom.setVolume.value);
  if (!Number.isFinite(pct)) return;
  sound.setVolume(pct / 100);
  writeStorage(STORAGE_VOLUME, String(pct));
  updateToolbarButtons();
});

dom.btnResetPrefs.addEventListener('click', () => {
  try {
    window.localStorage.removeItem(STORAGE_RULES);
    window.localStorage.removeItem(STORAGE_STATS);
    window.localStorage.removeItem(STORAGE_ROTATION);
    window.localStorage.removeItem(STORAGE_PERFORMANCE);
  } catch {
    // Ignore storage restrictions.
  }
  app.performanceMode = false;
  document.documentElement.dataset.performance = 'off';
  app.stats = { games: 0, wins: 0, captures: 0 };
  app.rotationOffset = 0;
  if (isAuthority() && app.state.phase === 'lobby') {
    app.state.rules = { ...DEFAULT_RULES };
    app.state.tokens = createFreshTokens(app.state.rules.matchFormat);
    app.state.seq += 1;
    broadcastState();
  }
  dom.settingsNote.textContent = 'Rules, record and board direction reset.';
  dom.settingsNote.hidden = false;
  updateToolbarButtons();
  renderAll();
});

function performReturnToLobby() {
  clearTimers();
  clearHostMatchSnapshot();
  stopRushTimer();
  cancelAnimations();
  if (dom.victoryDialog.open) dom.victoryDialog.close();
  if (dom.confirmLobbyDialog.open) dom.confirmLobbyDialog.close();
  if (dom.transferDialog?.open) {
    app.pendingTransfer = null;
    dom.transferDialog.close();
  }
  pruneDepartedSeats(app.state);
  resetMatchSeatFlags();
  app.removedIds.clear();
  app.state = resetToLobby(app.state);
  app.declinedAutoSeatIds.clear();
  if (!isBotsEnabled()) {
    for (const color of COLORS) {
      if (app.state.seats[color].type === 'bot') {
        app.state.seats[color].type = 'empty';
        app.state.seats[color].ownerId = null;
        app.state.seats[color].label = '';
      }
    }
    app.autoDefaultBotColor = null;
  } else if (clearDefaultBotIfMultiPlayer()) {
    app.state.seq += 1;
  }
  app.moveHistory = [];
  app.consecutiveTimeouts = {};
  app.displayDice = 0;
  app.lastVictorySeq = -1;
  broadcastState();
  renderAll();
  if (dom.tableRail) dom.tableRail.scrollTo({ top: 0, behavior: 'smooth' });
}

function renderLobbyDialogPlayers() {
  if (!dom.confirmLobbyPlayers) return;
  const isHost = isAuthority();
  if (dom.confirmLobbyTitle) {
    dom.confirmLobbyTitle.textContent = 'Match players';
  }
  if (dom.confirmLobbySub) {
    dom.confirmLobbySub.textContent = isHost
      ? 'Kick a player, transfer a seat to a viewer, or end the match.'
      : 'Transfer your seat to a viewer or leave the current match.';
  }
  if (dom.btnConfirmLobbyYes) {
    dom.btnConfirmLobbyYes.hidden = !isHost;
  }

  const active = activeSeatColors(app.state);
  const presentIds = getPresentParticipantIds();
  const totalTokens = getFormatTokenCount(app.state);
  const watchers = app.mode === 'f4t' ? getSpectatorParticipants() : [];
  const transferableColors = getTransferableSeatColors();
  const isViewerSeated =
    app.mode === 'f4t' &&
    COLORS.some((c) => app.state.seats[c].type === 'human' && app.state.seats[c].ownerId === app.me.id);

  const playersKey = [
    app.theme,
    isHost ? 1 : 0,
    isBotsEnabled() ? 1 : 0,
    isViewerSeated ? 1 : 0,
    watchers.length > 0 ? 1 : 0,
    transferableColors.join(','),
    active
      .map((c) => {
        const s = app.state.seats[c];
        const rIdx = app.state.rankings.indexOf(c);
        const hc = app.state.strategy?.arena ? app.state.tokens[c].filter(p => p >= 0).length : getFinishedTokenCount(app.state, c);
        return `${c}:${s.type}:${s.ownerId || ''}:${s.replacedOwnerId || ''}:${sanitizeSeatLabel(s.label)}:${s.away ? 1 : 0}:${rIdx}:${hc}`;
      })
      .join('|'),
  ].join('::');
  const skipPlayersRebuild =
    dom.confirmLobbyPlayers.dataset?.identity === playersKey &&
    dom.confirmLobbyPlayers.children.length === active.length;
  if (!skipPlayersRebuild) {
    if (dom.confirmLobbyPlayers.dataset) dom.confirmLobbyPlayers.dataset.identity = playersKey;
    dom.confirmLobbyPlayers.textContent = '';
  }

  for (const color of (skipPlayersRebuild ? [] : active)) {
    const seat = app.state.seats[color];
    const meta = COLOR_META[color];
    const rankIdx = app.state.strategy?.winners?.includes(color) ? 0 : app.state.rankings.indexOf(color);
    const homeCount = getFinishedTokenCount(app.state, color);
    const isOffline = Boolean(seat.away);
    const isMe = app.mode === 'f4t' && seat.type === 'human' && seat.ownerId === app.me.id;
    const seatLabel = sanitizeSeatLabel(seat.label);

    const li = document.createElement('li');
    li.className = `lobby-dialog-row lobby-dialog-row--${color}${isMe ? ' is-mine' : ''}`;

    const dot = document.createElement('span');
    dot.className = `seat-emblem seat-emblem--${color}`;
    dot.setAttribute('aria-hidden', 'true');
    dot.innerHTML = renderShapeSvg(meta.shape);
    li.appendChild(dot);

    const info = document.createElement('div');
    info.className = 'lobby-dialog-info';

    const nameEl = document.createElement('div');
    nameEl.className = 'lobby-dialog-name';
    if (seat.type === 'human' && app.mode === 'f4t' && seat.ownerId && !seatLabel) {
      const slot = document.createElement('span');
      slot.className = 'player-name-slot';
      slot.appendChild(getProfileElement('name', seat.ownerId, 'score'));
      nameEl.appendChild(slot);
    } else {
      nameEl.textContent = seatLabel || (seat.type === 'bot' ? `${meta.name} bot` : getSeatName(color));
    }
    if (isMe) {
      const youPill = document.createElement('span');
      youPill.className = 'player-you-pill';
      youPill.textContent = 'You';
      nameEl.appendChild(youPill);
    }
    info.appendChild(nameEl);

    const sub = document.createElement('div');
    sub.className = 'lobby-dialog-sub';
    const statusParts = [rankIdx !== -1 ? `#${rankIdx + 1} finished` : `${homeCount}/${totalTokens} home`];
    if (app.state.strategy?.arena) {
      const left = app.state.tokens[color].filter(p => p >= 0).length;
      statusParts[0] = left ? left + ' left' : 'Eliminated';
    }
    if (isOffline) statusParts.push('Away');
    sub.textContent = statusParts.join(' · ');
    info.appendChild(sub);

    li.appendChild(info);

    const actions = document.createElement('div');
    actions.className = 'lobby-dialog-actions';

    if (isMe && rankIdx === -1) {
      if (watchers.length > 0 && transferableColors.includes(color)) {
        const transferBtn = document.createElement('button');
        transferBtn.type = 'button';
        transferBtn.className = 'seat-action-btn seat-action-btn--sit';
        transferBtn.textContent = 'Transfer';
        transferBtn.setAttribute('aria-label', `Transfer ${meta.name} seat to a viewer`);
        transferBtn.addEventListener('click', () => openTransferDialogForColor(color));
        actions.appendChild(transferBtn);
      }
      if (app.mode === 'f4t' && isBotsEnabled()) {
        const botBtn = document.createElement('button');
        botBtn.type = 'button';
        botBtn.className = 'seat-action-btn';
        botBtn.textContent = 'To Bot';
        botBtn.addEventListener('click', () => {
          dom.confirmLobbyDialog.close();
          if (!isAuthority()) {
            const ownerId = findOwnerId();
            if (ownerId) bridge.sendTcp(ownerId, { type: 'HAND_TO_BOT', color });
          } else {
            replaceSeatWithBot(color, { reason: 'voluntary' });
          }
        });
        actions.appendChild(botBtn);
      }
      const leaveBtn = document.createElement('button');
      leaveBtn.type = 'button';
      leaveBtn.className = 'seat-action-btn lobby-kick-btn';
      leaveBtn.textContent = 'Leave';
      leaveBtn.setAttribute('aria-label', `${getSeatName(color)} leave match`);
      leaveBtn.addEventListener('click', () => {
        dom.confirmLobbyDialog.close();
        app.pendingLeaveColor = color;
        dom.leaveTitle.textContent = 'Leave this match?';
        dom.leaveSub.textContent = app.state.rules?.teamMode
          ? 'A bot takes your place if your teammate is still playing. Otherwise the other team wins.'
          : 'Your pieces leave the board and you cannot rejoin this match.';
        dom.leaveDialog.showModal();
      });
      actions.appendChild(leaveBtn);
    } else if (isHost && seat.type === 'human' && !isMe && rankIdx === -1) {
      if (isOffline && watchers.length > 0 && transferableColors.includes(color)) {
        const transferBtn = document.createElement('button');
        transferBtn.type = 'button';
        transferBtn.className = 'seat-action-btn seat-action-btn--sit';
        transferBtn.textContent = 'Transfer';
        transferBtn.setAttribute('aria-label', `Transfer ${meta.name} seat to a viewer`);
        transferBtn.addEventListener('click', () => openTransferDialogForColor(color));
        actions.appendChild(transferBtn);
      }
      if (isOffline && isBotsEnabled()) {
        const botBtn = document.createElement('button');
        botBtn.type = 'button';
        botBtn.className = 'seat-action-btn';
        botBtn.textContent = 'Use Bot';
        botBtn.addEventListener('click', () => {
          dom.confirmLobbyDialog.close();
          replaceSeatWithBot(color);
        });
        actions.appendChild(botBtn);
      }
      const kickBtn = document.createElement('button');
      kickBtn.type = 'button';
      kickBtn.className = 'seat-action-btn lobby-kick-btn';
      kickBtn.textContent = 'Kick';
      kickBtn.setAttribute('aria-label', `Kick ${getSeatName(color)} from the match`);
      kickBtn.addEventListener('click', () => {
        dom.confirmLobbyDialog.close();
        app.pendingRemoveColor = color;
        dom.removeTitle.textContent = `Kick ${getSeatName(color)}?`;
        dom.removeDialog.showModal();
      });
      actions.appendChild(kickBtn);
    } else if (seat.type === 'bot' && seat.replacedOwnerId === app.me.id) {
      const reclaimBtn = document.createElement('button');
      reclaimBtn.type = 'button';
      reclaimBtn.className = 'seat-action-btn';
      reclaimBtn.textContent = 'Reclaim';
      reclaimBtn.addEventListener('click', () => {
        dom.confirmLobbyDialog.close();
        if (app.mode === 'f4t' && !isAuthority()) {
          const ownerId = findOwnerId();
          if (ownerId) bridge.sendTcp(ownerId, { type: 'RECLAIM_SEAT', color });
        } else {
          reclaimSeatFromBot(color, app.me.id);
        }
      });
      actions.appendChild(reclaimBtn);
    } else if (
      app.mode === 'f4t' &&
      seat.type === 'bot' &&
      !isViewerSeated &&
      (!seat.replacedOwnerId || !presentIds.has(seat.replacedOwnerId))
    ) {
      const takeBtn = document.createElement('button');
      takeBtn.type = 'button';
      takeBtn.className = 'seat-action-btn seat-action-btn--sit';
      takeBtn.textContent = 'Take over';
      takeBtn.addEventListener('click', () => {
        dom.confirmLobbyDialog.close();
        if (!isAuthority()) {
          const ownerId = findOwnerId();
          if (ownerId) bridge.sendTcp(ownerId, { type: 'TAKE_OVER_BOT', color });
        } else {
          takeOverBotSeat(color, app.me.id);
        }
      });
      actions.appendChild(takeBtn);
      if (isHost && watchers.length > 0 && transferableColors.includes(color)) {
        const transferBtn = document.createElement('button');
        transferBtn.type = 'button';
        transferBtn.className = 'seat-action-btn';
        transferBtn.textContent = 'Transfer';
        transferBtn.setAttribute('aria-label', `Transfer ${meta.name} seat to a viewer`);
        transferBtn.addEventListener('click', () => openTransferDialogForColor(color));
        actions.appendChild(transferBtn);
      }
    } else if (isHost && seat.type === 'bot' && rankIdx === -1 && watchers.length > 0 && transferableColors.includes(color)) {
      const transferBtn = document.createElement('button');
      transferBtn.type = 'button';
      transferBtn.className = 'seat-action-btn seat-action-btn--sit';
      transferBtn.textContent = 'Transfer';
      transferBtn.setAttribute('aria-label', `Transfer ${meta.name} seat to a viewer`);
      transferBtn.addEventListener('click', () => openTransferDialogForColor(color));
      actions.appendChild(transferBtn);
    }

    if (actions.children.length > 0) {
      li.appendChild(actions);
    }
    dom.confirmLobbyPlayers.appendChild(li);
  }

  if (dom.confirmLobbyWatchers) {
    const showWatchers = app.mode === 'f4t';
    dom.confirmLobbyWatchers.hidden = !showWatchers;
    if (showWatchers) {
      if (dom.confirmLobbyWatchersCount) {
        dom.confirmLobbyWatchersCount.textContent = String(watchers.length);
      }
      if (dom.confirmLobbyWatchersEmpty) {
        dom.confirmLobbyWatchersEmpty.hidden = watchers.length > 0;
      }
      if (dom.confirmLobbyWatchersList) {
        const transferKey = transferableColors.join(',');
        const watchKey = `${app.theme}:${transferKey}:${watchers.map((p) => `${p.id}:${p.role}:${p.replacedByBot ? 1 : 0}`).join(',')}`;
        if (dom.confirmLobbyWatchersList.dataset?.identity !== watchKey) {
          dom.confirmLobbyWatchersList.innerHTML = '';
          if (dom.confirmLobbyWatchersList.dataset) {
            dom.confirmLobbyWatchersList.dataset.identity = watchKey;
          }
          for (const p of watchers) {
            const wli = document.createElement('li');
            wli.className = 'lobby-watcher-row';
            const av = document.createElement('span');
            av.className = 'player-avatar-slot';
            av.appendChild(getProfileElement('avatar', p.id, 'watcher'));
            const nm = document.createElement('span');
            nm.className = 'player-name-slot lobby-watcher-name';
            nm.appendChild(getProfileElement('name', p.id, 'watcher'));
            const metaParts = [];
            if (p.id === app.me.id) metaParts.push('You');
            if (p.role === ROLE.OWNER) metaParts.push('Host');
            if (p.replacedByBot) metaParts.push('Bot playing');
            wli.appendChild(av);
            wli.appendChild(nm);
            if (metaParts.length > 0) {
              const meta = document.createElement('span');
              meta.className = 'lobby-watcher-meta';
              meta.textContent = metaParts.join(' · ');
              wli.appendChild(meta);
            }
            if (transferableColors.length > 0) {
              const giveBtn = document.createElement('button');
              giveBtn.type = 'button';
              giveBtn.className = 'seat-action-btn seat-action-btn--sit lobby-watcher-action';
              giveBtn.textContent = 'Give seat';
              const targetLabel =
                transferableColors.length === 1
                  ? `Give ${COLOR_META[transferableColors[0]].name} seat to viewer`
                  : 'Give a seat to viewer';
              giveBtn.setAttribute('aria-label', targetLabel);
              giveBtn.addEventListener('click', () => openTransferDialogForViewer(p.id, transferableColors));
              wli.appendChild(giveBtn);
            }
            dom.confirmLobbyWatchersList.appendChild(wli);
          }
        }
      }
    }
  }
}

dom.btnLobby.addEventListener('click', () => {
  if (app.state.phase === 'playing') {
    renderLobbyDialogPlayers();
    dom.confirmLobbyDialog.showModal();
  } else if (isAuthority()) {
    performReturnToLobby();
  }
});

dom.btnConfirmLobbyYes.addEventListener('click', performReturnToLobby);

dom.btnConfirmLobbyNo.addEventListener('click', () => {
  dom.confirmLobbyDialog.close();
});

dom.btnTransferYes?.addEventListener('click', () => {
  const pending = app.pendingTransfer;
  app.pendingTransfer = null;
  if (dom.transferDialog?.open) dom.transferDialog.close();
  if (pending) {
    sendOrTransferSeat(pending.color, pending.targetId);
  }
});

dom.btnTransferNo?.addEventListener('click', () => {
  app.pendingTransfer = null;
  dom.transferDialog?.close();
});

dom.noticeAction.addEventListener('click', () => {
  if (typeof app.lastNoticeAction === 'function') {
    app.lastNoticeAction();
  }
});

dom.noticeDismiss?.addEventListener('click', () => {
  showNotice('');
});

dom.btnSeatRoom?.addEventListener('click', () => {
  seatWaitingParticipants();
});

dom.btnJoinMatch?.addEventListener('click', () => {
  if (app.mode !== 'f4t' || isAuthority() || app.state.phase !== 'lobby') return;
  if (app.state.rules?.seatsLocked) return;
  const preferredOrder = ['ruby', 'saffron', 'emerald', 'sapphire'];
  const openColor = preferredOrder.find((c) => app.state.seats[c].type === 'empty');
  const ownerId = findOwnerId();
  if (openColor && ownerId) {
    bridge.sendTcp(ownerId, { type: 'JOIN_SEAT', color: openColor });
  }
});

dom.btnQuickBot?.addEventListener('click', () => {
  if (!isAuthority() || app.state.phase !== 'lobby' || app.state.rules?.teamMode) return;
  app.botsEnabled = true;
  app.state.rules.allowBots = true;
  startMatchFromLobby();
});

/** Names the match, so the host can recognize it after someone else has been running it. */
function noteMatchHosted() {
  if (app.me.role !== ROLE.OWNER) return; // A covering player keeps the host's match id
  app.state.matchId = `${app.hostSessionId}:${Date.now().toString(36)}`;
  app.state.hostEpoch = 0;
  app.lastHosted = { matchId: app.state.matchId, hostEpoch: 0 };
}

function startMatchFromLobby() {
  if (!isAuthority()) return;
  cancelAnimations();
  app.autoDefaultBotColor = null;
  resetMatchSeatFlags();
  app.removedIds.clear();

  let active = activeSeatColors(app.state);
  const botsOn = isBotsEnabled();
  const mode = MODES[app.state.rules.matchFormat];
  if (botsOn && mode && active.length < mode.min) {
    for (const c of ['ruby', 'saffron', 'emerald', 'sapphire']) {
      if (activeSeatColors(app.state).length >= mode.min) break;
      const seat = app.state.seats[c];
      if (seat.type === 'empty') Object.assign(seat, { type: 'bot', ownerId: null });
    }
  } else if (botsOn && app.state.rules?.teamMode && active.length < 4) {
    for (const color of COLORS) {
      if (app.state.seats[color].type === 'empty') {
        app.state.seats[color].type = 'bot';
        app.state.seats[color].ownerId = null;
      }
    }
    active = activeSeatColors(app.state);
  } else if (botsOn && active.length < 2) {
    if (active.length === 0) {
      app.state.seats.ruby.type = 'human';
      app.state.seats.ruby.ownerId = app.me.id;
    }
    const preferredOpposites = ['saffron', 'emerald', 'sapphire', 'ruby'];
    const botColor = preferredOpposites.find((c) => app.state.seats[c].type === 'empty');
    if (botColor) {
      app.state.seats[botColor].type = 'bot';
      app.state.seats[botColor].ownerId = null;
    }
  }

  const started = createMatch();
  if (started.error) {
    showLobbyError(started.error);
    return;
  }
  showLobbyError('');
  app.state = started.state;
  noteMatchHosted();
  app.moveHistory = [started.state.lastEvent.message];
  app.consecutiveTimeouts = {};
  app.displayDice = 0;
  app.lastVictorySeq = -1;
  announce(started.state.lastEvent.message);
  if (app.state.rules?.matchFormat === 'rush') {
    app.rushEndsAt = Date.now() + RUSH_DURATION_SEC * 1000;
    startRushTimer(app.rushEndsAt);
  } else {
    stopRushTimer();
  }
  broadcastState();
  renderAll();
  if (dom.tableRail) dom.tableRail.scrollTo({ top: 0, behavior: 'smooth' });
  window.scrollTo({ top: 0, behavior: 'smooth' });
  scheduleAutomation();
  broadcastTurnTimer();
}

dom.btnStart.addEventListener('click', startMatchFromLobby);

dom.optCaptureToHome.addEventListener('change', () => {
  if (!isAuthority() || app.state.phase !== 'lobby') return;
  app.state.rules.captureToHome = dom.optCaptureToHome.checked;
  app.state.seq += 1;
  saveRulesToStorage();
  updateRulesSummaryPill();
  broadcastState();
});

dom.optTripleSix.addEventListener('change', () => {
  if (!isAuthority() || app.state.phase !== 'lobby') return;
  app.state.rules.tripleSixForfeit = dom.optTripleSix.checked;
  app.state.seq += 1;
  saveRulesToStorage();
  updateRulesSummaryPill();
  broadcastState();
});

dom.optTeamMode.addEventListener('change', () => {
  if (!isAuthority() || app.state.phase !== 'lobby') return;
  app.state.rules.teamMode = dom.optTeamMode.checked;
  if (app.state.rules.teamMode && activeSeatColors(app.state).length < 4) {
    applyPlayerCountPreset(4);
    saveRulesToStorage();
    return;
  }
  app.state.seq += 1;
  saveRulesToStorage();
  updateRulesSummaryPill();
  broadcastState();
  renderAll();
});

dom.optFirstWinner.addEventListener('change', () => {
  if (!isAuthority() || app.state.phase !== 'lobby') return;
  app.state.rules.firstWinnerEnds = dom.optFirstWinner.checked;
  app.state.seq += 1;
  saveRulesToStorage();
  updateRulesSummaryPill();
  broadcastState();
});

dom.optSeatsLocked.addEventListener('change', () => {
  if (!isAuthority() || app.state.phase !== 'lobby') return;
  app.state.rules.seatsLocked = dom.optSeatsLocked.checked;
  app.state.seq += 1;
  broadcastState();
});

dom.optEnableBots?.addEventListener('change', () => {
  if (!isAuthority() || app.state.phase !== 'lobby') return;
  const enabled = Boolean(dom.optEnableBots.checked);
  app.botsEnabled = enabled;
  app.state.rules.allowBots = enabled;
  if (!enabled) {
    app.autoDefaultBotColor = null;
    for (const color of COLORS) {
      if (app.state.seats[color].type === 'bot') {
        app.state.seats[color].type = 'empty';
        app.state.seats[color].ownerId = null;
        app.state.seats[color].label = '';
        app.state.seats[color].ready = false;
        app.state.seats[color].replacedOwnerId = null;
      }
    }
  }
  app.state.seq += 1;
  broadcastState();
  renderAll();
});

dom.optTurnTimer.addEventListener('change', () => {
  if (!isAuthority()) return;
  const val = Number(dom.optTurnTimer.value);
  if (app.state.rules.matchFormat === 'knockout') {
    if (![8,10,12,15,20,30].includes(val)) return;
    app.state.rules.knockoutTimerSec = val;
  } else app.state.rules.turnTimerSec = [0, 10, 12, 15, 20, 30].includes(val) ? val : DEFAULT_RULES.turnTimerSec;
  app.state.seq += 1;
  saveRulesToStorage();
  updateRulesSummaryPill();
  if (dom.settingsDialog.open) renderSettingsDialog();
  broadcastState();
});

dom.formatPresetRow?.addEventListener('click', (event) => {
  if (!isAuthority() || app.state.phase !== 'lobby') return;
  const btn = event.target.closest('button[data-format]');
  if (!btn) return;
  const fmt = btn.dataset.format;
  if (!['classic', 'open', 'sprint', 'rush'].includes(fmt)) return;
  selectFormat(fmt);
});

dom.strategyMode.addEventListener('change', () => {
  if (!isAuthority() || app.state.phase !== 'lobby') return;
  const fmt = dom.strategyMode.value;
  if (fmt === 'teams') {
    app.state.rules.teamMode = true;
    app.state.rules.matchFormat = 'open';
    app.state.tokens = createFreshTokens('open');
    saveRulesToStorage();
    applyPlayerCountPreset(4);
  } else if (Object.hasOwn(MODES, fmt)) selectFormat(fmt);
  else selectFormat('open');
});

function selectFormat(fmt) {
  app.state.rules.teamMode = false;
  app.state.rules.matchFormat = fmt;
  app.state.tokens = createFreshTokens(fmt);
  app.state.seq += 1;
  saveRulesToStorage();
  broadcastState();
  renderAll();
}

// Preload CC0 audio assets cleanly on first user interaction.
window.addEventListener('pointerdown', () => { app.lastInputWasKey = false; });
window.addEventListener('keydown', () => { app.lastInputWasKey = true; }, true);
window.addEventListener('pointerdown', () => sound.unlock(), { once: true });
window.addEventListener('keydown', () => sound.unlock(), { once: true });

dom.playerCountRow.addEventListener('click', (event) => {
  if (!isAuthority() || app.state.phase !== 'lobby') return;
  const btn = event.target.closest('button[data-players]');
  if (!btn) return;
  const count = Number(btn.dataset.players);
  if (count === 2 || count === 3 || count === 4) {
    applyPlayerCountPreset(count);
  }
});

dom.btnPlayAgain.addEventListener('click', () => {
  if (!isAuthority()) return;
  clearTimers();
  cancelAnimations();
  dom.victoryDialog.close();
  pruneDepartedSeats(app.state);
  resetMatchSeatFlags();
  app.removedIds.clear();
  const started = createMatch();
  if (started.error) {
    performReturnToLobby();
    return;
  }
  app.state = started.state;
  noteMatchHosted();
  app.moveHistory = [started.state.lastEvent.message];
  app.consecutiveTimeouts = {};
  app.displayDice = 0;
  app.lastVictorySeq = -1;
  if (app.state.rules?.matchFormat === 'rush') {
    app.rushEndsAt = Date.now() + RUSH_DURATION_SEC * 1000;
    startRushTimer(app.rushEndsAt);
  } else {
    stopRushTimer();
  }
  broadcastState();
  renderAll();
  scheduleAutomation();
  broadcastTurnTimer();
});

dom.btnVictoryLobby.addEventListener('click', () => {
  if (!isAuthority()) return;
  performReturnToLobby();
});

dom.btnVictoryClose.addEventListener('click', () => {
  dom.victoryDialog.close();
});

// Close dialogs when clicking backdrop
for (const dlg of [dom.rulesDialog, dom.supportersDialog, dom.settingsDialog, dom.victoryDialog, dom.confirmLobbyDialog, dom.removeDialog, dom.leaveDialog, dom.transferDialog]) {
  if (!dlg) continue;
  dlg.addEventListener('click', (event) => {
    if (event.target === dlg && event.detail !== 0) {
      if (dlg === dom.transferDialog) app.pendingTransfer = null;
      dlg.close();
      if (dlg === dom.settingsDialog) renderRoomRoster();
    }
  });
}

// Keyboard shortcuts (Space/R to roll, 1-4 to pick legal token)
window.addEventListener('keydown', (event) => {
  if (app.displayMode === DISPLAY_MODE.MINIMIZED) return;
  if (dom.rulesDialog.open || dom.supportersDialog?.open || dom.settingsDialog.open || dom.victoryDialog.open || dom.confirmLobbyDialog.open || dom.removeDialog.open || dom.leaveDialog.open || dom.transferDialog?.open) return;
  if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey ||
      event.isComposing || event.repeat || event.target?.isContentEditable) return;
  const tag = event.target ? event.target.tagName : '';
  if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;

  if (app.state.strategy && app.state.phase === 'playing') {
    if (/^[1-6]$/.test(event.key) && isLocalUsersTurn()) {
      event.preventDefault();
      chooseStrategyNumber(Number(event.key));
    }
    return;
  }
  if ((event.key === 'r' || event.key === 'R') && app.state.phase === 'playing') {
    if (isLocalUsersTurn() && app.state.turnPhase === 'roll') {
      event.preventDefault();
      handleRollRequest();
    }
  } else if (event.key === ' ' && tag !== 'BUTTON' && app.state.phase === 'playing') {
    if (isLocalUsersTurn() && app.state.turnPhase === 'roll') {
      event.preventDefault();
      handleRollRequest();
    }
  } else if ((event.key === 'f' || event.key === 'F') && app.state.phase === 'playing') {
    if (isLocalUsersTurn() && app.state.turnPhase === 'roll' && canUseFocusRoll()) {
      event.preventDefault();
      handleRollRequest({ focus: true });
    }
  } else if (['1', '2', '3', '4'].includes(event.key) && app.state.phase === 'playing') {
    if (isLocalUsersTurn() && app.state.turnPhase === 'choose_die') {
      const index = Number(event.key) - 1;
      if (app.state.pendingChoice.legalCounts[index] > 0) {
        event.preventDefault();
        handleChooseDieRequest(index);
      }
    } else if (isLocalUsersTurn() && app.state.turnPhase === 'move') {
      const tokenIdx = Number(event.key) - 1;
      const legal = getLegalMoves(app.state, app.state.currentColor, app.state.dice);
      if (legal.some((m) => m.tokenIndex === tokenIdx)) {
        event.preventDefault();
        handleMoveRequest(tokenIdx);
      }
    }
  }
});

// Initialize preferences and Free4Talk bridge
app.showPerformanceShortcut = readStorage(STORAGE_PERFORMANCE_SHORTCUT, 'true') !== 'false';
app.performanceMode = readStorage(STORAGE_PERFORMANCE, 'false') === 'true';
document.documentElement.dataset.performance = app.performanceMode ? 'on' : 'off';
for (const [id, mode] of Object.entries(MODES)) {
  const option = document.createElement('option');
  option.value = id;
  option.textContent = mode.name + ' · ' + (mode.min === 4 ? '4' : mode.min + '–4') + ' players';
  dom.strategyMode.appendChild(option);
}
const savedTheme = readStorage(STORAGE_THEME, 'dark');
app.theme = THEMES.includes(savedTheme) ? savedTheme : 'dark';
document.documentElement.setAttribute('data-theme', app.theme);
const savedVol = Number(readStorage(STORAGE_VOLUME, '85'));
if (Number.isFinite(savedVol)) {
  sound.setVolume(Math.max(0, Math.min(100, savedVol)) / 100);
}
sound.setUserMuted(readStorage(STORAGE_MUTED, 'false') === 'true');
app.calloutsEnabled = readStorage(STORAGE_CALLOUTS, 'true') !== 'false';
board.setCalloutsEnabled(app.calloutsEnabled);
app.rotationOffset = 0;
const savedStats = readJsonStorage(STORAGE_STATS, null);
if (savedStats && typeof savedStats === 'object') {
  app.stats = {
    games: Number(savedStats.games) || 0,
    wins: Number(savedStats.wins) || 0,
    captures: Number(savedStats.captures) || 0,
  };
}
updateToolbarButtons();
renderSupportersList();
renderAll();
bridge.start();
