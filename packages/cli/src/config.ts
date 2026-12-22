export const targets = ['swift', 'kotlin', 'rust', 'json-schema'] as const
export type Target = typeof targets[number]

export interface Config {
  /** TypeScript declarations or a portable .ir.json document. Defaults to mofu.schema.ts. */
  readonly schema?: string
  /** Relative to this file. Defaults to generated/. */
  readonly outDir?: string
  /** The versioned IR is always emitted. */
  readonly targets?: readonly Target[]
  /** Set to false for native models and validation without JSON libraries. Default true. */
  readonly codecs?: boolean
  /** Emit native comparators for sorting validated models by scalar fields. Default false. */
  readonly ordering?: boolean
  /** Rust path dependency name. Defaults to "mofu-models". Use null for a single source file. */
  readonly rustCrate?: string | null
  /** Defaults to dev.mofustack.generated. */
  readonly kotlinPackage?: string
}

export function defineConfig(config: Config): Config {
  return config
}
