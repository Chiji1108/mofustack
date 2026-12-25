import assert from 'node:assert/strict'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'

export function examples(file: string, language: string): string[] {
  const content = readFileSync(file, 'utf8')
  const snippets = Array.from(content.matchAll(/^```(\w+)\n([\s\S]*?)^```$/gm))
    .filter(([, tag]) => tag === language)
    .map(([, , body]) => body!)
  assert(snippets.length, `Missing ${language} example in ${file}`)
  return snippets
}

/** Build the native parts of the guide as three small apps, exactly as a reader would copy them. */
export function nativeExamples(dir: string) {
  const file = 'docs/quickstart.md'
  mkdirSync(dir, { recursive: true })
  const write = (name: string, content: string) => writeFileSync(`${dir}/${name}`, content)
  // The guide keeps its app inside the checkout. This directory is two levels deeper.
  const located = (content: string) => {
    const result = content.replace(/"\.\.(?=["/])/g, '"../../..')
    assert.notEqual(result, content, 'The guide no longer takes a library from the checkout.')
    return result
  }
  const [schema, , config] = examples(file, 'ts')
  assert(schema && config)
  write('mofu.schema.ts', schema)
  write('mofu.config.ts', config)

  const [manifest, swift] = examples(file, 'swift')
  assert(manifest && swift)
  write('Package.swift', located(manifest))
  write('main.swift', swift + `
let saved = Event(title: "Print", email: "host@example.org", capacity: 12,
                  startsOn: "2028-03-12", endsOn: "2028-03-14")
precondition((try? edit(saved, text: "-")) == nil)
print(try edit(saved, text: "0032").capacity)
`)

  const [settings, build] = examples(file, 'kts')
  assert(settings && build)
  write('settings.gradle.kts', `pluginManagement { repositories { mavenCentral(); gradlePluginPortal() } }
rootProject.name = "quickstart"
${located(settings)}`)
  write('build.gradle.kts', `plugins {
    kotlin("jvm") version "2.4.21"
    application
}
repositories { mavenCentral() }
layout.buildDirectory.set(layout.projectDirectory.dir("../../kotlin/guide"))
kotlin.sourceSets.main { kotlin.setSrcDirs(listOf("kotlin", "generated")) }
application { mainClass.set("MainKt") }
${build}`)
  mkdirSync(dir + '/kotlin', { recursive: true })
  write('kotlin/Main.kt', examples(file, 'kt').join('\n') + `
fun main() {
    val saved = Event("Print", "host@example.org", 12, "2028-03-12", "2028-03-14")
    check(edit(saved, "-").isFailure)
    println(edit(saved, "0032").getOrThrow().capacity)
}
`)

  write('Cargo.toml', `[package]
name = "mofu-quickstart"
version = "0.0.0"
edition = "2024"
publish = false

[[bin]]
name = "edit"
path = "main.rs"

${located(examples(file, 'toml').join('\n'))}`)
  write('main.rs', examples(file, 'rust').join('\n') + `
fn main() -> Result<(), MofuValidationError> {
    let current = Event {
        title: "Print".into(), email: "host@example.org".into(), capacity: 12,
        starts_on: "2028-03-12".into(), ends_on: "2028-03-14".into(),
    };
    assert!(edit(current.clone(), "-".into()).is_err());
    println!("{}", edit(current, "0032".into())?.capacity);
    Ok(())
}
`)
}
