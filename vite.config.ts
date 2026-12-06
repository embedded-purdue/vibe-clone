import react, { reactCompilerPreset } from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import babel from '@rolldown/plugin-babel'

// https://vite.dev/config/
export default defineConfig({
  // Defaults to the site root; set BASE_PATH (e.g. /esapcode/) when served from a subpath.
  base: process.env.BASE_PATH ?? '/',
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