# 撞号

真人实时选数游戏。线上地址 https://number.openserve.cloud 。官方大厅初始开放 1 号房、2 号房、3 号房，分别容纳 20、50、100 人。玩家输入昵称，在 1 到本房人数之间选一个整数。选数即锁定，离开也照常结算。满员时独占数字的玩家得到该数字乘以 10,000 的虚拟金币，所有撞号玩家本局得 0。服务端同时开启新一局，客户端独立播放开奖动画。

## 本地运行

使用 Node.js 22.13+ 或 24 和 npm。首次运行可用下面的命令生成随机本地密钥，已有文件会保留。

```sh
npm ci
node --input-type=module -e "import {writeFileSync} from 'node:fs'; import {randomUUID} from 'node:crypto'; writeFileSync('worker/.dev.vars', ['ADMIN_TOKEN','IP_HASH_KEY'].map(key=>key+'='+randomUUID()).join('\n'), {flag:'wx',mode:0o600})"
npm run dev:worker
```

另开一个终端执行 `npm run dev`。用 Vite 打印的地址打开游戏，访问同源的 `/admin` 并输入本地 `ADMIN_TOKEN` 管理房间。也可以在 Worker 运行时执行 `npm run build` 和 `npx wrangler pages dev dist --port 8788` 联调 Pages Functions 与服务绑定。Wrangler 本地状态保存在忽略的 `.wrangler/` 目录中。

- `npm test` 在本地 workerd 内运行 Worker、SQLite Durable Objects 和 WebSocket 测试，覆盖改人数、隐私、断线及对象重启、撞号、累计金币、并发最后一席、100 人满房、关房与告警重试。
- `npm run build` 检查前后端类型，生成 Pages 的 `dist/`。
- `npm run check:cloudflare` 编译 Pages Functions 并在本地检查 Worker 打包和绑定。Worker 命令带 `--dry-run`，不会上传。
- `npm run test:ui` 构建后在 8797、8798 端口启动隔离的本地 Worker 和 Pages，用 Playwright 跑 390 × 844 触屏用例。先运行 `npx playwright install chromium`，或将 `CHROMIUM_PATH` 指向本机 Chromium。测试自动生成独立密钥和临时房间状态。只有测试使用模拟请求，游戏不补位、无机器人。

## Cloudflare 交接

目标域名为 `number.openserve.cloud`。域名、DNS 和实际资源绑定交由 Muse 处理。仓库没有自动发布工作流。

| 组件 | 预期配置 |
| --- | --- |
| Pages | 项目 `number-clash`，根目录 `wrangler.jsonc`，构建 `npm run build`，输出 `dist/`。根目录 `functions/api/[[path]].ts` 处理 `/api/*`，其余路径使用 Pages 静态资源和 SPA 回退。 |
| 服务绑定 | Pages 的 `GAME` 指向同账户的 `number-clash-game` Worker，原样转发同源 HTTP 和 WebSocket 升级请求。Worker 无公开路由，关闭了 workers.dev 和预览 URL。请为预览环境单独隔离游戏服务和密钥。 |
| Worker | 入口为 `worker/index.ts`，配置为 `worker/wrangler.jsonc`。迁移 `v1` 建立 SQLite 类 `Room` 和 `Lobby`，绑定分别是 `ROOMS`、`LOBBY`。无需外部数据库。 |
| Worker Secrets | `ADMIN_TOKEN` 为后台长随机口令，`IP_HASH_KEY` 为独立的高熵 HMAC 密钥。只配置在游戏 Worker。不要放进 Pages 前端、VITE 变量或仓库。缺少前者时后台拒绝访问，缺少后者时游戏拒绝创建会话和选数。 |

后续配置时先准备 Worker 和两个 Secret，再连接 Pages 服务绑定。线上验收需检查 HTTPS、WebSocket 升级、边缘提供的 `CF-Connecting-IP`、跨网络访问、真实流量下的延迟及限额。更换 IP 哈希密钥会改变在途局的去重值。

## 状态与边界

- `src/` 为 React + TypeScript 客户端，`shared/game.ts` 定义协议和计分。Canvas 绘制像素城市夜景，SVG 绘制对战小猫、标题和金币。图标使用 Lucide，数字字体为 Jersey 10，音效由 Web Audio 合成。
- 浏览器使用 HttpOnly、SameSite=Strict 的匿名 Cookie，线上同时使用 Secure 和 `__Host-` 前缀。昵称可重名，修改昵称不会更换身份。累计金币跟随 Cookie，清除 Cookie 或换设备无法用昵称恢复。榜单显示累计金币大于零的前 50 名。
- Worker 只信任 Cloudflare 提供的客户端 IP。应用只传递和持久化 HMAC-SHA-256 摘要，原始 IP 不进游戏状态、应用日志或响应。每房每局同时限制匿名身份和 IP，使用相同出口的玩家会共享一次机会。
- 每个编号对应一个 `Room`。在同一段无异步等待的操作内检查局号、数字、身份和 IP，原子写入房间和待发送事件。旧局请求不会落入下一局。对其他玩家只公开进度，开奖后公开计数热力图。断线以服务端快照恢复，客户端不会自动重投。
- `Lobby` 维护房间列表、累计榜和每个玩家在各房间的最近一条回执。房间按版本顺序投递更新，失败由 Durable Object Alarm 重试。版本检查与入账在同一事务，重复投递不重复加分。
- 后台人数为 2–100，保存后下一局生效。关闭会立即撤下房间，取消未满的当局并给已选玩家发通知，既有金币保留。新房间按递增编号创建。后台口令只保留在当前页面内存。
