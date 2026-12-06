/**
 * dsh-xiom — let the agent see the XIOM local gateway.
 *
 * Two things the agent otherwise has to guess at:
 *   1. is the gateway up right now, and which channels are cooling after failures
 *   2. which models XIOM is actually serving, and which of them are healthy
 *
 * Both answers come from XIOM's own surface: the gateway's /health endpoint and
 * the catalog.json XIOM writes next to its settings. Nothing is proxied, nothing
 * is cached across calls, and no credential leaves the machine.
 */

import { readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'

const DEFAULT_BASE_URL = 'http://127.0.0.1:8326'
const DEFAULT_TIMEOUT_MS = 4000

/** XIOM's data directory: %APPDATA%\XIOM\xiom on Windows, ~/.config/XIOM/xiom elsewhere. */
function defaultDataDir() {
  const appData = process.env.APPDATA
  if (typeof appData === 'string' && appData !== '') return join(appData, 'XIOM', 'xiom')
  return join(homedir(), '.config', 'XIOM', 'xiom')
}

function baseUrlOf(config) {
  const raw = typeof config?.baseUrl === 'string' && config.baseUrl.trim() !== '' ? config.baseUrl.trim() : DEFAULT_BASE_URL
  return raw.replace(/\/+$/u, '')
}

async function fetchJson(url, timeoutMs) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetch(url, { signal: controller.signal, headers: { accept: 'application/json' } })
    const text = await response.text()
    let body = null
    try {
      body = JSON.parse(text)
    } catch {
      body = null
    }
    return { status: response.status, body, text }
  } finally {
    clearTimeout(timer)
  }
}

function channelRows(health) {
  const channels = health?.channels
  if (channels === null || typeof channels !== 'object') return []
  return Object.entries(channels).map(([name, value]) => ({
    name,
    fails: Number(value?.fails ?? 0),
    models: Number(value?.models ?? 0),
    coolingForMs: Number(value?.coolingForMs ?? 0),
    lastError: String(value?.lastError ?? ''),
  }))
}

/** Read XIOM's catalog.json. A missing or half-written file is not an error worth throwing on. */
async function readCatalog(dataDir) {
  const file = join(dataDir, 'catalog.json')
  const raw = await readFile(file, 'utf8')
  const doc = JSON.parse(raw)
  const models = doc?.models
  if (models === null || typeof models !== 'object') return { file, entries: [] }
  return { file, entries: Object.values(models) }
}

function modelRow(entry) {
  return {
    id: String(entry?.id ?? ''),
    channel: String(entry?.channel ?? ''),
    hidden: entry?.hidden === true,
    okCount: Number(entry?.okCount ?? 0),
    failCount: Number(entry?.failCount ?? 0),
    ttfbMs: entry?.ttfbMs === null || entry?.ttfbMs === undefined ? null : Number(entry.ttfbMs),
    supportsTools: entry?.supportsTools === true ? true : entry?.supportsTools === false ? false : null,
    reasoningOnly: entry?.reasoningOnly === true,
    coolingUntil: Number(entry?.coolingUntil ?? 0),
    lastError: String(entry?.lastError ?? ''),
  }
}

function statusTool(config) {
  return {
    name: 'xiom_gateway_status',
    description:
      'Ask the XIOM local model gateway what state it is in right now: whether it is listening, on which host and port, which upstream channels are cooling after failures (and the last error each of them gave), how many requests are in flight, and the concurrency limits in force. Use this when a model call just failed and you need to tell "the gateway is down" apart from "that channel is cooling" apart from "the client sent the wrong address". XIOM must be running on this machine.',
    parameters: {
      type: 'object',
      properties: {
        baseUrl: {
          type: 'string',
          description: 'Gateway base URL. Defaults to the configured value, normally http://127.0.0.1:8326',
        },
      },
      required: [],
    },
    output: {
      schema: {
        type: 'object',
        properties: {
          reachable: { type: 'boolean' },
          baseUrl: { type: 'string' },
          status: { type: 'number' },
          listen: { type: 'object' },
          channels: { type: 'array' },
          limits: { type: 'object' },
          timeouts: { type: 'object' },
          coolingChannels: { type: 'array' },
          error: { type: 'string' },
        },
        required: ['reachable', 'baseUrl'],
        additionalProperties: false,
      },
      render: (_args, value) => {
        if (value?.reachable !== true) {
          return [
            {
              type: 'text',
              text: `XIOM gateway at ${value?.baseUrl ?? DEFAULT_BASE_URL} did not answer: ${value?.error ?? 'unknown error'}. Start XIOM, then retry.`,
            },
          ]
        }
        const listen = value.listen ?? {}
        const limits = value.limits ?? {}
        const cooling = value.coolingChannels ?? []
        const lines = [
          `XIOM gateway is up at ${value.baseUrl} — listening on ${listen.host ?? '?'}:${listen.port ?? '?'}.`,
          `Keys: ${limits.keys ?? '?'} · max concurrent ${limits.maxConcurrent ?? '?'} · in flight ${limits.inFlight ?? 0}.`,
        ]
        if (cooling.length === 0) {
          lines.push('No channel is cooling right now.')
        } else {
          lines.push(`Cooling channels (${cooling.length}):`)
          for (const row of cooling) {
            const seconds = Math.round(Number(row.coolingForMs ?? 0) / 1000)
            lines.push(`- ${row.name}: ${seconds}s left, ${row.fails} failure(s), last error "${row.lastError}"`)
          }
        }
        const idle = (value.channels ?? []).filter((row) => Number(row.coolingForMs ?? 0) <= 0)
        if (idle.length > 0) {
          lines.push(`Healthy channels: ${idle.map((row) => row.name).join(', ')}`)
        }
        return [{ type: 'text', text: lines.join('\n') }]
      },
    },
    timeoutMs: DEFAULT_TIMEOUT_MS + 6000,
    isConcurrencySafe: () => true,
    async execute(args) {
      const baseUrl = typeof args?.baseUrl === 'string' && args.baseUrl.trim() !== '' ? args.baseUrl.trim().replace(/\/+$/u, '') : baseUrlOf(config)
      const timeoutMs = Number(config?.timeoutMs ?? DEFAULT_TIMEOUT_MS)
      let response
      try {
        response = await fetchJson(`${baseUrl}/health`, timeoutMs)
      } catch (error) {
        return {
          reachable: false,
          baseUrl,
          error: String(error?.message ?? error),
        }
      }
      if (response.status !== 200 || response.body === null) {
        return {
          reachable: false,
          baseUrl,
          status: response.status,
          error: `HTTP ${response.status}: ${response.text.slice(0, 200)}`,
        }
      }
      const health = response.body
      const channels = channelRows(health)
      return {
        reachable: true,
        baseUrl,
        status: response.status,
        listen: { host: String(health?.listen?.host ?? ''), port: Number(health?.listen?.port ?? 0) },
        channels,
        coolingChannels: channels.filter((row) => row.coolingForMs > 0),
        limits: {
          keys: Number(health?.limits?.keys ?? 0),
          maxConcurrent: Number(health?.limits?.maxConcurrent ?? 0),
          inFlight: Number(health?.limits?.inFlight ?? 0),
        },
        timeouts: {
          firstByteMs: Number(health?.timeouts?.firstByteMs ?? 0),
          streamIdleMs: Number(health?.timeouts?.streamIdleMs ?? 0),
          nonStreamMs: Number(health?.timeouts?.nonStreamMs ?? 0),
          totalMs: Number(health?.timeouts?.totalMs ?? 0),
        },
      }
    },
  }
}

function modelsTool(config) {
  return {
    name: 'xiom_models',
    description:
      'List the models XIOM is currently serving, read from the catalog XIOM maintains on disk: every model id with its channel, how many calls succeeded and failed, the last measured time to first byte, whether it was probed as tool-capable or reasoning-only, and whether it is cooling after failures. Use this before choosing a model id for a gateway request, or when a model name is rejected and you need to see which names actually exist. Reads XIOM\'s own catalog.json; XIOM does not need to be running.',
    parameters: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'Only return model ids that contain this substring, case-insensitive',
        },
        healthyOnly: {
          type: 'boolean',
          description: 'Skip models that are cooling, hidden, or have never answered successfully',
        },
        limit: {
          type: 'number',
          description: 'Maximum rows to return. Defaults to 60',
        },
      },
      required: [],
    },
    output: {
      schema: {
        type: 'object',
        properties: {
          ok: { type: 'boolean' },
          file: { type: 'string' },
          total: { type: 'number' },
          shown: { type: 'number' },
          healthy: { type: 'number' },
          cooling: { type: 'number' },
          models: { type: 'array' },
          error: { type: 'string' },
        },
        required: ['ok'],
        additionalProperties: false,
      },
      render: (_args, value) => {
        if (value?.ok !== true) {
          return [
            {
              type: 'text',
              text: `Could not read XIOM's catalog: ${value?.error ?? 'unknown error'}. Run XIOM once so it writes ${value?.file ?? 'catalog.json'}, or pass a different dataDir in the plugin config.`,
            },
          ]
        }
        const header = `XIOM serves ${value.total} model(s): ${value.healthy} healthy, ${value.cooling} cooling. Showing ${value.shown}.`
        const rows = (value.models ?? []).map((row) => {
          const latency = row.ttfbMs === null ? 'n/a' : `${row.ttfbMs}ms`
          const flags = [
            row.hidden ? 'hidden' : '',
            row.reasoningOnly ? 'reasoning-only' : '',
            row.supportsTools === true ? 'tools' : row.supportsTools === false ? 'no-tools' : '',
            row.coolingUntil > Date.now() ? 'cooling' : '',
          ]
            .filter((flag) => flag !== '')
            .join(', ')
          return `- ${row.id} (${row.channel || 'local'}) ok ${row.okCount} / fail ${row.failCount} · ttfb ${latency}${flags === '' ? '' : ` · ${flags}`}`
        })
        return [{ type: 'text', text: [header, ...rows].join('\n') }]
      },
    },
    timeoutMs: 8000,
    isConcurrencySafe: () => true,
    async execute(args) {
      const dataDir = typeof config?.dataDir === 'string' && config.dataDir.trim() !== '' ? config.dataDir.trim() : defaultDataDir()
      let catalog
      try {
        catalog = await readCatalog(dataDir)
      } catch (error) {
        return { ok: false, file: join(dataDir, 'catalog.json'), error: String(error?.message ?? error) }
      }
      const query = typeof args?.query === 'string' ? args.query.trim().toLowerCase() : ''
      const healthyOnly = args?.healthyOnly === true
      const rawLimit = Number(args?.limit)
      const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(500, Math.round(rawLimit)) : 60
      const now = Date.now()
      const all = catalog.entries.map(modelRow)
      const healthy = all.filter((row) => !row.hidden && row.coolingUntil <= now && row.okCount > 0)
      let picked = all
      if (query !== '') picked = picked.filter((row) => row.id.toLowerCase().includes(query))
      if (healthyOnly) picked = picked.filter((row) => healthy.includes(row))
      picked.sort((a, b) => (a.hidden === b.hidden ? b.okCount - a.okCount : Number(a.hidden) - Number(b.hidden)))
      return {
        ok: true,
        file: catalog.file,
        total: all.length,
        shown: Math.min(picked.length, limit),
        healthy: healthy.length,
        cooling: all.filter((row) => row.coolingUntil > now).length,
        models: picked.slice(0, limit),
      }
    },
  }
}

export const name = 'dsh-xiom'
export const inject = ['tools']

export function apply(ctx, config) {
  ctx.tools.register(statusTool(config))
  ctx.tools.register(modelsTool(config))
}
