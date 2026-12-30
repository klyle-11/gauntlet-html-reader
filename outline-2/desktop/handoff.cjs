// Accept one explicit action from another local app. No path, script,
// webpage navigation, protocol registration or clipboard read is implied.
const actions = ['--open-piece', '--open-outline', '--clip-url', '--clip-text']

function parse(args) {
  if (!Array.isArray(args)) return null
  const index = args.findIndex(arg => actions.includes(arg))
  const flag = args[index], value = args[index + 1]
  if (!flag || typeof value !== 'string' || !value.trim() || value.length > 16000) return null
  if (flag === '--clip-text') return ['capture', {text:value}]
  if (flag === '--clip-url') {
    let url
    try { url = new URL(value) } catch { return null }
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return null
    return ['capture', {text:url.href}]
  }
  if (!/^[\w:-]{1,120}$/.test(value)) return null
  return ['open', flag === '--open-outline' ? {outline:value} : {piece:value}]
}

// The sender can arrive during startup, before IndexedDB has opened and the
// renderer has installed its handlers. Deliver only after explicit registration.
class Inbox {
  #channels = new Map([['open', []], ['capture', []]])
  #send
  constructor(send) { this.#send = send }
  put(channel, value) {
    const queue = this.#channels.get(channel)
    if (queue) queue.push(value)
    else if (queue === null) this.#send(channel, value)
  }
  ready(channel) {
    const queue = this.#channels.get(channel)
    if (!queue) return
    this.#channels.set(channel, null)
    for (const value of queue) this.#send(channel, value)
  }
  pause() {
    for (const [name, queue] of this.#channels) if (!queue) this.#channels.set(name, [])
  }
}

module.exports = {parse, Inbox}
