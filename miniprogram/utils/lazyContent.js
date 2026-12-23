/**
 * 懒加载内容快照的统一入口。
 *
 * 为什么需要：mock/ 下的演示内容（书目 24KB、卡片 31KB、错题 13KB）如果被 services 在顶层
 * require，就会随冷启动一起解析并常驻内存；实际只有少数页面会用到。
 * 这里把「首次使用才载入 + 载入后缓存」收敛成一处，避免各 service 各写一份。
 */

const cache = new Map()

/**
 * 按需载入模块并缓存。
 * @param {string} key 缓存键（用相对路径，便于排查）
 * @param {() => any} loader 返回模块的工厂；只在首次调用时执行
 */
function lazy(key, loader) {
  if (!cache.has(key)) cache.set(key, loader())
  return cache.get(key)
}

/** 仅供测试：清空已缓存内容，模拟冷启动 */
function reset() {
  cache.clear()
}

module.exports = { lazy, reset }
