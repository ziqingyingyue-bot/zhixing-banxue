/**
 * 极简熔断器（按 key 单实例）：closed → open → half_open。
 * 目的不是替代网关，而是在上游持续失败时快速失败，避免拖垮额度与连接。
 *
 * 语义：
 * - closed：全部放行；连续失败达到 threshold 后 open。
 * - open：冷却期内拒绝；冷却结束放行 1 个探测请求（half_open）。
 * - half_open：探测成功回到 closed；失败立刻重新 open 并重新计时。
 */
function createBreaker({ name = 'default', threshold = 5, cooldownMs = 60 * 1000, now = Date.now } = {}) {
  let state = 'closed'
  let failures = 0
  let openedAt = 0
  let probing = false
  let probeAt = 0

  function allow() {
    if (state === 'closed') return true
    const elapsed = now() - openedAt
    if (elapsed < cooldownMs) return false
    // 探测请求卡住（客户端断开/进程挂起）时，超过一个冷却期允许换一个探测
    if (probing && now() - probeAt >= cooldownMs) probing = false
    if (probing) return false
    probing = true
    probeAt = now()
    state = 'half_open'
    return true
  }

  function success() {
    state = 'closed'
    failures = 0
    openedAt = 0
    probing = false
    probeAt = 0
  }

  function failure() {
    failures += 1
    if (state === 'half_open' || failures >= threshold) {
      state = 'open'
      openedAt = now()
      probing = false
      probeAt = 0
    }
  }

  function snapshot() {
    const remaining = state === 'open' ? Math.max(0, cooldownMs - (now() - openedAt)) : 0
    return { name, state, failures, threshold, cooldownMs, retryAfterMs: remaining }
  }

  function reset() {
    state = 'closed'
    failures = 0
    openedAt = 0
    probing = false
    probeAt = 0
  }

  return { name, allow, success, failure, snapshot, reset }
}

module.exports = { createBreaker }
