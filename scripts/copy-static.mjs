import { copyFileSync, mkdirSync, readdirSync } from 'node:fs';
mkdirSync('dist/ui', { recursive: true });
copyFileSync('src/ui/index.html', 'dist/ui/index.html');
copyFileSync('src/ui/styles.css', 'dist/ui/styles.css');
mkdirSync('dist/ui/assets', { recursive: true });
for (const f of readdirSync('src/ui/assets')) copyFileSync(`src/ui/assets/${f}`, `dist/ui/assets/${f}`);
