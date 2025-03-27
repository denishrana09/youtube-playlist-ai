import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { viteStaticCopy } from 'vite-plugin-static-copy';
import { resolve } from 'path';
import fs from 'fs';
import path from 'path';

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  // Load env file based on mode (development or production)
  const env = loadEnv(mode, process.cwd(), '');

  // Custom plugin to transform manifest.json and replace placeholders
  const transformManifest = () => {
    return {
      name: 'transform-manifest',
      // Use closeBundle hook which runs after all other operations
      closeBundle() {
        // Read the manifest template
        const manifestPath = path.resolve(__dirname, 'dist/manifest.json');

        // Check if manifest exists
        if (fs.existsSync(manifestPath)) {
          let manifest = fs.readFileSync(manifestPath, 'utf-8');

          // Replace placeholders with env variables
          manifest = manifest.replace(/"__CLIENT_ID__"/g, `"${env.VITE_OAUTH_CLIENT_ID}"`);
          manifest = manifest.replace(/"__CLIENT_SECRET__"/g, `"${env.VITE_OAUTH_CLIENT_SECRET}"`);

          // Write the transformed manifest
          fs.writeFileSync(manifestPath, manifest);
          console.log(`✅ Manifest transformed with client ID from ${mode} environment`);
        } else {
          console.error('❌ Manifest file not found at', manifestPath);
        }
      },
    };
  };

  return {
    plugins: [
      react(),
      viteStaticCopy({
        targets: [
          { src: 'src/chrome-extension/manifest.json', dest: '.' },
          { src: 'src/chrome-extension/public/16.png', dest: './public' },
          { src: 'src/chrome-extension/public/32.png', dest: './public' },
          { src: 'src/chrome-extension/public/48.png', dest: './public' },
          { src: 'src/chrome-extension/public/192.png', dest: './public' },
          { src: 'src/assets/css/content.css', dest: '.' },
        ],
      }),
      transformManifest(),
    ],
    server: {
      open: '/popup-local.html',
    },
    build: {
      rollupOptions: {
        input: {
          popup: resolve(__dirname, 'popup.html'),
          options: resolve(__dirname, 'options.html'),
          background: resolve(__dirname, 'src/background.ts'),
          'content-script': resolve(__dirname, 'src/content-script.ts'),
        },
        output: {
          entryFileNames: '[name].js',
        },
      },
    },
  };
});
