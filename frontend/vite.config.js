import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { nodePolyfills } from 'vite-plugin-node-polyfills'

export default defineConfig({
  plugins: [
    react(),
    nodePolyfills({
      // MQTT ve Farmbot için gereken kritik parçalar
      globals: {
        Buffer: true,
        global: true,
        process: true,
      },
      protocolImports: true,
    }),
  ],
  server: {
    watch: {
      usePolling: true,
    },
    host: true, // Docker içinden erişim için zorunlu
    strictPort: true,
  },
})