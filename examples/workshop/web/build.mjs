import { build, context } from 'esbuild'
import { copyFileSync, mkdirSync } from 'node:fs'

const outdir = 'dist'
const serve = process.argv.includes('--serve')
const options = {
  entryPoints: ['editor.tsx', 'style.css'],
  outdir,
  bundle: true,
  minify: !serve,
  define: { 'process.env.NODE_ENV': serve ? '"development"' : '"production"' },
  target: ['es2022'],
}

mkdirSync(outdir, { recursive: true })
copyFileSync('index.html', outdir + '/index.html')
if (serve) {
  const app = await context(options)
  await app.watch()
  const { port } = await app.serve({ host: '127.0.0.1', servedir: outdir })
  console.log(`Workshop editor  http://127.0.0.1:${port}`)
} else {
  await build(options)
}
