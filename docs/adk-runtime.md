# ADK / Kitana / Claude Runtime

This local trusted-operator runtime supports the six-node product-plan DAG only.
Use Node 26.8.1, npm 11.19.0 and the pinned lockfile (`npm ci --ignore-scripts`).
Angular jsdom tests disable Node's experimental native Web Storage with
`--no-experimental-webstorage`; browser storage remains provided by jsdom.
Current verified versions: ADK 2.3.0, GenAI 2.29.1, Kitana ADK 0.1.11 and core
0.1.8; Claude CLI 2.1.239 is a separate existing host prerequisite. Its existing
login must be ready. Missing prerequisites fail admission; requests never install
software or launch interactive login. A changed CLI/SDK version fails closed
until its flags/transport are reviewed. No local model or provider fallback runs.

Set trusted host configuration before starting the API:

```sh
export FLOWDESK_EXECUTOR=adk-kitana-claude-v1
export FLOWDESK_CLAUDE_BIN=/absolute/path/to/claude
npm run server:start
```

The usual runtime-only FlowDesk workspace/operator/reader access configuration is
also required. Do not put its values in this file or in screenshots. When no
executor is selected, the existing educational default is preserved. An unknown
executor fails startup. Regression fixtures use educational mode; live Claude
verification is explicitly separate.

Save personas with provider `claude`, model `sonnet`, and temperature blank.
Other saved values remain valid library data but cannot be executed by this
runtime. Input -> plan Agent -> review Agent -> Condition -> approved/revision
Outputs is the supported topology, identified by IDs/ports rather than labels.
The submitted saved revision/personas/idea are captured before execution.

Each Agent uses a new ADK session and one Kitana Claude-only completion. A
version-pinned transport bridge supplies the trusted CLI binary, neutral private
working directory and `--safe-mode --tools "" --no-session-persistence` with an
empty strict MCP configuration. Safe mode disables user/project customizations;
managed administrative policy still applies. The bridge permits no ADK/native
tool calls and rejects a nonterminal or multi-turn completion. Credentials stay
with the host CLI; the child environment only contains allowlisted non-secret
paths/locale, host USER identity required for macOS login lookup, and the control disabling automatic CLI updates. This does not
provide multi-tenant isolation or a sandbox for an arbitrary untrusted binary.

Local execution is a dedicated process group, with its CLI descendants in that
group. An Agent has 45 seconds and the graph 120 seconds, including startup.
Deadline expiry sends TERM and then KILL after five seconds. Local settlement
precedes terminal persistence, which precedes capacity release. If settlement
cannot be confirmed, capacity and the pending identity remain occupied. No remote
provider cancellation or exactly-once upstream effect is promised. One graph is
active; additional submissions are not queued.

Strict JSON validation checks bounded output and an unchanged reviewed plan.
Invalid output becomes invalid-model-output; provider/CLI failure becomes
provider-failure, both without fabricated output. Raw transcripts/errors are not
stored. The inspector shows actual recorded runtime/observed model names; aliases
may include auxiliary CLI model usage. Educational records remain readable.

Explicit live observation, using synthetic API data and an empty evidence folder:

```sh
FLOWDESK_ADK_LIVE=1 FLOWDESK_ADK_EVIDENCE_DIR=/private/tmp/new-evidence npm run verify:adk:live
```

This command uses the selected Claude host configuration, seeds the example via
the production API, executes it once and checks a matching submission replay.
It never runs inside `verify:ci`. Output contains no access keys or auth status.
Deterministic tests use controlled node/CLI boundaries, explicitly distinct from
real Claude results. Chapter 15's six browser IDs stay unchanged. No DOCX or Word
operation is part of this setup.
