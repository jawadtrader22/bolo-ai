import { defineConfig } from 'vite'
import pkg from './package.json' with { type: 'json' }
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  base: './', // relative paths so the same build works in Capacitor and GitHub Pages
  // TalkingHead loads its playback worklet via new URL(..., import.meta.url); pre-bundling breaks that path.
  optimizeDeps: { exclude: ['@met4citizen/talkinghead', '@met4citizen/headaudio'] },
})
