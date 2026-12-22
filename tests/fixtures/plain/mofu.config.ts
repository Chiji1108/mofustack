import { defineConfig } from '@mofustack/cli'

export default defineConfig({
  schema: '../../../examples/receipt/mofu.forms.ts',
  targets: ['swift', 'kotlin', 'rust'],
  codecs: false,
  ordering: true,
  kotlinPackage: 'dev.mofustack.receipts',
  outDir: '../../../.build/conformance/plain',
})
