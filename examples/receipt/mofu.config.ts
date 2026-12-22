import { defineConfig } from '@mofustack/cli'

export default defineConfig({
  schema: 'mofu.forms.ts',
  ordering: true,
  kotlinPackage: 'dev.mofustack.receipts',
  rustCrate: 'receipt-models',
})
