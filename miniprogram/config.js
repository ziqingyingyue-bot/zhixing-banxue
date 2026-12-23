/**
 * 运行配置
 * MOCK=true 时 AI 走本地模拟流，后端接口由 mock 兜底，可直接在开发者工具演示。
 * 接入真实环境时只改这个文件：MOCK=false + API_BASE 指向云托管域名。
 */

/**
 * API 地址按运行环境自动切换。
 *
 * 为什么需要：127.0.0.1 在真机上指向手机自己，真机请求必然失败
 * （表现就是「页面能打开，但数据加载不出来」）。
 *
 * - 开发者工具（模拟器）：走 127.0.0.1，最简单
 * - 真机 / 真机调试：走电脑的局域网 IP，见 LAN_API_BASE
 *
 * 前提：手机和电脑必须在**同一个 WiFi**，且开发者工具里勾选
 * 「不校验合法域名、web-view（业务域名）、TLS 版本以及 HTTPS 证书」。
 * 换网络（手机用 4G/5G 或连别的 WiFi）时连不上属于预期行为 ——
 * 那种情况只能靠 https 域名，本机不提供。
 */
const LAN_API_BASE = 'http://192.168.0.101:3000'

function pickApiBase() {
  try {
    // 复用 utils/platform.js 的判断，避免两处各写一份后慢慢漂移
    const platform = require('./utils/platform')
    const name = platform.current()
    if (name === 'ios' || name === 'android') return LAN_API_BASE
  } catch (e) {
    /* 取不到平台时按开发者工具处理 */
  }
  return 'http://127.0.0.1:3000'
}

module.exports = {
  APP_NAME: '行知伴学',
  VERSION: '0.9.7',

  /**
   * MOCK 只管「账号/会话」是否可退化为本地演示，不再决定 AI 走不走真实模型。
   * 拆开的原因：以前一个开关同时管两件事，想用真实 DeepSeek 就必须把 MOCK 关掉，
   * 一关登录也跟着要求真实 AppID/AppSecret，本地根本跑不起来。
   * 现在：MOCK 保持 true（登录可模拟），AI_MOCK=false 就能用真实模型。
   */
  MOCK: true,

  /**
   * AI 是否走本地兜底模板。
   * false = 所有场景（问答/错题解析/卡片问答/书库导读）都打到服务端 /api/ai/chat，
   *         由服务端用你配置的 DeepSeek Key 调用真实模型。
   * true  = 走本地模拟流，不需要服务端，用于纯离线演示。
   */
  AI_MOCK: false,

  // 与服务端 PAY_MOCK 保持一致：true 时支付走 /api/pay/mock-pay，便于本地演示
  PAY_MOCK: true,
  // 比赛演示开关：true 时红色日记按会员态展示（用于演示增值内容），默认关闭
  DEMO_VIP: false,
  // 模拟器用 127.0.0.1，真机自动切到局域网 IP
  API_BASE: pickApiBase(),
  // 真机调试时手动改这里：填电脑的局域网 IPv4（ipconfig 查 WLAN 的地址）
  LAN_API_BASE,

  // 问答页是否改为内嵌网页（web-view）。留空则用原生问答页（当前为原生）。
  // 可写 {sessionId} 占位，运行时替换成本次会话的随机 id；不写则所有用户共用同一地址。
  // 注意：真机需在小程序后台配置业务域名（https）；开发者工具勾「不校验合法域名」可先跑。
  CHAT_WEBVIEW_URL: '',

  // 「我的 → 网页版答疑」入口打开的地址（独立于问答 Tab）。
  // 留空则不显示该入口；也可用 /pages/webchat/index?url=<encodeURIComponent 后的地址> 单独打开。
  WEB_CHAT_URL: 'http://172.19.1.50:3000/ui/chat/e6a5f9b6608c43a3',

  SESSION_KEY: 'zx_session',
  HISTORY_KEY: 'zx_chat_history_v1',
  QUOTA_KEY: 'zx_quota_v1',

  /**
   * 仅用于 AI_MOCK 本地演示时的额度展示，真实额度一律以服务端为准。
   * 会员侧服务端已改成 token 共用池（21 万/天 ≈ 70 次普通调用），这里取折算值。
   */
  QUOTA: {
    FREE_DAILY: 20,
    MEMBER_DAILY: 70
  },

  AI: {
    TIMEOUT: 90000,
    CONTEXT_TURNS: 10,
    FLUSH_INTERVAL: 60
  }
}
