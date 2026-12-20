# @sqmxhd/dsh-web-auth

[GitHub](https://github.com/sqmxhd/dsh-web-auth) · [Upstream](https://github.com/GDWhisper/dsh-web-startup-auth)

**中文** | [English](README.en.md)


[DSH（DeepSeek Harness）](https://github.com/deepseek-ai/deepseek-harness)远程 Web 启动 + 用户名/密码认证插件。

本分支按实例隔离会话 Cookie。通过 npm 安装 `dsh plugin --profile web add @sqmxhd/dsh-web-auth@latest`。请勿与上游版本同时启用。

![Login](https://raw.githubusercontent.com/sqmxhd/dsh-web-auth/main/docs/login-page.png)

## 安装

```sh
git clone https://github.com/sqmxhd/dsh-web-auth.git
cd dsh-web-auth
npm ci
npm run build
dsh plugin --profile web add .
```

更新时在此目录执行 `git pull --ff-only`、`npm ci`、`npm run build`，然后重启 DSH Web。镜像内置版本请通过重新构建镜像升级。

## 使用

1. 浏览器访问 `http://<主机IP>:<端口>/`（在本机则用 `http://127.0.0.1:<端口>/`，无需登录）。IPv6 地址在 URL 中必须加方括号：`http://[<IPv6地址>]:<端口>/`。注意：`--host ::` 启动时终端只打印回环 URL（上游的 LAN 地址推导只枚举 IPv4），局域网 IPv6 地址请用上面的形式手动拼接；打印的回环 URL 固定是 `http://127.0.0.1:<端口>/`（上游硬编码），`bindv6only=1` 的系统上 `::` 是纯 IPv6 套接字、它不通，本机请用 `http://[::1]:<端口>/`。
2. 远程访问首次会跳转到 `/login`，显示"设置管理员账号密码"注册表单。
3. 注册成功后自动登录并进入主界面；之后访问需登录。
4. 退出登录 / 修改用户名 / 修改密码 / 调整会话有效期 / 开关拼图验证：打开主界面**设置面板 → 认证**标签页（同时也是一个独立入口，`/api/auth/logout` 清除会话 cookie）。页底「插件信息」可查看当前插件版本，并通过 GitHub 图标/名称跳转到仓库。

**如果需要在本地设置账号密码**（本机默认免登录，界面不会自动跳登录页）：

1. 浏览器打开 `http://127.0.0.1:<端口>/login` —— 未注册时该页直接显示注册表单。
2. 或进**设置面板 → 认证**，页顶「尚未设置管理员账号」处点「前往设置管理员账号」。

注册后本机仍免登录；想让本机也要登录，到**认证 → 登录要求**打开「本机登录校验」（需先有账号）。开关打开后本机也要走 `/login`（页面会立即跳过去），登录后认证页才会显示「当前登录」和退出登录入口。

凭据与会话密钥保存在 `$DSH_HOME/web-auth.json`（`$DSH_HOME` 未设置时即 `~/.dsh/web-auth.json`，与 dsh 自身数据同目录；可用环境变量 `DSH_WEB_AUTH_FILE` 覆盖整个路径）：

- 密码使用 **scrypt**（随机盐，64 字节）散列存储，不保存明文。
- 会话 cookie 用随机生成的密钥做 **HMAC-SHA256** 签名，防伪造。有效期档位（`sessionMaxAgeDays`，默认 14）也存在这个文件里，可在设置面板调节；调整只对新签发的会话生效。
- **忘记密码**：在服务器本机执行 `dsh --profile web auth-reset`，交互式设置新密码（或 `dsh --profile web auth-reset --password <新密码>` 非交互）。重置会**轮换会话密钥，所有已登录的浏览器都需要重新登录一次**。
- **修改用户名 / 修复含控制字符的用户名**：`dsh --profile web auth-reset --username <新用户名>`（可与 `--password` 同用）。同样轮换会话密钥。用户名在注册/登录/修改时统一剥除 C0 控制字符（0x00–0x1F）与 DEL（0x7F）——旧版本若已把含 DEL 的用户名原样存盘，用它即可修复。
- 兜底方案：删除凭据文件（`$DSH_HOME/web-auth.json`，默认 `~/.dsh/web-auth.json`）并重启，即可重新注册。这只影响登录状态——已登录的浏览器需要再登录一次，**不会删除任何会话记录或历史数据**（它们存在 `~/.dsh/sessions/` 等位置，与本文件无关）。
- **`auth-reset` 不能用来首次创建账号**：它要求已有凭据，否则报「尚未注册管理员账号，无需重置」。首次只能用上面的注册页。

## 安全说明

- 本插件提供认证，但不提供传输加密。明文 HTTP 下凭据与流量可被同一网络中的抓包者看到，**建议仅在可信内网使用**，或在前面部署 HTTPS 反向代理；dsh 0.2.1 起也可用 `--tls-cert`/`--tls-key` 直连 HTTPS——此时会话 cookie 与补发的原生 cookie 自动携带 `; Secure`（低于 0.2.1 的 dsh 无此能力，使用时会明确报错提示需要 dsh ≥ 0.2.1）。
- 会话有效期默认 14 天，可在设置面板「认证」标签页调节（3/7/14/30/60/90/180 天档位，持久化于凭据文件）；调整只影响新签发的会话，已登录的会话保持签发时的有效期。
- 密码散列使用 Node 内置 `crypto.scryptSync`，无第三方依赖。
- **会话不可服务端撤销**：`dsh_sid` 是自包含签名 cookie，`/api/auth/logout` 只清除浏览器一侧的 cookie。cookie 一旦泄露（如明文 HTTP 下被嗅探），在有效期内无法单独吊销（上限即设置面板所选的会话有效期档位）。**例外**：`dsh --profile web auth-reset`、设置面板的「修改密码」与「修改用户名」都会**轮换会话密钥**，一次性让所有已登录的浏览器重新登录（操作者自己的当前会话由服务端重新签发，保持登录）。
- **首次注册窗口**：凭据未设置时任何访问者都可注册为管理员。**在把服务暴露到不可信网络之前**请先完成首次注册。
- **登录防护**：登录失败按客户端 IP 限速——连续 5 次失败锁定 30 秒（纯内存、无持久化）；注册要求密码至少 8 个字符。限速覆盖 `/api/auth/login`、`/api/auth/change-password` 与 `/api/auth/change-username`（旧密码/当前密码错误同样计次）。如需更严格防护请在反向代理层增加通用限速。
- **API 会话闸门双层防护**：所有受保护路由在注册层默认拒绝（未认证导航 302 登录页、其余 401）；共享 API 另有一道挂在上游官方 `connection/request` 扩展点上的会话闸门。两层互为保险：上游接口变化导致其中一层失效时，另一层仍保证**只有可撤销的会话（或真本机回环）能访问 API**——30 天不可单独吊销的上游原生 cookie 永远不能单独作为 API 凭据。宿主声明 `anonymous` 的 handler/upgrade 路由不在闸门范围内（凭据由该路由自身校验，这是宿主的公开扩展点）；登录墙本身不受影响——SPA 入口 `/`、`/index.html` 与 `/plugins/*` 仍要求会话（dist 里的公开构建产物如 `/favicon.svg` 按基线保持匿名），启动打印的 token URL 不会成为旁路。
- **凭据文件权限**：`$DSH_HOME/web-auth.json`（默认 `~/.dsh/web-auth.json`；含密码哈希与会话签名密钥）以 `0600` 保存，目录以 `0700` 创建；插件启动时会自动修复旧版本遗留的过宽权限。
- **`--trusted-host`**：该参数透传给上游 dsh 的 Host 信任围栏（`connection` 的 `trustedHosts`），**不参与本插件认证判断**——远程客户端一律需要有效会话，不存在"受信主机免登录"。
- **反向代理（nginx 等）部署**：可以放心的做法是 dsh 只监听 `127.0.0.1`，由代理做 SSL 卸载并转发。此时**代理必须转发真实 `Host`**（nginx 默认即为 `proxy_set_header Host $host;`，配上 `--trusted-host <域名>` 让 DSH 自身的 Host 围栏放行）；认证通过后插件按**请求的真实 `Host`（公网域名）**补发上游原生浏览器 cookie，上游闸门据此放行。反之，若代理把 `Host` 写死成 `127.0.0.1`，插件会认为请求来自本机从而**放行全部流量、不做认证**——不要这样配置。`X-Forwarded-For` 不被采信（客户端可伪造），信任判定只看 TCP 对端地址与 `Host`。
- **上游兼容层（dsh 0.1.7 基线）**：dsh rc.8–0.1.1 时代，DSH 前端用**浏览器地址栏 hostname** 判定 `connection.isLoopback`，远程浏览器下的 settings mirror 走内存模式、插件配置卡片与 Models 页不可用；本插件当时通过 `webServer.tapIndex` 注入脚本在 connection 激活瞬间把该标志覆盖为恒 `true`。0.1.2 上游引入真实 cookie 认证后**能进 UI**，但 settings mirror 仍按同一标志判定——LAN 浏览器依旧得到从不读 host 的 `memory` mirror，设置面板的 Models（提供方目录）会报 "settings are unavailable in this browser"。直接恢复旧的 getter 覆盖会破坏 web boot（A/B 实测 26 个前端插件 pending），因此 0.1.2 起改用**注入 `window.__DSH_TRANSPORT__ = { ownsHost: true }`**：connection client 构造时据此把 `isLoopback` 报为 `true`（api/rpc 字段缺省时安全回退，且不重写 cordis 服务），LAN 与回环浏览器的全部设置面（含 Models）都正常渲染。当前保留的浏览器侧 shim：该 transport hook 与 `crypto.randomUUID` polyfill（明文 HTTP 非安全上下文所需）。

## 开发

```sh
npm install
npm run typecheck   # tsc --noEmit
npm test            # vitest
npm run build       # tsc -p tsconfig.json + tsdown，产物输出到 lib/
```

- `tsc` 编译 node 侧源码（`src/*.ts`）与类型声明到 `lib/`、`lib/types/`。
- `tsdown` 把前端插件（`src/client/index.tsx`）打包成浏览器 bundle `lib/client.js`（`window.__ModuleLoader__.load` 注册格式）。改前端代码后必须重新构建，profile 里 `link:` 安装会自动加载新产物。
- 前端插件依赖的 `@deepseek-ai/dsh-client-*` 包只用于类型与构建，运行时由 DSH 前端模块表提供。

## 许可证

[MIT](./LICENSE)
