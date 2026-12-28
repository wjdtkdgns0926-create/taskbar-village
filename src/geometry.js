'use strict';

const config = require('./config');

function overlayBounds({ bounds, workArea }) {
  const displayBottom = bounds.y + bounds.height;
  const workBottom = workArea.y + workArea.height;
  // Windows can reserve a narrow strip even when the taskbar auto-hides.
  const ground = displayBottom - workBottom <= config.autoHideMargin
    ? displayBottom : workBottom;
  const height = Math.min(config.overlayHeight, ground - workArea.y);
  return { x: workArea.x, y: ground - height, width: workArea.width, height };
}

module.exports = { overlayBounds };
