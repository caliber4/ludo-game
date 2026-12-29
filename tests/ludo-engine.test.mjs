import assert from 'node:assert/strict';
import {
  COLORS,
  COLOR_META,
  MAIN_TRACK,
  SAFE_TRACK_INDICES,
  FINISH_POS,
  createLobbyState,
  startGame,
  resetToLobby,
  finishRushMatch,
  isHomeUnlocked,
  isPlayerFinished,
  getLegalMoves,
  getGlobalTrackIndex,
  getTokenGridCoords,
  getMovePathCoords,
  applyRoll,
  applyChoiceRoll,
  selectChoiceDie,
  applyMove,
  chooseBotMove,
  chooseBotDieOption,
  shouldBotUseCharge,
  getRollStakes,
  getBlockadedSquares,
  getTotalRollHistogram,
  computeMatchAwards,
  computeBountyTarget,
  isTokenShielded,
  HOME_COL_START,
} from '../js/ludo-engine.js';

function testBoardGeometry() {
  assert.equal(MAIN_TRACK.length, 52, 'Main track must have 52 cells');
  const seen = new Set();
  for (let i = 0; i < MAIN_TRACK.length; i += 1) {
    const [c, r] = MAIN_TRACK[i];
    const key = `${c},${r}`;
    assert.ok(!seen.has(key), `Duplicate track cell ${key} at index ${i}`);
    seen.add(key);
    assert.ok(c >= 0 && c <= 14 && r >= 0 && r <= 14, `Out of bounds cell ${key}`);
    const [nc, nr] = MAIN_TRACK[(i + 1) % 52];
    const dc = Math.abs(nc - c);
    const dr = Math.abs(nr - r);
    const isInnerCorner = new Set([4, 17, 30, 43]).has(i);
    if (isInnerCorner) {
      assert.equal(dc, 1, `Inner corner ${i} must step diagonally in col`);
      assert.equal(dr, 1, `Inner corner ${i} must step diagonally in row`);
    } else {
      assert.equal(dc + dr, 1, `Track step ${i}->${(i + 1) % 52} is not orthogonally adjacent (${dc + dr})`);
    }
  }

  // Verify each color's home column starts adjacent to its pos=50 square.
  for (const color of COLORS) {
    const lastTrackIdx = getGlobalTrackIndex(color, 50);
    const [lc, lr] = MAIN_TRACK[lastTrackIdx];
    const [hc, hr] = COLOR_META[color].homeColumn[0];
    assert.equal(
      Math.abs(lc - hc) + Math.abs(lr - hr),
      1,
      `${color} home column entry does not connect to track pos 50`
    );
    const path = COLOR_META[color].homeColumn;
    assert.equal(path.length, 5, `${color} home column must have 5 cells`);
    for (let i = 0; i < 4; i += 1) {
      assert.equal(
        Math.abs(path[i][0] - path[i + 1][0]) + Math.abs(path[i][1] - path[i + 1][1]),
        1,
        `${color} home column step ${i} is not adjacent`
      );
    }
    const [fc, fr] = getTokenGridCoords(color, 0, FINISH_POS);
    assert.ok(fc > 6 && fc < 9 && fr > 6 && fr < 9, `${color} finish point must sit inside center`);
  }
}

function testStartAndTurnRotation() {
  let state = createLobbyState('p1');
  state.rules.matchFormat = 'classic';
  state.seats.emerald.type = 'human';
  state.seats.emerald.ownerId = 'p2';
  const started = startGame(state);
  assert.equal(started.error, null);
  state = started.state;
  assert.deepEqual(state.turnOrder, ['ruby', 'emerald', 'saffron']);
  assert.equal(state.currentColor, 'ruby');

  // Cannot leave yard without a 6.
  const rolled3 = applyRoll(state, 3);
  assert.equal(rolled3.event.type, 'no_moves');
  assert.equal(rolled3.state.currentColor, 'emerald');

  // Rolling 6 unlocks all 4 tokens and keeps turn after move.
  const rolled6 = applyRoll(rolled3.state, 6);
  assert.equal(rolled6.event.type, 'rolled');
  assert.equal(rolled6.event.legalTokenIndices.length, 4);
  const moved = applyMove(rolled6.state, 0);
  assert.equal(moved.state.tokens.emerald[0], 0);
  assert.equal(moved.state.currentColor, 'emerald', 'Rolling 6 grants a bonus roll');
}

function testCaptureAndSafeSquares() {
  let state = createLobbyState('p1');
  const started = startGame(state);
  state = started.state;
  // Place ruby at pos 4 (global 4, non-safe) and saffron at global 2 (relative pos 28).
  state.tokens.ruby[0] = 4;
  state.tokens.saffron[0] = 28; // (26 + 28) % 52 = 2
  state.currentColor = 'saffron';
  state.turnPhase = 'roll';

  const r1 = applyRoll(state, 2);
  const m1 = applyMove(r1.state, 0);
  assert.equal(m1.event.type, 'capture');
  assert.equal(m1.state.tokens.ruby[0], -1, 'Captured ruby token must return to yard');
  assert.equal(m1.state.currentColor, 'saffron', 'Capture grants bonus roll');

  // Safe star square cannot be captured.
  const safeState = started.state;
  safeState.tokens.ruby[0] = 8; // global 8 (star)
  safeState.tokens.saffron[0] = 32; // (26 + 32) % 52 = 6
  assert.ok(SAFE_TRACK_INDICES.has(8));
  safeState.currentColor = 'saffron';
  const r2 = applyRoll(safeState, 2);
  const m2 = applyMove(r2.state, 0);
  assert.notEqual(m2.event.type, 'capture');
  assert.equal(m2.state.tokens.ruby[0], 8, 'Token on safe star cannot be captured');
}

function testTripleSixForfeit() {
  let state = createLobbyState('p1');
  state = startGame(state).state;
  state.tokens.ruby[0] = 1;

  let s = applyRoll(state, 6).state;
  s = applyMove(s, 0).state;
  assert.equal(s.consecutiveSixes, 1);

  s = applyRoll(s, 6).state;
  s = applyMove(s, 0).state;
  assert.equal(s.consecutiveSixes, 2);

  const third = applyRoll(s, 6);
  assert.equal(third.event.type, 'triple_six');
  assert.equal(third.state.currentColor, 'emerald' === s.turnOrder[1] ? 'emerald' : 'saffron');
  assert.equal(third.state.consecutiveSixes, 0);
}

function testExactHomeAndWinCondition() {
  let state = createLobbyState('p1');
  state.rules.matchFormat = 'classic';
  state = startGame(state).state;
  state.tokens.ruby = [FINISH_POS, FINISH_POS, FINISH_POS, 54];
  state.currentColor = 'ruby';

  // Roll 3 overshoots 56 -> no legal moves.
  const overshoot = applyRoll(state, 3);
  assert.equal(overshoot.event.type, 'no_moves');
  assert.equal(overshoot.state.tokens.ruby[3], 54);

  // Roll 2 lands exactly on 56 -> Ruby wins 2-player match.
  const exact = applyRoll(state, 2);
  const legal = getLegalMoves(exact.state, 'ruby', 2);
  assert.equal(legal.length, 1);
  assert.equal(legal[0].finishes, true);
  const finished = applyMove(exact.state, 3);
  assert.equal(finished.state.phase, 'finished');
  assert.deepEqual(finished.state.rankings, ['ruby', 'saffron']);
}

function testMovePathCoords() {
  const path = getMovePathCoords('ruby', 0, 49, 52);
  assert.equal(path.length, 3);
  assert.deepEqual(path[0], [0.5, 7.5]); // pos 50
  assert.deepEqual(path[1], [1.5, 7.5]); // pos 51 (home column)
  assert.deepEqual(path[2], [2.5, 7.5]); // pos 52 (home column)
}

function testFullBotSimulations() {
  // Seeded PRNG for deterministic stress test of 20 full 4-player games.
  let seed = 421987;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let game = 0; game < 20; game += 1) {
    let state = createLobbyState('p1');
    for (const c of COLORS) {
      state.seats[c].type = 'bot';
      state.seats[c].ownerId = null;
    }
    state = startGame(state).state;
    let steps = 0;
    while (state.phase === 'playing' && steps < 4000) {
      if (state.turnPhase === 'roll') {
        const res = applyRoll(state, null, rand);
        assert.equal(res.error, null);
        state = res.state;
      } else {
        const choice = chooseBotMove(state);
        assert.ok(choice !== null && choice >= 0 && choice < 4);
        const res = applyMove(state, choice);
        assert.equal(res.error, null);
        state = res.state;
      }
      steps += 1;
    }
    assert.equal(state.phase, 'finished', `Game ${game} did not finish within 4000 steps`);
    assert.equal(state.rankings.length, 4, `Game ${game} missing rankings`);
    assert.equal(new Set(state.rankings).size, 4, `Game ${game} duplicate rankings`);
  }
}

function testFocusChargeChoiceRoll() {
  let state = createLobbyState('p1');
  state.rules.matchFormat = 'classic';
  state.rules.chargeEnabled = true;
  state = startGame(state).state;

  // Everyone starts at 2/3, so the first dead roll fills the meter.
  assert.equal(state.charge.ruby, 2);
  assert.equal(state.charge.saffron, 2);
  const r1 = applyRoll(state, 2);
  assert.equal(r1.state.charge.ruby, 3);
  assert.equal(r1.event.chargeReady, true);
  state = applyRoll(r1.state, 3).state; // saffron
  state.tokens.ruby[0] = 5; // A piece in play, so the Focus Roll is spent rather than kept

  const cr = applyChoiceRoll(state);
  assert.equal(cr.error, null);
  assert.equal(cr.state.turnPhase, 'choose_die');
  assert.equal(cr.state.pendingChoice.dice.length, 2);

  // Force deterministic options [2, 6] and pick index 1 (6).
  cr.state.pendingChoice.dice = [2, 6];
  const picked = selectChoiceDie(cr.state, 1);
  assert.equal(picked.error, null);
  assert.equal(picked.state.turnPhase, 'move');
  assert.equal(picked.state.dice, 6);
  assert.equal(picked.state.charge.ruby, 0);
}

function testBlockadeShieldRule() {
  let state = createLobbyState('p1');
  state.rules.blockadeEnabled = true;
  state = startGame(state).state;

  // Place two Ruby tokens on global index 4 (non-safe), Saffron at global 2 (rel 28).
  state.tokens.ruby = [4, 4, -1, -1];
  state.tokens.saffron = [28, -1, -1, -1];
  state.currentColor = 'saffron';
  state.turnPhase = 'roll';

  const shields = getBlockadedSquares(state);
  assert.equal(shields.length, 1);
  assert.equal(shields[0].globalIdx, 4);
  assert.equal(shields[0].color, 'ruby');

  // Saffron rolling 2 cannot capture or land on Ruby's Pair Shield.
  const legal = getLegalMoves(state, 'saffron', 2);
  assert.equal(legal.length, 0);
  const rolled = applyRoll(state, 2);
  assert.equal(rolled.event.type, 'no_moves');
  assert.equal(state.tokens.ruby[0], 4);
}

function testOpenAndSprintFormats() {
  let openState = createLobbyState('p1');
  openState.rules.matchFormat = 'open';
  openState = startGame(openState).state;
  assert.equal(openState.tokens.ruby[0], 0);
  assert.equal(openState.tokens.saffron[0], 0);

  let sprintState = createLobbyState('p1');
  sprintState.rules.matchFormat = 'sprint';
  sprintState = startGame(sprintState).state;
  assert.equal(sprintState.tokens.ruby[2], -1, 'Two players get a third piece each');
  assert.equal(sprintState.tokens.ruby[3], FINISH_POS);
  sprintState.tokens.ruby = [FINISH_POS, 54, FINISH_POS, FINISH_POS];
  const r = applyRoll(sprintState, 2);
  const m = applyMove(r.state, 1);
  assert.equal(m.state.phase, 'finished');
  assert.equal(m.state.rankings[0], 'ruby');
}

function testStakesRevengeAndNearMiss() {
  let state = createLobbyState('p1');
  state = startGame(state).state;
  state.tokens.ruby = [4, -1, -1, -1];
  state.tokens.saffron = [28, -1, -1, -1]; // global 2 -> needs 2 to capture Ruby
  state.currentColor = 'saffron';
  state.telemetry.lastCapturer.saffron = 'ruby';

  const stakes = getRollStakes(state, 'saffron');
  assert.equal(stakes.level, 'clutch');
  assert.ok(stakes.hunterTargets.some((t) => t.die === 2 && t.isRevenge));

  // Rolling 3 misses the capture of Ruby (die 2) by 1.
  const missed = applyRoll(state, 3);
  assert.ok(missed.event.nearMiss);
  assert.equal(missed.event.nearMiss.kind, 'capture');
  assert.equal(missed.event.nearMiss.needed, 2);

  // Actual revenge capture triggers isRevenge and awards.
  const hit = applyMove(applyRoll(state, 2).state, 0);
  assert.equal(hit.event.type, 'capture');
  assert.equal(hit.event.isRevenge, true);
  assert.ok(computeMatchAwards(hit.state).length >= 1);
}

function chooseLegacyGreedyMove(state, color) {
  const legal = getLegalMoves(state, color, state.dice);
  if (legal.length === 0) return null;
  if (legal.length === 1) return legal[0].tokenIndex;
  const legacyDanger = (pos) => {
    const gIdx = getGlobalTrackIndex(color, pos);
    if (gIdx === null || SAFE_TRACK_INDICES.has(gIdx)) return 0;
    let threats = 0;
    for (const other of COLORS) {
      if (other === color || state.seats[other].type === 'empty') continue;
      for (const oPos of state.tokens[other]) {
        if (oPos < 0 || oPos >= HOME_COL_START) continue;
        const oIdx = getGlobalTrackIndex(other, oPos);
        const dist = (gIdx - oIdx + 52) % 52;
        if (dist >= 1 && dist <= 6) threats += 1;
      }
    }
    return threats;
  };
  let best = legal[0];
  let bestScore = -Infinity;
  for (const move of legal) {
    let score = 0;
    const curD = move.fromPos >= 0 ? legacyDanger(move.fromPos) : 0;
    const tgtD = legacyDanger(move.toPos);
    const tgtG = getGlobalTrackIndex(color, move.toPos);
    if (move.captures.length > 0) score += 120 * move.captures.length;
    if (move.finishes) score += 105;
    if (move.toPos >= HOME_COL_START && move.fromPos < HOME_COL_START) score += 48;
    if (move.entersPlay) score += 62;
    if (tgtG !== null && SAFE_TRACK_INDICES.has(tgtG)) score += 30;
    if (curD > 0 && tgtD === 0) score += 36;
    score -= tgtD * 22;
    score += move.toPos * 0.65;
    const fromG = getGlobalTrackIndex(color, move.fromPos);
    if (fromG !== null && SAFE_TRACK_INDICES.has(fromG) && tgtD > 0) score -= 18;
    if (score > bestScore) {
      bestScore = score;
      best = move;
    }
  }
  return best.tokenIndex;
}

function testSmartBotTacticsAndBenchmark() {
  // 1. Prioritize capturing a high-progress leader (pos 47) over a low-progress piece (pos 3).
  {
    let s = createLobbyState('p1');
    s.seats.emerald.type = 'bot';
    s = startGame(s).state;
    // Ruby token 0 at pos 20 (global 20) can hit Emerald at global 23 (pos 10? Wait: Emerald startIndex=13).
    // Place Emerald token 0 at pos 47 (global 8? No, (13+47)%52 = 8 safe! Use pos 46 -> global 7!).
    // Place Ruby token 0 at pos 4 (global 4) -> +3 hits global 7 (Emerald pos 46!).
    // Place Saffron token 0 at pos 3 (global 29) -> Ruby token 1 at pos 26 (global 26) -> +3 hits global 29 (Saffron pos 3!).
    s.tokens.ruby = [4, 26, -1, -1];
    s.tokens.emerald = [46, -1, -1, -1]; // global 7, non-safe, high progress
    s.tokens.saffron = [3, -1, -1, -1];  // global 29, non-safe, low progress
    s.currentColor = 'ruby';
    s.dice = 3;
    s.turnPhase = 'move';
    const pick = chooseBotMove(s, 'ruby');
    assert.equal(pick, 0, 'Smart bot must capture the high-progress leader at pos 46 over pos 3');
  }

  // 2. Escape danger on a near-home piece (pos 48) rather than pushing a low piece (pos 3).
  {
    let s = createLobbyState('p1');
    s = startGame(s).state;
    // Ruby token 0 at pos 48 (global 48), Saffron at pos 19 (global 45, 3 steps behind).
    // Ruby token 1 at pos 3 (safe/unthreatened? far from Saffron).
    s.tokens.ruby = [48, 3, -1, -1];
    s.tokens.saffron = [19, -1, -1, -1]; // global 45, threatens global 48
    s.currentColor = 'ruby';
    s.dice = 3; // token 0 reaches 51 (safe home column!)
    s.turnPhase = 'move';
    const pick = chooseBotMove(s, 'ruby');
    assert.equal(pick, 0, 'Smart bot must tuck threatened pos 48 piece into safe home column');
  }

  // 3. Avoid phantom threat from an enemy turning into their own home column.
  {
    let s = createLobbyState('p1');
    s = startGame(s).state;
    // Saffron at pos 49 (global 23) turns into home column at pos 51 (past global 24), so global 25 is SAFE from Saffron!
    // Place Ruby token 0 at pos 25 (global 25). getRollStakes should report ZERO prey threat.
    s.tokens.ruby = [25, -1, -1, -1];
    s.tokens.saffron = [49, -1, -1, -1];
    s.currentColor = 'ruby';
    const stakes = getRollStakes(s, 'ruby');
    assert.equal(stakes.preyTokens.length, 0, 'Enemy entering home column cannot threaten past pos 50');
  }

  // 4. Focus die choice dodges triple-6 forfeit when consecutiveSixes === 2.
  {
    let s = createLobbyState('p1');
    s.rules.chargeEnabled = true;
    s = startGame(s).state;
    s.tokens.ruby = [10, -1, -1, -1];
    s.consecutiveSixes = 2;
    s.turnPhase = 'choose_die';
    s.pendingChoice = { dice: [6, 3], legalCounts: [4, 1], hasCapture: [false, false], hasFinish: [false, false] };
    const opt = chooseBotDieOption(s, 'ruby');
    assert.equal(opt, 1, 'Smart bot must pick 3 instead of forfeiting on a 3rd six');
  }

  // 5. Head-to-head benchmark: Smart Expectiminimax vs Legacy Greedy (600 1v1 games, alternating seats).
  let seed = 135792468;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  let smartWins = 0;
  let legacyWins = 0;
  const games = 600;
  const t0 = Date.now();
  for (let g = 0; g < games; g += 1) {
    const smartColor = g % 2 === 0 ? 'ruby' : 'saffron';
    let s = createLobbyState('p1');
    s.rules.matchFormat = 'classic';
    s.rules.chargeEnabled = false; // These games compare moves only and never spend a Focus Roll
    s.rules.diceMode = 'fair';
    s.rules.blockadeEnabled = g % 3 === 0;
    s.seats.ruby.type = 'bot';
    s.seats.ruby.botStyle = 'hunter';
    s.seats.saffron.type = 'bot';
    s.seats.saffron.botStyle = 'hunter';
    s = startGame(s, rand).state;
    let steps = 0;
    while (s.phase === 'playing' && steps < 4000) {
      if (s.turnPhase === 'roll') {
        s = applyRoll(s, null, rand).state;
      } else {
        const choice =
          s.currentColor === smartColor
            ? chooseBotMove(s, s.currentColor, rand)
            : chooseLegacyGreedyMove(s, s.currentColor);
        s = applyMove(s, choice).state;
      }
      steps += 1;
    }
    assert.equal(s.phase, 'finished');
    if (s.rankings[0] === smartColor) smartWins += 1;
    else legacyWins += 1;
  }
  const elapsedMs = Date.now() - t0;
  console.log(
    `BENCHMARK Smart vs Legacy (${games} 1v1 games, ${elapsedMs}ms): ` +
    `smart=${smartWins} (${((smartWins / games) * 100).toFixed(1)}%) legacy=${legacyWins}`
  );
  assert.ok(smartWins / games >= 0.54, `Smart bot should clearly beat legacy greedy bot (${smartWins}/${games})`);

  // 5b. Smart vs Random (200 1v1 games).
  let randSmartWins = 0;
  for (let g = 0; g < 200; g += 1) {
    const smartColor = g % 2 === 0 ? 'ruby' : 'saffron';
    let s = createLobbyState('p1');
    s.rules.matchFormat = 'classic';
    s.rules.chargeEnabled = false; // These games compare moves only and never spend a Focus Roll
    s.rules.diceMode = 'fair';
    s.seats.ruby.type = 'bot';
    s.seats.saffron.type = 'bot';
    s = startGame(s, rand).state;
    let steps = 0;
    while (s.phase === 'playing' && steps < 4000) {
      if (s.turnPhase === 'roll') {
        s = applyRoll(s, null, rand).state;
      } else if (s.currentColor === smartColor) {
        s = applyMove(s, chooseBotMove(s, s.currentColor, rand)).state;
      } else {
        const legal = getLegalMoves(s, s.currentColor, s.dice);
        s = applyMove(s, legal[Math.floor(rand() * legal.length)].tokenIndex).state;
      }
      steps += 1;
    }
    assert.equal(s.phase, 'finished');
    if (s.rankings[0] === smartColor) randSmartWins += 1;
  }
  console.log(`BENCHMARK Smart vs Random (200 1v1 games): smart=${randSmartWins}/200 (${((randSmartWins / 200) * 100).toFixed(1)}%)`);
  assert.ok(randSmartWins >= 165, `Smart bot should dominate random (${randSmartWins}/200)`);

  // 5c. 4-player: 1 Smart vs 3 Legacy (200 games, baseline 25%).
  let fpSmartWins = 0;
  for (let g = 0; g < 200; g += 1) {
    const smartColor = COLORS[g % 4];
    let s = createLobbyState('p1');
    s.rules.matchFormat = 'classic';
    s.rules.chargeEnabled = false; // These games compare moves only and never spend a Focus Roll
    s.rules.diceMode = 'bag';
    COLORS.forEach((c) => {
      s.seats[c].type = 'bot';
      s.seats[c].ownerId = null;
      s.seats[c].botStyle = 'guardian';
    });
    s = startGame(s, rand).state;
    let steps = 0;
    while (s.phase === 'playing' && steps < 5000) {
      if (s.turnPhase === 'roll') {
        s = applyRoll(s, null, rand).state;
      } else {
        const ch = s.currentColor === smartColor
          ? chooseBotMove(s, s.currentColor, rand)
          : chooseLegacyGreedyMove(s, s.currentColor);
        s = applyMove(s, ch).state;
      }
      steps += 1;
    }
    assert.equal(s.phase, 'finished');
    if (s.rankings[0] === smartColor) fpSmartWins += 1;
  }
  console.log(`BENCHMARK 1 Smart vs 3 Legacy (200 4P games, baseline 25%): smart=${fpSmartWins}/200 (${((fpSmartWins / 200) * 100).toFixed(1)}%)`);
  assert.ok(fpSmartWins >= 60, `Smart bot should beat 25% 4P baseline (${fpSmartWins}/200)`);

  // 6. Test equal-seat style balance (1 Hunter, 1 Sprinter, 1 Guardian, 1 Hunter? Use 3P: 1 each!)
  const styleWins = { hunter: 0, sprinter: 0, guardian: 0 };
  const styleGames = 150;
  for (let g = 0; g < styleGames; g += 1) {
    let s = createLobbyState('p1');
    s.rules.matchFormat = 'classic';
    s.rules.chargeEnabled = false; // These games compare moves only and never spend a Focus Roll
    s.rules.diceMode = 'bag';
    s.rules.blockadeEnabled = true;
    const seats = ['ruby', 'emerald', 'saffron'];
    const order = ['hunter', 'sprinter', 'guardian'];
    seats.forEach((c, idx) => {
      s.seats[c].type = 'bot';
      s.seats[c].ownerId = null;
      s.seats[c].botStyle = order[(idx + g) % 3];
    });
    s = startGame(s, rand).state;
    let steps = 0;
    while (s.phase === 'playing' && steps < 4000) {
      if (s.turnPhase === 'roll') {
        s = applyRoll(s, null, rand).state;
      } else {
        s = applyMove(s, chooseBotMove(s, s.currentColor, rand)).state;
      }
      steps += 1;
    }
    assert.equal(s.phase, 'finished');
    styleWins[s.seats[s.rankings[0]].botStyle] += 1;
  }
  console.log(`STYLE_BALANCE_3P (${styleGames} games): ${JSON.stringify(styleWins)}`);
}

function runMonteCarloComparison() {
  const configs = [
    { name: 'fair', rules: { diceMode: 'fair', matchFormat: 'classic', chargeEnabled: false, blockadeEnabled: false } },
    { name: 'bag', rules: { diceMode: 'bag', matchFormat: 'classic', chargeEnabled: false, blockadeEnabled: false } },
    { name: 'director', rules: { diceMode: 'director', matchFormat: 'classic', chargeEnabled: false, blockadeEnabled: false } },
    { name: 'bag+open+charge+shield', rules: { diceMode: 'bag', matchFormat: 'open', chargeEnabled: true, blockadeEnabled: true } },
    { name: 'bag+sprint', rules: { diceMode: 'bag', matchFormat: 'sprint', chargeEnabled: true, blockadeEnabled: false } },
  ];

  const gamesPerMode = 150;
  let seed = 918273645;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (const cfg of configs) {
    let totalRolls = 0;
    let totalLeads = 0;
    let totalCaps = 0;
    const maxDroughts = [];
    const totalHist = [0, 0, 0, 0, 0, 0];
    const winsByStyle = { hunter: 0, sprinter: 0, guardian: 0 };

    for (let g = 0; g < gamesPerMode; g += 1) {
      let state = createLobbyState('p1');
      Object.assign(state.rules, cfg.rules);
      const styles = ['hunter', 'sprinter', 'guardian', 'hunter'];
      COLORS.forEach((c, idx) => {
        state.seats[c].type = 'bot';
        state.seats[c].ownerId = null;
        state.seats[c].botStyle = styles[(idx + g) % styles.length];
      });
      state = startGame(state, rand).state;

      let steps = 0;
      while (state.phase === 'playing' && steps < 5000) {
        if (state.turnPhase === 'roll') {
          if (shouldBotUseCharge(state)) {
            state = applyChoiceRoll(state, rand).state;
          } else {
            state = applyRoll(state, null, rand).state;
          }
        } else if (state.turnPhase === 'choose_die') {
          const opt = chooseBotDieOption(state);
          state = selectChoiceDie(state, opt).state;
        } else {
          const choice = chooseBotMove(state, state.currentColor, rand);
          state = applyMove(state, choice).state;
        }
        steps += 1;
      }

      assert.equal(state.phase, 'finished', `Mode ${cfg.name} game ${g} timed out`);
      assert.equal(new Set(state.rankings).size, 4);
      totalRolls += state.rollCount;
      totalLeads += state.telemetry.leadChanges;
      totalCaps += Object.values(state.capturesCount).reduce((a, b) => a + b, 0);
      maxDroughts.push(Math.max(...Object.values(state.telemetry.longestDrought)));
      const h = getTotalRollHistogram(state);
      for (let i = 0; i < 6; i += 1) totalHist[i] += h[i];
      const winner = state.rankings[0];
      winsByStyle[state.seats[winner].botStyle] += 1;
    }

    maxDroughts.sort((a, b) => a - b);
    const p95Drought = maxDroughts[Math.floor(gamesPerMode * 0.95)];
    const histSum = totalHist.reduce((a, b) => a + b, 0);
    const pct = totalHist.map((v) => ((v / histSum) * 100).toFixed(1)).join('/');
    console.log(
      `MODE ${cfg.name}: avgRolls=${(totalRolls / gamesPerMode).toFixed(1)} ` +
      `avgLeads=${(totalLeads / gamesPerMode).toFixed(2)} ` +
      `avgCaps=${(totalCaps / gamesPerMode).toFixed(2)} ` +
      `droughtP95=${p95Drought} ` +
      `faces=[${pct}] ` +
      `wins=${JSON.stringify(winsByStyle)}`
    );

    if (cfg.name === 'bag' || cfg.name === 'fair') {
      for (let i = 0; i < 6; i += 1) {
        const share = totalHist[i] / histSum;
        assert.ok(share > 0.155 && share < 0.178, `Mode ${cfg.name} face ${i + 1} skewed: ${share}`);
      }
    }
    if (cfg.name === 'director') {
      assert.ok(p95Drought <= 8, `Director p95 drought exceeded hard cap: ${p95Drought}`);
    }
  }
}

function testRegressionFixes() {
  // 1. Triple-6 risk excludes die 6 from stakes and Focus Roll legal/capture/home metadata.
  {
    let s = createLobbyState('p1');
    s.rules.chargeEnabled = true;
    s = startGame(s).state;
    s.tokens.ruby = [0, 50, -1, -1];
    s.tokens.saffron = [32, -1, -1, -1]; // (26 + 32) % 52 = 6
    s.consecutiveSixes = 2;
    const stakes = getRollStakes(s, 'ruby');
    assert.ok(!stakes.homePointDice.includes(6), 'Die 6 must not be listed as homePoint when 3rd 6 forfeits');
    assert.ok(!stakes.hunterTargets.some((t) => t.die === 6), 'Die 6 must not be listed as capture target when 3rd 6 forfeits');

    s.charge.ruby = 3;
    s.rules.diceMode = 'bag';
    s.diceBags.ruby = [1, 2, 4, 5, 3, 6]; // len=6 > 3 so pop() draws 6 then 3 without reshuffle
    const cr = applyChoiceRoll(s);
    assert.equal(cr.error, null);
    const sixIdx = cr.state.pendingChoice.dice.indexOf(6);
    assert.ok(sixIdx !== -1);
    assert.equal(cr.state.pendingChoice.legalCounts[sixIdx], 0, '3rd six in Focus Roll must report 0 legal moves');
    assert.equal(cr.state.pendingChoice.hasCapture[sixIdx], false);
    assert.equal(cr.state.pendingChoice.hasFinish[sixIdx], false);
  }

  // 2. Director Focus Roll consumes at most 1 cooldown turn and avoids deterministic [6, 6] lockout.
  {
    let s = createLobbyState('p1');
    s.rules.chargeEnabled = true;
    s.rules.diceMode = 'director';
    s = startGame(s).state;
    s.charge.ruby = 3;
    s.director.cooldownTurns = 4;
    const cr = applyChoiceRoll(s, () => 0.2);
    assert.equal(cr.state.director.cooldownTurns, 3, 'Focus Roll must consume only 1 cooldown turn');

    let s2 = createLobbyState('p1');
    s2.rules.chargeEnabled = true;
    s2.rules.diceMode = 'director';
    s2.rules.matchFormat = 'classic'; // Drought safety requires every piece in the yard.
    s2 = startGame(s2).state;
    s2.charge.ruby = 3;
    s2.telemetry.yardDrought.ruby = 8;
    const cr2 = applyChoiceRoll(s2, () => 0.1);
    assert.deepEqual(cr2.state.pendingChoice.dice, [6, 1], 'Drought safety valve should not duplicate [6, 6]');
  }

  // 3. Revenge clears after being claimed once.
  {
    let s = createLobbyState('p1');
    s = startGame(s).state;
    s.tokens.ruby = [4, 10, -1, -1];
    s.tokens.saffron = [28, -1, -1, -1];
    s.currentColor = 'saffron';
    s.telemetry.lastCapturer.saffron = 'ruby';
    const r1 = applyRoll(s, 2).state;
    const m1 = applyMove(r1, 0);
    assert.equal(m1.event.isRevenge, true);
    assert.equal(m1.state.telemetry.lastCapturer.saffron, null, 'Revenge must clear lastCapturer');

    const s2 = m1.state;
    s2.tokens.ruby = [10, -1, -1, -1];
    s2.tokens.saffron = [35, -1, -1, -1]; // global 9 -> +1 hits global 10 (ruby pos 10)
    s2.currentColor = 'saffron';
    s2.turnPhase = 'roll';
    const m2 = applyMove(applyRoll(s2, 1).state, 0);
    assert.equal(m2.event.isRevenge, false, 'Second capture without re-capture must not be revenge');
  }

  // 4. Sprint isPlayerFinished & resetToLobby currentColor & 0-0 tie rank.
  {
    let s = createLobbyState('p1');
    s.rules.matchFormat = 'sprint';
    s = startGame(s).state;
    s.sprintPieces = 2;
    s.tokens.ruby = [FINISH_POS, FINISH_POS, -1, -1];
    assert.equal(isPlayerFinished(s, 'ruby'), true, 'isPlayerFinished must honor sprint 2-token limit');

    s.currentColor = 'saffron';
    const lobby = resetToLobby(s);
    assert.equal(lobby.currentColor, 'ruby', 'resetToLobby must reset currentColor to first active seat');

    let tie = createLobbyState('p1');
    tie = startGame(tie).state;
    tie.rollCount = 4;
    tie.tokens.saffron = [FINISH_POS, FINISH_POS, FINISH_POS, 55];
    tie.tokens.ruby = [-1, -1, -1, -1];
    tie.currentColor = 'saffron';
    tie.telemetry.minRankWhilePlaying = { ruby: 1, emerald: 1, saffron: 1, sapphire: 1 };
    const win = applyMove(applyRoll(tie, 1).state, 3);
    const awards = computeMatchAwards(win.state);
    assert.ok(!awards.some((a) => a.id === 'comeback'), 'Must not award Comeback when never genuinely behind');
  }

  // 5. Team 2v2 mode & First-winner-ends rule.
  {
    let s = createLobbyState('p1');
    s.rules.matchFormat = 'classic';
    s.rules.teamMode = true;
    const bad = startGame(s);
    assert.ok(bad.error, 'Team 2v2 must require all 4 seats active');

    for (const c of COLORS) s.seats[c].type = 'bot';
    s = startGame(s).state;
    // Teammates Ruby (pos 28 -> global 28) and Saffron (pos 2 -> global 28) cannot capture each other.
    s.tokens.ruby = [25, -1, -1, -1];
    s.tokens.saffron = [2, -1, -1, -1]; // global 28
    s.currentColor = 'ruby';
    const r = applyRoll(s, 3).state;
    const m = applyMove(r, 0);
    assert.notEqual(m.event.type, 'capture', 'Teammates must not capture each other');
    assert.equal(m.state.tokens.saffron[0], 2);

    // When Ruby finishes and Saffron already finished, Team 2v2 finishes immediately.
    const t2 = startGame(s).state;
    t2.rules.teamMode = true;
    t2.rankings = ['saffron'];
    t2.tokens.saffron = [FINISH_POS, FINISH_POS, FINISH_POS, FINISH_POS];
    t2.tokens.ruby = [FINISH_POS, FINISH_POS, FINISH_POS, 55];
    t2.currentColor = 'ruby';
    const win2v2 = applyMove(applyRoll(t2, 1).state, 3);
    assert.equal(win2v2.state.phase, 'finished');
    assert.equal(win2v2.event.teamWon, true);

    // First-winner-ends finishes 4-player match immediately when 1st player finishes.
    let q = createLobbyState('p1');
    q.rules.matchFormat = 'classic';
    for (const c of COLORS) q.seats[c].type = 'bot';
    q.rules.firstWinnerEnds = true;
    q = startGame(q).state;
    q.tokens.ruby = [FINISH_POS, FINISH_POS, FINISH_POS, 55];
    const qWin = applyMove(applyRoll(q, 1).state, 3);
    assert.equal(qWin.state.phase, 'finished');
    assert.equal(qWin.state.rankings[0], 'ruby');
    assert.equal(qWin.state.rankings.length, 4);
  }
  // 6. Rush mode scoring, completion bonus, and clock-expiry ranking.
  {
    let r = createLobbyState('p1');
    r.rules.matchFormat = 'rush';
    r = startGame(r).state;
    assert.equal(r.tokens.ruby[0], 0);
    assert.equal(r.telemetry.score.ruby, 1);

    // Ruby steps 4 -> score 5.
    r = applyMove(applyRoll(r, 4).state, 0).state;
    assert.equal(r.telemetry.score.ruby, 5);

    // Saffron captures Ruby (+15 + steps) -> Saffron leads on points.
    r.tokens.saffron = [28, -1, -1, -1]; // global 2 -> +2 hits global 4 (Ruby at pos 4)
    r.currentColor = 'saffron';
    r.turnPhase = 'roll';
    r = applyMove(applyRoll(r, 2).state, 0).state;
    assert.ok(r.telemetry.score.saffron >= 18);

    const ended = finishRushMatch(r);
    assert.equal(ended.error, null);
    assert.equal(ended.state.phase, 'finished');
    assert.equal(ended.state.rankings[0], 'saffron');
    assert.equal(ended.event.rushExpired, true);
  }

  // 7. Kill-to-unlock-home blocks home lane until 1 capture and orbits cleanly around outer track.
  {
    let k = createLobbyState('p1');
    k.rules.captureToHome = true;
    k = startGame(k).state;
    assert.equal(isHomeUnlocked(k, 'ruby'), false);
    k.tokens.ruby = [50, -1, -1, -1];
    k.currentColor = 'ruby';

    // Rolling 1 from pos 50 cannot enter home column (51) while locked.
    assert.equal(getLegalMoves(k, 'ruby', 1).length, 0);

    // Rolling 2 from pos 50 orbits past [0, 6] to pos 0 ([1, 6]).
    const legalWrap = getLegalMoves(k, 'ruby', 2);
    assert.equal(legalWrap.length, 1);
    assert.equal(legalWrap[0].toPos, 0);
    const wrapPath = getMovePathCoords('ruby', 0, 50, 0);
    assert.deepEqual(wrapPath, [[0.5, 6.5], [1.5, 6.5]]);

    // Score a capture -> unlocks home column immediately.
    k.tokens.ruby = [4, -1, -1, -1];
    k.tokens.saffron = [32, -1, -1, -1]; // (26+32)%52 = 6 -> Ruby +2 captures Saffron
    k = applyMove(applyRoll(k, 2).state, 0).state;
    assert.equal(isHomeUnlocked(k, 'ruby'), true);

    k.tokens.ruby = [50, -1, -1, -1];
    k.turnPhase = 'roll';
    const homeMoves = getLegalMoves(k, 'ruby', 1);
    assert.equal(homeMoves.length, 1);
    assert.equal(homeMoves[0].toPos, HOME_COL_START);
  }

  // 8. Wrap-around threats in captureToHome mode & Team 2v2 + firstWinnerEnds interaction.
  {
    let w = createLobbyState('p1');
    w.rules.captureToHome = true;
    w = startGame(w).state;
    // Ruby at pos 2 (global 2) is 4 steps ahead of Saffron at pos 50 (global (26+50)%52 = 24? Wait: global 50 is 24).
    // Place Ruby at pos 2 (global 2) and Saffron at pos 50 (global 24 -> no, Saffron pos 50 is global (26+50)%52 = 24; global 0 is Saffron pos 26).
    // Put Saffron at pos 50 -> global 24; Ruby at global 28 (Ruby pos 28) is 4 steps ahead of Saffron pos 50!
    // Saffron at pos 50 + 4 -> wraps past 50 to Saffron pos 2 (global 28) and captures Ruby!
    w.tokens.ruby = [28, -1, -1, -1];
    w.tokens.saffron = [50, -1, -1, -1];
    const stakes = getRollStakes(w, 'ruby');
    assert.equal(stakes.preyTokens.length, 1, 'Wrap-around capture threat must be detected when captureToHome is locked');
    assert.equal(stakes.preyTokens[0].nearestDie, 4);

    let t = createLobbyState('p1');
    t.rules.matchFormat = 'classic';
    for (const c of COLORS) t.seats[c].type = 'bot';
    t.rules.teamMode = true;
    t.rules.firstWinnerEnds = true;
    t = startGame(t).state;
    t.tokens.ruby = [FINISH_POS, FINISH_POS, FINISH_POS, 55];
    const win = applyMove(applyRoll(t, 1).state, 3);
    assert.equal(win.state.phase, 'finished');
    assert.equal(win.event.teamWon, true, 'Quick win in Team 2v2 must credit the team');
    assert.deepEqual(win.state.rankings.slice(0, 2), ['ruby', 'saffron']);
  }
}

function testPartyChaosSystem() {
  // 1. Bounty target activates on runaway leader, grants free jailbreak + bonus roll + award.
  {
    let s = createLobbyState('p1');
    s.rules.bountyEnabled = true;
    s = startGame(s).state;
    // Ruby leads by >= 28 steps with token 0 vulnerable at pos 30 (global 30).
    s.tokens.ruby = [30, -1, -1, -1];
    // Saffron trails at pos 2 (global (26+2)%52 = 28), needs 2 to capture Ruby.
    s.tokens.saffron = [2, -1, -1, -1];
    s.bountyTarget = computeBountyTarget(s);
    assert.ok(s.bountyTarget, 'Runaway leader must get a Bounty target');
    assert.equal(s.bountyTarget.color, 'ruby');
    assert.equal(s.bountyTarget.tokenIndex, 0);
    s.currentColor = 'saffron';
    const rolled = applyRoll(s, 2).state;
    const moved = applyMove(rolled, 0);
    assert.equal(moved.event.bountyClaimed, true);
    assert.equal(moved.event.bountyJailbreakToken, 1, 'Bounty capture must release 1 yard piece onto start');
    assert.equal(moved.state.tokens.saffron[1], 0);
    assert.equal(moved.state.telemetry.bountiesClaimed.saffron, 1);
    const awards = computeMatchAwards(moved.state);
    assert.ok(awards.some((a) => a.id === 'bounty'), 'Bounty Hunter award must be generated');
  }

  // 2. Mystery tiles spawn 2 non-safe squares and trigger deterministic twists (turbo, slip, shield, swap).
  {
    let s = createLobbyState('p1');
    s.rules.mysteryTilesEnabled = true;
    s = startGame(s, () => 0.25).state;
    assert.equal(s.mysteryTiles.length, 2);
    for (const t of s.mysteryTiles) {
      assert.equal(SAFE_TRACK_INDICES.has(t.globalIdx), false, 'Mystery tiles must never sit on safe squares');
    }

    // Force tile 0 onto global 4, test Turbo (+3 steps).
    s.mysteryTiles[0] = { globalIdx: 4, ttl: 20 };
    s.tokens.ruby = [1, -1, -1, -1];
    s.tokens.saffron = [40, -1, -1, -1];
    const rTurbo = applyRoll(s, 3).state;
    const mTurbo = applyMove(rTurbo, 0, () => 0.1); // kind='turbo'
    assert.equal(mTurbo.event.mystery.kind, 'turbo');
    assert.equal(mTurbo.state.tokens.ruby[0], 7);
    assert.notEqual(mTurbo.state.mysteryTiles[0].globalIdx, 4, 'Triggered mystery tile must relocate');

    // Test Shield protects from opponent capture until the shielded player's next turn starts.
    let sShield = createLobbyState('p1');
    sShield.rules.mysteryTilesEnabled = true;
    sShield = startGame(sShield, () => 0.4).state;
    sShield.mysteryTiles[0] = { globalIdx: 4, ttl: 20 };
    sShield.tokens.ruby = [1, -1, -1, -1];
    sShield.tokens.saffron = [28, -1, -1, -1]; // global 2 -> 2 away from global 4
    const rSh = applyRoll(sShield, 3).state;
    const mSh = applyMove(rSh, 0, () => 0.85); // kind='shield'
    assert.equal(mSh.event.mystery.kind, 'shield');
    assert.equal(isTokenShielded(mSh.state, 'ruby', 0), true);
    const safMoves = getLegalMoves(mSh.state, 'saffron', 2);
    assert.equal(safMoves[0].captures.length, 0, 'Shielded token must not be capturable');
    // Shield stays active throughout Saffron's turn and expires once Ruby begins their next turn.
    const safRoll = applyRoll(mSh.state, 1).state;
    assert.equal(isTokenShielded(safRoll, 'ruby', 0), true, 'Shield must persist during opponent turn');
    const safMoved = applyMove(safRoll, 0).state;
    assert.equal(safMoved.currentColor, 'ruby');
    const nextRuby = applyRoll(safMoved, 1).state;
    assert.equal(isTokenShielded(nextRuby, 'ruby', 0), false);

    // Test Swap swaps global track squares accurately.
    let sSwap = createLobbyState('p1');
    sSwap.rules.mysteryTilesEnabled = true;
    sSwap = startGame(sSwap, () => 0.4).state;
    sSwap.mysteryTiles[0] = { globalIdx: 4, ttl: 20 };
    sSwap.tokens.ruby = [1, -1, -1, -1];
    sSwap.tokens.saffron = [10, -1, -1, -1]; // global (26+10)%52 = 36
    const rSw = applyRoll(sSwap, 3).state;
    const mSw = applyMove(rSw, 0, () => 0.96); // kind='swap'
    assert.equal(mSw.event.mystery.kind, 'swap');
    assert.equal(getGlobalTrackIndex('ruby', mSw.state.tokens.ruby[0]), 36);
    assert.equal(getGlobalTrackIndex('saffron', mSw.state.tokens.saffron[0]), 4);
  }

  // 3. Near-miss grants +1 Focus Charge when enabled (without double-awarding on no_moves).
  {
    let s = createLobbyState('p1');
    s.rules.chargeEnabled = true;
    s = startGame(s).state;
    s.charge.ruby = 0;
    s.tokens.ruby = [1, -1, -1, -1];
    s.tokens.saffron = [31, -1, -1, -1]; // global 5 -> needs 4 to capture, roll 3 misses by 1
    const r = applyRoll(s, 3);
    assert.ok(r.event.nearMiss);
    assert.equal(r.state.charge.ruby, 1, 'Near-miss must award +1 Focus Charge');
  }

  // 4. Greed Penalty drops furthest outer-track token back 6 steps on 3rd 6.
  {
    let s = createLobbyState('p1');
    s.rules.greedPenaltyEnabled = true;
    s = startGame(s).state;
    s.tokens.ruby = [10, -1, -1, -1];
    s.consecutiveSixes = 2;
    const r = applyRoll(s, 6);
    assert.equal(r.event.type, 'triple_six');
    assert.ok(r.event.greedSlip);
    assert.equal(r.state.tokens.ruby[0], 4);
  }

  // 5. Final-minute Rush double points doubles step and capture rewards.
  {
    let s = createLobbyState('p1');
    s.rules.matchFormat = 'rush';
    s = startGame(s).state;
    s.rushDoublePoints = true;
    s.tokens.ruby = [2, -1, -1, -1];
    s.tokens.saffron = [30, -1, -1, -1]; // global 4
    s.telemetry.score.ruby = 0;
    const m = applyMove(applyRoll(s, 2).state, 0);
    // 2 steps * 2 + 15 capture * 2 = 34
    assert.equal(m.state.telemetry.score.ruby, 34, 'Rush double points must double steps and capture bonus');
  }

  // 6. Full 4P Party Chaos match runs cleanly to completion without errors or infinite loops.
  {
    let s = createLobbyState('p1');
    for (const c of COLORS) s.seats[c].type = 'bot';
    s.rules.diceMode = 'director';
    s.rules.bountyEnabled = true;
    s.rules.mysteryTilesEnabled = true;
    s.rules.chargeEnabled = true;
    s.rules.greedPenaltyEnabled = true;
    s = startGame(s).state;
    let steps = 0;
    while (s.phase === 'playing' && steps < 3000) {
      if (s.turnPhase === 'roll') {
        s = shouldBotUseCharge(s) ? applyChoiceRoll(s).state : applyRoll(s).state;
      } else if (s.turnPhase === 'choose_die') {
        s = selectChoiceDie(s, chooseBotDieOption(s)).state;
      } else {
        s = applyMove(s, chooseBotMove(s)).state;
      }
      steps += 1;
    }
    assert.equal(s.phase, 'finished', 'Party Chaos match must finish cleanly');
  }

  // 7. Secret opening momentum profiles apply only in Party Director and seed an early Mystery tile.
  {
    let sBag = createLobbyState('p1');
    sBag.rules.diceMode = 'bag';
    sBag = startGame(sBag, () => 0.1).state;
    assert.equal(sBag.director.openingProfile, null);
    assert.equal(sBag.director.openingRollsLeft, 0);

    let sDir = createLobbyState('p1');
    sDir.rules.diceMode = 'director';
    sDir.rules.mysteryTilesEnabled = true;
    sDir = startGame(sDir, () => 0.1).state; // < 0.42 -> fast_break
    assert.equal(sDir.director.openingProfile, 'fast_break');
    assert.equal(sDir.director.openingRollsLeft, 4);
    const tile0 = sDir.mysteryTiles[0].globalIdx;
    const isNearStart = [COLOR_META.ruby.startIndex, COLOR_META.saffron.startIndex].some((st) => {
      const dist = (tile0 - st + 52) % 52;
      return dist >= 2 && dist <= 7;
    });
    assert.ok(isNearStart, 'Opening fast_break must place 1 Mystery tile within 2..7 squares of an active start');

    const rolled1 = applyRoll(sDir, null, () => 0.2).state;
    assert.equal(rolled1.director.openingRollsLeft, 3);
  }
}

testBoardGeometry();
testStartAndTurnRotation();
testCaptureAndSafeSquares();
testTripleSixForfeit();
testExactHomeAndWinCondition();
testMovePathCoords();
testFullBotSimulations();
testFocusChargeChoiceRoll();
testBlockadeShieldRule();
testOpenAndSprintFormats();
testStakesRevengeAndNearMiss();
testSmartBotTacticsAndBenchmark();
testRegressionFixes();
testPartyChaosSystem();
runMonteCarloComparison();
console.log('ALL_LUDO_ENGINE_TESTS_PASSED');
