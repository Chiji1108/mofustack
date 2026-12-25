import { defineConfig } from '@mofustack/cli'

export default defineConfig({
  schema: 'mofu.forms.ts',
  targets: ['swift', 'kotlin', 'rust'],
  codecs: false,
  kotlinPackage: 'dev.mofustack.reactions',
  rustCrate: 'reaction-models',
  outDir: '../../.build/conformance/reactions',
})
