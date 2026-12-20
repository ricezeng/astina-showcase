import path from 'node:path';
import { defineConfig } from 'vite';
import { loadContent } from './scripts/check-content.mjs';
import { renderPage } from './src/page.js';

export default defineConfig({
  // Relative links, so the built site works at any address or in a subfolder.
  base: './',
  plugins: [contentJson()],
  server: {
    // The originals hold GPS data and a readable VIN. Never serve them.
    fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/references/**'] },
  },
});

/** Fills index.html from content.json, and reloads the browser when content changes. */
function contentJson() {
  const watched = ['content.json', 'src/generated/media.json'].map((file) => path.resolve(file));
  return {
    name: 'content-json',
    async buildStart() {
      const { notes } = await loadContent();
      for (const note of notes) console.log(`  Note: ${note}`);
    },
    transformIndexHtml: {
      order: 'pre',
      async handler(template) {
        const { content, media } = await loadContent();
        const { language, head, body } = renderPage(content, media);
        return template
          .replace('lang="en"', () => `lang="${language}"`)
          .replace('<!--head-->', () => head)
          .replace('<!--body-->', () => body);
      },
    },
    configureServer(server) {
      server.watcher.add(watched);
      server.watcher.on('change', (file) => {
        if (watched.includes(file)) server.ws.send({ type: 'full-reload' });
      });
    },
  };
}
