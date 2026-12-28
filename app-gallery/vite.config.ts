import { defineConfig } from 'vite'

export default defineConfig({
  build: { target: 'esnext', rolldownOptions: { input: ['index.html', 'app.html', 'submit.html', 'mine.html', 'login.html', 'manage.html', 'ranking.html', 'feedback.html', 'guide.html'] } },
})
