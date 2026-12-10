# squadron-devkit

Claude Code plugin shared by the Squadron repos and its extensions.

- `hooks/rules.md`: rules injected at every session (languages, i18n, branches, commits, scope, versions, mockups, secrets, PRs, dev app). `hooks/session-start.sh` adds a notice when the loaded version lags behind `main`.
- `skills/dev-app`: launching and checking Squadron's dev app, one instance per checkout or worktree, browser bench with the mock.
- `skills/test-app`: testing a change yourself in a headless dev app, driven and captured with `scripts/drive.mjs`.
- `skills/design`: design contracts for the app and extension pages, mockups, and `check-artifact.mjs`, which loads an artifact the way the Artifacts panel does (sandboxed, theme.css, 680px), clicks every control and reports errors, overflows and dead controls, with a screenshot per variant (`SQUADRON_REPO=<squadron checkout> node --test tests/check-artifact.test.mjs` checks it).
- `skills/extension`: shape of an extension repo, secrets and accounts, testing, publishing to the registry.
- `skills/release`: version number, en + fr notes, `scripts/release.sh`.

## Installation

In Squadron, open **Settings → Plugins → Add a plugin**:

1. Under **Marketplaces**, enter `akki-team/squadron-marketplace` and click **Add**.
2. Under **From the catalog**, find `squadron-devkit` and click **Install**.
3. Pick the Squadron projects where it is active, then confirm.

Agents already open pick it up when they restart.

Without Squadron:

```bash
claude plugin marketplace add akki-team/squadron-marketplace
claude plugin install squadron-devkit@squadron
```

## Update

Each project has its own install: an update applies only to the project it runs in. In that project:

```bash
claude plugin marketplace update squadron && claude plugin update squadron-devkit@squadron
```

then restart its agents. From 0.3.0 on, an agent whose devkit lags behind `main` is told so at session start and runs this itself.
