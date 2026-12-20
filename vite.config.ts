import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { readFileSync } from 'fs';
import path from 'path';
import { defineConfig, type Plugin } from 'vite';

const LOGO = path.resolve(import.meta.dirname, 'src/logo.svg');

/**
 * The favicon is the header logo (src/logo.svg) as a data URI: a linked file would be left outside the one-file dist/
 * (Vite emits SVGs referenced from index.html as separate assets whatever their size).
 */
function inlineFavicon(): Plugin {
  return {
    name: 'inline-favicon',
    transformIndexHtml: {
      order: 'pre',
      handler: (html) =>
        html.replace(
          'href="/src/logo.svg"',
          () => `href="data:image/svg+xml,${encodeURIComponent(readFileSync(LOGO, 'utf8').trim())}"`,
        ),
    },
  };
}

/**
 * Puts the built JS and CSS inside index.html, so dist/ is one file that also runs when opened straight from disk:
 * browsers refuse to load a separate module script over file://, which left that page blank.
 */
function inlineIntoHtml(): Plugin {
  return {
    name: 'inline-into-html',
    apply: 'build',
    enforce: 'post',
    generateBundle(_, bundle) {
      const page = bundle['index.html'];
      if (!page || page.type !== 'asset') return;
      let html = String(page.source);
      for (const [file, item] of Object.entries(bundle)) {
        const ref = file.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        if (item.type === 'chunk' && item.isEntry) {
          // "</script" inside the code would close the tag early
          const code = item.code.replace(/<\/script/gi, '<\\/script');
          html = html.replace(
            new RegExp(`<script[^>]*src="\\./${ref}"[^>]*></script>`),
            () => `<script type="module">${code}</script>`,
          );
          delete bundle[file];
        } else if (item.type === 'asset' && file.endsWith('.css')) {
          const css = String(item.source).replace(/<\/style/gi, '<\\/style');
          html = html.replace(new RegExp(`<link[^>]*href="\\./${ref}"[^>]*>`), () => `<style>${css}</style>`);
          delete bundle[file];
        }
      }
      page.source = html;
    },
  };
}

export default defineConfig({
  // Relative paths for anything left outside index.html, so dist/ works from any static host path (domain root or /repo/ on GitHub Pages)
  base: './',
  plugins: [react(), tailwindcss(), inlineFavicon(), inlineIntoHtml()],
  build: {
    // One page-sized bundle by design (see inlineIntoHtml); a split would bring back separate files
    chunkSizeWarningLimit: 2500,
    // The lobby's game pictures go into that one file too
    assetsInlineLimit: 100_000,
  },
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, '.'),
    },
  },
});
