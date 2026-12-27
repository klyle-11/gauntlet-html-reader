const modes = ['left', 'right', 'rail-left', 'rail-right', 'full']

function edgeBounds({x, y, width, height}, mode) {
  const w = Math.min(mode.startsWith('rail-') ? 52 : 380, width)
  return {x: mode.endsWith('left') ? x : x + width - w, y, width: w, height}
}

// Selector reports fractions of its actual viewport, independent of UI scale.
// Some window managers make the work area shorter than the requested screen.
function cropRect(parts, overlay, display, size) {
  if (!Array.isArray(parts) || parts.length !== 4 ||
      !parts.every(n => Number.isFinite(n) && n >= 0 && n <= 1)) return null
  const px = (fraction, key, axis) => Math.min(size[key], Math.max(0, Math.round(
    (overlay[axis] - display[axis] + fraction * overlay[key]) * size[key] / display[key]
  )))
  const x = px(parts[0], 'width', 'x'), y = px(parts[1], 'height', 'y')
  const width = px(parts[2], 'width', 'x') - x, height = px(parts[3], 'height', 'y') - y
  return width > 1 && height > 1 ? {x, y, width, height} : null
}

module.exports = {modes, edgeBounds, cropRect}

// Position the mini window against the taskbar edge, including side-mounted
// taskbars and displays to the left of the primary one.
function trayBounds(area, icon) {
  const gap = 8
  const width = Math.min(380, area.width - 2 * gap)
  const height = Math.min(620, area.height - 2 * gap)
  const left = area.x + gap, top = area.y + gap
  const right = area.x + area.width - width - gap, bottom = area.y + area.height - height - gap
  const cx = Math.round(icon.x + icon.width / 2)
  const cy = Math.round(icon.y + icon.height / 2)
  const side = cx < area.x || cx > area.x + area.width
  return {
    width, height, x: Math.min(right, Math.max(left, cx - Math.round(width / 2))),
    y: side ? Math.min(bottom, Math.max(top, cy - Math.round(height / 2)))
      : (cy < area.y + area.height / 2 ? top : bottom)
  }
}
module.exports.trayBounds = trayBounds
