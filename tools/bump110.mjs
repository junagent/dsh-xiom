// Bump dsh-xiom to 1.1.0: ship the wire-dsh CLI and document it.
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

// ---- package.json ----
const pkg = JSON.parse(read('package.json'))
pkg.version = '1.1.0'
pkg.bin = { 'wire-dsh': './scripts/wire-dsh.mjs' }
pkg.files = [
  'index.js',
  'cordis.patch.yml',
  'scripts/wire-dsh.mjs',
  'locale/*.json',
  'README.md',
  'README.zh.md',
  'DETAIL.zh.md',
  'icon.png',
  'LICENSE',
]
pkg.scripts = {
  wire: 'node scripts/wire-dsh.mjs',
  'wire:check': 'node scripts/wire-dsh.mjs --check',
}
write('package.json', `${JSON.stringify(pkg, null, 2)}\n`)

// ---- README.md ----
let en = read('README.md')
must(en, '## Install', 'README.md install anchor')
const enSection = [
  '## Wire DSH to the gateway',
  '',
  'The two tools tell the agent what XIOM is serving. This repo also ships a small',
  'CLI that turns the same catalog into a provider block for your DSH profile, so the',
  'model list in that profile stops being a list someone typed once.',
  '',
  '```bash',
  'node scripts/wire-dsh.mjs             # print the providers.xiom block',
  'node scripts/wire-dsh.mjs --check      # is my profile wired, and how stale is it?',
  'node scripts/wire-dsh.mjs --limit 20   # keep the block short',
  '```',
  '',
  '`--check` reads your profile patch (`$DSH_PROFILE_DIR`, default',
  '`~/.dsh/profiles/desktop`) and reports whether `providers.xiom` is declared, how',
  'many models it lists, and how many models XIOM serves right now that the profile',
  'does not mention. On a machine where XIOM is running and the profile was wired by',
  'hand weeks ago, that last number is the useful one.',
  '',
  "The script never writes to your profile. Paste the block yourself: editing another",
  "program's live config from a script that cannot see the rest of the file is how",
  'profiles break.',
  '',
  '',
].join('\n')
en = en.replace('## Install', `${enSection}## Install`)
write('README.md', en)

// ---- README.zh.md ----
let zh = read('README.zh.md')
must(zh, '## 安装', 'README.zh.md install anchor')
const zhSection = [
  '## 把 DSH 接到网关上',
  '',
  '两个工具告诉 agent XIOM 正在服务哪些模型。这个仓库还带一个小 CLI，把同一份目录',
  '变成 DSH profile 里的 provider 块 —— 那个 profile 里的模型列表不再是人手抄一次',
  '就再也不管的清单。',
  '',
  '```bash',
  'node scripts/wire-dsh.mjs             # 打印 providers.xiom 块',
  'node scripts/wire-dsh.mjs --check      # 我的 profile 接了吗？过时多少？',
  'node scripts/wire-dsh.mjs --limit 20   # 只列前 20 个',
  '```',
  '',
  '`--check` 读你的 profile patch（`$DSH_PROFILE_DIR`，默认 `~/.dsh/profiles/desktop`），',
  '报告 `providers.xiom` 有没有声明、列了几个模型、以及 XIOM 现在能服务但 profile 里',
  '没提的模型还有几个。在「XIOM 在跑、profile 是几周前手配的」那种机器上，最后一个',
  '数字才是有用的。',
  '',
  '脚本从不写你的 profile。块自己粘 —— 一个看不见文件其余部分的脚本去改另一个程序的',
  '活配置，就是 profile 被搞坏的方式。',
  '',
  '',
].join('\n')
zh = zh.replace('## 安装', `${zhSection}## 安装`)
write('README.zh.md', zh)

// ---- DETAIL.zh.md ----
let detail = read('DETAIL.zh.md')
if (!detail.includes('wire-dsh')) {
  const add = [
    '',
    '## 附带的 CLI：wire-dsh',
    '',
    '面板里两个工具是只读的，只回答「网关活着吗、在服务哪些模型」。',
    '`scripts/wire-dsh.mjs` 做另一件事：把 XIOM 的 catalog.json 变成一段可粘贴的',
    '`providers.xiom` 配置，供 DSH profile 使用。',
    '',
    '- `node scripts/wire-dsh.mjs` 打印配置块（按成功次数排序，默认只列当前可用、未被隐藏、',
    '  未熔断的模型）。',
    '- `--check` 读 profile 里的 `cordis.patch.yml`，报告是否已接、列了几个模型、目录里',
    '  有几个可用模型没被列进去。',
    '- `--all` 连隐藏与熔断中的一起列；`--limit N` 截断；`--json` 输出机器可读结果。',
    '',
    '它不写 profile。写配置这件事留给人：脚本看不到文件其余部分，改坏了没人能回滚。',
    '',
  ].join('\n')
  detail = `${detail.trimEnd()}\n${add}`
}
write('DETAIL.zh.md', detail)
console.log('done')
