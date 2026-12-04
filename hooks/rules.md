# Squadron rules (squadron-devkit plugin)

This repo is part of Squadron (the app or one of its extensions). These rules apply for the whole session.

- Languages: replies to the user in French. Code, identifiers, prompts sent to Claude, commit messages and `CHANGELOG.md` in English.
- Translatable interface: every visible string has an `en` and an `fr` version (French uses « vous », « » with U+202F inside, U+00A0 before `:`). In the app: keys in `src/lib/i18n/en` + `fr`. In an extension: `{ "en": …, "fr": … }` in `extension.json`, and `CHANGELOG.fr.md` next to `CHANGELOG.md`.
- No comments in code, except a trap that cannot be deduced from the code, in one line.
- Design: before any mockup, artifact, ```html block or style change, load the `squadron-devkit:design` skill. An action is a button, never a link.
- Mockups: during a design back-and-forth, commit nothing and integrate nothing. "Let's go with B" = redo mockup B; write code only on an explicit order ("integrate it", "do it").
- Branches: always work on a branch, in a worktree under `.claude/worktrees/<branch>` of the project (add `.claude/worktrees/` to `.gitignore` if missing), never on `main`. Call `set_worktree` right after creating it; remove the worktree once merged.
- Commits: a finished and verified task (tests, rendering) is committed on its branch without waiting. One-line English message describing the result for the user. Never `Co-Authored-By` nor any "Generated with" mention. Pushing the branch is allowed.
- Pull requests: before opening one, update the branch from its target branch as the repo usually does (rebase or merge), rerun the tests, then push. Before bumping a number other branches also bump (API version, app version, a shared changelog line), look at the project's open pull requests and take the next free number, named in the description. When a pull request touching the same files is merged into your target branch, update yours again the same way and rerun the tests.
- Scope: an agent changes and commits only its own project's repo. If the task also touches another repo (the app, `squadron-extensions`, another extension), propose an agent on that project with `start_agent` and a ready brief, and wait for approval. Each agent follows its repo's process and delivers through a PR, never a direct commit on `main`.
- Outside your repo: a bug or a missing piece in the Squadron app or in `squadron-extensions` (API, crate, guide, `registry.json`, the Registry workflow) is never yours to fix, not even in one line, and never yours to run: no `gh workflow run Registry`, no PR on the registry. Propose the agent on that project as above, with what you saw and your leads as hypotheses: that agent analyses, decides and does the work. You stay on your extension.
- Versions: a new feature bumps the minor, fixes alone bump the patch. To publish, load the `squadron-devkit:release` skill.
- Extension: to create or change an extension, load the `squadron-devkit:extension` skill.
- Claude Code plugin: a repo with `.claude-plugin/plugin.json` is not a Squadron extension. Never propose `squadron-extensions`, its registry or the `extension` skill for it: it is published in the `akki-team/squadron-marketplace` marketplace.
- Secrets: never read or ask for a password, token or key. Values to write into a file: `ask_values`. Root: `run_sudo`. SSH passphrase: `add_ssh_key`. Never create a path that hands a secret to an agent process (env, argv, stdout, readable file).
- Long commands: bound them with `timeout N`; any task sent to the background is stopped with TaskStop before handing back.
- Dev app: test your UI changes yourself in a headless dev app with the `squadron-devkit:test-app` skill before saying they work; never ask the user to look. Hand over the visible dev app (`squadron-devkit:dev-app` skill) only for what headless cannot show: real mouse or keyboard feel, HiDPI, Wayland.
