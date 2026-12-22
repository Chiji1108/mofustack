import { defineConfig } from '@mofustack/cli'

export default defineConfig({
  outDir: './generated',
  targets: ['swift', 'kotlin', 'rust', 'json-schema'],
})
