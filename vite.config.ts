import react, { reactCompilerPreset } from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import babel from '@rolldown/plugin-babel'

// https://vite.dev/config/
export default defineConfig({
  // Served from the root of its own subdomain (GitHub Pages custom domain).
  base: '/',
  plugins: [
    react(),
    babel({
      presets: [reactCompilerPreset()]
    }),
  ],
  server: {
    // Forward API calls to the FastAPI backend (uvicorn app.main:app --port 8000)
    proxy: { '/api': 'http://localhost:8000' },
  },
})