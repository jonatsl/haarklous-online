// The game's save keys must stay well under what the server takes in one save (issue #259).
// The first save after log-in sends every key in GameProgress.KEYS in one request, and the server answers
// 400 "Too many keys" to a save with more than MAX_KEYS keys, so a list that grows past it breaks progress sync for everyone.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const GP = require('../game-progress.js');

test('the save keys stay at least 20 under the server limit MAX_KEYS (cloud/src/progress-check.js)', async () => {
  const C = await import(pathToFileURL(path.join(__dirname, '..', 'cloud', 'src', 'progress-check.js')).href);
  const n = GP.KEYS.length, room = C.MAX_KEYS - 20;
  assert.equal(new Set(GP.KEYS).size, n, 'a key is listed twice in GameProgress.KEYS');
  for (const k of GP.KEYS) assert.match(k, C.KEY, `${k} is not a key the server accepts`);
  assert.ok(n <= room, `GameProgress.KEYS has ${n} keys, more than MAX_KEYS - 20 = ${room}. Raise MAX_KEYS in cloud/src/progress-check.js ` +
    '(a Worker change: say so in the pull request, it needs a deploy) before adding more save keys, or the first save after log-in fails with "Too many keys".');
  assert.equal(C.checkSave({set: Object.fromEntries(GP.KEYS.map(k => [k, '{}'])), del: []}), null, 'a save with every key is accepted');
});
