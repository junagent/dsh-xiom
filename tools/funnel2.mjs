// Fix the funnel block: the first attempt duplicated the intro prose and landed
// below the bullets. Replace it with one compact link line under the tagline.
import { readFileSync, writeFileSync } from 'node:fs'

const root = 'C:/Users/16400/dsh-xiom'
const read = (p) => readFileSync(`${root}/${p}`, 'utf8')
const write = (p, s) => {
  writeFileSync(`${root}/${p}`, s)
  console.log(`OK ${p} bytes=${Buffer.byteLength(s)}`)
}

const SITE = 'https://junagent.github.io/xiom/'
const GUIDE = 'https://junagent.github.io/xiom/guide/'
const BUY = 'https://junagent.github.io/xiom/buy/'

// ---------- README.md ----------
let en = read('README.md')

const enBlock = [
  '',
  '> **These tools read a gateway that has to exist first.** XIOM is a Windows',
  '> desktop app that turns the model access already on your machine — accounts you',
  '> signed into, plus API keys you pasted in — into one local',
  '> OpenAI / Anthropic-compatible endpoint on `127.0.0.1:8326`. Install it, start it,',
  '> and these tools have something to report.',
  '>',
  `> [Download XIOM](${SITE}) · [Configuration guides](${GUIDE}) · [Pro / pricing](${BUY})`,
  '',
].join('\n')

if (!en.includes(enBlock)) {
  console.error('MISS README.md enBlock')
  process.exit(1)
}
en = en.replace(enBlock, '')

const enLine = `\n**[Download XIOM](${SITE})** · [Configuration guides](${GUIDE}) · [Pro / pricing](${BUY}) — these tools read the gateway it runs.\n`
const enAnchor = 'whether the gateway is still up.\n'
if (!en.includes(enAnchor)) {
  console.error('MISS README.md anchor')
  process.exit(1)
}
en = en.replace(enAnchor, `${enAnchor}${enLine}`)
write('README.md', en)

// ---------- README.zh.md ----------
let zh = read('README.zh.md')

const zhBlock = [
  '',
  '> **这两个工具读的是一个必须先存在的网关。** XIOM 是个 Windows 桌面程序，把你机器上',
  '> 已有的模型入口 —— 已登录的账号，加上你自己粘进去的 API Key —— 汇成一个本地的',
  '> OpenAI / Anthropic 兼容端点 `127.0.0.1:8326`。装上、开着，这两个工具才有东西可读。',
  '>',
  `> [下载 XIOM](${SITE}) · [配置指南](${GUIDE}) · [Pro 与价格](${BUY})`,
  '',
].join('\n')

if (!zh.includes(zhBlock)) {
  console.error('MISS README.zh.md zhBlock')
  process.exit(1)
}
zh = zh.replace(zhBlock, '')

const zhLine = `\n**[下载 XIOM](${SITE})** · [配置指南](${GUIDE}) · [Pro 与价格](${BUY}) —— 这两个工具读的就是它跑起来的网关。\n`
const zhAnchor = '网关是不是还活着。\n'
if (!zh.includes(zhAnchor)) {
  console.error('MISS README.zh.md anchor')
  process.exit(1)
}
zh = zh.replace(zhAnchor, `${zhAnchor}${zhLine}`)
write('README.zh.md', zh)

console.log('done')
