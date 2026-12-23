import { defineConfig } from 'vite';
// Local only: the game is served to this PC and nowhere else.
export default defineConfig({ server: { host: '127.0.0.1', port: 5188, strictPort: false }, build: { target: 'es2022' } });
