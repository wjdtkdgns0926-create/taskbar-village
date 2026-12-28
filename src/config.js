(function () {
  'use strict';
  const config = Object.freeze({
    overlayHeight: 300, // device-independent pixels (DIP)
    autoHideMargin: 2,
    maxBlocks: 60,
    blockSize: 32,
    fallSeconds: 2,
    landSeconds: 0.8,
    framesPerSecond: 30,
    colors: Object.freeze(['#b84e41', '#efb85d', '#6ab6a0', '#8b91cf'])
  });
  if (typeof module !== 'undefined' && module.exports) module.exports = config;
  else globalThis.villageConfig = config;
})();
