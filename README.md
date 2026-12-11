# portfolio-app

## Tests

Browser tests for the site and the live app demo, with [Playwright](https://playwright.dev). The emulator
orchestrator is mocked (`e2e/mock-orchestrator.ts`), so they need no Docker, emulator or network: the API is
answered from scripted session states, and the stream WebSocket plays a few seconds of real scrcpy video
recorded from the emulator (`e2e/fixtures/phone.scrcpy`), so decoding, clicks, taps, the wheel and typing all go
through the real player (`src/demo/scrcpyPlayer.ts`), and the tests check the exact messages the phone gets.

```sh
npx playwright install chromium   # once
npm run test:e2e                  # starts its own dev server on :5199; desktop and mobile (Pixel 7)
npm run test:e2e -- --headed      # watch it
npm run test:e2e -- -g "session states" --project=desktop
PW_CHANNEL=chrome npm run test:e2e   # use the installed Google Chrome
npx playwright show-trace test-results/<test>/trace.zip   # after a failure
```

Needs Node 20 or newer (like the rest of the project).


# React + TypeScript + Vite

This template provides a minimal setup to get React working in Vite with HMR and some Oxlint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the Oxlint configuration

If you are developing a production application, we recommend enabling type-aware lint rules by installing `tsrs` and editing `.oxlintrc.json`:

```json
{
  "$schema": "./node_modules/oxlint/configuration_schema.json",
  "plugins": ["react", "typescript", "oxc"],
  "options": {
    "typeAware": true
  },
  "rules": {
    "react/rules-of-hooks": "error",
    "react/only-export-components": ["warn", { "allowConstantExport": true }]
  }
}
```

See the [Oxlint rules documentation](https://oxc.rs/docs/guide/usage/linter/rules) for the full list of rules and categories.
