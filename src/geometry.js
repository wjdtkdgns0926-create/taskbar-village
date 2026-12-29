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

function infoBounds(overlay, area, anchor) {
  const width=Math.min(324,area.width), height=Math.min(84,area.height);
  const x=Math.round(overlay.x+anchor.x-width/2);
  const y=Math.round(overlay.y+anchor.y-height);
  return {
    x:Math.max(area.x,Math.min(x,area.x+area.width-width)),
    y:Math.max(area.y,Math.min(y,area.y+area.height-height)),
    width,height
  };
}

module.exports = { overlayBounds, infoBounds };
