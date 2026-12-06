# dsh-xiom

Let the agent see the **XIOM gateway** running on this machine: which models it is serving right now, which upstream channels are cooling after failures, and whether the gateway is still up.

**[Download XIOM](https://junagent.github.io/xiom/)** · [Configuration guides](https://junagent.github.io/xiom/guide/) · [Pro / pricing](https://junagent.github.io/xiom/buy/) — these tools read the gateway it runs.

XIOM is a Windows desktop app that folds the model access already present on your own machine — accounts you signed into, plus API keys you pasted in — into one local OpenAI / Anthropic-compatible endpoint at `http://127.0.0.1:8326`. It maintains a model catalog on disk (`catalog.json`) recording per-model call counts, time to first byte, whether the model was probed as tool-capable, and whether it is cooling after failures.

Normally that information lives only inside XIOM's own window. With this plugin the agent can just ask:

- "Is the gateway up? Which channel is cooling?"
- "Which models are actually available right now, and which of them support tool calls?"
- "Why did that call fail — the gateway is down, the channel is cooling, or the model name is wrong?"

## Two read-only tools

### `xiom_gateway_status`

Reads the gateway's `/health` endpoint and reports:

- reachable or not, and the host / port it listens on
- per-channel failure count, affected model count, remaining cooldown, and the last error text
- key count, max concurrency, in-flight requests
- the four timeouts (first byte / stream idle / non-stream / total)

Purpose: separate "the gateway is not running" from "that channel is cooling" from "the client pointed at the wrong address".

### `xiom_models`

Reads the `catalog.json` XIOM writes to disk and reports:

- how many models exist, how many are healthy, how many are cooling
- per model: id, channel, success / failure counts, time to first byte
- whether it was probed as tool-capable, whether it only emits reasoning content, whether it is hidden
- `query` substring filter, `healthyOnly`, and `limit`

Purpose: check which model ids really exist before choosing one, and see the real list when a model name is rejected.

This tool **does not need XIOM to be running** — it only reads the catalog file.

## Wire DSH to the gateway

The two tools tell the agent what XIOM is serving. This repo also ships a small
CLI that turns the same catalog into a provider block for your DSH profile, so the
model list in that profile stops being a list someone typed once.

```bash
node scripts/wire-dsh.mjs             # print the providers.xiom block
node scripts/wire-dsh.mjs --check      # is my profile wired, and how stale is it?
node scripts/wire-dsh.mjs --limit 20   # keep the block short
```

`--check` reads your profile patch (`$DSH_PROFILE_DIR`, default
`~/.dsh/profiles/desktop`) and reports whether `providers.xiom` is declared, how
many models it lists, and how many models XIOM serves right now that the profile
does not mention. On a machine where XIOM is running and the profile was wired by
hand weeks ago, that last number is the useful one.

The script never writes to your profile. Paste the block yourself: editing another
program's live config from a script that cannot see the rest of the file is how
profiles break.

## Install

### From a local directory

```bash
dsh plugin install C:\path\to\dsh-xiom
```

### Or add it to the profile by hand

Put the directory under `%USERPROFILE%\.dsh\profiles\desktop\node_modules\`, then add to `cordis.patch.yml`:

```yaml
- insert:
    - id: xiom
      name: dsh-xiom
```

## Configuration

Three optional fields, set under the bundle entry's `config:`:

| Field | Default | Meaning |
| --- | --- | --- |
| `baseUrl` | `http://127.0.0.1:8326` | Gateway address. Change it if you moved the port |
| `dataDir` | `%APPDATA%\XIOM\xiom` | Directory holding `catalog.json`. The portable build uses `<exe dir>\XIOM-data\xiom` |
| `timeoutMs` | `4000` | Timeout for the `/health` request |

```yaml
- insert:
    - id: xiom
      name: dsh-xiom
      config:
        baseUrl: http://127.0.0.1:8326
        dataDir: C:\Users\me\AppData\Roaming\XIOM\xiom
```

## Boundaries

- Read-only. It does not start, configure, or restart XIOM, and never sends a model request.
- Nothing leaves the machine. Both tools touch only `127.0.0.1` and local files.
- No credential needed. `/health` is public; `/v1/models` requires a gateway key, which is why the model list comes from `catalog.json` instead.
- When XIOM is not running, `xiom_gateway_status` answers "no reply" instead of throwing.

## License

MIT. XIOM itself is MIT too — see https://github.com/junagent/xiom
