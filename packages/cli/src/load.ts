import { registerHooks } from 'node:module'
import { pathToFileURL } from 'node:url'

// A schema is shared with the app, so its imports follow the app's compiler or bundler. Node alone rejects
// './order' and './order.js' for order.ts, and reads .ts as CommonJS unless package.json says otherwise.
export async function load(file: string): Promise<Record<string, unknown>> {
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      try {
        return next(specifier, context)
      } catch (error) {
        if (/^\.\.?\//.test(specifier)) {
          for (const path of [specifier.replace(/\.js$/, '') + '.ts', specifier + '/index.ts']) {
            try {
              return next(path, context)
            } catch {}
          }
        }
        throw error
      }
    },
    load(url, context, next) {
      const source = url.endsWith('.ts') && !url.includes('/node_modules/')
      return next(url, source ? { ...context, format: 'module-typescript' } : context)
    },
  })
  try {
    return await import(pathToFileURL(file).href)
  } finally {
    hooks.deregister()
  }
}
