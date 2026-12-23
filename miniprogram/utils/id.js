let seq = 0

function uid(prefix) {
  seq += 1
  return (prefix || 'id') + '-' + Date.now().toString(36) + '-' + seq
}

module.exports = { uid }
