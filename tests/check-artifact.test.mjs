import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const here = (p) => fileURLToPath(new URL(p, import.meta.url))
const repo = process.env.SQUADRON_REPO
const run = (fixture) => spawnSync('node', [here('../skills/design/check-artifact.mjs'), here(`check-artifact/${fixture}`), '--repo', repo, '--out', here(`../.check-out/${fixture}`)], { encoding: 'utf8', timeout: 120_000 })

test('flags every defect of the broken fixture', { skip: !repo && 'set SQUADRON_REPO to a Squadron checkout' }, () => {
  const { status, stdout } = run('broken')
  assert.equal(status, 1, stdout)
  for (const kind of ['page does not scroll', 'content clipped horizontally', 'text wider than its element', 'text touches the edge', 'action drawn as a link', 'pointer-events: none', 'DOM rebuilt with innerHTML', 'SecurityError', 'control does nothing', 'empty filled block', 'rows of a list not alike']) assert.match(stdout, new RegExp(kind.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), kind)
})

test('flags a classic script whose top-level name collides with a window global', { skip: !repo && 'set SQUADRON_REPO to a Squadron checkout' }, () => {
  const { status, stdout } = run('global-name')
  assert.equal(status, 1, stdout)
  assert.match(stdout, /Identifier 'top' has already been declared/)
})

test('passes the clean fixture', { skip: !repo && 'set SQUADRON_REPO to a Squadron checkout' }, () => {
  const { status, stdout } = run('clean')
  assert.equal(status, 0, stdout)
})
