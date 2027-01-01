// From the repository root, run node apps/web/scripts/check-transitions.mjs.
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

const root = fileURLToPath(new URL('../', import.meta.url))

async function checkPanorama(page, reducedMotion) {
  const title = page.locator('.pano-title')
  const x = () => title.evaluate((el) => el.getBoundingClientRect().left)
  const home = await x()
  for (const direction of [1, -1]) {
    const before = await x()
    await page.mouse.move(240 - direction * 160, 104)
    await page.mouse.down()
    await page.mouse.move(240 + direction * 160, 104, { steps: 8 })
    assert.ok(direction * ((await x()) - before) > 0, 'Title must follow the drag across the seam')
    // Arm the sampler before release. A locator round trip after mouse.up()
    // can miss the first edge on a busy machine.
    await title.evaluate((el, reduced) => {
      window.titleSamples = new Promise((resolve) => {
        window.addEventListener('pointerup', async () => {
          const positions = []
          const end = performance.now() + (reduced ? 50 : 950)
          do {
            positions.push(el.getBoundingClientRect().left)
            await new Promise(requestAnimationFrame)
          } while (performance.now() < end)
          resolve(positions)
        }, { once: true })
      })
    }, reducedMotion === 'reduce')
    await page.mouse.up()
    const samples = await page.evaluate(() => window.titleSamples)
    if (reducedMotion !== 'reduce') {
      const right = samples.findIndex((v) => v > 240)
      const left = samples.findIndex((v) => v < -120)
      assert.ok(right >= 0 && left >= 0 && direction * (left - right) > 0, 'Title must cross both edges in order')
    }
    const section = page.locator('.pano-section:not([inert])')
    assert.equal(await section.evaluate((el) => el === el.parentElement.lastElementChild), direction === 1)
  }
  assert.ok(Math.abs(await x() - home) < 1, 'Round trip must restore the title')
  if (reducedMotion === 'reduce') return

  // Catch the title before it leaves the right edge, then reverse the swipe.
  await page.mouse.move(80, 104)
  await page.mouse.down()
  await page.mouse.move(400, 104, { steps: 8 })
  await page.mouse.up()
  await page.waitForFunction(() => document.querySelector('.pano-title').getBoundingClientRect().left > 100)
  await page.mouse.down()
  const caught = await x()
  await page.waitForTimeout(80)
  assert.equal(await x(), caught)
  await page.mouse.move(80, 104, { steps: 8 })
  await page.mouse.up()
  await page.waitForFunction((origin) => {
    const el = document.querySelector('.pano-title')
    return Math.abs(el.getBoundingClientRect().left - origin) < 0.01
  }, home)
}

const server = await createServer({ root, logLevel: 'error', server: { port: 0 } })
let browser
try {
  await server.listen()
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
  for (const reducedMotion of ['no-preference', 'reduce']) {
    const page = await browser.newPage({ viewport: { width: 480, height: 864 }, reducedMotion })
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    page.setDefaultTimeout(5000)
    page.setDefaultNavigationTimeout(30000)
    // Log the actual Web Animations options before completed animations disappear.
    await page.addInitScript(() => {
      window.tracks = []
      const animate = Element.prototype.animate
      Element.prototype.animate = function (frames, options) {
        const animation = animate.call(this, frames, options)
        const { delay, duration } = animation.effect.getTiming()
        const end = animation.effect.getKeyframes().at(-1)?.transform
        window.tracks.push([this.classList[0], delay, duration, end])
        return animation
      }
    })
    await page.goto(server.resolvedUrls.local[0], { waitUntil: 'networkidle' })
    const active = '.page-host[data-active="true"] '
    const back = '.nav-bar [aria-label="Back"]'
    const start = '.start:not([data-hidden])'
    const step = async (selector, destination) => {
      await page.evaluate(() => { window.tracks = [] })
      await page.locator(selector).first().click()
      await page.locator(destination).first().waitFor()
      await page.waitForFunction(() => {
        const root = document.querySelector('.page-stack') ?? document.querySelector('.start')
        return !root.getAnimations({ subtree: true }).some((a) =>
          a.playState === 'running' && a.effect.getTiming().iterations !== Infinity &&
          (!root.matches('.start') || a.effect.target.matches('[data-feather]')))
      })
      return page.evaluate(() => window.tracks)
    }
    const expectTrack = (tracks, name, delay, duration) => {
      const found = tracks.some(([n, d, t]) => n === name && d === delay && t === duration)
      assert.equal(found, reducedMotion === 'no-preference', JSON.stringify({ name, delay, duration, tracks }))
    }
    const launch = await step('.tile[data-app="phone"]', active + '.phone-history')
    expectTrack(launch, 'tile', 350, 128)
    expectTrack(launch, 'appbar-slot', 0, 170)
    const into = await step('.appbar-button[aria-label="keypad"]', active + '.phone-keypad')
    expectTrack(into, 'phone-keypad', 0, 400)
    assert.equal(await page.locator('.phone-history').isVisible(), false)
    const out = await step(back, active + '.phone-history')
    expectTrack(out, 'phone-keypad', 0, 300)
    await step(back, start)
    await step('.tile[data-app="messaging"]', active + '.messaging-thread')
    await step('.messaging-thread', active + '.messaging-compose')
    await step(back, active + '.messaging-thread')
    await step(back, start)
    await step('.tile[data-app="people"]', active + '.people-row')
    await checkPanorama(page, reducedMotion)
    const card = await step('.people-row', active + '.people-card-head')
    expectTrack(card, 'pivot-title', 150, 250)
    await step('button.people-action:has-text("text")', active + '.messaging-compose')
    await step(back, active + '.people-card-head')
    await step(back, active + '.people-row')
    await step(back, start)
    await step('.tile[data-app="photos"]', active + '.pano-title')
    await checkPanorama(page, reducedMotion)
    await step(back, start)
    await step('.start-arrow', '.applist:not([inert])')
    // The pane swipe is a CSS transition on the panorama.
    await page.locator('.start-panorama').evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)))
    await step('.applist-item:has-text("messaging")', active + '.messaging-thread')
    await step(back, start + ' .applist:not([inert])')
    const home = '.nav-bar [aria-label="Start"]'
    const tiles = start + ' .start-pane:first-child:not([inert])'
    await step(home, tiles)
    // Exercise both directions on the two hubs and all seven placeholders.
    for (const [app, key] of [
      ['games', back], ['games', home], ['office', back], ['office', home],
      ['wallet', back], ['maps', back], ['datasense', back],
      ['ie', home], ['store', back],
    ]) {
      const entry = await step(`.tile[data-app="${app}"]`, active + '.paragraph')
      const hub = app === 'games' || app === 'office'
      const stagger = app === 'office'
      if (hub) expectTrack(entry, 'page-host', 35, 460)
      else if (stagger) assert.equal(entry.some(([name]) => name === 'pivot-title'), reducedMotion !== 'reduce')
      else expectTrack(entry, 'page-host', 0, 300)
      const exit = await step(key, tiles)
      assert.equal(exit.some(([name]) => name === 'pivot-title'), stagger && reducedMotion !== 'reduce', app)
      if (!stagger) {
        expectTrack(exit, 'page-host', 0, 128)
        if (reducedMotion !== 'reduce') {
          const turn = exit.find(([name]) => name === 'page-host')
          assert.equal(turn[3], key === back ? 'rotateY(80deg)' : 'rotateY(-50deg)', app)
        }
      }
    }
    const outlook = '.tile[data-app="outlook"]'
    const badge = page.locator(outlook + ' .tile-count')
    const list = active + '.pivot-item:not([inert]) '
    const row = list + '.mail-row'
    const reader = active + '.mail-reader'
    assert.equal(await badge.textContent(), '5')
    const inbox = await step(outlook, row)
    const delays = inbox.filter(([name, , duration]) => name === 'mail-row' && duration === 180)
    assert.equal(new Set(delays.map(([, delay]) => delay)).size > 1, reducedMotion !== 'reduce')
    await step(row, reader)
    assert.equal(await page.locator(reader + ' .mail-name').textContent(), 'Anna Lindqvist')
    await step(back, row)
    await step(row, reader)
    await step(back, row)
    const close = await step(back, tiles)
    assert.equal(close.some(([name]) => name === 'pivot-title'), reducedMotion !== 'reduce')
    assert.equal(await badge.textContent(), '4')
    await page.reload({ waitUntil: 'networkidle' })
    assert.equal(await badge.textContent(), '4')
    await step(outlook, row)
    await step(row, reader)
    await step(active + '.appbar-ellipsis', '.appbar-menu-item')
    await step('.appbar-menu-item', row)
    await step(back, tiles)
    assert.equal(await badge.textContent(), '5')
    const action = (name) => active + '.appbar-button[aria-label="' + name + '"]'
    const compose = active + '.mail-compose'
    const field = (label) => page.getByLabel(label, { exact: true })
    const option = (label) => '.mail-option:has-text("' + label + '")'
    const folder = async (name, target = row) => {
      await step(action('folders'), '.mail-option')
      await step(option(name), target)
    }
    await step(outlook, row)
    await step(action('new'), compose)
    await field('subject').fill('Save on Start')
    await field('message').fill('Keep this draft')
    assert.ok(await page.locator(action('send')).isDisabled())
    await step(home, tiles)
    await step(outlook, row)
    await folder('drafts')
    await step(row, compose)
    assert.equal(await field('message').inputValue(), 'Keep this draft')
    await field('subject').fill('Updated')
    await step(action('save'), row)
    assert.match(await page.locator(row).innerText(), /Updated/)
    await step(row, compose)
    await step(action('delete'), list + '.paragraph')
    await step(back, tiles)
    if (reducedMotion === 'reduce') {
      await step(outlook, row)
      const last = row + ':last-child'
      await page.locator(last).scrollIntoViewIfNeeded()
      const offset = () => page.locator(row).first().evaluate((el) => el.getBoundingClientRect().top)
      const before = await offset()
      await step(last, reader)
      await step(back, row)
      assert.equal(await offset(), before)
      await step('.pivot-header[role="tab"]:has-text("unread")', '.pivot-header[aria-selected="true"]:has-text("unread")')
      for (let remaining = 5; remaining > 0; remaining--) {
        assert.equal(await page.locator(row).count(), remaining)
        await step(row, reader)
        await step(back, remaining > 1 ? row : list + '.paragraph')
        assert.equal(await page.locator(remaining > 1 ? row + ':focus' : '.pivot-header:focus').count(), 1)
      }
      await step(back, tiles)
      assert.equal(await badge.count(), 0)
      await step(outlook, row)
      await step(row, reader)
      await step(action('flag'), action('unflag'))
      await step(back, row)
      await step('.pivot-header[role="tab"]:has-text("flagged")', '.pivot-header[aria-selected="true"]:has-text("flagged")')
      assert.equal(await page.locator(row + ' [aria-label="flagged"]').count(), 1)
      assert.equal(await page.locator(row).count(), 1)
      await step(row, reader)
      await step(action('delete'), list + '.paragraph')
      await folder('deleted')
      await step(row + ':has-text("Lunch by the lake")', reader)
      await step(action('restore'), row)
      await folder('inbox')
      await step(action('search'), '.mail-search')
      await field('search inbox').fill('table outside')
      assert.equal(await page.locator('.mail-results .mail-row').count(), 1)
      await step('.mail-results .mail-row', reader)
      await step(action('unflag'), action('flag'))
      await step(action('reply'), compose)
      assert.equal(await field('to').inputValue(), 'anna.lindqvist@example.com')
      assert.match(await field('subject').inputValue(), /^Re: Lunch/)
      await field('message').fill('See you at noon.')
      await step(back, '.msgbox')
      await step('.msgbox-button:has-text("cancel")', compose)
      await step(back, '.msgbox')
      await step('.msgbox-button:has-text("save")', reader)
      await step(back, '.mail-search')
      assert.equal(await field('search inbox').inputValue(), 'table outside')
      await step(back, row)
      await folder('drafts')
      await step(row, compose)
      await field('message').fill('Discard me')
      await step(back, '.msgbox')
      await step('.msgbox-button:has-text("discard")', row)
      await step(row, compose)
      assert.equal(await field('message').inputValue(), 'See you at noon.')
      await step(action('send'), list + '.paragraph')
      await folder('sent')
      await step(row, reader)
      assert.match(await page.locator(reader).innerText(), /See you at noon/)
      await step(back, row)
      await step(action('new'), compose)
      await step('[aria-label="choose a contact"]', '.mail-option')
      await step(option('Ben Okafor'), compose)
      assert.equal(await field('to').inputValue(), 'ben.okafor@example.com')
      await field('subject').fill('Recovered')
      await field('message').fill('Still here')
      await page.reload({ waitUntil: 'networkidle' })
      await step(outlook, row)
      await folder('drafts')
      await step(row, compose)
      assert.equal(await field('message').inputValue(), 'Still here')
      await step(action('delete'), list + '.paragraph')
      await folder('deleted')
      await step(row + ':has-text("Recovered")', reader)
      await step(action('restore'), row)
      await folder('drafts')
      assert.match(await page.locator(row).innerText(), /Recovered/)
      await step(back, tiles)
    }
    assert.deepEqual(errors, [])
    await page.close()
    console.log('Transitions passed with prefers-reduced-motion = ' + reducedMotion)
  }
} finally {
  await browser?.close()
  await server.close()
}
