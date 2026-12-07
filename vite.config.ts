import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  // Relative asset paths: works at football.charlesbobyrne.com and at charbobyrne.github.io/NFLVisuals/.
  base: './',
  plugins: [react()],
})
