# Aegis web playground

A no-login playground for the Aegis engine, live at [aegis-playground.vercel.app](https://aegis-playground.vercel.app). It has no backend: the browser runs the real engine, imported from [`src/modules/governance`](../src/modules/governance) through [`src/engine/adapter.ts`](src/engine/adapter.ts).

```bash
cd web
npm install
npm run dev       # http://localhost:5173
npm test          # Vitest: engine results, import guard, colour contrast, components
npm run test:e2e  # Playwright in Chrome: the main flow and axe accessibility checks
npm run build     # type-check and production build
npm run lint      # oxlint
npm run deploy    # build and deploy to Vercel (needs a logged-in Vercel CLI)
```

Only `capability.ts`, `policies.ts`, `detector.ts`, `graph.ts` and `remediation.ts` may be imported from the engine. The other governance files depend on NitroStack, Groq and Node, and `src/engine/imports.test.ts` fails if any of them reach the browser bundle.

Colour tokens live in [`src/styles/tokens.css`](src/styles/tokens.css). `src/styles/contrast.test.ts` checks them against WCAG contrast minimums in both themes.

## How it is organised

| Folder | What it holds |
| --- | --- |
| [`src/engine`](src/engine) | `adapter.ts` wraps the engine as pure functions: evaluate a set of tools (with custom tools and removed permissions), and plan the fixes for a finding. `copy.ts` holds display text only. |
| [`src/state`](src/state) | The workspace (agents, custom tools, removed permissions) in a zustand store with undo and an activity log, saved to `localStorage`. `workspace.ts` validates anything loaded from storage or a file. Also the scenarios, theme and tour state. |
| [`src/share`](src/share) | The share link (tools and removed permissions in the URL hash, never custom tools) and the JSON findings report. |
| [`src/import`](src/import) | The MCP config reader. It keeps only server names, package-like arguments and URL hostnames, never `env` or `headers`. |
| [`src/graph`](src/graph) | The capability graph: React Flow nodes and edges, laid out with dagre. Red edges come only from the engine's danger flags. |
| [`src/components`](src/components) | Agent view (tools, findings, fixes, before and after, activity), fleet view, custom tool editor, MCP import, workspace sharing, command menu and tour. |
| [`e2e`](e2e) | Playwright browser tests. They build the app and run it with `vite preview` on port 4173, in the installed Chrome. Set `E2E_BASE_URL` to run them against a deployed site. |

## What the tests cover

- The engine's results for every one of the 64 combinations of built-in tools, and that the graph draws exactly the danger edges the engine flags.
- Fix options: each is scored by the engine, the recommended one is ranked first, and both kinds match what the MCP server's `apply_policy_fix` does, for every tool set and rule.
- The main flows by keyboard: connect, find, fix, undo; create, rename and delete agents; custom tools; MCP import; workspace export and import.
- No secret from an imported MCP config reaches the page or `localStorage`.
- Colour contrast of every token pair in both themes.
- In a real browser (`npm run test:e2e`): the tour on the first visit; audit, fix, before and after, and undo; the workspace surviving a reload; MCP import without keeping secrets; a share link opened in a new tab; and the command menu.
- axe (WCAG 2.1 A and AA) on four screens in light and dark: findings with the fix options open, the before and after view, the fleet with the MCP import form, and the command menu with the tour. Lighthouse scores 100 for accessibility on the first visit and the findings view in both themes.
- No console errors and nothing blocked by the Content-Security-Policy during the main flows, and the policy's script hash matches the inline script in `index.html`.

## Deployment

The playground is a static site on Vercel. `npm run deploy` uploads only the built `dist` folder, never the source. [`public/vercel.json`](public/vercel.json) is copied into it and sets the security headers: a Content-Security-Policy that allows nothing from other sites, plus `nosniff`, `no-referrer` and long caching for the hashed assets. If you change the inline script in `index.html`, `src/deploy.test.ts` fails until you update its hash in `public/vercel.json`. After deploying, run `E2E_BASE_URL=https://aegis-playground.vercel.app npm run test:e2e` to check the live site.

A walkthrough video is in [`../docs/demo/aegis-web-demo.mp4`](../docs/demo/aegis-web-demo.mp4).
