import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  // Tailwind matches the Figma Make design, whose CSS relies on Tailwind's preflight reset.
  plugins: [react(), tailwindcss()],
})
