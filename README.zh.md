# dsh-xiom

让 agent 看见本机的 **XIOM 网关**：现在在服务哪些模型、哪些渠道正在冷却、网关是不是还活着。

**[下载 XIOM](https://junagent.github.io/xiom/)** · [配置指南](https://junagent.github.io/xiom/guide/) · [Pro 与价格](https://junagent.github.io/xiom/buy/) —— 这两个工具读的就是它跑起来的网关。

XIOM 是一个 Windows 桌面程序，把本机已经登录好的模型入口和自填的 API Key 汇成一个本地 OpenAI / Anthropic 兼容端点（默认 `http://127.0.0.1:8326`）。它自己维护一份模型目录 `catalog.json`，记录每个模型的调用成败、首字延迟、是否支持工具调用、是否正在熔断冷却。

平时这些信息只在 XIOM 的界面里。装上这个插件后，agent 可以直接问：

- 「网关还活着吗？哪个渠道在冷却？」
- 「现在到底有哪些模型可用？哪些支持工具调用？」
- 「刚才那次调用为什么失败 —— 是网关挂了、渠道冷却了，还是名字写错了？」

## 它提供两个工具

### `xiom_gateway_status`

读 XIOM 网关的 `/health`，回答：

- 网关是否可达，监听在哪个 host / port
- 每个上游渠道的失败次数、受影响模型数、剩余冷却时间、最后一次错误原文
- 密钥数量、最大并发、当前在飞请求数
- 四组超时（首字 / 流式空闲 / 非流式 / 总时长）

用途：把「网关没起来」「这个渠道在冷却」「客户端地址填错了」三种情况区分开。

### `xiom_models`

读 XIOM 写在磁盘上的 `catalog.json`，回答：

- 一共有多少模型，多少健康、多少冷却中
- 每个模型的 id、所属渠道、成功 / 失败次数、首字延迟
- 是否被探测为支持工具调用、是否只输出推理内容、是否被隐藏
- 支持 `query` 子串过滤、`healthyOnly` 只看健康、`limit` 限制条数

用途：选模型名前先看真实存在的名字；模型名被拒时看看到底有哪些。

这个工具**不要求 XIOM 正在运行** —— 它只读磁盘上的目录文件。

## 把 DSH 接到网关上

两个工具告诉 agent XIOM 正在服务哪些模型。这个仓库还带一个小 CLI，把同一份目录
变成 DSH profile 里的 provider 块 —— 那个 profile 里的模型列表不再是人手抄一次
就再也不管的清单。

```bash
node scripts/wire-dsh.mjs             # 打印 providers.xiom 块
node scripts/wire-dsh.mjs --check      # 我的 profile 接了吗？过时多少？
node scripts/wire-dsh.mjs --limit 20   # 只列前 20 个
```

`--check` 读你的 profile patch（`$DSH_PROFILE_DIR`，默认 `~/.dsh/profiles/desktop`），
报告 `providers.xiom` 有没有声明、列了几个模型、以及 XIOM 现在能服务但 profile 里
没提的模型还有几个。在「XIOM 在跑、profile 是几周前手配的」那种机器上，最后一个
数字才是有用的。

脚本从不写你的 profile。块自己粘 —— 一个看不见文件其余部分的脚本去改另一个程序的
活配置，就是 profile 被搞坏的方式。

## 安装

### 从本地目录

```bash
dsh plugin install C:\path\to\dsh-xiom
```

### 或者手动加进 profile

把目录放进 `%USERPROFILE%\.dsh\profiles\desktop\node_modules\` 下，再在 `cordis.patch.yml` 里加：

```yaml
- insert:
    - id: xiom
      name: dsh-xiom
```

## 配置

三个可选字段，写在 bundle 条目的 `config:` 下：

| 字段 | 默认值 | 说明 |
| --- | --- | --- |
| `baseUrl` | `http://127.0.0.1:8326` | 网关地址。改了端口就改这里 |
| `dataDir` | `%APPDATA%\XIOM\xiom` | `catalog.json` 所在目录。便携版是 `<exe 目录>\XIOM-data\xiom` |
| `timeoutMs` | `4000` | 请求 `/health` 的超时 |

```yaml
- insert:
    - id: xiom
      name: dsh-xiom
      config:
        baseUrl: http://127.0.0.1:8326
        dataDir: C:\Users\me\AppData\Roaming\XIOM\xiom
```

## 边界

- 只读。不启动、不配置、不重启 XIOM，也不发任何模型请求。
- 不出本机。两个工具都只访问 `127.0.0.1` 和本机文件。
- 不需要密钥。`/health` 是公开的；`/v1/models` 要密钥，所以这里改读 `catalog.json`。
- XIOM 不在跑时，`xiom_gateway_status` 会明确回「没应答」而不是抛异常。

## 许可

MIT。XIOM 本身也是 MIT，见 https://github.com/junagent/xiom
