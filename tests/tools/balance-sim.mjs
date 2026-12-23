/**
 * Plays seeded bot matches and reports balance and how often each situation happens.
 *   node tests/tools/balance-sim.mjs [format=classic] [players=4] [matches=1500] [seed=1] [--skill] [--teams] [--situations]
 * --skill: one real bot against random movers. Set LUDO_ENGINE to compare another copy of the engine.
 */
import { pathToFileURL } from 'node:url';

const E = await import(process.env.LUDO_ENGINE ? pathToFileURL(process.env.LUDO_ENGINE).href : '../../js/ludo-engine.js');
const flags = process.argv.slice(2).filter((a) => a.startsWith('--'));
const [format = 'classic', players = '4', matches = '1500', seedArg = '1'] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const skill = flags.includes('--skill');
const teams = flags.includes('--teams');
const total = Number(matches);

let seed = Number(seedArg);
const rng = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const colors = { 2: ['ruby', 'saffron'], 3: ['ruby', 'emerald', 'saffron'], 4: [...E.COLORS] }[players];
const limit = format === 'sprint' ? 2 : 4;
const RUSH_ROLLS = 130; // About what a 5-minute match fits; the last fifth scores double
const sum = {};
const add = (key, by = 1) => { sum[key] = (sum[key] || 0) + by; };
const wins = colors.map(() => 0);
const situations = {};
const captureCounts = [];
// What breaks the routine: anything that changes who is safe, ahead or in play
const LIVELY_SITUATIONS = ['hunter_behind', 'narrow_escape', 'double_six', 'revenge_chance', 'leader_in_reach'];
const isLively = (event, found) => ['capture', 'enter', 'home', 'player_finished', 'match_finished'].includes(event.type)
  || event.leadChanged || found.some((id) => LIVELY_SITUATIONS.includes(id));
let faceGap = 0;

for (let g = 0; g < total; g += 1) {
  const lobby = E.createLobbyState('sim');
  for (const c of colors) Object.assign(lobby.seats[c], { type: 'bot', botStyle: 'hunter', ownerId: null });
  Object.assign(lobby.rules, { matchFormat: format, diceMode: 'lively', chargeEnabled: false, firstWinnerEnds: !teams, teamMode: teams });
  let s = E.startGame(lobby, rng).state;
  const hero = colors[g % colors.length];
  const progress = [];
  const reached = {}; // Openings already counted for this match
  const locked = {};
  let quiet = 0; // Rolls since anything lively happened
  let longestQuiet = 0;
  const worstLock = {};
  while (s.phase === 'playing') {
    const c = s.currentColor;
    let r;
    if (s.turnPhase === 'roll') {
      if (format === 'rush' && s.rollCount >= RUSH_ROLLS) { s = E.finishRushMatch(s).state; break; }
      if (format === 'rush' && s.rollCount >= RUSH_ROLLS * 0.8) s.rushDoublePoints = true;
      const trapped = s.tokens[c].slice(0, limit).every((p) => p === -1 || p === E.FINISH_POS);
      r = E.applyRoll(s, null, rng);
      add('rolls');
      add('steps', r.event.type === 'rolled' ? r.event.dice : 0);
      if (r.event.dice >= 5) add('big');
      quiet += 1;
      if (r.event.type === 'no_moves') add('dead');
      if (r.event.nearMiss) add('near');
      locked[c] = trapped && r.event.type === 'no_moves' ? (locked[c] || 0) + 1 : 0;
      worstLock[c] = Math.max(worstLock[c] || 0, locked[c]);
      progress.push(colors.map((x) => E.getPlayerProgress(r.state, x)));
    } else {
      const legal = E.getLegalMoves(s, c, s.dice);
      add('moves');
      if (legal.length > 1) add('choices');
      const pick = skill && c !== hero ? legal[Math.floor(rng() * legal.length)].tokenIndex : E.chooseBotMove(s, c, rng);
      r = E.applyMove(s, pick, rng);
      if (r.event.moment) add('moments');
    }
    if (r.error) throw new Error(r.error);
    s = r.state;
    if (isLively(r.event, s.director.situations || [])) { if (quiet >= 8) add('dullRolls', quiet); quiet = 0; }
    longestQuiet = Math.max(longestQuiet, quiet);
    if (r.event.type === 'capture' && r.event.dice >= 5) add('longCatches');
    const turn = s.rollCount / colors.length;
    if (r.event.type === 'capture' && !reached.capture) { reached.capture = true; add('firstCapture', s.rollCount); }
    for (const x of colors) {
      const out = s.tokens[x].slice(0, limit).filter((p) => p >= 0).length;
      for (const n of [1, 2]) {
        if (out < n || reached[x + n]) continue;
        reached[x + n] = true;
        add(`out${n}`, turn);
        add(`out${n}Count`);
        if (n === 1 && turn > 6) add('slowStart');
      }
    }
    for (const id of s.director.situations || []) situations[id] = (situations[id] || 0) + 1;
  }
  add('longestQuiet', longestQuiet);
  captureCounts.push(colors.reduce((n, c) => n + s.capturesCount[c], 0));
  const winner = s.rankings[0];
  wins[colors.indexOf(winner)] += 1;
  if (winner === hero) add('hero');
  add('leads', s.telemetry.leadChanges);
  const at80 = progress[Math.floor(progress.length * 0.8)];
  if (colors[at80.indexOf(Math.max(...at80))] === winner) add('lead80');
  for (const share of [0.9, 0.95]) {
    const then = progress[Math.floor(progress.length * share)];
    if (colors[then.indexOf(Math.max(...then))] === winner) add(`lead${share * 100}`);
  }
  // How far the runner-up still had to go, and whether they were one good turn from winning too
  const full = limit * (E.FINISH_POS + 1);
  const left = Math.min(...colors.filter((c) => c !== winner).map((c) => full - E.getPlayerProgress(s, c)));
  add('margin', left);
  if (left <= full * 0.06) add('close');
  if (left >= full * 0.3) add('runaway');
  for (const c of colors) {
    add('captures', s.capturesCount[c]);
    const counts = s.telemetry.rollHistogram[c];
    faceGap = Math.max(faceGap, Math.max(...counts) - Math.min(...counts));
    if (worstLock[c] >= 8) add('lock8');
    if (c === winner) continue;
    add('losers');
    const tokens = s.tokens[c].slice(0, limit);
    if (tokens.includes(-1)) add('yardEnd');
    if (!tokens.includes(E.FINISH_POS)) add('noneHome');
  }
}

const per = (key) => Number(((sum[key] || 0) / total).toFixed(1));
const pct = (key, of) => Number(((100 * (sum[key] || 0)) / of).toFixed(1));
captureCounts.sort((a, b) => a - b);
const mean = (key) => Number((sum[key] / sum[`${key}Count`]).toFixed(1));
console.log(JSON.stringify({
  setup: `${format} ${players}p${teams ? ' teams' : ''}${skill ? ' skill' : ''} x${total}`,
  rolls: per('rolls'), captures: per('captures'),
  longCatches: per('longCatches'), 'bigNumbers%': pct('big', sum.rolls), stepsPerRoll: Number((sum.steps / sum.rolls).toFixed(2)),
  'rollsInDullStretches%': pct('dullRolls', sum.rolls), longestQuietStretch: per('longestQuiet'), 'realChoice%': pct('choices', sum.moves),
  threats: Number(((situations.hunter_behind || 0) / total).toFixed(1)),
  captures90: `${captureCounts[Math.floor(total * 0.05)]}-${captureCounts[Math.floor(total * 0.95)]}`, firstCapture: per('firstCapture'),
  firstOutTurn: mean('out1'), secondOutTurn: mean('out2'), 'out>6turns%': pct('slowStart', total * colors.length), leadChanges: per('leads'), nearMisses: per('near'),
  rollsPerMessage: sum.moments ? Number((sum.rolls / sum.moments).toFixed(1)) : null,
  'noMove%': pct('dead', sum.rolls), 'loserYardEnd%': pct('yardEnd', sum.losers), 'loserNoneHome%': pct('noneHome', sum.losers),
  'locked8%': pct('lock8', total * colors.length), 'leaderAt80/90/95Wins%': ['lead80', 'lead90', 'lead95'].map((k) => pct(k, total)).join('/'),
  finishMargin: per('margin'), 'closeFinish%': pct('close', total), 'runaway%': pct('runaway', total),
  ...(skill ? { 'skilledBotWins%': pct('hero', total) } : {}),
  'seatWins%': wins.map((w) => Math.round((100 * w) / total)).join('/'), maxFaceGap: faceGap,
}));
if (flags.includes('--situations')) {
  for (const id of E.SITUATION_IDS || []) {
    console.log(`${E.SITUATION_GROUP[id].padEnd(7)} ${id.padEnd(19)} ${((situations[id] || 0) / total).toFixed(2)} per match`);
  }
}
