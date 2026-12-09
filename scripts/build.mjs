import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

mkdirSync('dist', { recursive: true });
copyFileSync('src/core.js', 'dist/core.js');
copyFileSync('src/index.js', 'dist/index.js');
copyFileSync('assets/holiday-fallback.json', 'dist/holiday-fallback.json');

const localEsbuild = process.platform === 'win32' ? 'node_modules/.bin/esbuild.cmd' : 'node_modules/.bin/esbuild';
const command = existsSync(localEsbuild) ? localEsbuild : (process.platform === 'win32' ? 'npx.cmd' : 'npx');
const args = existsSync(localEsbuild)
  ? ['src/client.js', '--bundle', '--format=esm', '--platform=browser', '--external:react', '--outfile=dist/client.js']
  : ['esbuild', 'src/client.js', '--bundle', '--format=esm', '--platform=browser', '--external:react', '--outfile=dist/client.js'];
execFileSync(command, args, { stdio: 'inherit' });
console.log('built dist/index.js, dist/client.js, dist/core.js, dist/holiday-fallback.json');
