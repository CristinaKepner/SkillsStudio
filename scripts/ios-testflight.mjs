#!/usr/bin/env node
// Run after the App Store Connect record/team check and npm run build:ios.
// --upload-internal enables the single export attempt. --local-account selects
// the account already signed into Xcode, with all three ASC variables unset.
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { isAbsolute, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const project = 'ios/SceneStudio.xcodeproj'
const scheme = 'SceneStudio'
const bundle = 'studio.skillslab.scene'
const identifier = /^[A-Z0-9]{10}$/
const issuer = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i

function check(condition) {
  if (!condition) throw new Error()
}

function authentication({ ASC_KEY_PATH: path, ASC_KEY_ID: id, ASC_ISSUER_ID: uuid }, local) {
  if (local) {
    check(!path && !id && !uuid)
    return []
  }
  check(identifier.test(id) && issuer.test(uuid) && isAbsolute(path) && !/[\r\n]/.test(path))
  const key = statSync(path)
  check(key.isFile() && key.size > 0 && (key.mode & 0o077) === 0)
  return ['-authenticationKeyPath', path, '-authenticationKeyID', id, '-authenticationKeyIssuerID', uuid]
}

function checkProject(root) {
  const contents = readFileSync(join(root, project, 'project.pbxproj'), 'utf8')
  const ids = [...contents.matchAll(/\bPRODUCT_BUNDLE_IDENTIFIER\s*=\s*([^;]+);/g)]
  check(ids.length > 0 && ids.every(match => match[1].trim() === bundle))
  const shared = readFileSync(join(root, project, 'xcshareddata/xcschemes/SceneStudio.xcscheme'), 'utf8')
  check(shared.includes('BuildableName="SceneStudio.app"') && shared.includes('buildForArchiving="YES"'))
}

function exportOptions(team) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0">
<dict>
  <key>teamID</key><string>${team}</string>
  <key>signingStyle</key><string>automatic</string>
  <key>method</key><string>app-store-connect</string>
  <key>destination</key><string>upload</string>
  <key>testFlightInternalTestingOnly</key><true/>
  <key>manageAppVersionAndBuildNumber</key><false/>
</dict>
</plist>
`
}

function checkExportSupport(help) {
  // Match each option's own description. Other diagnostics can contain
  // unrelated words like "upload", including in a temporary path.
  const sections = help.split(/(?=^[ \t]*\w+[ \t]*:[ \t]*\w+[ \t]*$)/m)
  check(sections.some(s => /^\s*testFlightInternalTestingOnly\s*:\s*Bool(?:ean)?\s*$/m.test(s)))
  check(sections.some(s => /^\s*method\s*:\s*String\b/.test(s) && /\bapp-store-connect\b/.test(s)))
  check(sections.some(s => /^\s*destination\s*:\s*String\b/.test(s) && /\bupload\b/.test(s)))
}

class ToolFailure extends Error {
  constructor(output) {
    let category = 'tool failure'
    if (/unauthorized|forbidden|authentication failed|permission denied|not authorized/i.test(output)) {
      category = 'authentication or permissions'
    } else if (/provisioning profile|signing certificate|code ?sign|no team found/i.test(output)) {
      category = 'signing or provisioning'
    } else if (/previously used|redundant binary|must be higher/i.test(output)) {
      category = 'version conflict'
    } else if (/timed out|network connection|could not connect/i.test(output)) {
      category = 'connection failure'
    }
    super()
    this.category = category
  }
}

// Keep Xcode's diagnostics and temporary distribution files private. Inherit
// the system Xcode selection, but strip build-setting overrides and ASC inputs.
function execute(spawn, cwd, temp, tool, args) {
  const result = spawn('/usr/bin/env', [
    '-u', 'XCODE_XCCONFIG_FILE', '-u', 'ASC_KEY_PATH', '-u', 'ASC_KEY_ID', '-u', 'ASC_ISSUER_ID',
    `TMPDIR=${temp}/`, tool, ...args,
  ], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 8 * 1024 * 1024 })
  if (result.error || result.status !== 0) throw new ToolFailure(result.stdout + '\n' + result.stderr)
  // Xcode may print the export options on stderr.
  return tool === '/usr/bin/xcodebuild' ? result.stdout + '\n' + result.stderr : result.stdout.trim()
}

export function run(args, env, { root, spawn, log }) {
  let stage = 'arguments'
  let temp
  let status = 0
  try {
    check(args.every(arg => ['--upload-internal', '--local-account'].includes(arg)))
    check(new Set(args).size === args.length)
    const { APPLE_TEAM_ID: team, IOS_BUILD_NUMBER: build, RUNNER_TEMP: parent } = env
    stage = 'configuration'
    check(identifier.test(team) && /^[1-9]\d*$/.test(build) && isAbsolute(parent))
    stage = 'authentication configuration'
    const auth = authentication(env, args.includes('--local-account'))
    stage = 'project'
    checkProject(root)
    stage = 'export configuration'
    temp = mkdtempSync(join(parent, 'SceneStudio-'))
    const plist = join(temp, 'ExportOptions.plist')
    writeFileSync(plist, exportOptions(team), { flag: 'wx', mode: 0o600 })
    if (!args.includes('--upload-internal')) {
      log('Checked configuration only')
    } else {
      stage = 'offline editor'
      const editor = statSync(join(root, 'ios/Web/index.html'))
      check(editor.isFile() && editor.size > 0)
      const xcode = (...argv) => execute(spawn, root, temp, '/usr/bin/xcodebuild', argv)
      stage = 'Xcode 26 internal testing support'
      check(/^Xcode 26(?:\.\d+)*\s*$/m.test(xcode('-version')))
      checkExportSupport(xcode('-help'))

      // No development certificate or provisioning access during archive.
      // Only Xcode's automatic distribution signing may contact the team.
      stage = 'archive'
      log('Archiving iPhone app')
      const archive = join(temp, 'SceneStudio.xcarchive')
      xcode('-quiet', '-project', project, '-scheme', scheme, '-configuration', 'Release',
        '-destination', 'generic/platform=iOS', '-derivedDataPath', join(temp, 'DerivedData'),
        '-archivePath', archive, 'CODE_SIGN_STYLE=Automatic', 'CODE_SIGNING_ALLOWED=NO',
        `DEVELOPMENT_TEAM=${team}`, `PRODUCT_BUNDLE_IDENTIFIER=${bundle}`,
        `CURRENT_PROJECT_VERSION=${build}`, 'archive')

      stage = 'archive identity'
      const info = join(archive, 'Products/Applications/SceneStudio.app/Info.plist')
      const value = field => execute(spawn, root, temp, '/usr/bin/plutil', ['-extract', field, 'raw', '-o', '-', info])
      check(value('CFBundleIdentifier') === bundle && value('CFBundleVersion') === build)

      stage = 'automatic signing and internal upload'
      log('Signing and uploading for internal TestFlight testing')
      xcode('-quiet', '-exportArchive', '-archivePath', archive, '-exportPath', join(temp, 'Export'),
        '-exportOptionsPlist', plist, '-allowProvisioningUpdates', ...auth)
      log('Internal TestFlight upload completed')
    }
  } catch (error) {
    // Never surface tool output, exception messages, argv or environment values.
    const reason = error instanceof ToolFailure ? ` (${error.category})` : ''
    log(`Failed during ${stage}${reason}`)
    status = 1
  } finally {
    if (temp) {
      try {
        rmSync(temp, { recursive: true, force: true })
      } catch {
        log('Temporary file cleanup failed')
        status = 1
      }
    }
  }
  return status
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = run(process.argv.slice(2), process.env, {
    root: fileURLToPath(new URL('..', import.meta.url)),
    spawn: spawnSync,
    log: console.error,
  })
}
