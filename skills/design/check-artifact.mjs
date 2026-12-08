#!/usr/bin/env node
import { spawn, execFileSync } from 'node:child_process'
import { createServer } from 'node:http'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { parseArgs } from 'node:util'

const USAGE = 'usage: node check-artifact.mjs <artifact folder | file.html> [--repo <squadron checkout>] [--widths 680,1280] [--out <dir>]'
const HEIGHT = 900
const MAX_CLICKS = 300
const TILE = 700
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const cleanups = []

function fail(message) {
  console.error(`check-artifact: ${message}`)
  cleanups.forEach((c) => c())
  process.exit(2)
}

function git(dir, ...args) {
  try {
    return execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
  } catch {
    return ''
  }
}

const isRepo = (dir) => dir && fs.existsSync(path.join(dir, 'src/app.css')) && fs.existsSync(path.join(dir, 'src-tauri/src/artifacts.rs'))

function findRepo(given) {
  if (given) return isRepo(path.resolve(given)) ? path.resolve(given) : fail(`--repo ${given} is not a Squadron checkout (no src/app.css + src-tauri/src/artifacts.rs)`)
  return [git(process.cwd(), 'rev-parse', '--show-toplevel'), process.env.SQUADRON_REPO].find(isRepo)
}

function loadTheme(repo) {
  const rs = fs.readFileSync(path.join(repo, 'src-tauri/src/artifacts.rs'), 'utf8')
  const main = path.dirname(path.resolve(repo, git(repo, 'rev-parse', '--git-common-dir') || '.git'))
  const fonts = new Map()
  for (const [, file, family, weight, rel] of rs.matchAll(/\(\s*"([^"]+\.woff2)",\s*"([^"]+)",\s*(\d+),\s*include_bytes!\(\s*"\.\.\/\.\.\/([^"]+)"/g)) {
    fonts.set(file, { family, weight, at: [repo, main].map((r) => path.join(r, rel)).find((p) => fs.existsSync(p)) })
  }
  const missing = [...fonts].filter(([, f]) => !f.at).map(([file]) => file)
  if (!fonts.size || missing.length) fail(`fonts of theme.css not found in ${repo}/node_modules (${missing.join(', ') || 'no FONTS in artifacts.rs'}): run pnpm install there`)
  const faces = [...fonts]
    .map(([file, f]) => `@font-face{font-family:'${f.family}';font-style:${file.endsWith('italic.woff2') ? 'italic' : 'normal'};font-weight:${f.weight};font-display:swap;src:url(/__squadron/fonts/${file}) format('woff2')}\n`)
    .join('')
  const app = fs.readFileSync(path.join(repo, 'src/app.css'), 'utf8').split(/\r?\n/).filter((l) => !l.startsWith('@import')).join('\n')
  const picker = path.join(repo, 'src-tauri/src/artifact-pick.js')
  return { css: `${faces}${app}\nhtml,body{height:auto!important;overflow:auto!important}\n`, fonts, picker: fs.existsSync(picker) ? fs.readFileSync(picker) : null }
}

const MIME = { html: 'text/html; charset=utf-8', htm: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8', json: 'application/json', md: 'text/plain; charset=utf-8', txt: 'text/plain; charset=utf-8', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', ico: 'image/x-icon', woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', otf: 'font/otf', mp4: 'video/mp4', webm: 'video/webm', mp3: 'audio/mpeg', wav: 'audio/wav', pdf: 'application/pdf' }
const mime = (file) => MIME[path.extname(file).slice(1).toLowerCase()] ?? 'application/octet-stream'

async function serve(folder, theme) {
  let csp = ''
  const server = createServer((req, res) => {
    const send = (status, type, body) => {
      res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', 'Content-Security-Policy': csp, 'Access-Control-Allow-Origin': '*' })
      res.end(body)
    }
    const url = decodeURIComponent(new URL(req.url, 'http://x').pathname)
    if (url === '/favicon.ico') return send(204, 'text/plain', '')
    if (theme && url === '/__squadron/theme.css') return send(200, mime('t.css'), theme.css)
    if (theme?.picker && url === '/__squadron/pick.js') return send(200, mime('t.js'), theme.picker)
    const font = theme && url.startsWith('/__squadron/fonts/') && theme.fonts.get(url.slice('/__squadron/fonts/'.length))
    if (font) return send(200, mime('t.woff2'), fs.readFileSync(font.at))
    const prefix = `/agent/${path.basename(folder)}/`
    const file = url.startsWith(prefix) && path.resolve(folder, url.slice(prefix.length))
    if (!file || !file.startsWith(folder + path.sep) || !fs.statSync(file, { throwIfNoEntry: false })?.isFile()) return send(404, 'text/plain', 'Not found')
    const body = fs.readFileSync(file)
    if (!mime(file).startsWith('text/html') || !theme?.picker) return send(200, mime(file), body)
    const html = body.toString('utf8')
    const at = html.toLowerCase().lastIndexOf('</body>')
    const tag = '<script src="/__squadron/pick.js"></script>'
    send(200, mime(file), at < 0 ? html + tag : html.slice(0, at) + tag + html.slice(at))
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const origin = `http://127.0.0.1:${server.address().port}`
  csp = `sandbox allow-scripts allow-forms allow-modals; default-src 'self' ${origin} https: data: blob: 'unsafe-inline' 'unsafe-eval'; connect-src 'self' ${origin} data: blob:; form-action 'none'`
  cleanups.push(() => server.close())
  return origin
}

function findChrome() {
  const home = os.homedir()
  const onPath = ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser'].flatMap((n) => (process.env.PATH ?? '').split(path.delimiter).map((d) => path.join(d, n)))
  const playwright = [path.join(home, '.cache/ms-playwright'), path.join(home, 'Library/Caches/ms-playwright')].flatMap((dir) => {
    const builds = fs.existsSync(dir) ? fs.readdirSync(dir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => b.split('-')[1] - a.split('-')[1]) : []
    return builds.flatMap((b) => ['chrome-linux64/chrome', 'chrome-linux/chrome', 'chrome-mac-arm64/Chromium.app/Contents/MacOS/Chromium', 'chrome-mac/Chromium.app/Contents/MacOS/Chromium'].map((s) => path.join(dir, b, s)))
  })
  return [process.env.CHROME_PATH, ...onPath, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ...playwright].find((p) => p && fs.statSync(p, { throwIfNoEntry: false })?.isFile())
}

async function launch(bin) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'check-artifact-chrome-'))
  const proc = spawn(bin, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', '--mute-audio', 'about:blank'], { stdio: 'ignore' })
  cleanups.push(() => {
    proc.kill('SIGKILL')
    fs.rmSync(profile, { recursive: true, force: true })
  })
  const portFile = path.join(profile, 'DevToolsActivePort')
  for (let i = 0; i < 150; i++) {
    const lines = fs.existsSync(portFile) ? fs.readFileSync(portFile, 'utf8').split('\n') : []
    if (lines[1]) return `ws://127.0.0.1:${lines[0]}${lines[1]}`
    await sleep(100)
  }
  fail(`${bin} did not open its DevTools port`)
}

function connect(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url)
    const pending = new Map()
    const handlers = []
    let id = 0
    ws.onmessage = (e) => {
      const msg = JSON.parse(e.data)
      const waiting = pending.get(msg.id)
      if (waiting) {
        pending.delete(msg.id)
        msg.error ? waiting.ko(new Error(msg.error.message)) : waiting.ok(msg.result)
      } else if (msg.method) handlers.forEach((h) => h(msg))
    }
    ws.onerror = () => reject(new Error('cannot reach Chrome DevTools'))
    ws.onopen = () =>
      resolve({
        send: (method, params = {}, sessionId) =>
          new Promise((ok, ko) => {
            pending.set(++id, { ok, ko })
            ws.send(JSON.stringify({ id, method, params, sessionId }))
          }),
        on: (h) => handlers.push(h),
        close: () => ws.close(),
      })
  })
}

function inPage() {
  const CONTROLS = 'button, [role=button], [role=tab], [role=switch], [role=checkbox], [role=radio], [role=menuitem], [role=menuitemradio], [role=menuitemcheckbox], [role=option], input[type=checkbox], input[type=radio], input[type=range], select, summary, a[href], [onclick], [tabindex]:not([tabindex="-1"])'
  const STATE = /^(active|on|off|selected|current|checked|open|opened|closed|expanded|collapsed|disabled|hover|focus|is-.+|has-.+)$/
  const transparent = (c) => !c || c === 'transparent' || /rgba\(.*,\s*0\)$/.test(c)
  const shown = (e) => {
    const r = e.getBoundingClientRect()
    return r.width > 0 && r.height > 0 && e.checkVisibility({ visibilityProperty: true, opacityProperty: true })
  }
  const label = (e) => (e.getAttribute('aria-label') || e.getAttribute('title') || e.textContent || e.value || '').replace(/\s+/g, ' ').trim().slice(0, 50)
  const describe = (el) => {
    const parts = []
    for (let e = el; e && e !== document.body && e !== document.documentElement && !e.dataset?.variant && parts.length < 4; e = e.parentElement) {
      const classes = [...e.classList].filter((c) => !STATE.test(c)).slice(0, 2)
      let part = e.tagName.toLowerCase() + classes.map((c) => '.' + c).join('')
      if (e.parentElement && e.parentElement.children.length > 1) part += `:nth-child(${[...e.parentElement.children].indexOf(e) + 1})`
      parts.unshift(part)
    }
    const variant = el.closest?.('[data-variant]')?.dataset.variant
    return (variant ? `[${variant}] ` : '') + (parts.join(' > ') || el.tagName.toLowerCase())
  }
  const edges = (e) => {
    if (e === document.body || e === document.documentElement) return false
    const cs = getComputedStyle(e)
    const side = (s) => parseFloat(cs[`border${s}Width`]) > 0 && cs[`border${s}Style`] !== 'none' && !transparent(cs[`border${s}Color`])
    let under = e.parentElement
    while (under && transparent(getComputedStyle(under).backgroundColor)) under = under.parentElement
    const fill = !transparent(cs.backgroundColor) && cs.backgroundColor !== (under ? getComputedStyle(under).backgroundColor : '')
    return fill || cs.backgroundImage !== 'none' || cs.boxShadow !== 'none' || side('Left') || side('Right')
  }
  const clips = (e) => getComputedStyle(e).overflowX !== 'visible'
  const isControl = (e) => {
    if (e.matches(CONTROLS)) return true
    if (getComputedStyle(e).cursor !== 'pointer') return false
    return !e.parentElement || getComputedStyle(e.parentElement).cursor !== 'pointer'
  }
  const key = (e) => describe(e)
  const looksActive = (e) => ['aria-selected', 'aria-pressed', 'aria-checked', 'aria-current'].some((a) => e.getAttribute(a) && e.getAttribute(a) !== 'false') || e.checked === true || /\b(active|on|selected|current|checked|is-active)\b/.test(e.getAttribute('class') ?? '')
  const formState = () => JSON.stringify([...document.querySelectorAll('input, select, textarea')].map((e) => [e.value, e.checked, e.selectedIndex]).concat([[location.hash]]))

  return {
    audit() {
      const found = []
      const add = (level, kind, el, detail = '') => found.push({ level, kind, where: el ? describe(el) : '', detail })
      let sandboxed = false
      try {
        localStorage.length
      } catch {
        sandboxed = true
      }
      const theme = document.querySelector('link[rel~=stylesheet][href*="/__squadron/theme.css"]')
      if (theme) {
        if (!theme.sheet) add('error', 'theme.css did not load', theme)
        const sans = [...document.fonts].filter((f) => f.family.replace(/["']/g, '') === 'DM Sans')
        if (!sans.some((f) => f.status === 'loaded')) add('error', 'DM Sans never loaded: the page renders in a fallback font')
        if (!getComputedStyle(document.body).fontFamily.includes('DM Sans')) add('error', 'body font is not DM Sans: CSS loaded after theme.css overrides it', document.body, getComputedStyle(document.body).fontFamily)
      } else add('warning', 'no <link rel="stylesheet" href="/__squadron/theme.css">: only right for an artifact that is not a Squadron mock-up')
      if (transparent(getComputedStyle(document.body).backgroundColor) && transparent(getComputedStyle(document.documentElement).backgroundColor)) add('error', 'transparent page background')

      const page = document.scrollingElement
      for (const e of [document.documentElement, document.body]) {
        const cs = getComputedStyle(e)
        if (/hidden|clip/.test(cs.overflowY) && e.scrollHeight > e.clientHeight + 2) add('error', 'page does not scroll: overflow hidden on html/body hides the content below', e, `${e.scrollHeight - e.clientHeight}px unreachable`)
      }
      if (page.scrollHeight > innerHeight + 1) {
        const y = scrollY
        scrollTo(0, page.scrollHeight)
        if (scrollY <= y) add('error', 'page does not scroll to its bottom', null, `${page.scrollHeight - innerHeight}px unreachable`)
        scrollTo(0, y)
      }
      if (page.scrollWidth > innerWidth + 1) add('warning', 'page wider than the panel: horizontal scroll', null, `${page.scrollWidth}px > ${innerWidth}px`)

      const all = [...document.body.querySelectorAll('*')].filter((e) => !/^(SCRIPT|STYLE|LINK|META|TEMPLATE|NOSCRIPT|BR|WBR)$/.test(e.tagName) && !(e.closest('svg') && e.tagName.toLowerCase() !== 'svg') && shown(e))
      const outermost = new Set()
      const once = (e) => ![...outermost].some((o) => o.contains(e)) && outermost.add(e)

      for (const e of [document.documentElement, document.body, ...all]) {
        const cs = getComputedStyle(e)
        if (e !== document.documentElement && e !== document.body) {
          if (cs.overflowX !== 'visible' && e.clientWidth > 0 && e.scrollWidth > e.clientWidth + 1) {
            if (cs.textOverflow === 'ellipsis') add('warning', 'text truncated with an ellipsis', e, `"${label(e)}"`)
            else if (/hidden|clip/.test(cs.overflowX)) add('error', 'content clipped horizontally (fixed width or nowrap?)', e, `${e.scrollWidth - e.clientWidth}px cut off: "${label(e)}"`)
            else add('warning', 'content wider than its scroll box: cut off at this width unless it is meant to scroll', e, `${e.scrollWidth - e.clientWidth}px hidden`)
          }
          if (/hidden|clip/.test(cs.overflowY) && e.clientHeight > 0 && e.scrollHeight > e.clientHeight + 2) {
            if (cs.webkitLineClamp && cs.webkitLineClamp !== 'none') add('warning', 'text truncated by line-clamp', e, `"${label(e)}"`)
            else add('error', 'content clipped vertically (fixed height?)', e, `${e.scrollHeight - e.clientHeight}px cut off: "${label(e)}"`)
          }
        }
        if (cs.pointerEvents === 'none' && (e.matches(CONTROLS) || e.querySelector(CONTROLS)) && once(e)) add('error', 'pointer-events: none on a control: it cannot be clicked', e)
      }

      const range = document.createRange()
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
      for (let n; (n = walker.nextNode()); ) {
        const host = n.parentElement
        if (!n.data.trim() || !host || host.closest('svg, script, style, template, noscript, select, option') || !shown(host)) continue
        range.selectNodeContents(n)
        const rects = [...range.getClientRects()].filter((r) => r.width > 0)
        if (!rects.length) continue
        const t = { left: Math.min(...rects.map((r) => r.left)), right: Math.max(...rects.map((r) => r.right)), top: Math.min(...rects.map((r) => r.top)), bottom: Math.max(...rects.map((r) => r.bottom)) }
        const text = `"${n.data.replace(/\s+/g, ' ').trim().slice(0, 40)}"`
        const h = host.getBoundingClientRect()
        if (getComputedStyle(host).display !== 'inline' && !clips(host) && Math.max(h.left - t.left, t.right - h.right) > 1) {
          add('error', 'text wider than its element (fixed width?)', host, `${text} sticks out ${Math.round(Math.max(h.left - t.left, t.right - h.right))}px`)
          continue
        }
        let box = host
        while (box && box !== document.body && !edges(box) && !clips(box)) box = box.parentElement
        if (!box || box === document.body || clips(box)) continue
        const b = box.getBoundingClientRect()
        const over = Math.max(b.left - t.left, t.right - b.right)
        if (over > 1 || b.top - t.top > 2 || t.bottom - b.bottom > 2) add('error', 'text overflows its box', box, `${text} sticks out ${Math.round(Math.max(over, b.top - t.top, t.bottom - b.bottom))}px`)
        else if (Math.min(t.left - b.left, b.right - t.right) < 2) add('error', 'text touches the edge of its box (no horizontal padding)', box, text)
      }

      for (const e of all) {
        let parent = e.parentElement
        let positioned = /absolute|fixed|sticky/.test(getComputedStyle(e).position)
        while (parent && parent !== document.body && !edges(parent) && !clips(parent)) {
          positioned ||= /absolute|fixed|sticky/.test(getComputedStyle(parent).position)
          parent = parent.parentElement
        }
        if (positioned || !parent || parent === document.body || clips(parent)) continue
        const r = e.getBoundingClientRect()
        const b = parent.getBoundingClientRect()
        const over = Math.max(b.left - r.left, r.right - b.right, b.top - r.top, r.bottom - b.bottom)
        if (over > 1 && once(e)) add('error', 'element sticks out of its box', e, `${Math.round(over)}px outside ${describe(parent)}`)
      }

      for (const e of all) {
        const r = e.getBoundingClientRect()
        const cs = getComputedStyle(e)
        const filled = !transparent(cs.backgroundColor) || /gradient/.test(cs.backgroundImage)
        const round = parseFloat(cs.borderTopLeftRadius) >= Math.min(r.width, r.height) / 2 - 0.5
        if (!e.children.length && !e.textContent.trim() && filled && !round && Math.min(r.width, r.height) >= 16 && !/^(img|svg|canvas|video|input|textarea|select|hr|iframe|progress|meter|picture|object|embed)$/i.test(e.tagName) && !e.getAttribute('role') && !e.getAttribute('aria-label')) {
          add('warning', 'empty filled block: placeholder or invented decoration?', e, `${Math.round(r.width)}×${Math.round(r.height)}`)
        }
      }

      const shape = (e, depth = 0) => (depth > 3 ? '' : `${e.tagName}${[...e.classList].filter((c) => !STATE.test(c)).sort().join('.')}(${[...e.children].filter((c) => shown(c) && getComputedStyle(c).display !== 'inline').map((c) => shape(c, depth + 1)).join(',')})`)
      for (const parent of [document.body, ...all]) {
        const groups = new Map()
        for (const c of [...parent.children].filter(shown)) {
          const first = [...c.classList].find((x) => !STATE.test(x))
          if (first && !/^(P|BUTTON|A|LABEL|INPUT|SELECT|TEXTAREA|SPAN|STRONG|EM|CODE)$/.test(c.tagName)) groups.set(`${c.tagName}.${first}`, [...(groups.get(`${c.tagName}.${first}`) ?? []), c])
        }
        for (const [name, rows] of groups) {
          if (rows.length < 3) continue
          const shapes = rows.map((r) => shape(r))
          const counts = shapes.reduce((m, s) => m.set(s, (m.get(s) ?? 0) + 1), new Map())
          const major = [...counts].sort((a, b) => b[1] - a[1])[0][0]
          const odd = rows.filter((_, i) => shapes[i] !== major)
          if (odd.length && odd.length <= rows.length / 2) add('warning', 'rows of a list not alike', odd[0], `${odd.length} of ${rows.length} ${name.toLowerCase()} rows differ in structure: ${odd.map((o) => `"${label(o).slice(0, 20)}"`).join(', ')}`)
        }
      }

      for (const a of document.querySelectorAll('a')) {
        const href = a.getAttribute('href')
        if (shown(a) && (href === null || href === '' || href === '#' || /^javascript:/i.test(href))) add('error', 'action drawn as a link (<a> without a destination): use a button', a, `"${label(a)}"`)
      }

      const variants = [...document.querySelectorAll('[data-variant]')].filter(shown).map((v) => {
        const r = v.getBoundingClientRect()
        return { title: v.dataset.variant, x: r.left + scrollX, y: r.top + scrollY, w: r.width, h: r.height }
      })
      if (!variants.length) add('warning', 'no data-variant on the variants: screenshots are full-page tiles')
      return { found, sandboxed, variants, height: page.scrollHeight, width: page.scrollWidth }
    },

    next(tested) {
      const el = [...document.body.querySelectorAll('*')].find((e) => isControl(e) && shown(e) && !tested.includes(key(e)) && !e.disabled && e.getAttribute('aria-disabled') !== 'true' && !(e.tagName === 'INPUT' && !/checkbox|radio|range/.test(e.type)))
      return el ? this.arm(el) : null
    },

    find(k) {
      const el = [...document.body.querySelectorAll('*')].find((e) => isControl(e) && shown(e) && key(e) === k)
      return el ? this.arm(el) : null
    },

    arm(el) {
      el.scrollIntoView({ block: 'center', inline: 'center' })
      const r = el.getBoundingClientRect()
      const x = r.left + r.width / 2
      const y = r.top + r.height / 2
      const hit = document.elementFromPoint(x, y)
      const covered = getComputedStyle(el).pointerEvents === 'none' ? 'pointer-events: none' : !hit ? 'nothing (outside the viewport)' : hit !== el && !el.contains(hit) ? describe(hit) : ''
      this.el = el
      this.scroll = scrollY
      this.mutations = 0
      this.removed = 0
      this.before = formState()
      this.observer?.disconnect()
      const count = (list) => {
        for (const m of list) {
          this.mutations++
          for (const n of m.removedNodes) if (n.nodeType === 1) this.removed += 1 + n.getElementsByTagName('*').length
        }
      }
      this.observer = new MutationObserver(count)
      this.observer.observe(document, { subtree: true, childList: true, attributes: true, characterData: true })
      this.count = count
      return { key: key(el), what: `${el.tagName.toLowerCase()} "${label(el)}" ${describe(el)}`, select: el.tagName === 'SELECT', x, y, covered, active: looksActive(el) }
    },

    pick() {
      const s = this.el
      s.selectedIndex = (s.selectedIndex + 1) % s.options.length
      this.before = formState()
      s.dispatchEvent(new Event('input', { bubbles: true }))
      s.dispatchEvent(new Event('change', { bubbles: true }))
    },

    result() {
      this.count(this.observer.takeRecords())
      this.observer.disconnect()
      return { changed: this.mutations > 0 || formState() !== this.before || scrollY !== this.scroll, rebuilt: !this.el.isConnected, removed: this.removed, scrollReset: this.scroll > 100 && scrollY < this.scroll - 100 }
    },
  }
}

async function main() {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { repo: { type: 'string' }, widths: { type: 'string', default: '680,1280' }, out: { type: 'string' }, help: { type: 'boolean', short: 'h' } } })
  if (values.help || positionals.length !== 1) fail(USAGE)
  const widths = values.widths.split(',').map(Number)
  if (widths.some((w) => !(w > 0))) fail(USAGE)
  const target = path.resolve(positionals[0])
  const isDir = fs.statSync(target, { throwIfNoEntry: false })?.isDirectory()
  const folder = isDir ? target : path.dirname(target)
  const entry = isDir ? 'index.html' : path.basename(target)
  if (!/\.html?$/.test(entry) || !fs.existsSync(path.join(folder, entry))) fail(`no html entry at ${path.join(folder, entry)} (only html artifacts are checked)`)
  const html = fs.readFileSync(path.join(folder, entry), 'utf8')
  const repo = findRepo(values.repo)
  if (!repo && html.includes('/__squadron/theme.css')) fail('the artifact links /__squadron/theme.css: pass --repo <squadron checkout> (or set SQUADRON_REPO) so it is served from its src/app.css')
  const theme = repo ? loadTheme(repo) : null
  const out = path.resolve(values.out ?? path.join(os.tmpdir(), 'check-artifact', path.basename(folder)))
  if (process.env.SQUADRON_ARTIFACTS && out.startsWith(path.resolve(process.env.SQUADRON_ARTIFACTS))) fail('--out must be outside $SQUADRON_ARTIFACTS: every new file there reloads the panel')
  fs.mkdirSync(out, { recursive: true })
  for (const f of fs.readdirSync(out)) if (f.endsWith('.png')) fs.rmSync(path.join(out, f))

  const timer = setTimeout(() => fail('timed out after 4 minutes'), 240_000)
  const origin = await serve(folder, theme)
  const chrome = findChrome() ?? fail('no Chrome or Chromium found (set CHROME_PATH)')
  const cdp = await connect(await launch(chrome))
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' })
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true })
  const s = (method, params) => cdp.send(method, params, sessionId)

  const findings = new Map()
  let phase = ''
  const record = (level, kind, where = '', detail = '', width = '', grouped = false) => {
    const id = grouped ? `${level}|${kind}` : `${level}|${kind}|${where.replace(/:nth-child\(\d+\)|"[^"]*"/g, '')}|${detail.replace(/\d+px|"[^"]*"/g, '')}`
    const f = findings.get(id) ?? { level, kind, where, detail, count: 0, widths: new Set() }
    f.count++
    if (width) f.widths.add(width)
    findings.set(id, f)
  }
  let loaded = () => {}
  let navigations = 0
  cdp.on(({ method, params, sessionId: from }) => {
    if (from !== sessionId) return
    if (method === 'Runtime.exceptionThrown') record('error', `JS error ${phase}`, '', (params.exceptionDetails.exception?.description ?? params.exceptionDetails.text).split('\n')[0])
    if (method === 'Runtime.consoleAPICalled' && /error|assert/.test(params.type)) record('error', `console.${params.type} ${phase}`, '', params.args.map((a) => a.value ?? a.description).join(' '))
    if (method === 'Log.entryAdded' && params.entry.level === 'error') record('error', `${params.entry.source} error ${phase}`, '', `${params.entry.text}${params.entry.url ? ` (${params.entry.url})` : ''}`)
    if (method === 'Page.javascriptDialogOpening') {
      record('warning', `native ${params.type}() dialog ${phase}`, '', params.message)
      s('Page.handleJavaScriptDialog', { accept: true })
    }
    if (method === 'Page.frameNavigated' && !params.frame.parentId) navigations++
    if (method === 'Page.loadEventFired') loaded()
  })
  await Promise.all(['Page.enable', 'Runtime.enable', 'Log.enable'].map((m) => s(m)))

  const evaluate = async (expression) => {
    const r = await s('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text)
    return r.result.value
  }
  const call = (fn, ...args) => evaluate(`window.__checkArtifact.${fn}(...${JSON.stringify(args)})`)
  const url = `${origin}/agent/${encodeURIComponent(path.basename(folder))}/${entry}`
  const load = async () => {
    const done = new Promise((r) => (loaded = r))
    await s('Page.navigate', { url })
    await Promise.race([done, sleep(10_000)])
    await evaluate('document.fonts.ready.then(() => new Promise((r) => setTimeout(r, 300)))')
    await evaluate(`window.__checkArtifact = (${inPage})()`)
    navigations = 0
  }
  const click = async (info) => {
    if (info.select) await call('pick')
    else
      for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await s('Input.dispatchMouseEvent', { type, x: info.x, y: info.y, button: type === 'mouseMoved' ? 'none' : 'left', clickCount: 1 })
    await sleep(200)
    if (navigations) {
      record('error', 'control navigates away from the mockup', info.what)
      await load()
      return null
    }
    return call('result')
  }

  const shots = []
  for (const [i, width] of widths.entries()) {
    await s('Emulation.setDeviceMetricsOverride', { width, height: HEIGHT, deviceScaleFactor: 2, mobile: false })
    phase = `at load (${width}px)`
    await load()
    const audit = await call('audit')
    if (!audit.sandboxed) fail('harness error: localStorage is reachable, the sandbox is not applied')
    for (const f of audit.found) record(f.level, f.kind, f.where, f.detail, `${width}px`)
    const tiles = audit.variants.length ? audit.variants : [{ title: 'page', x: 0, y: 0, w: audit.width, h: audit.height }]
    for (const [n, v] of tiles.entries()) {
      const x = Math.max(0, v.x - 8)
      const top = Math.max(0, v.y - 8)
      const bottom = Math.min(audit.height, v.y + v.h + 8)
      const parts = Math.ceil((bottom - top) / TILE)
      const name = `${width}-${n + 1}-${v.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'variant'}`
      for (let k = 0; k < parts; k++) {
        const y = top + k * TILE
        const { data } = await s('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x, y, width: Math.min(v.w + 16, audit.width - x), height: Math.min(TILE, bottom - y), scale: 1 } })
        const file = path.join(out, `${name}${parts > 1 ? `-part${k + 1}` : ''}.png`)
        fs.writeFileSync(file, Buffer.from(data, 'base64'))
        shots.push(file)
      }
    }
    if (i > 0) continue

    await evaluate('scrollTo(0, 0)')
    const tested = []
    const retry = []
    let clicked = 0
    for (let info; clicked < MAX_CLICKS && (info = await call('next', tested)); ) {
      tested.push(info.key)
      if (info.covered) {
        retry.push(info.key)
        continue
      }
      phase = `after clicking ${info.what}`
      clicked++
      const r = await click(info)
      if (!r) continue
      if (r.rebuilt) record('error', 'click replaces the control itself (DOM rebuilt with innerHTML): the page blinks, loses scroll, focus and transitions; update the elements in place', info.what, '', '', true)
      else if (r.removed >= 25) record('warning', 'click removes many elements: rebuilt instead of updated in place?', info.what, '', '', true)
      if (r.scrollReset) record('error', 'click resets the scroll position', info.what)
      if (!r.changed && !info.select && !info.active) retry.push(info.key)
    }
    for (const k of retry) {
      const info = await call('find', k)
      if (!info) continue
      if (info.covered) {
        record('error', 'control cannot be clicked: something covers it', info.what, `under ${info.covered}`)
        continue
      }
      phase = `after clicking ${info.what}`
      clicked++
      const r = await click(info)
      if (r && !r.changed && !info.active) record('error', 'control does nothing when clicked', info.what)
    }
    record('info', `${clicked} clicks on ${tested.length} controls at ${width}px`)
  }
  clearTimeout(timer)
  cdp.close()
  cleanups.forEach((c) => c())

  const list = [...findings.values()]
  const errors = list.filter((f) => f.level === 'error')
  const warnings = list.filter((f) => f.level === 'warning')
  const line = (f) => `  ${f.level === 'error' ? '✗' : f.level === 'warning' ? '!' : '·'} ${f.kind}${f.where ? `\n      at ${f.where}` : ''}${f.detail ? `\n      ${f.detail}` : ''}${f.count > 1 ? `  (×${f.count})` : ''}${f.widths.size && f.widths.size < widths.length ? `  [${[...f.widths].join(', ')}]` : ''}`
  console.log(`check-artifact ${path.join(folder, entry)}  (theme: ${repo ? `${repo}/src/app.css` : 'none'}, widths ${widths.join(', ')}px, sandboxed like the panel)`)
  for (const group of [errors, warnings, list.filter((f) => f.level === 'info')]) if (group.length) console.log(group.map(line).join('\n'))
  console.log(`\nScreenshots (2x), read each one before showing the artifact:\n${shots.map((f) => `  ${f}`).join('\n')}`)
  console.log(`\n${errors.length} error(s), ${warnings.length} warning(s)${errors.length ? ': fix and run again' : ''}`)
  process.exit(errors.length ? 1 : 0)
}

process.on('SIGINT', () => fail('interrupted'))
main().catch((e) => fail(e.stack ?? String(e)))
