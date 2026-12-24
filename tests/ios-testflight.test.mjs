import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { run } from '../scripts/ios-testflight.mjs'

const upload = ['--upload-internal']
const local = { ASC_KEY_PATH: '', ASC_KEY_ID: '', ASC_ISSUER_ID: '' }
const help = 'method : String\n  app-store-connect\ndestination : String\n  upload\n  testFlightInternalTestingOnly : Bool\n'
const option = (args, name) => args[args.indexOf(name) + 1]

// Every upload path uses this in-process fake, even on a signed-in Mac.
function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'testflight offline-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const env = {
    APPLE_TEAM_ID: 'TESTTEAM01', IOS_BUILD_NUMBER: '42', RUNNER_TEMP: join(root, 'temp'),
    ASC_KEY_ID: 'TESTKEY001', ASC_ISSUER_ID: '00000000-0000-0000-0000-000000000000',
    ASC_KEY_PATH: join(root, 'dummy key.p8'),
  }
  mkdirSync(env.RUNNER_TEMP)
  writeFileSync(env.ASC_KEY_PATH, 'fixture only', { mode: 0o600 })
  const project = join(root, 'ios/SceneStudio.xcodeproj')
  mkdirSync(join(project, 'xcshareddata/xcschemes'), { recursive: true })
  writeFileSync(join(project, 'project.pbxproj'), 'PRODUCT_BUNDLE_IDENTIFIER = studio.skillslab.scene;')
  writeFileSync(join(project, 'xcshareddata/xcschemes/SceneStudio.xcscheme'),
    '<BuildActionEntry buildForArchiving="YES"><BuildableReference BuildableName="SceneStudio.app"/></BuildActionEntry>')
  mkdirSync(join(root, 'ios/Web'))
  writeFileSync(join(root, 'ios/Web/index.html'), 'fixture')

  function attempt(args, overrides = {}, fake = {}) {
    const calls = [], logs = []
    let plist, mode
    function spawn(command, argv, settings) {
      const index = argv.findIndex(arg => arg === '/usr/bin/xcodebuild' || arg === '/usr/bin/plutil')
      const tool = argv[index], flags = argv.slice(index + 1)
      calls.push({ command, tool, flags, settings })
      if (flags.includes('-exportArchive')) {
        const file = option(flags, '-exportOptionsPlist')
        plist = readFileSync(file, 'utf8')
        mode = statSync(file).mode & 0o777
      }
      const diagnostic = 'SENSITIVE ' + Object.values(env).join(' ') + ' ' + (fake.message ?? '')
      if (flags.includes(fake.crash)) throw new Error(diagnostic)
      const result = { stdout: diagnostic, stderr: diagnostic, status: flags.includes(fake.fail) ? 1 : 0 }
      if (flags.includes('-version')) result.stdout = fake.version ?? 'Xcode 26.1.1\nBuild version TEST'
      if (flags.includes('-help')) result.stderr = fake.help ?? help
      if (flags.includes('CFBundleIdentifier')) result.stdout = fake.bundle ?? 'studio.skillslab.scene\n'
      if (flags.includes('CFBundleVersion')) result.stdout = fake.build ?? '42\n'
      return result
    }
    const code = run(args, { ...env, ...overrides }, { root, spawn, log: line => logs.push(line) })
    for (const value of ['SENSITIVE', ...Object.values(env).filter(v => v !== '42')]) {
      assert.ok(!logs.join('\n').includes(value))
    }
    assert.deepEqual(readdirSync(env.RUNNER_TEMP), [])
    return { code, calls, logs, plist, mode }
  }
  return { root, env, attempt }
}

test('default checks the real shared project offline without invoking any tools', t => {
  const { env, attempt } = fixture(t)
  for (const result of [attempt([]), attempt(['--local-account'], local)]) {
    assert.equal(result.code, 0)
    assert.deepEqual(result.calls, [])
  }
  const script = fileURLToPath(new URL('../scripts/ios-testflight.mjs', import.meta.url))
  const cli = spawnSync(process.execPath, [script], { env, encoding: 'utf8' })
  assert.equal(cli.status, 0)
  assert.equal(cli.stdout, '')
  assert.equal(cli.stderr.trim(), 'Checked configuration only')
  assert.deepEqual(readdirSync(env.RUNNER_TEMP), [])
})

test('malformed input, mixed accounts, missing or readable-by-others key never reach Xcode', t => {
  const { env, attempt } = fixture(t)
  for (const args of [['--upload'], [...upload, ...upload], [...upload, '--local-account'], [...upload, '--bundle']]) {
    assert.equal(attempt(args).code, 1)
  }
  for (const overrides of [
    local, { ASC_KEY_ID: '' }, { ASC_ISSUER_ID: '' }, { ASC_KEY_PATH: '' }, { ASC_KEY_PATH: 'relative' },
    { ASC_KEY_PATH: join(env.RUNNER_TEMP, 'missing') }, { ASC_KEY_PATH: env.RUNNER_TEMP },
    { APPLE_TEAM_ID: '<invalid/>' }, { ASC_KEY_ID: '--option' }, { ASC_ISSUER_ID: 'bad' },
    { RUNNER_TEMP: '' }, ...['', '0', '01', '-2', '2.1', '1e3', '2 '].map(IOS_BUILD_NUMBER => ({ IOS_BUILD_NUMBER })),
  ]) {
    const result = attempt(upload, overrides)
    assert.equal(result.code, 1)
    assert.deepEqual(result.calls, [])
  }
  chmodSync(env.ASC_KEY_PATH, 0o644)
  assert.equal(attempt(upload).code, 1)
})

test('project drift or missing offline editor blocks upload before archive', t => {
  const { root, attempt } = fixture(t)
  rmSync(join(root, 'ios/Web/index.html'))
  assert.equal(attempt(upload).code, 1)
  writeFileSync(join(root, 'ios/SceneStudio.xcodeproj/project.pbxproj'), 'PRODUCT_BUNDLE_IDENTIFIER = other;')
  assert.equal(attempt([]).code, 1)
})

test('Xcode must advertise internal-only App Store Connect uploads before archive', t => {
  const { attempt } = fixture(t)
  for (const fake of [
    { version: 'Xcode 16.4' }, { fail: '-help' }, { help: help.replace('Bool', 'String') },
    { help: help.replace('app-store-connect', 'app-store') }, { help: 'unrelated/upload\n' + help.replace('upload', 'export') },
    { help: help.replace('testFlightInternalTestingOnly', 'not_testFlightInternalTestingOnly') },
  ]) {
    const { code, calls } = attempt(upload, {}, fake)
    assert.equal(code, 1)
    assert.ok(calls.every(c => ['-version', '-help'].includes(c.flags[0])))
  }
})

test('only the final internal export gets automatic signing access and authentication', t => {
  const { env, attempt } = fixture(t)
  const { code, calls, plist, mode } = attempt(upload)
  assert.equal(code, 0)
  assert.equal(calls.length, 6)
  for (const { command, settings } of calls) {
    assert.equal(command, '/usr/bin/env')
    assert.deepEqual(settings.stdio, ['ignore', 'pipe', 'pipe'])
    assert.ok(!settings.shell)
  }
  const archive = calls[2].flags, send = calls[5].flags
  assert.equal(option(archive, '-project'), 'ios/SceneStudio.xcodeproj')
  assert.equal(option(archive, '-scheme'), 'SceneStudio')
  assert.equal(option(archive, '-configuration'), 'Release')
  assert.equal(option(archive, '-destination'), 'generic/platform=iOS')
  for (const flag of ['archive', 'CODE_SIGNING_ALLOWED=NO', 'DEVELOPMENT_TEAM=TESTTEAM01',
    'PRODUCT_BUNDLE_IDENTIFIER=studio.skillslab.scene', 'CURRENT_PROJECT_VERSION=42']) assert.ok(archive.includes(flag))
  assert.ok(calls.slice(0, -1).every(c => !c.flags.some(f => /^-(authentication|allowProvisioning)/.test(f))))
  assert.equal(option(send, '-archivePath'), option(archive, '-archivePath'))
  assert.ok(send.includes('-exportArchive') && send.includes('-allowProvisioningUpdates'))
  assert.equal(option(send, '-authenticationKeyID'), env.ASC_KEY_ID)
  assert.equal(option(send, '-authenticationKeyPath'), env.ASC_KEY_PATH)
  assert.equal(option(send, '-authenticationKeyIssuerID'), env.ASC_ISSUER_ID)
  assert.equal(mode, 0o600)
  for (const [name, value] of Object.entries({
    teamID: 'TESTTEAM01', signingStyle: 'automatic', method: 'app-store-connect', destination: 'upload',
  })) assert.ok(plist.includes(`<key>${name}</key><string>${value}</string>`))
  assert.ok(plist.includes('<key>testFlightInternalTestingOnly</key><true/>'))
  assert.ok(plist.includes('<key>manageAppVersionAndBuildNumber</key><false/>'))
  const signedIn = attempt([...upload, '--local-account'], local)
  assert.equal(signedIn.code, 0)
  assert.ok(signedIn.calls.at(-1).flags.includes('-allowProvisioningUpdates'))
  assert.ok(signedIn.calls.every(c => !c.flags.some(f => f.startsWith('-authentication'))))
})

test('failures and mismatched archives stop without leaking diagnostics or retrying', t => {
  const { attempt } = fixture(t)
  const denied = attempt(upload, {}, { fail: '-exportArchive', message: 'not authorized' })
  assert.equal(denied.logs.at(-1), 'Failed during automatic signing and internal upload (authentication or permissions)')
  for (const fake of [
    { fail: 'archive' }, { crash: 'archive' }, { fail: '-extract' }, { bundle: 'other' }, { build: '43' },
    { fail: '-exportArchive' }, { crash: '-exportArchive' },
  ]) {
    const { code, logs, calls } = attempt(upload, {}, fake)
    assert.equal(code, 1)
    assert.match(logs.at(-1), /^Failed during /)
    const exports = calls.filter(c => c.flags.includes('-exportArchive'))
    assert.equal(exports.length, Object.values(fake).includes('-exportArchive') ? 1 : 0)
  }
})
