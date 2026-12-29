import { defineConfig } from 'vite'
import { starterZip } from './starter-zip.ts'

export default defineConfig({
  plugins: [starterZip()],
  build: { target: 'esnext', rolldownOptions: { input: ['index.html', 'app.html', 'submit.html', 'mine.html', 'login.html', 'manage.html', 'ranking.html', 'feedback.html', 'guide.html', 'make.html'] } },
})
