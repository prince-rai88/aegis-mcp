# Aegis web playground

A no-login playground for the Aegis engine, built from [`AEGIS_UI_SPEC.md`](../AEGIS_UI_SPEC.md). It has no backend: the browser runs the real engine, imported from [`src/modules/governance`](../src/modules/governance) through [`src/engine/adapter.ts`](src/engine/adapter.ts).

```bash
cd web
npm install
npm run dev     # http://localhost:5173
npm test        # Vitest: engine results, import guard, colour contrast
npm run build   # type-check and production build
npm run lint    # oxlint
```

Only `capability.ts`, `policies.ts`, `detector.ts`, `graph.ts` and `remediation.ts` may be imported from the engine. The other governance files depend on NitroStack, Groq and Node, and `src/engine/imports.test.ts` fails if any of them reach the browser bundle.

Colour tokens live in [`src/styles/tokens.css`](src/styles/tokens.css). `src/styles/contrast.test.ts` checks them against WCAG contrast minimums in both themes.
