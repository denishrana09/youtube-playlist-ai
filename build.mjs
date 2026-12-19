// Bundles each extension entry into one self-contained file and copies static files.
// Usage: node build.mjs [--watch] [--out <folder>]
import { context } from 'esbuild';
import { cpSync, existsSync, readFileSync, rmSync } from 'node:fs';
import { parseArgs, parseEnv } from 'node:util';

const { values } = parseArgs({
  options: { watch: { type: 'boolean' }, out: { type: 'string', default: 'dist' } },
});

// Real environment variables win over .env, so tests never need the local file.
const fileEnv = existsSync('.env') ? parseEnv(readFileSync('.env', 'utf8')) : {};
const env = { ...fileEnv, ...process.env };
const clientId = env.VITE_OAUTH_CLIENT_ID ?? '';
const clientSecret = env.VITE_OAUTH_CLIENT_SECRET ?? '';
if (!clientId || !clientSecret) {
  console.warn('Warning: Google client ID or secret is missing, so sign-in will not work.');
}

rmSync(values.out, { recursive: true, force: true });
cpSync('static', values.out, { recursive: true });

const ctx = await context({
  entryPoints: {
    background: 'src/background/index.ts',
    content: 'src/content/index.ts',
    options: 'src/options/options.ts',
  },
  outdir: values.out,
  bundle: true,
  format: 'iife',
  target: 'chrome120',
  loader: { '.css': 'text' },
  define: {
    __CLIENT_ID__: JSON.stringify(clientId),
    __CLIENT_SECRET__: JSON.stringify(clientSecret),
  },
  logLevel: 'info',
});

if (values.watch) {
  await ctx.watch();
} else {
  await ctx.rebuild();
  await ctx.dispose();
}
