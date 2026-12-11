import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const config = process.env.ATLAS_BROWSER_CONFIG ?? join(homedir(), '.agent-browser', 'config.json')
assert.ok(existsSync(config), `Browser configuration missing at ${config}`)
assert.ok(!Object.keys(process.env).some(key => /^AGENT_BROWSER_|^CHROME_|^CHROMIUM_|^CDP_|^PLAYWRIGHT_|^PUPPETEER_/.test(key)),
  'Resolve inherited browser settings before launching the isolated smoke test.')
const session = `cyberverse-test-${randomBytes(5).toString('hex')}`
const base = new URL(process.argv[2] ?? 'http://127.0.0.1:4320/')
assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname), 'Run the smoke test on loopback.')

function browser(...args) {
  const output = execFileSync('agent-browser', [
    '--config', config, '--headed', 'false', '--no-auto-connect', '--session', session, '--json', ...args,
  ], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] })
  const result = JSON.parse(output)
  assert.ok(result.success, result.error)
  return result.data
}

function reference(role, name, scope) {
  const args = ['snapshot', '-i']
  if (scope) args.push('-s', scope)
  const refs = browser(...args).refs ?? {}
  const match = Object.entries(refs).find(([, item]) => item.role === role && item.name === name)
  assert.ok(match, `Missing ${role} “${name}”`)
  return '@' + match[0]
}

function click(name, scope) {
  browser('click', reference('button', name, scope))
}

const panel = '.inspector'
const overview = 'The cybersecurity universe'
const nodeName = 'Cortex Cloud'
const productRoute = '#/cybersecurity/application-security/aspm/palo-alto-networks/cortex-cloud'

try {
  browser('open', base.href)
  browser('set', 'viewport', '1440', '900')
  browser('wait', '--fn', 'document.querySelectorAll(".map-label").length === 9 && !!document.querySelector("canvas")')
  reference('heading', overview)
  click('Start exploring')
  browser('wait', '--fn', '!!document.querySelector(".flight-overlay")', '--timeout', '6000')
  browser('wait', '--fn', '!document.querySelector(".flight-overlay") && document.querySelector(".inspector h1")?.textContent === "Application Security"', '--timeout', '8500')
  reference('heading', 'Application Security')
  click('ASPM', panel)
  reference('heading', 'ASPM')
  click('Palo Alto Networks', panel)
  reference('heading', 'Palo Alto Networks')
  click(nodeName, panel)
  reference('heading', nodeName)
  reference('button', 'Cycode ASPM', '.overlap')
  click('Filter peers by CNAPP', '.overlap')
  const { url } = browser('get', 'url')
  assert.equal(new URL(url).hash, productRoute + '?cap=cnapp')
  reference('heading', nodeName)
  reference('button', 'Wiz Cloud', '.overlap')
  reference('button', 'Microsoft Defender for Cloud', '.overlap')
  assert.ok(!browser('snapshot', '-i', '-s', '.overlap').snapshot.includes('Cycode ASPM'))
  browser('back')
  reference('button', 'Cycode ASPM', '.overlap')
  browser('forward')
  reference('button', 'Wiz Cloud', '.overlap')

  browser('open', new URL(productRoute + '?cap=cnapp', base).href)
  browser('reload')
  browser('wait', '--fn', 'document.querySelector(".overlap button[aria-pressed=true]")?.textContent === "CNAPP"', '--timeout', '6000')
  reference('heading', nodeName)
  browser('fill', reference('combobox', 'Search the atlas'), 'Cloud Security')
  reference('option', 'Cloud Security Domain')
  browser('press', 'Enter')
  reference('heading', 'Cloud Security')
  browser('select', reference('combobox', 'Dataset'), 'example-biotechnology')
  browser('wait', '--fn', 'document.querySelector("#explorer-heading")?.textContent === "A biotechnology atlas"', '--timeout', '6000')
  reference('heading', 'A biotechnology atlas')
  click('Catalog view')
  reference('button', 'Immunology', '.directory')
  click('Immunology', '.directory')
  reference('heading', 'Immunology')
  click('Immune Research A', panel)
  reference('heading', 'Immune Research A')
  click('3D view')
  browser('wait', '--fn', 'Array.from(document.querySelectorAll(".map-label")).some(label => getComputedStyle(label).visibility === "visible")', '--timeout', '6000')
  browser('eval', 'document.querySelector("canvas").getContext("webgl2").getExtension("WEBGL_lose_context").loseContext()')
  browser('wait', '--fn', '!document.querySelector("canvas")', '--timeout', '6000')
  reference('heading', 'Immune Research A')
  browser('set', 'viewport', '393', '852')
  browser('open', new URL('?verify=mobile' + productRoute + '?cap=cnapp', base).href)
  const labelsFit = `(() => {
    const labels = [...document.querySelectorAll(".map-label")].filter(label => getComputedStyle(label).visibility === "visible");
    const inspector = document.querySelector(".inspector");
    if (!inspector || labels.length < 1) return false;
    const overlap = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
    const panel = inspector.getBoundingClientRect();
    return labels.every((label, index) => {
      const rectangle = label.getBoundingClientRect();
      return rectangle.left >= 0 && rectangle.right <= innerWidth && rectangle.height >= 30 &&
        parseFloat(getComputedStyle(label).fontSize) >= 12 && !overlap(rectangle, panel) &&
        labels.slice(0, index).every(previous => !overlap(rectangle, previous.getBoundingClientRect()));
    });
  })()`
  browser('wait', '--fn', labelsFit, '--timeout', '7000')
  click('Details', panel)
  reference('button', 'Filter peers by CNAPP', '.overlap')
  browser('wait', '--fn', labelsFit, '--timeout', '7000')
  browser('set', 'viewport', '320', '640')
  browser('wait', '--fn', labelsFit, '--timeout', '7000')
  browser('set', 'media', 'reduced-motion')
  click('Up one level')
  reference('heading', 'Palo Alto Networks')
  assert.ok(!browser('snapshot', '-i').snapshot.includes('Flying to'))
  browser('wait', '--fn', '!document.querySelector(".flight-overlay") && !!document.querySelector("canvas")', '--timeout', '6000')

  console.log('Browser navigation, peer switching, history, deep links, search, dataset switching, WebGL fallback, mobile marker layout and reduced motion passed.')
} finally {
  browser('close')
}
