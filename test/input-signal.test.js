'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { createInputSignal } = require('../src/input-signal');

class FakeHook extends EventEmitter {
  starts = 0;
  stops = 0;
  start() { this.starts++; }
  stop() { this.stops++; }
}

test('no hook runs before start; keyup produces a zero-argument signal', () => {
  const hook = new FakeHook();
  const signals = [];
  const input = createInputSignal(hook, (...args) => signals.push(args));
  hook.emit('keyup');
  assert.equal(hook.starts, 0);
  assert.equal(signals.length, 0);
  input.start();
  const inaccessible = new Proxy({}, { get() { throw new Error('event fields must never be read'); } });
  hook.emit('keydown', inaccessible);
  hook.emit('keydown', inaccessible);
  hook.emit('keyup', inaccessible);
  assert.deepEqual(signals, [[]]);
});

test('pause shuts the native hook down, removes the listener, and resume does not duplicate it', () => {
  const hook = new FakeHook();
  let count = 0;
  const input = createInputSignal(hook, () => count++);
  input.start();
  input.start();
  hook.emit('keyup');
  input.stop();
  input.stop();
  hook.emit('keyup');
  assert.equal(hook.starts, 1);
  assert.equal(hook.stops, 1);
  assert.equal(hook.listenerCount('keyup'), 0);
  assert.equal(count, 1);
  input.start();
  hook.emit('keyup');
  assert.equal(count, 2);
  assert.equal(hook.listenerCount('keyup'), 1);
  assert.equal(input.running, true);
});

test('failed hook startup removes the listener and never marks capture active', () => {
  const hook = new FakeHook();
  hook.start = () => { throw new Error('test failure'); };
  const input = createInputSignal(hook, () => assert.fail('unexpected spawn'));
  assert.throws(() => input.start(), /test failure/);
  assert.equal(input.running, false);
  assert.equal(hook.listenerCount('keyup'), 0);
});
