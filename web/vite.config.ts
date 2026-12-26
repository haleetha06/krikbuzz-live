import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

/** Writes /sw.js, with the page and the names of the files that this build made. */
function serviceWorker(): Plugin {
  return {
    name: 'service-worker',
    apply: 'build',
    // Runs last, when every other file is ready.
    enforce: 'post',
    generateBundle(_options, bundle) {
      const page = bundle['index.html'];
      if (page?.type !== 'asset') throw new Error('The build made no index.html');
      const html = page.source.toString();
      const files = Object.keys(bundle)
        .filter((name) => name.startsWith('assets/'))
        .map((name) => `/${name}`);
      const version = createHash('sha256').update(html + files.join()).digest('hex').slice(0, 8);

      const values = { __PAGE__: html, __FILES__: files, __VERSION__: version };
      let source = readFileSync(path.join(import.meta.dirname, 'src/sw.js'), 'utf8');
      for (const [name, value] of Object.entries(values)) {
        source = source.replace(name, () => JSON.stringify(value));
      }
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}

export default defineConfig({
  plugins: [react(), serviceWorker()],
  server: {
    // While developing, the page comes from Vite and the data from our server.
    proxy: {
      '/api': 'http://localhost:3000',
      '/ws': { target: 'ws://localhost:3000', ws: true },
    },
  },
});
