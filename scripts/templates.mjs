import { copyFileSync, mkdirSync } from 'node:fs'

const dir = 'packages/cli/dist/templates'
mkdirSync(dir, { recursive: true })
for (const file of ['mofu.config.ts', 'mofu.schema.ts']) {
  copyFileSync(`examples/profile/${file}`, `${dir}/${file}`)
}
