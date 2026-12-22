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

export function nativeExamples(dir: string) {
  const file = 'docs/quickstart.md'
  mkdirSync(dir, { recursive: true })
  const [schema, , config] = examples(file, 'ts')
  assert(schema && config)
  writeFileSync(dir + '/mofu.schema.ts', schema)
  writeFileSync(dir + '/mofu.config.ts', config)
  const swift = examples(file, 'swift').join('\n')
  writeFileSync(dir + '/main.swift', swift + `
let saved = Event(title: "Print", email: "host@example.org", capacity: 12,
                  startsOn: "2028-03-12", endsOn: "2028-03-14")
precondition((try? edit(saved, text: "-")) == nil)
print(try edit(saved, text: "0032").capacity)
`)

  const kt = examples(file, 'kt').join('\n')
  writeFileSync(dir + '/Main.kt', kt + `
fun main() {
    val saved = Event("Print", "host@example.org", 12, "2028-03-12", "2028-03-14")
    check(edit(saved, "-").isFailure)
    println(edit(saved, "0032").getOrThrow().capacity)
}
`)

  const rust = examples(file, 'rust').join('\n')
  const dependencies = examples(file, 'toml').join('\n')
  writeFileSync(dir + '/Cargo.toml', `[package]
name = "mofu-quickstart"
version = "0.0.0"
edition = "2024"
publish = false

[[bin]]
name = "edit"
path = "main.rs"

${dependencies}`)
  writeFileSync(dir + '/main.rs', rust + `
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
