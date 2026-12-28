'use strict';

// This boundary intentionally ignores every event argument. No event object,
// keyboard code, character, modifier, or input time leaves the native adapter.
function createInputSignal(hook, spawn) {
  let running = false;
  const onRelease = () => { if (running) spawn(); };

  return {
    get running() { return running; },
    start() {
      if (running) return;
      hook.on('keyup', onRelease);
      try {
        hook.start();
        running = true;
      } catch (error) {
        hook.removeListener('keyup', onRelease);
        throw error;
      }
    },
    stop() {
      if (!running) return;
      running = false;
      hook.removeListener('keyup', onRelease);
      // Not just a visual pause: stop the native hook itself.
      hook.stop();
    }
  };
}

module.exports = { createInputSignal };
