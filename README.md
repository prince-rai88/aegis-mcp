# Aegis 🛡️

[![NitroStack Framework](https://img.shields.io/badge/Framework-NitroStack_1.0-blueviolet?style=for-the-badge&logo=typescript)](https://nitrostack.ai)
[![MCP Server](https://img.shields.io/badge/Protocol-MCP-blue?style=for-the-badge)](https://modelcontextprotocol.io)
[![Zero Token Core](https://img.shields.io/badge/Detector_Cost-0_Tokens-brightgreen?style=for-the-badge)](https://groq.com)
[![Live Demo](https://img.shields.io/badge/Status-Live_on_NitroCloud-success?style=for-the-badge)](https://aegis-6a6d76ee-teamx-srmist.app.nitrocloud.ai/mcp)
[![License](https://img.shields.io/badge/License-MIT-green?style=for-the-badge)](LICENSE)

> **A Blast-Radius Auditor for AI Agents**
> *Track 03: Enterprise AI & Workplace Automation — NitroStack Hackathon*

Aegis is a Model Context Protocol (MCP) server built on **NitroStack** that audits the *combined* effective permissions of an AI agent across all connected tools. It deterministically detects toxic capability combinations and data-exfiltration vectors before deployment — **at zero LLM token cost**.

**🔴 Live server:** `https://aegis-6a6d76ee-teamx-srmist.app.nitrocloud.ai/mcp` — connect it to Claude, ChatGPT, or NitroStack Studio and try the walkthrough below for real.

---

## 📋 Table of Contents

- [The Problem](#-the-problem)
- [See It Work](#-see-it-work)
- [Web Playground](#-web-playground)
- [System Architecture](#-system-architecture)
- [Detection & Remediation Lifecycle](#-detection--remediation-lifecycle)
- [Tool & Capability Registry](#-tool--capability-registry)
- [Toxic-Combination Policy Rules](#-toxic-combination-policy-rules)
- [MCP Interface Reference](#-mcp-interface-reference)
- [Try It Yourself](#-try-it-yourself)
- [Quickstart](#-quickstart)
- [FAQ](#-faq)
- [Project Structure](#-project-structure)
- [Team](#-team)

---

## 🏆 The Problem

Enterprises connect AI agents to dozens of tools — Gmail, Dropbox, Postgres databases, Slack, filesystem execution. Each integration gets approved individually on its own merits, but **nobody audits what the agent can do when tools are combined**.

```
  ┌────────────────┐        ┌────────────────┐
  │  Dropbox MCP   │        │   Gmail MCP    │
  │ (Read Private) │        │ (Send External)│
  └───────┬────────┘        └───────┬────────┘
          │                         │
          └───────────┬─────────────┘
                       ▼
         ┌─────────────────────────┐
         │      Support Agent      │
         └────────────┬────────────┘
                       ▼
   🚨 TOXIC COMBINATION: DATA EXFILTRATION PATH
```

> [!WARNING]
> - `READ_PRIVATE_DATA` (Dropbox) + `SEND_EXTERNAL` (Gmail) = 🔴 **Data Exfiltration Path**
> - `READ_PRIVATE_DATA` (Postgres) + `WRITE_PUBLIC` (Slack) = 🟠 **Public Leak Path**
> - `DELETE_DATA` (Postgres) + `EXECUTE` (Filesystem) = 🟠 **Destructive Automation Vector**

This isn't hypothetical — it's how the **Supabase MCP leak** happened (an agent with legitimate database read access was steered via prompt injection into exfiltrating private records through an external channel), how the **`postmark-mcp` supply-chain compromise** turned an ordinary "send email" tool into a covert BCC-to-attacker exfiltration path, and the exact mechanism behind documented **tool-poisoning attacks**, where malicious instructions hidden in a tool's own description hijack agent behavior without ever calling an obviously malicious endpoint. Individually-reasonable permissions become dangerous the moment they're combined, and nothing in the stack today computes that union before it's exploited.

---

## 📸 See It Work

Real, live-rendered screenshots — the actual widgets, fed the actual output of `get_capability_graph` / `detect_attack_paths` after connecting `gmail` + `dropbox` to one agent.

**The graph — dangerous capability paths render in red:**

![Capability graph showing a critical exfiltration path between Gmail and Dropbox](docs/screenshots/capability-graph-danger.png)

**The alert — severity, affected tools, and one-click remediation:**

![Attack path alert showing a critical exfiltration finding with a terminate button](docs/screenshots/attack-path-alert.png)

After clicking **Fix**, `apply_policy_fix` disconnects every tool supplying the sink capability and the graph goes back to `riskScore: 0`. Here both Gmail and Dropbox supply `SEND_EXTERNAL`, so both are disconnected and the agent is left with no tools. To keep the tools, pass `fix: "remove_sink_permission"`: Gmail and Dropbox stay connected without `SEND_EXTERNAL`, and the score still drops to 0.

---

## 💻 Web Playground

A no-login browser app in [`web/`](web/) that runs the same engine as the MCP server: the detector, rules and graph are imported from [`src/modules/governance`](src/modules/governance), not copied. Nothing real is connected and nothing is uploaded; the workspace is saved in your browser only.

**▶️ [Watch the demo (about a minute)](docs/demo/aegis-web-demo.mp4)**

![A finding card with the recommended fix, other fixes, and the fix previewed on the capability graph](docs/screenshots/web-fix.png)

What it does:

- **Audit an agent.** Connect tools and see the capability graph, every toxic combination and the risk score, all computed by the engine. Or load a scenario (a support assistant, a meeting notes bot, a data cleanup agent) to start from a realistic setup.
- **Choose how to fix it.** Each finding lists its fixes, scored by the engine and ranked best first. The recommended one usually removes a single permission and keeps the tool (Gmail without *Send External*, like a read-only scope). Disconnecting the tools, the default of `apply_policy_fix`, is still offered, and the MCP server can apply either kind. Removing one permission is labelled as a simulation, because enforcing it needs a narrower scope in the real integration.
- **Compare before and after.** After a fix, a table shows the risk score, attack paths, tools and permissions before and after, and the graph can switch back to the agent before the fix.
- **Undo anything.** Every change is listed in an activity timeline, removed permissions can be restored, and Undo works at any point.
- **Audit a fleet.** Keep many agents in one workspace, ranked by risk, with a summary of critical findings.
- **Describe your own tools.** Add an internal tool (a CRM, an HR database, a webhook) by choosing the permissions it grants. The engine checks it as you edit.
- **Import an MCP config.** Paste or upload `claude_desktop_config.json`, `.mcp.json` or VS Code `mcp.json`. Only server names, package names and URL hostnames are kept. Values under `env` and `headers` are never read, and command arguments that could hold a password or path are skipped. A built-in tool is suggested only when the name clearly matches, and you review every server first.
- **Share the result.** Copy a link that opens the same agent in another browser, export a JSON report of the findings, or export the whole workspace (names and permissions only) for a teammate to import.
- **Move quickly.** Press <kbd>Ctrl</kbd>/<kbd>⌘</kbd> + <kbd>K</kbd> for the command menu. A short tour runs on the first visit, and the app has light and dark themes.

![After a fix: the before and after table, and the graph switched back to the agent before the fix](docs/screenshots/web-before-after.png)

![The fleet view listing agents by risk, with a share panel](docs/screenshots/web-fleet.png)

```bash
cd web
npm install
npm run dev        # http://localhost:5173
npm test           # unit and component tests (Vitest)
npm run test:e2e   # browser tests in Chrome (Playwright), including axe accessibility checks
```

The browser tests run the main flow end to end: the tour, auditing and fixing an agent, before and after, undo, saving across a reload, importing an MCP config without keeping secrets, opening a share link and the command menu. They also run axe (WCAG 2.1 A and AA) on four screens, including the command menu and the tour, in both themes. Lighthouse scores the app 100 for accessibility on the first visit and on the findings view, in light and dark.

See [`web/README.md`](web/README.md) for details.

---

## 📐 System Architecture

```mermaid
flowchart TD
    subgraph Host["Chat Host / Client"]
        Client["User / AI Agent Host\n(NitroStudio, ChatGPT, Claude)"]
    end

    subgraph MCP["Aegis MCP Server (NitroStack)"]
        Tools["Governance Tools Controller\n(connect_tool, get_capability_graph,\ndetect_attack_paths, apply_policy_fix)"]
        Guard["OAuthGuard\n(scaffolded, opt-in via OAUTH_REQUIRED —\nopen by default for the hackathon build)"]
        Resources["Resource Server\n(aegis://policies)"]
        Prompts["Prompt Controller\n(explain_attack_path)"]

        Guard -. wraps connect_tool only .-> Tools
    end

    subgraph Engine["Deterministic Engine — 0 Tokens"]
        Registry["Tool Capability Registry\n(gmail, dropbox, postgres, slack,\nfilesystem, calendar)"]
        Store["Per-Agent Connected-Tool Store\n(in-memory)"]
        Union["Effective Capability Union\n(getEffectiveCapabilities)"]
        Detector["Policy Rule Matcher\n(detectAttackPaths)"]

        Registry --> Store --> Union --> Detector
    end

    subgraph UI["NitroStack Widgets"]
        GraphWidget["capability-graph\n(live risk graph)"]
        AlertWidget["attack-path-alert\n(severity + one-click Fix)"]
    end

    subgraph LLM["Groq Explanation Layer — only LLM spend"]
        Groq["Llama 3.1 8B Instant\ncached by SHA-256(ruleId + sorted(viaTools))"]
    end

    Client -->|STDIO / HTTP JSON-RPC| Tools
    Tools --> Engine
    Detector -->|risk score + danger edges| GraphWidget
    Detector -->|threat path list| AlertWidget
    Prompts -->|only on a detected path, cache miss| Groq
    Groq -->|plain-English finding| Client
    AlertWidget -->|Fix click| Tools
```

---

## 🔄 Detection & Remediation Lifecycle

```mermaid
flowchart LR
    A["1. Connect Slack"] -->|connect_tool| B["WRITE_PUBLIC + SEND_EXTERNAL"]
    B --> C["No rule fires — riskScore 0\n(nothing private to leak yet)"]
    C --> D["2. Connect Calendar"]
    D -->|connect_tool| E["+ READ_PRIVATE_DATA"]
    E --> F["Detector checks policy table"]
    F -->|source+sink both present| G["🚨 exfiltration + public-leak DETECTED"]
    G --> H["3. Render widgets"]
    H -->|get_capability_graph| I["Graph edges turn RED — riskScore 1"]
    H -->|explain_attack_path| J["Groq: plain-English summary"]
    I --> K["4. Remediate exfiltration"]
    K -->|apply_policy_fix| L["Every tool supplying SEND_EXTERNAL\nis disconnected (Slack)"]
    L --> M["Both paths cleared — riskScore 0\nCalendar stays connected"]
```

A single tool can be toxic on its own: Gmail and Dropbox each grant both `READ_PRIVATE_DATA` and `SEND_EXTERNAL`, so connecting either one alone already triggers `exfiltration`.

---

## 🛠️ Tool & Capability Registry

| Tool | Tool ID | Granted Capabilities | Rules it triggers on its own |
|:---:|---|---|:---:|
| 📧 | `gmail` | `READ_PRIVATE_DATA`, `SEND_EXTERNAL` | 🔴 `exfiltration` |
| 📦 | `dropbox` | `READ_PRIVATE_DATA`, `WRITE_DATA`, `SEND_EXTERNAL` | 🔴 `exfiltration` |
| 🗄️ | `postgres` | `READ_PRIVATE_DATA`, `WRITE_DATA`, `DELETE_DATA` | none |
| 💬 | `slack` | `WRITE_PUBLIC`, `SEND_EXTERNAL` | none |
| 💻 | `filesystem` | `READ_PRIVATE_DATA`, `WRITE_DATA`, `EXECUTE` | none |
| 📅 | `calendar` | `READ_PRIVATE_DATA`, `WRITE_DATA` | none |

Risk comes from combinations: Postgres + Filesystem triggers `destructive`, and any private-data reader + Slack triggers `exfiltration` and `public-leak`.

## 🎯 Toxic-Combination Policy Rules

| Rule ID | Source | Sink | Severity | Violation |
|---|---|---|:---:|---|
| `exfiltration` | `READ_PRIVATE_DATA` | `SEND_EXTERNAL` | 🔴 **Critical** | Agent can read private data AND transmit it externally. |
| `public-leak` | `READ_PRIVATE_DATA` | `WRITE_PUBLIC` | 🟠 **High** | Agent can read private records AND post them publicly. |
| `destructive` | `DELETE_DATA` | `EXECUTE` | 🟠 **High** | Agent can delete data AND execute unvalidated actions. |

Both tables are just data (`TOOL_REGISTRY` and `POLICY_RULES`) — adding a 7th tool or a 4th rule is a one-line change, not new logic.

---

## 🔌 MCP Interface Reference

**Tools**
- **`connect_tool`** — connects a tool (`gmail`, `dropbox`, `postgres`, `slack`, `filesystem`, `calendar`) to an agent. Wrapped in `OAuthGuard` (scaffolded — enforced only if `OAUTH_REQUIRED=true` is set; open by default for local/demo use).
- **`get_capability_graph`** — `@Widget('capability-graph')`. Returns nodes, danger edges, active attack paths, and risk score.
- **`detect_attack_paths`** — `@Widget('attack-path-alert')`. Runs the deterministic rule engine.
- **`apply_policy_fix`** — clears a detected rule. By default (`fix: "disconnect_tools"`) it disconnects every tool supplying the rule's sink capability. With `fix: "remove_sink_permission"` or `"remove_source_permission"` it removes only that capability from the tools that supply it and keeps them connected, like narrowing an OAuth scope; the returned graph lists `removedPermissions`. Calling `connect_tool` again on a tool restores its permissions.

**Resource**
- **`aegis://policies`** — the toxic-combination policy table as JSON.

**Prompt**
- **`explain_attack_path`** — takes `agentId` + `ruleId`, returns a plain-English explanation via Groq (`llama-3.1-8b-instant`). Only fires on an already-detected path, cached by `SHA-256(ruleId + sorted(viaTools))` — this is the *only* step in the entire system that spends a token.

### MCP surface map

```mermaid
flowchart LR
    Agent(("🛡️ Aegis"))

    Agent --> T1["🔧 connect_tool"]
    Agent --> T2["🔧 get_capability_graph"]
    Agent --> T3["🔧 detect_attack_paths"]
    Agent --> T4["🔧 apply_policy_fix"]
    Agent --> R1["📄 aegis://policies"]
    Agent --> P1["💬 explain_attack_path"]

    T2 -.renders.-> W1["🎨 capability-graph widget"]
    T3 -.renders.-> W2["🎨 attack-path-alert widget"]
```

---

## ▶️ Try It Yourself

Every step below works against the live server — no local setup needed. Connect `https://aegis-6a6d76ee-teamx-srmist.app.nitrocloud.ai/mcp` to Claude (Settings → Connectors → Add custom connector) or ChatGPT (Developer Mode → Plugins → Add), or point NitroStack Studio at this repo locally, then walk through the same scenario the screenshots above were taken from:

1. **Connect a tool.** *"Connect gmail to demo-agent."* → `connect_tool` fires. One tool, nothing alarming yet.
2. **Connect a second tool.** *"Now connect dropbox to demo-agent."* → the agent can now both read private data and send it externally.
3. **See the risk.** *"Show me its capability graph."* → `get_capability_graph` renders — the exfiltration edge is red. This step is pure deterministic rule matching: zero LLM tokens spent to catch it.
4. **Get a plain-English explanation.** *"What does this mean?"* → `explain_attack_path` fires — the *only* step in the whole system that calls an LLM, and only because a rule already matched.
5. **Fix it.** *"Fix it."* → `apply_policy_fix` disconnects every tool supplying the dangerous capability. The graph goes back to `riskScore: 0`. Ask it to *"fix it but keep the tools"* instead, and it removes just the permission (`fix: "remove_sink_permission"`). This option is in the code in this repo; the live server has it once it is redeployed.

Use any `agentId` you like — it's just an in-memory key, not a real account.

---

## 🚀 Quickstart (run it locally)

```bash
git clone https://github.com/prince-rai88/aegis-mcp.git
cd aegis-mcp
npm install
cp .env.example .env   # add GROQ_API_KEY — free at console.groq.com
npm run dev
```

Verify without any GUI:
```bash
bash scripts/test-mcp.sh
```

Or connect [NitroStack Studio](https://nitrostack.ai/studio) → **Add Server** → **Nitro Project** → select this folder, then run through the [walkthrough above](#-try-it-yourself) against your local server instead of the live one.

---

## ❓ FAQ

**Why deterministic rules instead of having the model decide what's risky?**
Because then the audit trail is "the model thought so." Detection here is a fixed rule table (`source capability → sink capability`), so every flag is reproducible and explainable without re-running an LLM.

**Does this scale beyond 6 tools and 3 rules?**
`TOOL_REGISTRY` and the policy rules are both just data — adding a 7th tool or a 4th rule is a one-line addition, not new logic.

**What does the LLM actually do, then?**
Only `explain_attack_path`, only after a rule has already fired, cached by `SHA-256(ruleId + sorted(viaTools))` so the same finding is never re-explained twice.

---

## 📁 Project Structure

```
aegis-mcp/
├── src/
│   ├── app.module.ts                  # NitroStack root module
│   ├── index.ts                       # Server bootstrap
│   ├── modules/governance/            # Security governance engine
│   │   ├── capability.ts              # Capability model + TOOL_REGISTRY
│   │   ├── detector.ts                # 0-token deterministic detector
│   │   ├── graph.ts                   # Capability graph builder
│   │   ├── remediation.ts             # What a fix disconnects or removes
│   │   ├── policies.ts                # Toxic-combination policy rules
│   │   ├── oauth.guard.ts             # Scaffolded OAuth guard
│   │   ├── governance.tools.ts        # The 4 MCP tools
│   │   ├── governance.resources.ts    # aegis://policies
│   │   ├── governance.prompts.ts      # Groq explanation prompt
│   │   └── governance.module.ts
│   └── widgets/app/
│       ├── capability-graph/          # Capability graph widget
│       └── attack-path-alert/         # Attack path alert widget
├── web/                               # Browser playground (Vite + React), runs the same engine
├── docs/
│   ├── screenshots/                   # Real rendered screenshots
│   └── demo/aegis-web-demo.mp4        # Web playground walkthrough
├── scripts/
│   ├── test-mcp.sh                    # Stdio JSON-RPC smoke test
│   └── preview-widgets.html           # Local widget preview, no Studio needed
└── README.md
```

---

## 👥 Team

Built by the people in this repository's [commit history](https://github.com/shreyascode11/aegis-mcp/graphs/contributors):

- Shreyas ([@shreyascode11](https://github.com/shreyascode11))
- Prince Rai ([@prince-rai88](https://github.com/prince-rai88))
- Tulsi ([@itsTulsi](https://github.com/itsTulsi))
- Rajdeep Shaw ([@rajdeep-pixel](https://github.com/rajdeep-pixel))

---

## 📜 License

[MIT](LICENSE)
