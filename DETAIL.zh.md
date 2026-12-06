# XIOM 网关

让 agent 看见本机 XIOM 网关的真实状态，而不是靠猜。

## 为什么需要它

本机跑一个模型网关时，出错现场通常长这样：客户端报一句 `502`，或者模型名被拒，或者请求一直转圈。这三件事的原因完全不同 ——

- 网关没起来
- 某个上游渠道熔断了
- 模型名根本不存在
- 客户端地址填错了

XIOM 自己的界面里全都写清楚了：每个渠道的失败次数、剩余冷却时间、最后一次错误原文，每个模型的调用成败、首字延迟、是否支持工具调用。问题是 agent 看不见这些，只能反复试。

这个插件把这两份信息接成两个工具。

## `xiom_gateway_status`

读 `GET /health`，返回：

| 字段 | 含义 |
| --- | --- |
| `reachable` | 网关是否应答 |
| `listen` | 监听在哪个 host / port |
| `channels` | 每个上游渠道的 `fails` / `models` / `coolingForMs` / `lastError` |
| `coolingChannels` | 只保留正在冷却的渠道，省得 agent 自己筛 |
| `limits` | 密钥数、最大并发、当前在飞 |
| `timeouts` | 首字 / 流式空闲 / 非流式 / 总时长四组超时 |

`/health` 不需要密钥，所以这个工具在任何情况下都能用。

## `xiom_models`

读 `%APPDATA%\XIOM\xiom\catalog.json`，返回：

| 字段 | 含义 |
| --- | --- |
| `total` / `healthy` / `cooling` | 模型总数、健康数、冷却中数量 |
| `models[].id` | 模型 id，客户端请求时 `model` 字段要写这个 |
| `models[].channel` | 来自哪个渠道 |
| `models[].okCount` / `failCount` | 历史成功 / 失败次数 |
| `models[].ttfbMs` | 最近一次首字延迟 |
| `models[].supportsTools` | 探测结果：`true` 支持工具调用，`false` 不支持，`null` 还没测出来 |
| `models[].reasoningOnly` | 只输出推理内容 |
| `models[].hidden` | XIOM 界面上被隐藏（通常是探测失败自动隐藏） |

参数：`query`（子串过滤，大小写不敏感）、`healthyOnly`（只看健康）、`limit`（默认 60，上限 500）。

**不要求 XIOM 在运行** —— 只读磁盘。所以即使网关挂了，也能先看清有哪些模型。

## 典型用法

**模型名被拒时**

```
agent → xiom_models({ query: "glm" })
```

看到真实存在的 `buddy:glm-5.3`、`trae:glm-5.3-flash`、`codearts:glm-5.3`，而不是猜一个 `glm-5`。

**调用失败时**

```
agent → xiom_gateway_status({})
```

如果返回 `coolingChannels: [{ name: "codearts", coolingForMs: 420000, lastError: "no answer within 12s" }]`，就知道是渠道冷却，不是自己写错了。

**选模型前**

```
agent → xiom_models({ healthyOnly: true, limit: 10 })
```

只拿健康的、有成功记录的模型，避免挑到一个从没应答过的名字。

## 配置

```yaml
- insert:
    - id: xiom
      name: dsh-xiom
      config:
        baseUrl: http://127.0.0.1:8326
        dataDir: C:\Users\me\AppData\Roaming\XIOM\xiom
        timeoutMs: 4000
```

三个字段都可省略。`dataDir` 在便携版上要指到 `<exe 目录>\XIOM-data\xiom`。

## 边界

- 只读。不启动、不配置、不重启 XIOM，不发任何模型请求，不改任何文件。
- 不出本机。只访问 `127.0.0.1` 与本机文件。
- 不需要密钥。这是刻意的：`/v1/models` 要密钥，工具就不能依赖它。
- 网关没跑时明确回「没应答」，不抛异常。

## 附带的 CLI：wire-dsh

面板里两个工具是只读的，只回答「网关活着吗、在服务哪些模型」。
`scripts/wire-dsh.mjs` 做另一件事：把 XIOM 的 catalog.json 变成一段可粘贴的
`providers.xiom` 配置，供 DSH profile 使用。

- `node scripts/wire-dsh.mjs` 打印配置块（按成功次数排序，默认只列当前可用、未被隐藏、
  未熔断的模型）。
- `--check` 读 profile 里的 `cordis.patch.yml`，报告是否已接、列了几个模型、目录里
  有几个可用模型没被列进去。
- `--all` 连隐藏与熔断中的一起列；`--limit N` 截断；`--json` 输出机器可读结果。

它不写 profile。写配置这件事留给人：脚本看不到文件其余部分，改坏了没人能回滚。
