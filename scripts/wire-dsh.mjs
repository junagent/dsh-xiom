#!/usr/bin/env node
/**
 * wire-dsh — print (or check) the DSH provider block that points at your XIOM gateway.
 *
 * DSH reads model providers from the profile's `cordis.patch.yml`. XIOM knows
 * which models it is actually serving — that list lives in its catalog.json, not
 * in a README someone copied a year ago. This script turns the live catalog into
 * a `providers.xiom` block you can paste into your profile, and `--check` tells
 * you whether the profile you have is already wired and how stale it is.
 *
 * It never writes to your profile. Editing another program's live config from a
 * script that cannot see the rest of the file is how profiles get broken; the
 * paste is one keystroke, and you can see what you are pasting.
 *
 *   node scripts/wire-dsh.mjs                  # print the block
 *   node scripts/wire-dsh.mjs --check          # is my profile wired, and is it current?
 *   node scripts/wire-dsh.mjs --all            # include cooling / never-ok models
 *   node scripts/wire-dsh.mjs --limit 40       # keep the block short
 *
 * Flags: --data-dir <path>  --gateway <url>  --profile-dir <path>  --json
 */

import { readFileSync, existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const DEFAULT_GATEWAY = 'http://127.0.0.1:8326'
const PROVIDER_ID = 'xiom'

function arg(name, fallback = null) {
  const i = process.argv.indexOf(name)
  if (i === -1) return fallback
  const v = process.argv[i + 1]
  return v === undefined || v.startsWith('--') ? fallback : v
}
const flag = (name) => process.argv.includes(name)

function dataDir() {
  const given = arg('--data-dir')
  if (given !== null) return given
  const appData = process.env.APPDATA
  if (typeof appData === 'string' && appData !== '') return join(appData, 'XIOM', 'xiom')
  return join(homedir(), '.config', 'XIOM', 'xiom')
}

function profileDir() {
  const given = arg('--profile-dir')
  if (given !== null) return given
  const env = process.env.DSH_PROFILE_DIR
  if (typeof env === 'string' && env !== '') return env
  return join(homedir(), '.dsh', 'profiles', 'desktop')
}

function gatewayUrl() {
  const raw = arg('--gateway', DEFAULT_GATEWAY)
  return raw.replace(/\/+$/u, '')
}

/** XIOM's catalog.json: one entry per model id it has tried. */
function loadModels(dir) {
  const file = join(dir, 'catalog.json')
  if (!existsSync(file)) return { file, models: [], error: `not found: ${file}` }
  let doc
  try {
    doc = JSON.parse(readFileSync(file, 'utf8'))
  } catch (error) {
    return { file, models: [], error: `${file} is not valid JSON (${error.message})` }
  }
  const raw = doc?.models
  if (raw === null || typeof raw !== 'object') return { file, models: [], error: `${file} has no models object` }
  const now = Date.now()
  const models = Object.values(raw).map((entry) => ({
    id: String(entry?.id ?? ''),
    channel: String(entry?.channel ?? ''),
    okCount: Number(entry?.okCount ?? 0),
    hidden: entry?.hidden === true,
    cooling: Number(entry?.coolingUntil ?? 0) > now,
    ttfbMs: entry?.ttfbMs === null || entry?.ttfbMs === undefined ? null : Number(entry.ttfbMs),
    supportsTools: entry?.supportsTools === true,
  })).filter((m) => m.id !== '')
  return { file, models, error: null }
}

const yamlScalar = (value) => (/^[A-Za-z0-9_.:\/-]+$/u.test(value) ? value : JSON.stringify(value))

function buildBlock(models, options) {
  const lines = [
    `      ${PROVIDER_ID}:`,
    '        displayName: XIOM',
    '        apiKeyEnv: XIOM_API_KEY',
    '        api: openai-responses',
    `        baseURL: ${options.gateway}/v1`,
    '        models:',
  ]
  for (const model of models) {
    lines.push(`          - id: ${yamlScalar(model.id)}`)
    lines.push(`            name: ${yamlScalar(`${model.id} (${model.channel || 'xiom'})`)}`)
  }
  return lines.join('\n')
}

function countWiredModels(patchText) {
  // Cheap structural read, not a YAML parse: find `providers:` then a `xiom:`
  // key beneath it, then count `- id:` lines until the block dedents back to
  // the same level as `xiom:`.
  const lines = patchText.split('\n')
  const start = lines.findIndex((line) => /^\s+providers:\s*$/u.test(line))
  if (start === -1) return { wired: false, models: 0, providerLine: -1 }
  const providersIndent = lines[start].match(/^\s*/u)[0].length
  let providerLine = -1
  for (let i = start + 1; i < lines.length; i += 1) {
    const line = lines[i]
    if (line.trim() === '') continue
    const indent = line.match(/^\s*/u)[0].length
    if (indent <= providersIndent) break
    if (new RegExp(`^\\s{${indent}}${PROVIDER_ID}:\\s*$`, 'u').test(line)) {
      providerLine = i
      break
    }
  }
  if (providerLine === -1) return { wired: false, models: 0, providerLine: -1 }
  const providerIndent = lines[providerLine].match(/^\s*/u)[0].length
  let models = 0
  for (let i = providerLine + 1; i < lines.length; i += 1) {
    const line = lines[i]
    if (line.trim() === '') continue
    const indent = line.match(/^\s*/u)[0].length
    if (indent <= providerIndent) break
    if (/^\s+-\s+id:/u.test(line)) models += 1
  }
  return { wired: true, models, providerLine: providerLine + 1 }
}

const catalog = loadModels(dataDir())
const gateway = gatewayUrl()
const profile = profileDir()
const patchFile = join(profile, 'cordis.patch.yml')

if (catalog.error !== null) {
  console.error(`[wire-dsh] cannot read XIOM's catalog — ${catalog.error}`)
  console.error('[wire-dsh] run XIOM once so it writes catalog.json, or pass --data-dir <path>')
  process.exit(2)
}

const all = catalog.models
const usable = flag('--all')
  ? all
  : all.filter((m) => !m.hidden && !m.cooling && m.okCount > 0)
const rawLimit = Number(arg('--limit', '0'))
const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.round(rawLimit) : 0
const picked = (limit > 0 ? usable.slice(0, limit) : usable)
  .slice()
  .sort((a, b) => b.okCount - a.okCount)

if (flag('--check')) {
  if (!existsSync(patchFile)) {
    console.error(`[wire-dsh] no profile patch at ${patchFile}`)
    console.error('[wire-dsh] pass --profile-dir <path> if your DSH profile lives elsewhere')
    process.exit(2)
  }
  const state = countWiredModels(readFileSync(patchFile, 'utf8'))
  if (flag('--json')) {
    console.log(JSON.stringify({
      profile,
      patchFile,
      wired: state.wired,
      wiredModels: state.models,
      catalogModels: all.length,
      usableModels: usable.length,
    }, null, 2))
    process.exit(0)
  }
  console.log(`profile        ${profile}`)
  console.log(`patch          ${patchFile}`)
  console.log(`catalog        ${catalog.file} — ${all.length} model(s), ${usable.length} usable right now`)
  if (!state.wired) {
    console.log('wired          no — providers.xiom is not declared; run this script without --check and paste the block')
  } else {
    console.log(`wired          yes (line ${state.providerLine}) — ${state.models} model(s) listed`)
    if (state.models < usable.length) {
      console.log(`stale          ${usable.length - state.models} usable model(s) in the catalog are not in the profile`)
    } else {
      console.log('stale          no')
    }
  }
  process.exit(0)
}

if (flag('--json')) {
  console.log(JSON.stringify({ gateway, models: picked }, null, 2))
  process.exit(0)
}

console.error(`[wire-dsh] catalog ${catalog.file} — ${all.length} model(s), ${usable.length} usable, printing ${picked.length}`)
console.error('[wire-dsh] paste the block below under `providers:` of the `- id: llm-pi-ai` entry in your profile patch,')
console.error('[wire-dsh] then set XIOM_API_KEY to a key from XIOM\'s Keys panel and restart DSH.')
console.error('')
console.log(buildBlock(picked, { gateway }))
