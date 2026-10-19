import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  build: {
    // Two pages, resolved from the project root: the editor, and the static About page served at /about/.
    rolldownOptions: {
      input: { editor: 'index.html', about: 'about/index.html' },
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
