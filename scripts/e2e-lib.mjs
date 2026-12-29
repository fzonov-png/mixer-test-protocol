import { chromium } from 'playwright-core'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium'
].filter(Boolean)

export const CHROME = CHROME_CANDIDATES.find((candidate) => fs.existsSync(candidate)) ?? CHROME_CANDIDATES[0]
export const BASE = process.env.E2E_BASE || 'http://localhost:4173/'
const TMP = path.join(os.tmpdir(), 'opencode')
export const SHOTS = process.env.E2E_SHOTS || path.join(TMP, 'shots')
export const DOWNLOADS = process.env.E2E_DOWNLOADS || path.join(TMP, 'downloads')

fs.mkdirSync(SHOTS, { recursive: true })
fs.mkdirSync(DOWNLOADS, { recursive: true })

export async function launch({ width = 1440, height = 900, mobile = false } = {}) {
  const browser = await chromium.launch({ executablePath: CHROME, headless: true })
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: 1,
    locale: 'ru-RU',
    acceptDownloads: true,
    isMobile: mobile,
    hasTouch: mobile
  })
  const page = await context.newPage()
  const logs = []
  page.on('console', (msg) => {
    if (msg.type() === 'error' || msg.type() === 'warning') logs.push(`[${msg.type()}] ${msg.text()}`)
  })
  page.on('pageerror', (err) => logs.push(`[pageerror] ${err.message}`))
  page.on('requestfailed', (req) => logs.push(`[requestfailed] ${req.url()} ${req.failure()?.errorText}`))
  return { browser, context, page, logs }
}

export async function shot(page, name, fullPage = true) {
  const file = path.join(SHOTS, `${name}.png`)
  await page.screenshot({ path: file, fullPage })
  return file
}

export async function overflowInfo(page) {
  return page.evaluate(() => ({
    innerWidth: window.innerWidth,
    scrollWidth: document.documentElement.scrollWidth,
    bodyScrollWidth: document.body.scrollWidth,
    scrollHeight: document.documentElement.scrollHeight,
    offenders: [...document.querySelectorAll('body *')]
      .filter((el) => {
        const r = el.getBoundingClientRect()
        return r.width > 0 && r.right > window.innerWidth + 2 && getComputedStyle(el).position !== 'fixed'
      })
      .slice(0, 12)
      .map((el) => `${el.tagName}.${String(el.className).slice(0, 60)} right=${Math.round(el.getBoundingClientRect().right)}`)
  }))
}

export async function wait(ms) {
  await new Promise((r) => setTimeout(r, ms))
}

export async function clickByText(page, text, selector = 'button') {
  const loc = page.locator(selector, { hasText: text }).first()
  await loc.waitFor({ state: 'visible', timeout: 10000 })
  await loc.click()
  return loc
}
