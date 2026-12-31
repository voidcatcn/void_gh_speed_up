# void_gh_speed_up API 文档

版本：`1.2.1`

本文档描述公开 GitHub 下载镜像、大文件访问验证、链接解析、Release 解析和健康检查接口。机器可读的 JSON API 定义见 [`public/openapi.json`](../public/openapi.json)。

## 基础信息

所有接口都使用 HTTPS，基础地址为部署域名：

```text
https://<domain>
```

接口默认不需要身份认证。公开下载只允许本文列出的 GitHub 主机和路径语法，不是通用反向代理。

### 通用约定

- 下载镜像支持 `GET`、`HEAD` 和 `OPTIONS`。
- 大文件访问验证端点 `/api/download-access` 支持 `POST` 和 `OPTIONS`，正文必须是 `application/json` 且不超过 8 KiB。
- 其余 JSON API 支持 `GET` 和 `OPTIONS`；`/api/health` 额外支持 `HEAD`。
- 请求和响应均使用 UTF-8。
- JSON 错误响应的 `error.code` 是稳定标识；`error.message` 是可直接展示的人类可读文本，不应作为程序判断条件。
- 每个响应包含 `X-Request-Id`，可用于与服务端日志关联。
- 默认只允许同源 CORS。部署时可通过 `ALLOWED_ORIGINS` 添加其他 HTTPS Origin。

## 公开下载镜像

### 地址格式

加速地址直接使用 GitHub 主机名作为路径第一段，不需要 `/gh/` 前缀：

```text
https://<domain>/github.com/<owner>/<repo>/...
https://<domain>/https://github.com/<owner>/<repo>/...
https://<domain>/gist.githubusercontent.com/<owner>/<gist-id>/raw/...
https://<domain>/api.github.com/repos/<owner>/<repo>/...
```

例如：

```text
https://<domain>/github.com/voidcatcn/void_gh_speed_up/releases/download/v1.2.1/void-gh-speed-up-v1.2.1.zip
https://<domain>/https://github.com/voidcatcn/void_gh_speed_up/releases/download/v1.2.1/void-gh-speed-up-v1.2.1.zip
```

`/https://...` 是带原始 HTTPS 前缀的兼容写法；首页生成的简洁规范地址仍为 `/github.com/...`。

为兼容旧客户端，以下格式仍然可用，但不会再由首页生成：

```text
https://<domain>/gh/https://github.com/<owner>/<repo>/...
/gh?url=https%3A%2F%2Fgithub.com%2F...
```

镜像 URL 自身携带的 `?` 查询字符串会被自动忽略，也不会进入缓存键或上游请求。例如 `/github.com/owner/repo/archive/main.zip?download=1` 与不带查询参数的地址共享同一缓存项。

### 支持的 GitHub 路径

#### 源码归档

```text
GET  /github.com/{owner}/{repo}/archive/{ref}.zip
GET  /github.com/{owner}/{repo}/archive/{ref}.tar.gz
HEAD /github.com/{owner}/{repo}/archive/{ref}.zip
```

`ref` 可以是分支、Tag、`refs/heads/...` 或完整 commit SHA。仅支持 `.zip` 和 `.tar.gz`。

#### Release 资产

```text
GET  /github.com/{owner}/{repo}/releases/download/{tag}/{asset}
GET  /github.com/{owner}/{repo}/releases/latest/download/{asset}
HEAD /github.com/{owner}/{repo}/releases/download/{tag}/{asset}
```

`latest/download` 会直接跟随 GitHub 的“最新 Release 资产”地址，因目标会随新版本变化而使用 `mutable` 短缓存策略；固定 Tag 的资产使用 `release` 缓存策略。

#### Blob 文件

```text
GET  /github.com/{owner}/{repo}/blob/{ref}/{file-path}
HEAD /github.com/{owner}/{repo}/blob/{ref}/{file-path}
```

Worker 会从 `raw.githubusercontent.com` 获取实际文件，但公开加速 URL 仍保留 GitHub Blob 路径。

#### Gist Raw

```text
GET  /gist.githubusercontent.com/{owner}/{gist-id}/raw/{revision}/{filename}
GET  /gist.githubusercontent.com/{owner}/{gist-id}/raw/{filename}
```

#### GitHub API

公开镜像只允许以下只读 API 路径：

```text
/api.github.com/repos/{owner}/{repo}
/api.github.com/repos/{owner}/{repo}/releases
/api.github.com/repos/{owner}/{repo}/releases/latest
/api.github.com/repos/{owner}/{repo}/releases/tags/{tag}
/api.github.com/repos/{owner}/{repo}/tags
```

通过镜像访问 GitHub API 时返回 GitHub 原始 JSON，但会强制使用附件响应头。需要字段筛选后的稳定 Release JSON，请使用 `/api/release`。

### 下载示例

```bash
curl --fail --location \
  'https://<domain>/github.com/cli/cli/releases/download/v2.106.0/gh_2.106.0_checksums.txt'
```

只获取响应头：

```bash
curl --head \
  'https://<domain>/github.com/cli/cli/archive/refs/tags/v2.106.0.zip'
```

### 大文件验证

默认阈值为 **50 MiB（52,428,800 字节）**，可通过环境变量 `CAPTCHA_THRESHOLD_BYTES` 调整。对非 API 文件下载：

| 上游大小 | 是否需要通行证 |
| --- | --- |
| 已知且 `<= thresholdBytes` | 否，直接下载 |
| `> thresholdBytes` | 是 |
| 未知（HEAD 未返回 `Content-Length`） | 是，fail closed |

受限 GitHub API 元数据响应不是文件下载，不触发大文件验证。

浏览器或客户端先调用 [`POST /api/download-access`](#post-api-download-access) 探测大小并完成 Cloudflare Turnstile。验证通过后，服务端下发 `void_download_pass` Cookie：HMAC-SHA256 签名、15 分钟有效、绑定 `CF-Connecting-IP`、`HttpOnly`、`SameSite=Lax`，HTTPS 下带 `Secure`；同时在响应中返回短期签名 `downloadPath`，供第三方下载器扩展使用。同一 IP 在有效期内下载其他大文件也无需重复验证。

上游未返回 `Content-Length` 的文件（例如 codeload 动态生成的分支或 Release 源码归档）按未知大小处理，因此即使实际内容小于 50 MiB 也会要求验证。

没有有效通行证时，下载大文件或未知大小文件会返回：

```http
HTTP/1.1 403 Forbidden
X-Captcha-Required: 1
Cache-Control: no-store

{
  "ok": false,
  "error": {
    "code": "captcha_required",
    "message": "下载此文件前需要完成 Cloudflare 验证。"
  }
}
```

该检查覆盖缓存命中、`HEAD`、单段 `Range` 和旧 `/gh/...` 兼容入口。Cache API 命中时会校验缓存响应的 `Content-Length`；缺失或超阈值时同样拒绝。

如果客户端是浏览器文档导航（例如直接在地址栏打开文件加速 URL，请求带有 `Sec-Fetch-Dest: document` 或 `Accept: text/html`），Worker 不会返回原始 JSON，而是在**原文件 URL** 返回站点验证页：

```http
HTTP/1.1 200 OK
Content-Type: text/html; charset=utf-8
Cache-Control: no-store
X-Captcha-Required: 1
```

验证页内嵌与首页一致的 Cloudflare Turnstile 界面，验证通过并签发通行证后会自动继续下载文件。`curl`、API 客户端、`HEAD`、`Range` 请求以及 iframe 等非文档导航仍返回 `403 captcha_required` JSON。

### 第三方下载器与签名下载路径

部分浏览器下载扩展（如 IDM、迅雷、Motrix、FDM 等）会在接管下载后使用独立引擎重新请求文件，这类请求通常不携带浏览器的 HttpOnly Cookie。为避免直接返回 403，验证通过后 `/api/download-access` 会返回：

```text
/__download/<expires>.<hmac>/github.com/<owner>/<repo>/releases/download/<tag>/<asset>
```

该签名路径具有以下约束：

- 使用 HMAC-SHA256 绑定 `CF-Connecting-IP`、完整规范镜像路径与过期时间，不使用查询参数。
- 有效期与 15 分钟大文件通行证一致；不可伪造、不可换文件、不可跨 IP 使用。
- 外部下载器即使没有浏览器 Cookie，也可以直接请求该路径并正常下载；同样支持 `HEAD` 与单段 `Range`。
- 带有效通行证 Cookie 的浏览器文档导航会被 `302` 到该签名路径，确保扩展拿到的是最终可用地址。
- 无效或过期的签名路径对 API/下载器返回 `403 captcha_required`；浏览器文档导航会跳回规范文件地址重新验证。
- 签名路径绑定浏览器公网出口 IP：本地桌面下载器通常与浏览器同 IP 可用；远程 NAS、云盘离线下载等不同 IP 的下载器不可用。

如果扩展在用户完成 Turnstile **之前**直接抓取原始规范 URL，请求仍会被拒绝；需要先在浏览器验证页面完成验证，再由扩展接管签名下载地址。

同一通行证有效期内签名地址保持稳定，浏览器缓存与 Worker Cache API 仍可复用。

### Range 与断点续传

仅支持单段字节 Range：

```http
Range: bytes=0-1048575
```

可配合 `If-Range`：

```http
Range: bytes=1048576-
If-Range: "upstream-etag"
```

成功时返回：

```http
HTTP/1.1 206 Partial Content
Content-Range: bytes 0-1048575/15175598
Content-Length: 1048576
Cache-Control: no-store
```

多段 Range 不支持，例如 `bytes=0-10,20-30` 会返回 `416`，避免响应重组和资源放大。

### 条件请求

下载响应可包含 `ETag` 和 `Last-Modified`。客户端可发送：

```http
If-None-Match: "etag-value"
If-Modified-Since: Wed, 01 Jan 2025 00:00:00 GMT
```

未变化时返回 `304 Not Modified`。

### 下载响应头

| Header | 说明 |
| --- | --- |
| `Content-Type` | GitHub 返回的媒体类型 |
| `Content-Length` | 完整文件或当前 Range 的长度 |
| `Content-Disposition` | 强制 `attachment`，防止同源内容执行 |
| `Content-Range` | Range 响应范围 |
| `Accept-Ranges` | 上游支持时为 `bytes` |
| `ETag` | 条件请求标识 |
| `Last-Modified` | 上游最后修改时间 |
| `Cache-Control` | 浏览器缓存策略 |
| `CDN-Cache-Control` | Edge 缓存策略 |
| `X-GH-Proxy-Cache` | `HIT`、`MISS` 或 `BYPASS` |
| `X-GH-Proxy-Engine` | 分片下载时显示 `range-queue-N` 诊断信息 |
| `X-Request-Id` | 请求追踪 ID |

### 缓存策略

| Profile | 浏览器 TTL | Edge TTL | 典型场景 |
| --- | --- | --- | --- |
| `immutable` | 1 年 | 1 年 | 完整 commit SHA、固定 Gist revision |
| `release` | 1 天 | 7 天 | Release 资产 |
| `mutable` | 5 分钟 | 15 分钟 | `latest/download`、分支、可变 ref、可变 Gist |
| `api` | 30 秒 | 5 分钟 | Release 元数据 |

`Range` / `206` 响应强制 `Cache-Control: no-store`，避免部分内容污染完整文件缓存。

### 大小与并发限制

- 默认单文件上限：512 MiB。
- 默认大文件验证阈值：50 MiB（52,428,800 字节）。
- 默认下载模式：单流 `single`，不进行 Range 重组。
- 没有有效通行证的非 API 文件在下载前会执行一次轻量 HEAD 探测以判断验证阈值；Cache API 命中时直接校验缓存的 `Content-Length`，不访问 GitHub。
- 已持有效通行证且为单流模式时，直接 GET，不额外执行 HEAD。
- 设置 `RANGE_MODE=range` 后启用可选分片模式。
- 默认分片范围：4 MiB 至 32 MiB。
- 默认分片大小：2 MiB。
- 每次 Worker 调用最多 6 条并发出站连接。
- 超过分片上限的文件使用单流下载。

本机对比同一个约 15 MiB Release 资产：单流总耗时 28.3s、TTFB 0.29s；6 路 Range 为 32.6s、TTFB 5.54s。实际结果会随地区和网络变化，因此 Range 模式保留为显式选项。

## GET /api/health

返回当前 Worker 的安全与加速配置。该接口不返回 Secret。

### 请求

```http
GET /api/health
HEAD /api/health
```

### 成功响应

状态码：`200 OK`

```json
{
  "ok": true,
  "service": "void-gh-speed-up",
  "version": "1.2.1",
  "security": {
    "allowedHosts": [
      "github.com",
      "gist.githubusercontent.com",
      "api.github.com"
    ],
    "methods": ["GET", "HEAD"],
    "maxDownloadBytes": 536870912
  },
  "acceleration": {
    "rangeMode": "single",
    "concurrentRangeWorkers": 6,
    "multiThreadBytes": [4194304, 33554432],
    "partBytes": 2097152
  },
  "captcha": {
    "thresholdBytes": 52428800,
    "configured": true
  },
  "rateLimiting": true
}
```

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `ok` | boolean | 固定为 `true` |
| `service` | string | 服务名 |
| `version` | string | API 版本 |
| `security.allowedHosts` | string[] | 允许的初始 GitHub 主机 |
| `security.methods` | string[] | 下载接口允许的方法 |
| `security.maxDownloadBytes` | integer | 单文件字节上限 |
| `acceleration.rangeMode` | string | `single` 或 `range` |
| `acceleration.concurrentRangeWorkers` | integer | 逻辑 Range 并发数 |
| `acceleration.multiThreadBytes` | [integer, integer] | 启用分片的文件大小范围 |
| `acceleration.partBytes` | integer | 每个分片的字节大小 |
| `captcha.thresholdBytes` | integer | 大文件验证阈值（字节） |
| `captcha.configured` | boolean | 是否已配置 `TURNSTILE_SECRET_KEY` |
| `rateLimiting` | boolean | 是否绑定了 Worker Rate Limiter |

## GET /api/resolve

校验 GitHub 输入并返回规范化类型、建议缓存策略和公开镜像路径。该接口不会访问 GitHub。

### 请求

```http
GET /api/resolve?url=https%3A%2F%2Fgithub.com%2Foctocat%2FHello-World%2Fblob%2Fmaster%2FREADME
```

| Query | 必填 | 说明 |
| --- | --- | --- |
| `url` | 是 | 原始 GitHub HTTPS URL，最大 4096 字符 |

API 包装层需要 `url` 参数；`url` 内的 GitHub 链接如果带有自己的查询串，会在校验前自动删除。其他 API Query 参数会被忽略，不会进入缓存键或上游请求。

### 成功响应

状态码：`200 OK`

```json
{
  "ok": true,
  "source": {
    "kind": "raw-file",
    "owner": "octocat",
    "repo": "Hello-World",
    "ref": "master",
    "fileName": "README",
    "proxyable": true,
    "proxyPath": "/github.com/octocat/Hello-World/blob/master/README",
    "cacheProfile": "mutable",
    "browserMaxAge": 300,
    "edgeMaxAge": 900,
    "convertedFromBlob": true
  }
}
```

### source.kind

| 值 | 说明 | proxyable |
| --- | --- | --- |
| `archive` | 源码归档 | `true` |
| `release-asset` | Release 资产 | `true` |
| `raw-file` | Blob / Raw 文件 | `true` |
| `gist` | Gist Raw | `true` |
| `api` | 受限 GitHub API | `true` |
| `repository` | 仓库主页 | `false` |
| `release-page` | Release 页面 | `false` |

当 `proxyable` 为 `false` 时，`proxyPath` 为 `null`。仓库或 Release 页面应改用 `/api/release`。

### 常见错误

| 状态码 | code | 说明 |
| --- | --- | --- |
| `400` | `url_required` | 缺少 `url` 参数 |
| `400` | `invalid_url` | URL 格式错误 |
| `400` | `https_required` | 不是 HTTPS |
| `400` | `host_not_allowed` | 主机不在白名单 |
| `400` | `unsupported_github_path` | GitHub 路径类型不支持 |
| `400` | `unsupported_api_path` | API 路径超出只读白名单 |
| `400` | `invalid_path` | 包含路径穿越或不安全路径 |
| `414` | `url_too_long` | 输入超过 4096 字符 |

## GET /api/release

解析公开 GitHub 仓库的最新 Release，或指定 Tag 的 Release。返回字段经过筛选，GitHub Token 永远不会返回给客户端。

### 请求

```http
GET /api/release?url=cli%2Fcli
GET /api/release?url=https%3A%2F%2Fgithub.com%2Fcli%2Fcli%2Freleases%2Ftag%2Fv2.106.0
```

| Query | 必填 | 说明 |
| --- | --- | --- |
| `url` | 是 | `owner/repo`、仓库 URL、Release 页面、Release 下载链接或公开 API 仓库 URL |

### 成功响应

状态码：`200 OK`

```json
{
  "ok": true,
  "release": {
    "owner": "voidcatcn",
    "repo": "void_gh_speed_up",
    "tag": "v1.2.1",
    "name": "v1.2.1 · Secure GitHub Download Accelerator",
    "publishedAt": "2026-11-28T06:54:24.000Z",
    "prerelease": false,
    "htmlUrl": "https://github.com/voidcatcn/void_gh_speed_up/releases/tag/v1.2.1",
    "sourceArchivePaths": {
      "zip": "/github.com/voidcatcn/void_gh_speed_up/archive/refs/tags/v1.2.1.zip",
      "tarGz": "/github.com/voidcatcn/void_gh_speed_up/archive/refs/tags/v1.2.1.tar.gz"
    },
    "assets": [
      {
        "name": "void-gh-speed-up-v1.2.1.zip",
        "size": 170195,
        "downloadCount": 0,
        "contentType": "application/zip",
        "proxyPath": "/github.com/voidcatcn/void_gh_speed_up/releases/download/v1.2.1/void-gh-speed-up-v1.2.1.zip"
      }
    ],
    "truncated": false
  }
}
```

### Release 字段

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `owner` | string | 仓库所有者 |
| `repo` | string | 仓库名 |
| `tag` | string | Release Tag |
| `name` | string | Release 名称 |
| `publishedAt` | string/null | ISO 8601 发布时间 |
| `prerelease` | boolean | 是否预发布 |
| `htmlUrl` | string | GitHub Release 页面 |
| `sourceArchivePaths.zip` | string | GitHub 自动生成的 ZIP 源码归档镜像路径 |
| `sourceArchivePaths.tarGz` | string | GitHub 自动生成的 TAR.GZ 源码归档镜像路径 |
| `assets` | object[] | 最多返回 100 个资产 |
| `assets[].name` | string | 资产文件名 |
| `assets[].size` | integer | 字节大小 |
| `assets[].downloadCount` | integer | GitHub 下载次数 |
| `assets[].contentType` | string/null | GitHub Content-Type |
| `assets[].proxyPath` | string | 公开下载镜像路径 |
| `truncated` | boolean | 是否因 100 个安全上限被截断 |

### 常见错误

| 状态码 | code | 说明 |
| --- | --- | --- |
| `400` | `release_target_required` | 缺少 `url` 参数 |
| `400` | `invalid_release_target` | 不是有效仓库或 Release 目标 |
| `404` | `release_not_found` | 没有公开 Release 或仓库不存在 |
| `429` | `rate_limited` | 客户端触发 Worker 限流 |
| `502` | `github_api_unavailable` | GitHub API 异常 |
| `502` | `release_payload_invalid` | GitHub 返回的 Release 数据不完整 |
| `502` | `release_failed` | Release 解析内部错误 |
| `503` | `github_rate_limited` | GitHub API 配额耗尽 |
| `504` | `github_api_timeout` | GitHub API 超时 |

## POST /api/download-access

检查目标下载大小，并在需要时验证 Cloudflare Turnstile。验证成功后通过 `Set-Cookie` 下发短期通行证，并返回可交给第三方下载器的短期签名 `downloadPath`。

### 请求

```http
POST /api/download-access
Content-Type: application/json
Accept: application/json
```

```json
{
  "url": "/github.com/voidcatcn/void_gh_speed_up/releases/download/v1.2.1/void-gh-speed-up-v1.2.1.zip",
  "turnstileToken": "optional-turnstile-token"
}
```

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `url` | string | 是 | `/github.com/...`、`/https://github.com/...` 或完整 HTTPS GitHub URL；自带查询参数会自动删除；最大 4096 字符 |
| `turnstileToken` | string | 否 | Cloudflare Turnstile 一次性 token，最大 2048 字符；仅在 `captchaRequired=true` 且当前没有有效通行证时需要 |

请求正文必须是 JSON object，且 UTF-8 编码后不超过 8 KiB。未知字段会被忽略。

### 成功响应

状态码：`200 OK`

```json
{
  "ok": true,
  "size": 125829120,
  "captchaRequired": true,
  "verified": false,
  "captchaConfigured": true,
  "thresholdBytes": 52428800,
  "downloadPath": null
}
```

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `ok` | boolean | 固定为 `true` |
| `size` | integer/null | 上游 `Content-Length`；`null` 表示无法确认大小，会要求验证 |
| `captchaRequired` | boolean | 是否需要有效大文件通行证 |
| `verified` | boolean | 当前请求是否已持有有效通行证，或本次 token 验证成功 |
| `captchaConfigured` | boolean | Worker 是否已配置 `TURNSTILE_SECRET_KEY` |
| `thresholdBytes` | integer | 当前生效的验证阈值（字节） |
| `downloadPath` | string/null | 实际下载路径：无需通行证时为规范镜像路径；大文件未验证时为 `null`；验证通过后为 `/__download/<expires>.<hmac>/...` 短期签名路径 |

`captchaRequired=false` 时客户端可直接开始下载。`captchaRequired=true` 且 `verified=false` 时，需要完成 Turnstile 并携带 `turnstileToken` 再次请求。服务端会校验 `siteverify` 返回的 `success`、`action=download`，并在 `hostname` 存在时校验其与当前域名一致。若此时 `captchaConfigured=false`，服务端会 fail closed，不会放行大文件。

验证成功时响应附带：

```http
Set-Cookie: void_download_pass=<expires>.<hmac>; Path=/; Max-Age=900; HttpOnly; SameSite=Lax; Secure
```

通行证使用 `TURNSTILE_SECRET_KEY` 做 HMAC-SHA256 签名，绑定 `CF-Connecting-IP`，有效期 15 分钟。浏览器前端必须使用同源 `credentials` 让 Cookie 生效；`HttpOnly` 表示 JavaScript 无法读取该 Cookie。验证通过时 `downloadPath` 会变为 `/__download/<expires>.<hmac>/...` 签名路径，使用相同 IP 与过期时间，第三方下载器可无需浏览器 Cookie 直接请求该路径。

### 常见错误

| 状态码 | code | 说明 |
| --- | --- | --- |
| `400` | `invalid_json` | 请求正文不是有效 JSON |
| `400` | `invalid_request` | 请求正文必须是 JSON object |
| `400` | `url_required` | 缺少 `url` 或 `url` 过长 |
| `400` | `captcha_token_invalid` | `turnstileToken` 类型或长度不合法 |
| `400` | `not_a_download` | 输入是可下载文件之外的仓库或 Release 页面 |
| `400`/`414` | GitHub 输入校验错误 | 同 `/api/resolve`，如 `host_not_allowed`、`invalid_path`、`url_too_long` |
| `403` | `origin_not_allowed` | 浏览器 Origin 不在 CORS 白名单 |
| `403` | `captcha_failed` | Turnstile `siteverify` 失败、`action` 不是 `download`，或 `hostname` 不匹配 |
| `405` | `method_not_allowed` | 只接受 `POST` 与 `OPTIONS` |
| `413` | `request_too_large` | 请求正文超过 8 KiB |
| `415` | `unsupported_media_type` | Content-Type 不是 `application/json` |
| `429` | `rate_limited` | 与 Release API 共用限流桶并触发限制 |
| `502` | `upstream_rejected` | 上游重定向或主机被安全策略拒绝 |
| `502` | `download_access_failed` | 访问检查内部错误 |
| `503` | `captcha_not_configured` | 服务端尚未配置 Turnstile Secret |
| `503` | `rate_limiter_unavailable` | Worker 限流服务暂时不可用 |

## 下载接口错误

| 状态码 | code | 说明 |
| --- | --- | --- |
| `400` | `source_required` | 旧接口缺少来源 |
| `400` | `not_a_download` | 输入是仓库或 Release 页面 |
| `403` | `origin_not_allowed` | 浏览器 Origin 不在 CORS 白名单 |
| `403` | `captcha_required` | 大于阈值或大小未知，且没有有效通行证；响应含 `X-Captcha-Required: 1` |
| `404` | `upstream_not_found` | GitHub 文件不存在或不可公开访问 |
| `405` | `method_not_allowed` | 不支持的方法 |
| `413` | `download_too_large` | 超过下载大小上限 |
| `416` | `invalid_range` | Range 格式或范围不合法 |
| `416` | `unsupported_range` | 多段 Range 或不受支持的 Range |
| `429` | `rate_limited` | 客户端触发 Worker 限流 |
| `502` | `upstream_error` | GitHub 上游返回异常状态 |
| `502` | `upstream_rejected` | 重定向或主机被安全策略拒绝 |
| `503` | `upstream_rate_limited` | GitHub 上游限流 |

## 通用错误响应

所有 JSON 错误使用以下结构：

```json
{
  "ok": false,
  "error": {
    "code": "host_not_allowed",
    "message": "只允许 github.com、gist.githubusercontent.com 与 api.github.com。"
  }
}
```

错误响应默认使用 `Cache-Control: no-store`。请根据 `error.code` 实现重试和提示逻辑，不要依赖 `message` 的固定文本。

## CORS 与预检

默认只允许同源请求。部署时可通过 `ALLOWED_ORIGINS` 配置逗号分隔的 HTTPS Origin。

下载镜像的预检响应：

```http
Access-Control-Allow-Methods: GET, HEAD, OPTIONS
Access-Control-Allow-Headers: Range, If-None-Match, If-Modified-Since, If-Range, Accept
Access-Control-Max-Age: 86400
```

`/api/download-access` 的预检响应：

```http
Access-Control-Allow-Methods: POST, OPTIONS
Access-Control-Allow-Headers: Content-Type, Accept
Access-Control-Max-Age: 86400
```

跨域客户端可读取以下响应头：

```text
Content-Length, Content-Range, Accept-Ranges, ETag,
CF-Cache-Status, X-GH-Proxy-Cache, X-Captcha-Required, X-Request-Id
```

## 限流

默认配置位于 Wrangler：

| 范围 | 限制 |
| --- | --- |
| 下载镜像 | 60 请求 / IP / 60 秒 |
| `/api/release` 与 `/api/download-access` | 30 请求 / IP / 60 秒（共用桶） |

超过限制返回 `429` 和 `Retry-After: 60`：

```json
{
  "ok": false,
  "error": {
    "code": "rate_limited",
    "message": "请求过于频繁，请稍后重试。"
  }
}
```

`/api/health` 和 `/api/resolve` 不单独调用下载或 Release 限流器。

## 不支持的能力

- 私有仓库下载
- GitHub 写操作、上传、删除或任意 API
- 任意第三方主机代理
- 携带账号密码、自定义端口或客户端 Authorization 的下载
- 多段 Range
- 非 HTTPS 上游
- 绕过 Turnstile 或伪造 `void_download_pass` 通行证
- 关闭安全检查的“直通模式”

## OpenAPI

JSON API 的 OpenAPI 3.1 定义：

```text
/openapi.json
```

本地文件：[`public/openapi.json`](../public/openapi.json)
