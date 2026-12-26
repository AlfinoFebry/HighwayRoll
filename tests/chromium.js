import { chromium } from 'playwright'
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

export function chromiumPath() {
  if (process.env.CHROMIUM_EXECUTABLE_PATH) return process.env.CHROMIUM_EXECUTABLE_PATH
  if (process.platform !== 'win32' || existsSync(chromium.executablePath())) return undefined
  // Support an existing Playwright browser cache on Windows development machines.
  const cache = join(process.env.LOCALAPPDATA || '', 'ms-playwright')
  if (!existsSync(cache)) return undefined
  return readdirSync(cache)
    .filter((name) => /^chromium_headless_shell-\d+$/.test(name))
    .sort()
    .reverse()
    .map((name) => join(cache, name, 'chrome-headless-shell-win64', 'chrome-headless-shell.exe'))
    .find(existsSync)
}

export function chromiumOptions() {
  return process.env.BROWSER === 'chrome'
    ? { channel: 'chrome', headless: true, args: ['--force_high_performance_gpu'] }
    : {
        headless: true,
        executablePath: chromiumPath(),
        args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
      }
}
