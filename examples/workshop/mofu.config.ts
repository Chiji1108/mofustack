import { defineConfig } from '@mofustack/cli'

export default defineConfig({
  schema: 'mofu.forms.ts',
  outDir: './generated',
  codecs: false,
  rustCrate: 'workshop-models',
  targets: ['swift', 'kotlin', 'rust', 'json-schema'],
})
