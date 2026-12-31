# void_gh_speed_up

面向公开 GitHub 下载场景的 Cloudflare Workers 边缘加速器。静态首页优先、严格输入白名单、浏览器与 Edge 双层缓存、Range 断点续传、单流优先与可选 6 路并发下载，以及大文件 Cloudflare Turnstile 人机验证。

> 安全第一，稳定第二，性能第三。它不是开放反向代理，也不支持私有仓库下载。

站内 API 文档：`/docs/` · OpenAPI 3.1：`/openapi.json` · 源文件：[docs/API.md](./docs/API.md)

## 功能

- 静态 Vue 首页由 Workers Static Assets 直接服务，不进入动态 Worker。
- 链接转换在浏览器本地完成，不产生 Worker 请求。
- Release 解析才调用只读 Worker API，并对结果做字段筛选和短暂缓存。
- 链接转换与 Release 解析会按输入类型自动切换，Release 页面和下载链接无需手动换页。
- 仅放行 GitHub 源码归档、Release 资产、Commit/Blob 文件、Gist Raw 与受限公开 API。
- 大于 50 MiB 或上游未报告大小的非 API 文件强制通过 Cloudflare Turnstile；验证成功后签发 15 分钟、按 IP 绑定的 HMAC HttpOnly 通行证。
- 下载支持 `ETag`、`Last-Modified`、单段 `Range` 断点续传和条件请求 `304`。
- 默认使用低延迟单流下载；设置 `RANGE_MODE=range` 后可启用最多 6 路并发 Range 任务。
- 浏览器缓存、Cloudflare Cache API、GitHub 条件请求三层收敛。
- 精确主机与路径白名单、重定向复验、大小上限、按 IP 限流、CORS 白名单。
- 不向 GitHub 转发 Cookie、客户端 `Authorization`、请求正文或敏感请求头；验证 API 仅在 Worker 本地读取有上限的 JSON。
- 使用 Vue 3、shadcn-vue、Tailwind CSS 4、Reka UI 与 Lucide 构建的响应式首页。
- 中英双语界面，支持浏览器语言检测、URL `lang` 参数与本地记忆。

## 支持的输入

只接受 HTTPS，不接受账号密码、自定义端口或任意路径；GitHub URL 自带的查询参数会被自动删除。

| 类型 | 示例 |
| --- | --- |
| 分支源码 | `https://github.com/voidcatcn/void_gh_speed_up/archive/main.zip` |
| Release 源码 | `https://github.com/voidcatcn/void_gh_speed_up/archive/v1.2.2.tar.gz` |
| Release 文件 | `https://github.com/voidcatcn/void_gh_speed_up/releases/download/v1.2.2/void-gh-speed-up-v1.2.2.zip` |
| Latest Release 文件 | `https://github.com/Atlas-OS/Atlas/releases/latest/download/AtlasManager.exe` |
| Commit 文件 | `https://github.com/voidcatcn/void_gh_speed_up/blob/main/README.md` |
| Gist Raw | `https://gist.githubusercontent.com/voidcatcn/73e87450d8d5fbe3a2e638851e83662f/raw/a88efc1ed6010381a3b645db733bce91ebe0703b/index.md` |
| 公开 API | `https://api.github.com/repos/voidcatcn/void_gh_speed_up` |

`blob` 链接会转换为对应的 `raw.githubusercontent.com` 上游地址，但公开代理路径仍保留原始 GitHub 链接，便于审计。

GitHub API 输入只允许以下只读表面：

- `/repos/{owner}/{repo}`
- `/repos/{owner}/{repo}/releases`
- `/repos/{owner}/{repo}/releases/latest`
- `/repos/{owner}/{repo}/releases/tags/{tag}`
- `/repos/{owner}/{repo}/tags`

## 使用方法

### 1. 在线转换并下载

1. 打开部署后的首页 `https://<domain>/`，默认进入「链接转换」。
2. 粘贴合法的 GitHub 下载链接，点击「转换」；转换完全在浏览器本地完成，不会调用 Worker。
3. 点击「下载」。小于等于 50 MiB 且大小已知的文件会直接开始下载；大于 50 MiB 或上游未报告大小时，会在弹窗中要求完成 Cloudflare Turnstile。
4. 验证通过后会自动继续下载，并签发 15 分钟内有效、绑定当前 IP 的 `void_download_pass` HttpOnly 通行证；有效期内再次下载其他大文件无需重复验证。

页面支持 `?lang=zh` 与 `?lang=en` 切换中英文，站内 API 文档位于 `/docs/`，OpenAPI 3.1 定义位于 `/openapi.json`。

### 2. 解析并下载 Release

1. 在首页切换到「Release 解析」，输入 `owner/repo`、仓库主页、Release 页面或 Release 下载链接。
2. 页面会列出源码 ZIP / TAR.GZ 归档与最多 100 个 Release 资产，并提供一键复制加速 URL 或直接下载。
3. 若输入的是下载文件链接，会自动切换回「链接转换」；若输入的是仓库或 Release 页面，则自动切换到「Release 解析」。
4. `https://github.com/<owner>/<repo>/releases/latest/download/<asset>` 同样支持，新版本发布后无需改动原链接。

### 3. 直接拼接加速 URL

推荐使用主机路径格式，不需要 `/gh/` 前缀：

```text
原始链接：https://github.com/owner/repo/releases/download/vX.Y.Z/file.zip
加速链接：https://<domain>/github.com/owner/repo/releases/download/vX.Y.Z/file.zip
```

也可以保留完整 HTTPS 前缀，或使用旧版 `/gh/...` 兼容入口：

```text
https://<domain>/https://github.com/owner/repo/releases/download/vX.Y.Z/file.zip
https://<domain>/gh/https://github.com/owner/repo/releases/download/vX.Y.Z/file.zip
```

GitHub URL 或镜像 URL 自带的查询参数（如 `?download=1`）会被自动删除，不会转发给 GitHub，也不会进入缓存键。

使用 `curl` 直接下载普通文件：

```bash
curl --fail --location --output file.zip \
  'https://<domain>/github.com/owner/repo/releases/download/vX.Y.Z/file.zip'
```

查看上游响应头：

```bash
curl --head \
  'https://<domain>/github.com/owner/repo/releases/latest/download/file.zip'
```

### 4. 大文件验证说明

- 浏览器下载：使用首页下载按钮，或直接在地址栏打开大文件加速 URL；后者会在原文件 URL 展示 Turnstile 验证页，验证通过后自动开始下载，不会显示原始 403 JSON。
- 第三方下载器扩展：验证通过后前端会使用 `/api/download-access` 返回的 `downloadPath` 签名地址，扩展接管下载后无需读取浏览器 Cookie 也能完成下载；签名路径绑定客户端公网出口 IP、随 15 分钟通行证过期且不携带查询参数。本地桌面下载器通常与浏览器同 IP 可直接使用，远程 NAS/云端下载器因 IP 不同会被拒绝；扩展若在验证完成前直接抓取原始规范 URL，也仍会被拒绝。
- 命令行或自动化下载：未持有效通行证访问大于阈值（默认 50 MiB）或大小未知的文件，会收到 `403 captcha_required` 与 `X-Captcha-Required: 1`。需先通过 `POST /api/download-access` 完成 Turnstile 验证并携带返回的 `void_download_pass` Cookie。
- 上游不返回 `Content-Length` 的源码归档（如 codeload 动态生成的分支归档）按未知大小处理，因此即使实际小于 50 MiB 也需要验证。
- 受限 GitHub API 元数据不是文件下载，不需要 Turnstile。

接口字段、错误码和请求示例见 [`docs/API.md`](./docs/API.md) 或站内 `/docs/`。

### 5. 自部署与配置

1. 执行 `npm install` 与 `npm run check`。
2. 本地开发复制 `.dev.vars.example` 为 `.dev.vars`，生产环境使用 `wrangler secret put TURNSTILE_SECRET_KEY` 与 `wrangler secret put GITHUB_TOKEN`。
3. 将 Turnstile Site Key 配置为构建环境变量 `VITE_TURNSTILE_SITE_KEY`。
4. 执行 `npm run deploy` 部署到 Cloudflare Workers；仅验证打包时使用 `npm run deploy:dry`。

详细环境变量、Turnstile 控制台配置和部署步骤见下方「快速开始」「部署」与「大文件人机验证」。

## 架构

```text
Browser HTTP cache
  | hit -> 不发送请求，不经过 Worker
  v
Workers Static Assets
  | /assets/* 与首页 -> 不进入 Worker
  v
Worker route: /github.com/*、/gist.githubusercontent.com/*、/api.github.com/* 或 /api/*
  | Cache API hit -> 跳过 GitHub 子请求
  v
Strict allowlist + redirect validation + rate limit
  v
GitHub / codeload / release-assets
```

大文件验证使用独立轻量入口：浏览器点击下载后先请求 `POST /api/download-access`，Worker 通过 HEAD 探测上游长度；大于 `CAPTCHA_THRESHOLD_BYTES`（默认 50 MiB）或长度未知时打开 Turnstile，验证通过后签发 HMAC 签名 Cookie。直接访问文件 URL 时，Worker 会在原地址返回验证页面；命中 Cache API、发送 HEAD 或 Range 请求都无法绕过该检查。

### 计费边界

必须区分四种容易混淆的机制：

- **浏览器缓存命中**：浏览器直接复用本地响应，不发送网络请求，因此不会产生 Worker 请求。
- **Edge Cache API 命中**：请求已经进入 Worker 路由，会跳过 GitHub 上游，但 Worker 仍会执行并计入一次 Worker 请求。
- **静态资源**：`/`、`/assets/*`、字体与图标由 Workers Assets 服务，不调用动态 Worker。
- **Workers Cache（Wrangler `cache.enabled`）**：命中时 Cloudflare 会在 Worker 执行前直接返回缓存，因此不执行 Worker、不计 CPU 时间；但官方计费仍按标准 Worker 请求收费。并且启用后，通常免费的 Static Assets 请求也会变为计费请求。

因此，本项目默认不启用 `cache.enabled`：它能让缓存命中跳过 Worker 执行，却不能免除 Worker 请求额度，还会破坏静态资源免费优先的优势。若要求动态下载命中既不执行 Worker、也不占用 Worker 请求额度，需要把缓存放到公开 R2 自定义域或独立静态源。

只有同时接受以下两点时，才建议开启 Workers Cache：

1. 愿意让所有动态缓存命中仍按标准 Worker 请求计费。
2. 愿意让启用缓存后的 Static Assets 请求也按标准 Worker 请求计费；或把静态首页拆到独立 Page/Worker。

可选配置如下，默认不写入 `wrangler.jsonc`：

```jsonc
"cache": {
  "enabled": true,
  "cross_version_cache": false
}
```

- `enabled: true` 让 Cloudflare 在 Worker 执行前检查缓存；命中时不执行 Worker、不计 CPU，但仍按标准请求计费。
- `cross_version_cache: false` 让每次部署使用独立缓存，避免旧代码响应跨版本污染；设为 `true` 可跨版本复用但需要自行处理失效。
- 启用前应重新验证 Range、大文件、`HEAD` 与 `304` 行为。参考 [Cloudflare Workers Cache 官方文档](https://developers.cloudflare.com/workers/cache/)。

## 下载模式与性能

`RANGE_MODE=single` 是默认值。原因不是简单保守，而是实测发现 GitHub CDN 的单流路径通常更快：

| 路径 | 总耗时 | 首字节 TTFB |
| --- | ---: | ---: |
| GitHub 直连 | 31.7s | 0.93s |
| Worker 6 路 Range | 32.6s | 5.54s |
| Worker 单流（默认，含缓存写入） | 29.6s | 0.62s |
| Worker Cache API 命中 | 0.074s | 0.014s |

这是本机 Wrangler 环境对同一个约 15 MiB Release 资产传输路径的对比（不包含首次 Turnstile 验证耗时），不代表所有地区，但清楚暴露了两个瓶颈：

1. 旧 Range 实现要等完整首片才能开始响应，TTFB 被 2 MiB 分片串行拖慢。
2. 多条 Range 请求增加了请求调度、内存组装和后端连接开销；GitHub CDN 已足够快时不会带来吞吐收益。

当前优化：

- `RANGE_MODE=single` 不做 Range 组装；已持有效通行证或受限 API 请求直接流式 GET。
- 没有有效通行证的非 API 请求会先执行一次轻量 HEAD 判断大文件阈值；Cache API 命中时直接校验缓存的 `Content-Length`，不访问 GitHub。
- Turnstile 脚本只在点击大文件并打开验证弹窗时按需加载，首页初始加载不会请求 Cloudflare 挑战脚本。
- 已知 `Content-Length` 时直接流式返回，未知长度才启用字节计数保护。
- 浏览器缓存和 Worker Cache API 仍正常工作。
- 可选 `RANGE_MODE=range`：只对 4–32 MiB 文件启用分片，2 MiB 分片，最多 6 路。
- Range 模式先单独完成首片，避免首片与其余连接争抢带宽而恶化 TTFB。
- 首片验证失败时回退单流；Range 响应强制 `no-store`，避免污染整文件缓存。

如要显式启用 6 路模式：

```text
RANGE_MODE=range
```

## 缓存策略

| Profile | 浏览器 | Edge | 适用场景 |
| --- | --- | --- | --- |
| `immutable` | 1 年 + immutable | 1 年 | 完整 commit SHA、固定 Gist revision |
| `release` | 1 天 | 7 天 | Release 资产 |
| `mutable` | 5 分钟 | 15 分钟 | `/releases/latest/download/`、分支归档、可变 ref 的 Blob/Gist |
| `api` | 30 秒 | 5 分钟 | Release 元数据 |

响应同时发送 `Cache-Control`、`CDN-Cache-Control` 与 `Cloudflare-CDN-Cache-Control`。浏览器命中不会到达 Worker；Worker 内部 Cache API 以规范化上游 URL 的 SHA-256 作为键，避免把客户端 Range、CORS 或请求 ID 混入缓存。`Range` / `206` 响应强制 `no-store`，避免部分内容污染整文件缓存。

## 大文件人机验证

默认阈值为 **50 MiB（52,428,800 字节）**，可通过 `CAPTCHA_THRESHOLD_BYTES` 调整。规则是 fail closed：

- 上游给出可信 `Content-Length` 且不超过阈值：不需要验证，直接下载。
- 大于阈值，或上游未报告文件大小：必须完成 Cloudflare Turnstile。
- 受限 GitHub API 元数据不是文件下载，不触发大文件验证。

验证流程：

1. 首页先调用 `POST /api/download-access`，Worker 使用 HEAD 探测真实大小。
2. 需要验证时，浏览器按需加载 Turnstile，并把一次性 token 提交给同一接口。
3. Worker 调用 Cloudflare `siteverify`，校验 `success`、`action=download`，并在返回 `hostname` 时校验其与当前域名一致。
4. 验证成功后签发 `void_download_pass` Cookie：HMAC-SHA256 签名、15 分钟有效、绑定 `CF-Connecting-IP`、`HttpOnly`、`SameSite=Lax`，HTTPS 下带 `Secure`。

无有效通行证访问大文件或未知大小文件时，下载接口返回 `403 captcha_required` 与 `X-Captcha-Required: 1`。Cache API 命中、`HEAD`、单段 `Range` 和旧 `/gh/...` 入口都执行同一检查，不能借缓存绕过。通行证 15 分钟内对同一 IP 生效，因此同一用户连续下载多个大文件无需重复验证。验证通过后 `/api/download-access` 会返回 `/__download/<expires>.<hmac>/...` 形式的短期签名路径，供第三方下载器扩展在无浏览器 Cookie 时继续下载。

### Turnstile 配置

1. 在 Cloudflare Dashboard 创建 Turnstile Widget，并在 Hostname 列表加入生产域名；本地开发再加入 `localhost`。
2. 将公开 **Site Key** 作为 `VITE_TURNSTILE_SITE_KEY` 传给 Vite 构建环境（Cloudflare Workers Builds 使用构建变量，本地使用 `.env.local`）。
3. 将 **Secret Key** 写入 Worker Secret：

```bash
npx wrangler secret put TURNSTILE_SECRET_KEY
```

`TURNSTILE_SECRET_KEY` 同时用于服务端 `siteverify` 与通行证 HMAC 签名，绝不会下发浏览器。Secret 未配置时，大文件下载会安全失败，不会静默放行。

## 快速开始

要求 Node.js `>=22.12.0`。

```bash
npm install
npm run check
npm run dev
```

- Vite：`http://127.0.0.1:5173`
- Wrangler Worker：`http://127.0.0.1:8787`
- `npm run dev` 会先构建静态资源，再并行启动 Vite 与 Wrangler。
- 如果只检查完整生产形态，使用 `npm run preview`。

本地可复制 `.dev.vars.example` 为 `.dev.vars` 并填写公开仓库只读 Token。

本地调试大文件验证流程时，还需要把 `.env.example` 复制为 `.env.local` 并填写 `VITE_TURNSTILE_SITE_KEY`，同时在 `.dev.vars` 中填写同一 Widget 的 `TURNSTILE_SECRET_KEY`。

## 界面语言

前端内置中文与英文，不需要外部翻译服务：

- 自动检测浏览器语言。
- 页头提供 `中 / EN` 切换器。
- 使用 `?lang=zh` 或 `?lang=en` 直接打开指定语言。
- 选择结果写入 `localStorage`，刷新与再次访问时保持。
- 同步更新 `<html lang>`、页面标题、Meta Description、日期和数字格式。
- Worker 错误码会在前端映射为当前语言，不会把中文服务端错误直接显示在英文界面。

## 部署

```bash
npx wrangler login
npx wrangler secret put GITHUB_TOKEN
npx wrangler secret put TURNSTILE_SECRET_KEY
VITE_TURNSTILE_SITE_KEY=0x4AAAAAAA... npm run deploy
```

`GITHUB_TOKEN` 是可选项，但强烈建议配置。Cloudflare Worker 共享出口 IP 访问未认证 GitHub API 时，很容易触发每小时 60 次的匿名限额。`TURNSTILE_SECRET_KEY` 与 `VITE_TURNSTILE_SITE_KEY` 在大文件验证功能中是必需项，必须来自同一个 Turnstile Widget。

`VITE_TURNSTILE_SITE_KEY` 是 Vite 构建期变量，不是 Worker Secret；使用 Cloudflare Workers Builds 时请配置构建环境变量，而不是写入 `wrangler.jsonc` 的 Worker vars。Windows PowerShell 可以先执行 `$env:VITE_TURNSTILE_SITE_KEY = "0x4AAAAAAA..."`，再执行 `npm run deploy`。

建议使用 **fine-grained PAT + Public Repositories (read-only)**。Worker 还会主动拒绝私有仓库，即使 Token 意外拥有私有仓库权限。

部署前可以只做校验和打包，不发布：

```bash
npm run deploy:dry
```

自定义域名或 Route 在 Cloudflare Dashboard 的 Worker 设置中绑定，不需要修改代码。`workers_dev` 默认开启；生产环境可以关闭。

## 环境变量

| 名称 | 默认值 | 说明 |
| --- | --- | --- |
| `GITHUB_TOKEN` | 未设置 | Secret；仅内部 Release API 使用，绝不下发浏览器 |
| `ALLOWED_ORIGINS` | 空 | 逗号分隔的跨域 Origin；同源始终允许 |
| `MAX_DOWNLOAD_BYTES` | `536870912` | 单文件上限，默认 512 MiB |
| `MULTI_THREAD_MIN_BYTES` | `4194304` | 启用分片的最小文件大小，默认 4 MiB |
| `MULTI_THREAD_MAX_BYTES` | `33554432` | 启用分片的最大文件大小，默认 32 MiB |
| `RANGE_PART_BYTES` | `2097152` | 每个 Range 分片大小，默认 2 MiB |
| `RANGE_CONCURRENCY` | `6` | 每次 Worker 调用的并发出站连接；代码上限 6 |
| `RANGE_MODE` | `single` | `single` 单流优先；`range` 启用可选 6 路 Range |
| `API_TIMEOUT_MS` | `15000` | GitHub API 连接超时 |
| `CAPTCHA_THRESHOLD_BYTES` | `52428800` | 大文件人机验证阈值，默认 50 MiB；代码限制在 1–512 MiB |
| `TURNSTILE_SECRET_KEY` | 未设置 | Secret；Turnstile 服务端验证与通行证 HMAC 签名密钥 |
| `VITE_TURNSTILE_SITE_KEY` | 未设置 | 构建期公开变量；Turnstile Site Key，不是 Secret |

默认限流规则在 `wrangler.jsonc`：

- 下载：60 请求 / IP / 60 秒
- Release API 与 `/api/download-access`：30 请求 / IP / 60 秒

生产环境仍建议在 Cloudflare WAF 针对 `/github.com/*` 与 `/api.github.com/*` 增加区域级限流、Bot Fight Mode 和异常 URL 长度规则。

## 接口

### 下载代理

```text
GET  /github.com/owner/repo/releases/download/v1.2.2/file.zip
GET  /github.com/owner/repo/releases/latest/download/file.zip
HEAD /github.com/owner/repo/releases/download/v1.2.2/file.zip
GET  /github.com/owner/repo/archive/main.zip
```

公开加速地址现在使用 `https://<domain>/github.com/...`，不再生成 `/gh/https://github.com/...`。服务端仍保留旧 `/gh/...` 与 `/gh?url=...` 作为兼容入口。

带完整 HTTPS 前缀的 `https://<domain>/https://github.com/...` 同样可用，适合直接拼接原始 GitHub URL；首页仍优先生成更简洁的 `/github.com/...` 形式。

支持单段 Range：

```http
Range: bytes=0-1048575
If-Range: "upstream-etag"
```

不支持多段 Range，避免响应重组和资源放大。

### 大文件访问验证

```http
POST /api/download-access
Content-Type: application/json

{"url":"/github.com/owner/repo/releases/download/v1.2.2/file.zip"}
```

返回 `size`、`captchaRequired`、`verified`、`captchaConfigured` 与 `thresholdBytes`。需要验证时，再携带 `turnstileToken` 调用同一接口；成功后服务端通过 `Set-Cookie` 下发 15 分钟签名通行证。完整请求/响应字段与错误码见站内 `/docs/` 与 [`docs/API.md`](./docs/API.md)。

### Release 解析

```text
GET /api/release?url=cli%2Fcli
GET /api/release?url=https%3A%2F%2Fgithub.com%2Fcli%2Fcli%2Freleases%2Ftag%2Fv2.106.0
```

返回字段经过显式筛选，仅包括 Release 名称、tag、发布时间、源码归档路径与最多 100 个资产。GitHub 原始 JSON 和 Token 不会返回。

### 链接解析

```text
GET /api/resolve?url=https%3A%2F%2Fgithub.com%2Foctocat%2FHello-World%2Fblob%2Fmaster%2FREADME
```

这是无上游请求的严格校验接口，适合外部客户端确认输入是否合法。

### 健康检查

```text
GET /api/health
```

返回当前大小上限、分片配置、限流绑定状态，以及 `captcha.thresholdBytes` 与 `captcha.configured`。不包含任何 Secret。

## 安全设计

- 初始主机只允许：`github.com`、`gist.githubusercontent.com`、`api.github.com`。
- 上游重定向只允许已知 GitHub 主机：`codeload.github.com`、`release-assets.githubusercontent.com`、`objects.githubusercontent.com`、`raw.githubusercontent.com`、`media.githubusercontent.com` 等。
- 每次重定向重新校验 HTTPS、端口、账号信息和主机名，最多 5 跳。
- 自动丢弃查询参数，拒绝路径穿越、编码斜杠、控制字符、超长 URL 和未知路径语法。
- 下载代理只允许 `GET`、`HEAD`、`OPTIONS`，且不向 GitHub 转发请求正文；唯一的 POST 接口 `/api/download-access` 只读取上限 8 KiB 的 JSON 验证请求。
- 大于 50 MiB 或上游未报告长度的非 API 文件强制 Turnstile；验证通行证使用 HMAC-SHA256、15 分钟过期并绑定客户端 IP，Cache API、HEAD 与 Range 均无法绕过。
- 不向 GitHub 转发 Cookie 或客户端 `Authorization`。
- 内部 Token 在跳转到非 `api.github.com` 主机前会被移除。
- API 使用 Token 前会检查仓库是否为公开仓库。
- 所有代理下载强制 `Content-Disposition: attachment`、`X-Content-Type-Options: nosniff` 与沙箱 CSP。
- 错误响应不回显输入，不包含上游签名 URL、堆栈或 Token。
- 默认 CORS 仅同源；其他 Web Origin 必须通过 `ALLOWED_ORIGINS` 显式放行。
- 文件大小有硬上限；未知长度的单流会在传输过程中执行字节计数。

## 测试与验证

```bash
npm run typecheck
npm test
npm run build
npx wrangler deploy --dry-run --outdir .wrangler/dry-run
```

测试覆盖严格 URL 白名单、Blob→Raw 转换、Cache Profile、恶意主机、凭据 URL、自定义端口、路径穿越、查询参数净化、API 越权、跨域重定向 Token 泄露，以及大文件阈值、Turnstile action 校验、签名通行证防伪造/过期/IP 绑定、缓存与 Range 防绕过。

本地已验证：

- 静态首页与字体正常加载，CSP 无报错。
- 390px 与 1440px 视口无横向溢出。
- 链接转换与 Release 解析可交互。
- 浏览器缓存头、304 条件请求、单段 206 与 Cache API HIT 正常。
- 约 15 MiB Release 文件在直连、单流 Worker 与可选 6 路 Range 模式下均完整下载并完成耗时对比。

## 项目结构

```text
shared/github-source.ts  白名单与 URL 语法（前后端共用）
worker/index.ts          路由、CORS、限流与健康检查
worker/access.ts         大文件探测、Turnstile 校验与签名通行证
worker/download-probe.ts 上游 HEAD 大小探测（下载与验证共用）
worker/download.ts       Range、缓存与下载响应
worker/release.ts        Release API 聚合
worker/upstream.ts       上游主机与重定向白名单
worker/cache.ts          Cache API 键与持久化
src/composables/useDownloadVerification.ts 下载前验证流程
src/components/site/DownloadVerificationDialog.vue Turnstile 验证弹窗
src/                     Vue + shadcn-vue 首页
tests/                   安全与解析测试
wrangler.jsonc           Workers / Assets / Rate Limit 配置
```

## 已知边界

- 只代理公开内容；私有仓库和需要用户凭据的资产不会放行。
- GitHub API 匿名配额很低，生产部署应配置公开仓库只读 Token。
- Cloudflare Cache API 的可用容量、对象大小和子请求上限取决于账户计划与区域。
- `RANGE_MODE=range` 时依赖上游正确支持 Range；不支持时会自动回退为单流。
- 浏览器是否复用大文件缓存由浏览器策略决定；响应头已提供强缓存语义，但客户端仍可主动清理或禁用缓存。
- `TURNSTILE_SECRET_KEY` 或 `VITE_TURNSTILE_SITE_KEY` 未配置时，大文件验证会 fail closed，不会静默放行。
- 上游不返回 `Content-Length` 的文件（例如 codeload 动态生成的分支或 Release 源码归档）按未知大小处理，因此即使实际小于 50 MiB 也需要验证。
- 通行证在 15 分钟内对同一 IP 的任意大文件生效，是短期防滥用会话，不是单文件一次性令牌。

## 合规

仅用于加速你本来就有权访问的公开 GitHub 内容。请遵守 GitHub Terms of Service、目标仓库许可证和所在地区法律。不要将本项目改造成开放代理、爬虫基础设施或绕过访问控制的服务。

## License

MPL-2.0，见 [LICENSE](./LICENSE)。
