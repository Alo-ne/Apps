import { execFileSync, execSync } from 'node:child_process'
import { cpSync, mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative, resolve } from 'node:path'

const REPOSITORY = process.env.RELEASE_REPOSITORY ?? 'https://github.com/Alo-ne/Apps.git'
const EXTRA_FILES = [
  'frontend/package.json', 'frontend/bun.lock', 'frontend/app/globals.css', 'frontend/app/dashboard/styles.css',
  'frontend/app/dashboard/ledger/ledger.css', 'frontend/app/dashboard/passwords/passwords.css', 'frontend/public/images/Grain.png',
  'frontend/app/webmail-site/icon.svg',
]

const [version, notes = ''] = process.argv.slice(2)
const root = resolve(import.meta.dirname, '..')
const read = (command) => execSync(command, { cwd: root, encoding: 'utf8' })
const linesOf = (text) => text.split(/\r?\n/).filter(Boolean)

function stop(reason) {
  console.error(reason)
  process.exit(1)
}

if (!/^\d+\.\d+\.\d+$/.test(version)) stop('Give the version, like: node apps/release.mjs 1.0.0 "What is new"')
if (read('git status --porcelain apps frontend')) stop('Commit your changes in apps and frontend first')
if (readFileSync(join(root, 'apps/internal/config/config.go'), 'utf8').includes('UpdateKey    = ""')) stop('Put your public update key in apps/internal/config/config.go first')

const imported = linesOf(read('npx --yes -p typescript@5.9.3 tsc -p apps/ui --listFilesOnly || exit 0'))
  .map((file) => relative(root, resolve(root, file)).replaceAll('\\', '/'))
  .filter((file) => file.startsWith('frontend/') && !file.includes('node_modules'))
if (!imported.length) stop('Could not list the website files the app uses')
const files = [...linesOf(read('git ls-files apps')), ...EXTRA_FILES, ...imported]

const target = mkdtempSync(join(tmpdir(), 'alone-mail-'))
const git = (...args) => execFileSync('git', args, { cwd: target, stdio: 'inherit', env: { ...process.env, TZ: 'UTC' } })
git('clone', '--quiet', '-c', 'core.autocrlf=false', REPOSITORY, '.')
const [latest] = linesOf(execSync('git tag --sort=-v:refname', { cwd: target, encoding: 'utf8' }))
if (latest && `v${version}`.localeCompare(latest, 'en', { numeric: true }) <= 0) stop(`${latest} is already out, give a higher version`)
git('rm', '-rq', '--ignore-unmatch', '.')
for (const file of files) cpSync(join(root, file), join(target, file))
cpSync(join(root, 'apps/README.md'), join(target, 'README.md'))
cpSync(join(root, 'apps/LICENSE'), join(target, 'LICENSE'))
cpSync(join(root, 'apps/build/release.yml'), join(target, '.github/workflows/release.yml'))
git('add', '-A')
git('-c', 'user.name=alo.ne', '-c', 'user.email=noreply@alo.ne', 'commit', '--quiet', '-m', version, '-m', notes)
git('tag', `v${version}`)
git('push', '--quiet', '--atomic', 'origin', 'HEAD', `v${version}`)
console.log(`Published ${files.length} files, GitHub is building ${version}`)
