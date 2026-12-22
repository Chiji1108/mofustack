import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const example = 'examples/workshop'
const ui = resolve('.build/ui')
mkdirSync(ui, { recursive: true })

function run(program, args, capture = false) {
  return execFileSync(program, args, {
    stdio: ['ignore', capture ? 'pipe' : 'inherit', 'inherit'], encoding: 'utf8', timeout: 600_000,
  })?.trim()
}

function swiftUI() {
  // The temporary simulator never shares an app container with a developer's existing devices.
  const type = process.env.IOS_DEVICE_TYPE || 'iPhone 17'
  const id = run('xcrun', ['simctl', 'create', 'Mofu Workshop ' + process.pid, type], true)
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Error('Unexpected simulator identifier.')
  try {
    run('xcodebuild', [
      '-project', example + '/swiftui/WorkshopEditor.xcodeproj', '-scheme', 'WorkshopEditor',
      '-destination', 'platform=iOS Simulator,id=' + id, '-derivedDataPath', ui + '/DerivedData',
      '-parallel-testing-enabled', 'NO', '-quiet', 'test',
    ])
  } finally {
    run('xcrun', ['simctl', 'delete', id])
  }
  console.log('SwiftUI editor passed on ' + type + '. See .build/ui/DerivedData/Logs/Test for XCTest attachments.')
}

function compose() {
  // Target exactly one emulator, even if physical devices are connected.
  const serial = process.env.ANDROID_SERIAL
  if (!/^emulator-[0-9]+$/.test(serial ?? '')) {
    throw new Error('Start a test emulator and set ANDROID_SERIAL to its ID from adb devices (e.g. emulator-5554).')
  }
  const adb = (...args) => run('adb', ['-s', serial, ...args], true)
  if (adb('shell', 'getprop', 'sys.boot_completed') !== '1') throw new Error(serial + ' is still starting.')
  const dir = example + '/compose'
  run('gradle', ['-p', dir, '--console=plain', 'assembleDebug', 'assembleDebugAndroidTest'])
  for (const apk of ['debug/WorkshopEditor-debug.apk', 'androidTest/debug/WorkshopEditor-debug-androidTest.apk']) {
    console.log(adb('install', '-r', '-t', dir + '/build/outputs/apk/' + apk))
  }
  const report = adb('shell', 'am', 'instrument', '-w', '-r',
    'local.mofustack.editor.test/androidx.test.runner.AndroidJUnitRunner')
  console.log(report)
  if (!/OK \([1-9]\d* tests?\)/.test(report)) throw new Error('Compose instrumentation did not pass.')
}

try {
  switch (process.argv[2]) {
    case 'swiftui': swiftUI(); break
    case 'compose': compose(); break
    default: throw new Error('Choose swiftui or compose.')
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
}
