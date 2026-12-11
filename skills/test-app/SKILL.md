---
name: test-app
description: Test your own change in the Squadron app in a headless dev app you run yourself, out of the user's sight (`pnpm app --headless`, `scripts/drive.mjs`). Load after any UI change in the Squadron app, before saying it works.
---

# Test a Squadron change yourself

After any UI change in the Squadron app, check it here before saying it works. Ask the user only for what a headless app cannot show: real mouse or keyboard feel, HiDPI, Wayland. Debug builds on Linux only (akki-team/squadron#49).

## Launch

Headless apps share a few slots and need free memory (akki-team/squadron#277): `pnpm app --headless` waits until both are there. First ask, from the worktree, without launching:

```bash
timeout 60 pnpm app --check
```

`can launch now, …` (exit 0): launch. `would wait, …` (exit 1, pnpm adds an `ELIFECYCLE` line that here means nothing else): do other work first and check again, rather than hold a background task that waits. A worktree whose `scripts/app.mjs` has no `--check` predates the queue: skip this step, there it would launch a visible app.

Then launch from the same worktree, with the Bash tool's `run_in_background: true`. Never `&`, `nohup` or `( … &)`: without a background task, TaskStop has nothing to stop.

```bash
timeout 3600 pnpm app --headless > /tmp/squadron-<instance>.log 2>&1
```

`<instance>` is the worktree name. The app runs under Xvfb, with its own port, identifier `dev.squadron.desktop.dev.<instance>` and data. The first build takes a few minutes. Wait for that worktree's own process, as in the `squadron-devkit:dev-app` skill:

```bash
timeout 900 sh -c "until grep -qsxz 'SQUADRON_INSTANCE=<instance>' \$(pgrep -f 'target/debug/[s]quadron' | sed 's|.*|/proc/&/environ|') /dev/null || grep -q ELIFECYCLE /tmp/squadron-<instance>.log; do sleep 2; done"
```

`ELIFECYCLE`: the launch failed, read the log. The wait ending with neither the process nor `ELIFECYCLE`: run `tail -n 1` on the log. `… waiting, …` means it is still queued (`--check` does not reserve a slot, another agent may have taken it): run the same wait again. If that line says `0/<n> headless apps running`, only memory is short and nothing will free it: tell the user instead.

## Drive

Run `scripts/drive.mjs` from the same worktree: it finds its instance from its own checkout.

```bash
node scripts/drive.mjs run - <<'EOF'
const button = [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'New task' || b.ariaLabel === 'New task')
button.click()
await new Promise((r) => setTimeout(r, 300))
return document.querySelector('[role=dialog]')?.textContent
EOF
```

- The script runs in the main window as the body of an async function: `return` and `await` work. It never runs in another window: open the board window from `main` (Kanban, then `Pop out`) and check it with `shot`.
- It prints the return value as JSON, or `error <message>` and exits 1. Return text, numbers or arrays of them: a DOM node comes back as `{}`, `undefined` as `null`.
- Clicks are plain DOM calls (`button.click()`); find buttons by their text or `aria-label`.
- Synthetic pointer events (drag, resize): `new PointerEvent(type, { bubbles: true, pointerId: 1, clientX, clientY, buttons: 1 })`, all dispatched on the element that listens (the handle), since nothing is really captured. `pointerId: 1` is WebKit's mouse; any other id makes `setPointerCapture` throw `NotFoundError`.
- 30 s timeout by default; a third argument in ms raises it: `run script.js 60000`.

## Capture

```bash
node scripts/drive.mjs shot
```

Writes a PNG of the visible part of each open window (`main.png`, `board.png`…) in `$XDG_RUNTIME_DIR/squadron-dev-<instance>/` and prints their paths. Read them with the Read tool to see the screen. The app's output is also in `log` there.

## Stop

TaskStop the background task as soon as you are done, then check that the same `grep` now fails: a leftover process holds the instance's lock and blocks the next launch. Stopping also frees your slot for other agents: `pnpm app --check` no longer lists `<instance>`. With no task, or the process still alive, kill only this instance's:

```bash
for p in $(pgrep -f 'target/debug/[s]quadron'); do grep -qsz 'SQUADRON_INSTANCE=<instance>' /proc/$p/environ && kill $p; done
```

Never a bare `pkill -f target/debug/squadron`: it kills every worktree's dev app.

## Pitfalls

- The dev app sees the user's real projects: never change their data during a test. No real messages to agents, no card moves on real projects.
- `xvfb-run: spawn xvfb-run ENOENT`: Xvfb is missing. Ask before installing it with `run_sudo` (`apt install xvfb`).
