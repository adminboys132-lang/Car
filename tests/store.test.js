const test = require('node:test');
const assert = require('node:assert');
const S = require('../app/src/main/assets/www/js/store.js');

test('5 ads -> Prime 2, 50 ads -> Prime 8', () => {
  const p = S.newProfile('a@b', 'x', 0);
  for (let i = 0; i < 4; i++) S.addPrimeAd(p, 0);
  assert.equal(S.primeLevel(p), 1);
  S.addPrimeAd(p, 0);
  assert.equal(S.primeLevel(p), 2);
  for (let i = 5; i < 50; i++) S.addPrimeAd(p, 0);
  assert.equal(S.primeLevel(p), 8);
});

test('Prime drops one level per 48 hours', () => {
  const p = S.newProfile('a@b', 'x', 0);
  S.setPrime(p, 5, 0);
  S.applyDecay(p, S.DECAY_MS - 1);
  assert.equal(S.primeLevel(p), 5);
  S.applyDecay(p, S.DECAY_MS);
  assert.equal(S.primeLevel(p), 4);
  S.applyDecay(p, S.DECAY_MS * 20);
  assert.equal(S.primeLevel(p), 1);
});

test('admin actions apply once; bans expire', () => {
  const p = S.newProfile('a@b', 'x', 0);
  const cfg = { actions: [{ id: '1', uid: p.uid, type: 'add', value: 50 }], bans: [{ uid: p.uid, until: 100 }] };
  assert.equal(S.applyConfig(p, cfg, 0), true);
  assert.equal(S.applyConfig(p, cfg, 0), false);
  assert.equal(p.tokens, 150);
  assert.ok(S.activeBan(cfg, p.uid, 99));
  assert.equal(S.activeBan(cfg, p.uid, 100), null);
});

test('roster: friends share a team or face each other; bots fill the rest', () => {
  global.window = global;
  require('../app/src/main/assets/www/js/game.js');
  const two = [{ uid: '111111111', name: 'a' }, { uid: '222222222', name: 'b' }];
  const together = global.Game.roster('cs', 4, two, true);
  assert.equal(together.length, 8);
  assert.deepEqual(together.slice(0, 2).map(e => e.team), [0, 0]);
  const duel = global.Game.roster('duel', 4, two, true);
  assert.deepEqual(duel.map(e => e.team), [0, 1]);
});
