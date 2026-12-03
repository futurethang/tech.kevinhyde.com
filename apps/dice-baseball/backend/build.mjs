// Bundles the API into dist/ so ../contracts is inlined and the output has no
// path dependencies outside this package. npm dependencies stay external and
// are resolved from node_modules at runtime.
import { build } from 'esbuild';

await build({
  entryPoints: ['src/app.ts', 'src/index.ts'],
  outdir: 'dist',
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'esm',
  packages: 'external',
  sourcemap: true,
  logLevel: 'info',
});
