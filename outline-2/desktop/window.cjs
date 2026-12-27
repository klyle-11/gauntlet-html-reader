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
