import test from 'node:test';
import assert from 'node:assert/strict';
import { createLobbyState, resetToLobby, finishInactiveMatch } from '../js/ludo-engine.js';
import {
  MODES, NUMBERS, automaticAction, playStrategy, privateView, removeStrategySeat, startStrategy,
  strategyMoves, restoreStrategyAuthority, contenders, ringCells,
} from '../js/strategy.js';
import { loadHost, until } from './helpers/app-harness.mjs';

function setup(mode, count = MODES[mode].min) {
  const lobby = createLobbyState('host');
  lobby.rules.matchFormat = mode;
  for (const [index, c] of ['ruby','saffron','emerald','sapphire'].entries()) {
    const id = ['host','guest','third','fourth'][index];
    Object.assign(lobby.seats[c], index < count ? {type: 'human', ownerId: id} : {type: 'empty', ownerId: null});
  }
  return lobby;
}

function game(mode, count) {
  return { ...startStrategy(setup(mode, count)).state, matchId: 'room', hostEpoch: 0 };
}
const move = (n, tokenIndex = 0) => ({ kind:'move', n, tokenIndex });
const pick = n => ({ kind:'pick', n });
const message = (action, turn = 0) => ({type:'STRATEGY_ACTION', action, turn, matchId:'room', epoch:0});

for (const [id, mode] of Object.entries(MODES)) {
  test(mode.name + ' checks seats and completes with deterministic automatic moves', () => {
    assert.ok(startStrategy(setup(id, mode.min - 1)).error);
    for (let n = mode.min; n <= 4; n++) {
      let s = game(id, n);
      for (const c of s.turnOrder) s.seats[c].type = 'bot';
      for (let i = 0; i < 400 && s.phase === 'playing'; i++) {
        const c = s.strategy.simultaneous ? contenders(s).find(c => !s.strategy.locked.includes(c)) : s.currentColor;
        const action = automaticAction(s, c);
        assert.deepEqual(automaticAction(s, c), action);
        const before = structuredClone(s);
        const res = playStrategy(s, c, action, true);
        assert.deepEqual(s, before);
        assert.ok(res);
        s = res.state;
      }
      assert.equal(s.phase, 'finished');
      assert.equal(new Set(s.rankings).size, n);
      assert.equal(resetToLobby(s).strategy, undefined);
    }
  });
}

test('Mind Games locks once, cancels duplicates, and resolves a simultaneous finish', () => {
  let s = game('mind', 3);
  s = playStrategy(s, 'ruby', pick(6)).state;
  assert.equal(playStrategy(s, 'ruby', pick(3)), undefined);
  assert.equal(playStrategy(s, 'emerald', pick(0)), undefined);
  s = playStrategy(s, 'saffron', pick(6)).state;
  s = playStrategy(s, 'emerald', pick(4)).state;
  assert.deepEqual(s.turnOrder.map(c => s.tokens[c][0]), [0,4,0]);
  assert.equal(s.rollCount, 1);
  s.tokens.ruby[0] = 54;
  s.tokens.emerald[0] = 51;
  for (const [c,n] of [['ruby',3],['emerald',6],['saffron',1]]) s = playStrategy(s, c, pick(n)).state;
  assert.equal(s.rankings[0], 'emerald');
});

function together(s, actions, order = contenders(s)) {
  for (const c of order) s = playStrategy(s, c, actions[c]).state;
  return s;
}

function assigned(first = 1) {
  return together(game('assassin'), { ruby:pick(first), emerald:pick(2), saffron:pick(1) });
}

test('One Life protects the opening, wraps at 52 and removes only exact hits', () => {
  let s = game('life', 4);
  const actions = {ruby:move(4,3), emerald:move(1,1), saffron:move(2), sapphire:move(1)};
  assert.deepEqual(strategyMoves(s,'ruby',4)[3].captures,[]);
  s = together(s, actions);
  assert.equal(s.tokens.emerald[0],0);
  s = game('life');
  s.strategy.round = 1;
  s.tokens.ruby = [50,3,-1,-1];
  s.tokens.saffron = [25,10,-1,-1];
  s = together(s,{ruby:move(1),saffron:move(2,1)});
  assert.equal(s.tokens.saffron[0], -1);
  assert.equal(playStrategy(s,'saffron',move(1)), undefined);
  assert.equal(strategyMoves(s, 'ruby', 1)[0].toPos, 0);
});

test('Three-player Assassin targets are chosen independently, targets remain private and contracts transfer', () => {
  let s = assigned();
  assert.equal(privateView(s, 'host').myTarget, 'emerald');
  assert.equal(privateView(assigned(2), 'host').myTarget, 'saffron');
  assert.deepEqual(privateView(s, 'watcher'), {});
  s.strategy.round = 1;
  s.tokens.emerald[0] = 40;
  s.tokens.saffron[0] = 27;
  s = together(s,{ ruby:move(1), emerald:move(1,1), saffron:move(1,1) });
  assert.deepEqual(s.tokens.emerald, [-1,-1,-1,-1]);
  assert.equal(s.tokens.saffron[0], 27);
  assert.equal(privateView(s, 'host').myTarget, 'saffron');
  assert.equal(playStrategy(s, 'emerald', move(1)), undefined);
  s = together(s,{ruby:move(3),saffron:move(1,1)});
  assert.equal(s.phase, 'playing');
  s.tokens.saffron[0] = 31;
  s = together(s,{ruby:move(1),saffron:move(1,1)});
  assert.deepEqual(s.rankings, ['ruby','saffron','emerald']);
});

test('Betrayal needs mutual consent, enforces protection, expiry and break penalty', () => {
  let s = game('betrayal');
  s.tokens.emerald[0] = 41;
  assert.equal(playStrategy(s, 'ruby', {kind:'accept',other:'emerald'}), undefined);
  s = playStrategy(s, 'ruby', {kind:'offer',other:'emerald'}).state;
  assert.equal(playStrategy(s, 'saffron', {kind:'accept',other:'ruby'}), undefined);
  s = playStrategy(s, 'emerald', {kind:'accept',other:'ruby'}).state;
  assert.equal(strategyMoves(s,'ruby',2)[0].captures.length, 0);
  let expired = s;
  for (let i = 0; i < 6; i++) expired = playStrategy(expired, expired.currentColor, move(1)).state;
  assert.deepEqual(expired.strategy.allies,{});
  assert.deepEqual(expired.strategy.shields.sort(),['emerald','ruby']);
  expired.tokens.emerald[0] = 43;
  expired = playStrategy(expired,'ruby',move(2)).state;
  assert.equal(expired.tokens.emerald[0],43);
  assert.deepEqual(expired.strategy.shields,['ruby']);
  s = playStrategy(s, 'ruby', {kind:'break',other:'emerald'}).state;
  assert.equal(playStrategy(s, 'ruby', move(3)), undefined);
  assert.equal(strategyMoves(s,'ruby',2)[0].captures.length, 1);
  s = playStrategy(s, 'ruby', move(2)).state;
  assert.equal(s.tokens.emerald[0], 39);
  assert.deepEqual(s.strategy.penalties, []);
});

test('Chess Ludo prevents reuse, discards only when blocked, refreshes and requires exact home', () => {
  let s = game('chess');
  assert.equal(playStrategy(s,'ruby',{kind:'discard',n:6}),undefined);
  for (const n of NUMBERS) {
    for (const c of s.turnOrder) s = playStrategy(s, c, move(n)).state;
    if (n < 6) assert.equal(playStrategy(s,'ruby',move(n)),undefined);
  }
  assert.deepEqual(s.strategy.hands.ruby, NUMBERS);
  s.tokens.ruby = [56,55,-1,-1];
  s.strategy.hands.ruby = [3];
  assert.equal(playStrategy(s,'ruby',move(3,1)),undefined);
  s = playStrategy(s,'ruby',{kind:'discard',n:3}).state;
  s = playStrategy(s,'saffron',move(1)).state;
  s = playStrategy(s,'ruby',move(1,1)).state;
  assert.equal(s.phase,'playing');
  assert.equal(playStrategy(s,'saffron',move(2)).state.rankings[0],'ruby');
});

test('Knockout rotates starters on rematch and preserves three pieces', () => {
  let s = game('knockout');
  for (const c of ['emerald','saffron','sapphire','ruby']) {
    s = startStrategy(s).state;
    assert.equal(s.currentColor,c);
    assert.equal(s.tokens[c].filter(p => p >= 0).length,3);
  }
});

test('Seat removal repairs contracts and resolves a waiting Mind Games round', () => {
  let s = removeStrategySeat(assigned(), 'emerald').state;
  assert.equal(s.strategyPrivate.targets.ruby,'saffron');
  s = removeStrategySeat(s,'ruby').state;
  assert.deepEqual(s.rankings,['saffron']);
  s = game('mind',3);
  s = playStrategy(s,'saffron',pick(5)).state;
  s = playStrategy(s,'ruby',pick(2)).state;
  s = removeStrategySeat(s,'emerald').state;
  assert.equal(s.tokens.ruby[0],2);
  assert.equal(s.tokens.saffron[0],5);
});

test('Host validates sender, match, turn and movement, and never sends hidden engine fields', async t => {
  const app = await loadHost(game('chess'));
  t.after(app.stop);
  const before = app.sent('STATE_SYNC').length;
  app.message('guest',{...message(move(3)),color:'ruby'});
  app.message('host',{...message(move(3)),matchId:'old'});
  app.message('host',message(move(7)));
  assert.equal(app.sent('STATE_SYNC').length,before + 1); // Invalid guest action gets a corrective sync.
  assert.equal(app.lastState().rollCount,0);
  app.key('3');
  app.el('board-mount').children[0].children[1].children[0].click();
  const s = app.lastState();
  assert.equal(s.currentColor,'saffron');
  for (const k of ['strategyPrivate','diceBags','director']) assert.ok(!(k in s));
  app.message('guest',message(move(4),0));
  assert.equal(app.lastState().rollCount,1);
  app.message('guest',message(move(4),1));
  assert.equal(app.lastState().rollCount,2);
});

test('Host sends only the recipient’s pick and keeps the deadline after a reconnect', async t => {
  const app = await loadHost(game('mind'));
  t.after(app.stop);
  app.key('4');
  assert.ok(await until(() => app.lastState()?.strategy?.locked.length === 1));
  const first = app.sent('STATE_SYNC').at(-1);
  assert.equal(first.state.myPick,undefined);
  assert.deepEqual(first.state.strategy.reveal,{});
  assert.ok(!('strategyPrivate' in first.state));
  app.message('guest',{ type:'HELLO_REQUEST' });
  assert.ok(app.sent('STATE_SYNC').at(-1).turnLeftMs <= first.turnLeftMs);
  app.message('guest',message(pick(4)));
  assert.equal(app.lastState().tokens.ruby[0],0);
  assert.equal(app.lastState().rollCount,1);
});

test('Assassin resync hides all contracts except the requesting player’s', async t => {
  const app = await loadHost(assigned());
  t.after(app.stop);
  app.participants('host','guest','third','viewer');
  app.message('guest',{type:'HELLO_REQUEST'});
  assert.equal(app.lastState().myTarget,'ruby');
  assert.ok(!('strategyPrivate' in app.lastState()));
  app.message('viewer',{type:'HELLO_REQUEST'});
  assert.equal(app.lastState().myTarget,undefined);
  const state = structuredClone(app.lastState());
  restoreStrategyAuthority(state,1);
  assert.equal(state.strategy.dealing,true);
  assert.deepEqual(state.strategyPrivate.targets,{});
});

test('Eliminated spectators cannot block finishing an offline arena', () => {
  let s = assigned();
  s.strategy.round = 1;
  s.tokens.emerald[0] = 40;
  s = together(s,{ ruby:move(1), emerald:move(1,1), saffron:move(1,1) });
  s.seats.ruby.away = true;
  assert.ok(finishInactiveMatch(s).error);
  s.seats.saffron.away = true;
  const end = finishInactiveMatch(s).state;
  assert.equal(end.phase, 'finished');
  assert.equal(end.rankings.at(-1), 'emerald');
});

test('Removing the first Mind Games seat keeps the round and locked picks intact', () => {
  const s = playStrategy(game('mind', 3), 'saffron', pick(5)).state;
  const after = removeStrategySeat(s, 'ruby').state;
  assert.equal(after.rollCount, s.rollCount);
  assert.equal(after.strategyPrivate.picks.saffron, 5);
  assert.equal(playStrategy(after, 'emerald', pick(1)).state.rollCount, 1);
});

test('Repeated matching cannot stall Mind Games or award a win by seat order', () => {
  let s = game('mind',4);
  while (s.phase === 'playing' && s.rollCount < 61) {
    const n = s.rollCount % 2 ? 5 : 6;
    s = together(s, Object.fromEntries(s.turnOrder.map(c => [c,pick(n)])));
    if (s.phase === 'playing') assert.equal(playStrategy(s,'ruby',pick(n)),undefined);
  }
  assert.equal(s.rollCount,56);
  assert.deepEqual(s.strategy.winners,s.turnOrder);
});

test('Simultaneous games ignore submission order and never reveal moves early', () => {
  for (const id of ['life','knockout','assassin','mind']) {
    for (let n = MODES[id].min; n <= 4; n++) {
      let s = game(id,n);
      for (const c of s.turnOrder) s.seats[c].type = 'bot';
      while (s.phase === 'playing' && s.rollCount < 100) {
        const order = contenders(s);
        const actions = Object.fromEntries(order.map(c => [c,automaticAction(s,c)]));
        const first = playStrategy(s,order[0],actions[order[0]]).state;
        assert.deepEqual(first.tokens,s.tokens);
        assert.deepEqual(first.strategy.hands,s.strategy.hands);
        assert.equal(playStrategy(first,order[0],actions[order[0]]), undefined);
        const reverse = together(s, actions, [...order].reverse());
        s = together(s, actions);
        assert.deepEqual(reverse.tokens,s.tokens);
        assert.deepEqual(reverse.strategy,s.strategy);
        assert.deepEqual(reverse.rankings,s.rankings);
        assert.deepEqual(reverse.strategyPrivate.targets,s.strategyPrivate.targets);
      }
      assert.equal(s.phase,'finished');
    }
  }
});

test('Every seat can share a race finish, including the last seat after rotating starters', () => {
  for (const id of ['chess','betrayal']) {
    for (let n = MODES[id].min; n <= 4; n++) {
      let s = game(id,n);
      for (const expected of s.turnOrder) {
        assert.equal(s.currentColor,expected);
        for (const c of s.turnOrder) s.tokens[c] = [56,55,-1,-1];
        for (let i = 0; i < n; i++) {
          assert.equal(s.phase,'playing');
          s = playStrategy(s,s.currentColor,move(1,1)).state;
        }
        assert.equal(s.phase,'finished');
        assert.deepEqual(s.strategy.winners,s.turnOrder);
        s = startStrategy(s).state;
      }
    }
  }
});

test('Quiet rings shrink symmetrically, skip closed squares and never capture at range', () => {
  let s = game('life',2);
  for (const c of s.turnOrder) s.tokens[c] = [0,-1,-1,-1];
  for (let i=0; i<20; i++) {
    const cells = ringCells(s.strategy.ring);
    for (const c of s.turnOrder) {
      const offset = c === 'ruby' ? 0 : 26;
      for (const pos of s.tokens[c]) if (pos >= 0) assert.ok(cells.includes((pos + offset) % 52));
      for (const m of strategyMoves(s,c,6)) {
        assert.ok(m.path.every(pos => cells.includes((pos + offset) % 52)));
      }
    }
    s = together(s,{ruby:move(1),saffron:move(1)});
    if (i === 3) assert.equal(s.strategy.ring,28);
    if (s.phase === 'finished') break;
  }
  assert.equal(s.phase,'finished');
  assert.equal(s.strategy.ring,4);
  assert.deepEqual(s.strategy.winners,s.turnOrder);
});

test('Arena locks are private, higher moving piece wins and equal moves are safe', () => {
  let s = game('life');
  s.strategy.round = 1;
  s.tokens.saffron[0] = 28;
  const locked = playStrategy(s,'ruby',move(4)).state;
  assert.equal(privateView(locked,'guest').myPick,undefined);
  assert.equal(privateView(locked,'host').myPick,4);
  assert.equal(playStrategy(locked,'saffron',move(2)).state.tokens.saffron[0],-1);
  s.tokens.saffron[0] = 26;
  const tied = together(s, {ruby:move(4),saffron:move(4)});
  assert.equal(tied.tokens.saffron[0],30);
  assert.equal(tied.tokens.ruby[0],4);
});

test('Shared victory awards both seats first and displays no single champion', async t => {
  const s = game('mind');
  s.strategy.quiet = 1;
  s.tokens.ruby[0] = s.tokens.saffron[0] = 54;
  const app = await loadHost(s);
  t.after(app.stop);
  app.key('4');
  app.message('guest',message(pick(4)));
  assert.ok(await until(() => app.lastState()?.phase === 'finished'));
  assert.match(app.el('victory-title').textContent,/tie/);
  assert.equal(app.el('victory-spotlight').hidden,true);
  assert.deepEqual(Array.from(app.el('standings-list').children,row => row.children[0].textContent),['#1','#1']);
});

test('The host syncs a shrinking arena while keeping unplayed choices private', async t => {
  const s = game('life');
  s.strategy.round = s.strategy.quiet = 3;
  const app = await loadHost(s);
  t.after(app.stop);
  app.key('1');
  app.el('board-mount').children[0].children[1].children[0].click();
  assert.deepEqual(app.lastState().strategy.locked,['ruby']);
  assert.equal(app.lastState().myPick,undefined);
  assert.equal(app.lastState().tokens.ruby[0],0);
  app.message('guest',message(move(1)));
  assert.equal(app.lastState().strategy.ring,28);
  assert.match(app.el('strategy-prompt').textContent,/Ring 28/);
});

test('Lobby help and the toolbar share the selected mode, example and clock', async t => {
  const app = await loadHost(game('knockout'));
  t.after(app.stop);
  for (const button of ['btn-how','btn-rules']) {
    app.el(button).click();
    assert.equal(app.el('rules-dialog').open,true);
    assert.equal(app.el('guide-name').textContent,'Ludo Knockout');
    assert.match(app.el('guide-meta').textContent,/4 players · 12s per round/);
    assert.match(app.el('guide-example').textContent,/5 beats the 3/);
    assert.equal(app.el('dice-guide').hidden,true);
    assert.equal(app.el('guide-more').open,false);
    app.el('guide-more').open = true;
    app.el('btn-rules-close').click();
  }
});

test('Mind Games transfers two steps once, handles chains, and discourages repeated picks', () => {
  let s = together(game('mind',3),{ruby:pick(5), emerald:pick(6), saffron:pick(4)});
  assert.deepEqual(s.strategy.gains,{ruby:5,emerald:4,saffron:6});
  s = together(s,{ruby:pick(5),emerald:pick(6),saffron:pick(3)});
  assert.deepEqual(s.strategy.gains,{ruby:1,emerald:1,saffron:3});
  s = together(s,{ruby:pick(6),emerald:pick(5),saffron:pick(5)});
  assert.deepEqual(s.strategy.gains,{ruby:6,emerald:0,saffron:0});
  assert.equal(playStrategy(s,'emerald',pick(5)),undefined);
});

test('Mind Games bots cannot see unrevealed rival choices', () => {
  const s = game('mind');
  s.seats.saffron.type = 'bot';
  const choice = automaticAction(s,'saffron');
  for (const n of NUMBERS) {
    const hidden = playStrategy(s,'ruby',pick(n)).state;
    assert.deepEqual(automaticAction(hidden,'saffron'),choice);
  }
});

test('Betrayal rewards a kept pact, limits solo sprints and cannot erase break penalties', () => {
  let s = game('betrayal');
  s = playStrategy(s,'ruby',move(6)).state;
  for (const c of ['emerald','saffron']) s = playStrategy(s,c,move(6)).state;
  assert.equal(s.currentColor,'ruby');
  assert.equal(playStrategy(s,'ruby',move(3)),undefined);
  s = playStrategy(s,'ruby',{kind:'offer',other:'emerald'}).state;
  s = playStrategy(s,'emerald',{kind:'accept',other:'ruby'}).state;
  assert.ok(playStrategy(s,'ruby',move(4)));
  const broken = playStrategy(s,'ruby',{kind:'break',other:'emerald'}).state;
  assert.equal(playStrategy(broken,'ruby',move(4)),undefined);
  for (const n of [4,1,1,1,1,6]) s = playStrategy(s,s.currentColor,move(n)).state;
  assert.equal(s.strategy.kept.ruby,1);
  assert.deepEqual(s.strategy.tired,[]);
  assert.ok(s.strategy.shields.includes('ruby'));
  assert.ok(strategyMoves(s,'ruby',6).length);
});

test('Three hunters can share a target without creating self contracts on removal', () => {
  const s = together(game('assassin'),{ruby:pick(1),emerald:pick(1),saffron:pick(2)});
  assert.deepEqual(s.strategyPrivate.targets,{ruby:'emerald',emerald:'ruby',saffron:'emerald'});
  const after = removeStrategySeat(s,'emerald').state;
  assert.deepEqual(after.strategyPrivate.targets,{ruby:'saffron',saffron:'ruby'});
  assert.equal(playStrategy(game('assassin'),'ruby',pick(3)),undefined);
});

test('Chess counts distinct stars only and settles equal distance by stars then first home round', () => {
  let s = game('chess');
  s.tokens.ruby[0] = 6;
  s = playStrategy(s,'ruby',move(2)).state;
  assert.deepEqual(s.strategy.stars.ruby,[8]);
  s = playStrategy(s,'saffron',move(2)).state;
  s = playStrategy(s,'ruby',move(5,1)).state;
  assert.deepEqual(s.strategy.stars.ruby,[8]);
  s = playStrategy(s,'saffron',move(5)).state;
  for (const c of s.turnOrder) s.tokens[c] = [56,55,-1,-1];
  s.strategy.firstHome = {ruby:2,saffron:1};
  s.strategy.stars.saffron = [];
  const finish = state => playStrategy(playStrategy(state,'ruby',move(1,1)).state,'saffron',move(1,1)).state;
  assert.deepEqual(finish(s).strategy.winners,['ruby']);
  s.strategy.stars.saffron = [34];
  assert.deepEqual(finish(s).strategy.winners,['saffron']);
});

test('Eliminated One Life players can make a local prediction without sending an action', async t => {
  const s = game('life',3);
  s.strategy.out = ['ruby'];
  s.tokens.ruby.fill(-1);
  s.currentColor = 'emerald';
  const app = await loadHost(s);
  t.after(app.stop);
  const before = app.sent('STATE_SYNC').length;
  const actions = app.el('strategy-actions');
  assert.equal(actions.children.length,2);
  actions.children[0].click();
  assert.match(app.el('strategy-prompt').textContent,/Watching Green/);
  assert.equal(app.sent('STATE_SYNC').length,before);
});

test('Race initiative rewards the biggest Chess move and the shortest Betrayal move, excluding the closer', () => {
  for (const [id, next] of [['chess','emerald'],['betrayal','saffron']]) {
    let s = game(id,4);
    for (const n of [3,5,2,id === 'chess' ? 6 : 1]) s = playStrategy(s,s.currentColor,move(n)).state;
    assert.equal(s.currentColor,next);
    const seen = new Set();
    for (let i = 0; i < 4; i++) {
      seen.add(s.currentColor);
      s = playStrategy(s,s.currentColor,move(1)).state;
    }
    assert.equal(seen.size,4);
    assert.deepEqual(s.strategy.played,[]);
  }
});

test('A tied Betrayal race rewards the completed pact without reversing a distance lead', () => {
  const s = game('betrayal');
  for (const c of s.turnOrder) s.tokens[c] = [56,55,-1,-1];
  s.strategy.kept.emerald = 2;
  const moves = {ruby:move(1,1), emerald:move(1,1), saffron:move(1,1)};
  assert.deepEqual(together(s,moves).strategy.winners,['emerald']);
  s.tokens.emerald[1] = 54;
  assert.deepEqual(together(s,moves).strategy.winners,['ruby','saffron']);
});
