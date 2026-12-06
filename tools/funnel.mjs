// dsh-xiom: put the two links that matter at the top of both READMEs.
// The README is the only page a plugin-list visitor ever reads. If it does not
// say what this needs to be useful and where the rest is, the visit is wasted.
import { readFileSync, writeFileSync } from 'node:fs'

const root = 'C:/Users/16400/dsh-xiom'
const read = (p) => readFileSync(`${root}/${p}`, 'utf8')
const write = (p, s) => {
  writeFileSync(`${root}/${p}`, s)
  console.log(`OK ${p} bytes=${Buffer.byteLength(s)}`)
}
const must = (hay, needle, what) => {
  if (!hay.includes(needle)) {
    console.error(`MISS ${what}`)
    process.exit(1)
  }
}

const SITE = 'https://junagent.github.io/xiom/'
const BUY = 'https://junagent.github.io/xiom/buy/'
const GUIDE = 'https://junagent.github.io/xiom/guide/'

// ---- README.md ----
let en = read('README.md')
if (!en.includes('junagent.github.io/xiom')) {
  must(en, '\n## ', 'README.md needs at least one section heading')
  const intro = [
    '> **These tools read a gateway that has to exist first.** XIOM is a Windows',
    '> desktop app that turns the model access already on your machine — accounts you',
    '> signed into, plus API keys you pasted in — into one local',
    '> OpenAI / Anthropic-compatible endpoint on `127.0.0.1:8326`. Install it, start it,',
    '> and these tools have something to report.',
    '>',
    `> [Download XIOM](${SITE}) · [Configuration guides](${GUIDE}) · [Pro / pricing](${BUY})`,
    '',
    '',
  ].join('\n')
  en = en.replace('\n## ', `\n${intro}## `)
  write('README.md', en)
} else {
  console.log('SKIP README.md (already links out)')
}

// ---- README.zh.md ----
let zh = read('README.zh.md')
if (!zh.includes('junagent.github.io/xiom')) {
  must(zh, '\n## ', 'README.zh.md needs at least one section heading')
  const intro = [
    '> **这两个工具读的是一个必须先存在的网关。** XIOM 是个 Windows 桌面程序，把你机器上',
    '> 已有的模型入口 —— 已登录的账号，加上你自己粘进去的 API Key —— 汇成一个本地的',
    '> OpenAI / Anthropic 兼容端点 `127.0.0.1:8326`。装上、开着，这两个工具才有东西可读。',
    '>',
    `> [下载 XIOM](${SITE}) · [配置指南](${GUIDE}) · [Pro 与价格](${BUY})`,
    '',
    '',
  ].join('\n')
  zh = zh.replace('\n## ', `\n${intro}## `)
  write('README.zh.md', zh)
} else {
  console.log('SKIP README.zh.md (already links out)')
}
console.log('done')
