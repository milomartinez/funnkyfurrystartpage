// Dev loop: build once, then open Firefox with the extension (web-ext reloads it
// on changes) while Vite rebuilds dist/ on every source change.
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { build } from 'vite';

const watcher = await build({ mode: 'development', build: { watch: {} } });

let firefox;
watcher.on('event', (event) => {
  if (event.code === 'ERROR') console.error(event.error);
  if (event.code === 'END' && !firefox) {
    firefox = spawn(
      'npx',
      [
        'web-ext', 'run',
        '--source-dir', 'dist',
        '--start-url', 'about:newtab',
        // Persistent profile inside the project: Snap Firefox can't see web-ext's
        // default temp profile in /tmp (Snap apps get a private /tmp).
        '--firefox-profile', resolve('dev-profile'),
        '--profile-create-if-missing',
        '--keep-profile-changes',
      ],
      { stdio: 'inherit' },
    );
    firefox.on('exit', (code) => {
      watcher.close();
      process.exit(code ?? 0);
    });
  }
});
