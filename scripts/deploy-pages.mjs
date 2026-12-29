// Publishes the built app (dist/) to the gh-pages branch, which GitHub Pages serves.
// Usage: npm run deploy  (runs `npm run build` first)
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const dist = path.join(root, 'dist')
if (!fs.existsSync(path.join(dist, 'index.html'))) {
  console.error('Папка dist/ не найдена. Сначала выполните: npm run build')
  process.exit(1)
}

function git(args, cwd) {
  return execFileSync('git', args, { cwd, encoding: 'utf8' }).trim()
}

const remote = git(['remote', 'get-url', 'origin'], root)
const userName = git(['config', 'user.name'], root) || 'github-pages-deploy'
const userEmail = git(['config', 'user.email'], root) || 'deploy@users.noreply.github.com'

let pagesUrl = null
const httpsMatch = remote.match(/github\.com[/:]([^/]+)\/([^/.]+)(?:\.git)?$/)
if (httpsMatch) pagesUrl = `https://${httpsMatch[1]}.github.io/${httpsMatch[2]}/`

const stage = fs.mkdtempSync(path.join(os.tmpdir(), 'mixer-pages-'))
try {
  fs.cpSync(dist, stage, { recursive: true })
  fs.writeFileSync(path.join(stage, '.nojekyll'), '')
  git(['init', '-b', 'gh-pages', '-q'], stage)
  git(['config', 'core.autocrlf', 'false'], stage)
  git(['add', '-A'], stage)
  git(
    ['-c', `user.name=${userName}`, '-c', `user.email=${userEmail}`, 'commit', '-q', '-m', 'Deploy GitHub Pages build'],
    stage
  )
  git(['remote', 'add', 'origin', remote], stage)
  execFileSync('git', ['push', '--force', 'origin', 'gh-pages'], { cwd: stage, stdio: 'inherit' })
  console.log('gh-pages обновлена.')
  if (pagesUrl) console.log(`Сайт: ${pagesUrl} (сборка на GitHub Pages занимает ~30–60 секунд)`)
} finally {
  fs.rmSync(stage, { recursive: true, force: true })
}
