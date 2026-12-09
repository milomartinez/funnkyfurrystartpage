// Build, sign and install Start Page in your own Firefox (`npm run install-firefox`).
//
// Regular Firefox only keeps add-ons signed by Mozilla, so each version is signed as
// "unlisted" (signed, not published on addons.mozilla.org), then opened in Firefox,
// which asks to add it. Installing over an earlier version keeps the layout and
// settings (same add-on id).
//
//   1. API keys from WEB_EXT_API_KEY / WEB_EXT_API_SECRET, or from .amo-keys.env
//      (git-ignored). Get them at https://addons.mozilla.org/developers/addon/api/key/
//   2. Tests (skip with --skip-tests), then the version goes up one patch number
//      (Mozilla signs each version once), then the build. A failed build puts the
//      version back.
//   3. `web-ext sign --channel unlisted`, with the source code archive (the build is
//      minified; BUILD.md explains how to rebuild it). The signed .xpi goes to
//      web-ext-artifacts/.
//   4. Opens the .xpi in Firefox (or prints its path to drag into a window).
//
// Options: --skip-tests, --no-open (sign only).
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const artifacts = join(root, 'web-ext-artifacts');
const args = new Set(process.argv.slice(2));
const isWindows = process.platform === 'win32';

const say = (text) => console.log(`\n▶ ${text}`);
function fail(text) {
  console.error(`\n✖ ${text}`);
  process.exit(1);
}

/** Run a command in the project, output shown; true if it succeeded. */
function run(command, commandArgs, env = {}) {
  const result = spawnSync(command, commandArgs, {
    cwd: root,
    stdio: 'inherit',
    shell: isWindows, // npm / npx are .cmd files on Windows
    env: { ...process.env, ...env },
  });
  return result.status === 0;
}

// 1. API keys ---------------------------------------------------------------
function readKeyFile() {
  const file = join(root, '.amo-keys.env');
  if (!existsSync(file)) return {};
  const keys = {};
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (m && !line.trimStart().startsWith('#')) keys[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
  return keys;
}

const fileKeys = readKeyFile();
const apiKey = process.env.WEB_EXT_API_KEY || fileKeys.WEB_EXT_API_KEY;
const apiSecret = process.env.WEB_EXT_API_SECRET || fileKeys.WEB_EXT_API_SECRET;
if (!apiKey || !apiSecret) {
  fail(`No addons.mozilla.org API keys found.

  Regular Firefox only installs add-ons signed by Mozilla. To sign this one (unlisted:
  signed, not published), once:

    1. Sign in at https://addons.mozilla.org/developers/addon/api/key/
       and generate credentials.
    2. Create the file .amo-keys.env in the project folder (it is git-ignored):

         WEB_EXT_API_KEY=user:12345:678
         WEB_EXT_API_SECRET=your-secret

  Then run npm run install-firefox again.`);
}

// 2. Tests, version, build ----------------------------------------------------
if (!args.has('--skip-tests')) {
  say('Running the tests');
  if (!run('npm', ['test'])) fail('Tests failed: nothing was built or signed.');
}

const versioned = ['package.json', 'package-lock.json', 'src/manifest.json'].map((f) => join(root, f));
const before = new Map(versioned.filter(existsSync).map((f) => [f, readFileSync(f, 'utf8')]));
const restoreVersion = () => before.forEach((text, f) => writeFileSync(f, text));

say('Raising the version');
if (!run('npm', ['version', 'patch', '--no-git-tag-version'])) fail('Could not raise the version.');
const version = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;
const manifestFile = join(root, 'src/manifest.json');
const manifest = readFileSync(manifestFile, 'utf8');
if (!/"version":\s*"[^"]*"/.test(manifest)) {
  restoreVersion();
  fail('No "version" in src/manifest.json.');
}
writeFileSync(manifestFile, manifest.replace(/"version":\s*"[^"]*"/, `"version": "${version}"`));
console.log(`  Version ${version}`);

say('Building');
if (!run('npm', ['run', 'build'])) {
  restoreVersion();
  fail('Build failed: the version was put back, nothing was signed.');
}

// 3. Source archive and signing -----------------------------------------------
// Named files only, so nothing private (like .amo-keys.env) can end up in it.
const SOURCE_FILES = [
  'src',
  'scripts',
  'docs',
  'package.json',
  'package-lock.json',
  'tsconfig.json',
  'vite.config.ts',
  'vitest.config.ts',
  'BUILD.md',
  'LICENSE',
].filter((f) => existsSync(join(root, f)));
const sourceArchive = join(artifacts, `start-page-${version}-source.tar.gz`);
say('Packing the source code for Mozilla');
spawnSync(isWindows ? 'cmd' : 'mkdir', isWindows ? ['/c', 'mkdir', artifacts] : ['-p', artifacts]);
if (!run('tar', ['-czf', sourceArchive, ...SOURCE_FILES])) fail('Could not pack the source code (tar).');

const xpisBefore = new Set(listXpis());
say(`Signing version ${version} with Mozilla (unlisted). This usually takes a minute or two…`);
const signed = run(
  'npx',
  [
    'web-ext',
    'sign',
    '--channel',
    'unlisted',
    '--source-dir',
    'dist',
    '--artifacts-dir',
    artifacts,
    '--upload-source-code',
    sourceArchive,
  ],
  { WEB_EXT_API_KEY: apiKey, WEB_EXT_API_SECRET: apiSecret },
);
if (!signed) {
  fail(`Signing failed (see above). Version ${version} stays in the files; the next run uses the one after.`);
}

function listXpis() {
  return existsSync(artifacts) ? readdirSync(artifacts).filter((f) => f.endsWith('.xpi')).map((f) => join(artifacts, f)) : [];
}
const xpi = listXpis()
  .filter((f) => !xpisBefore.has(f))
  .sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0];
if (!xpi) fail(`Signed, but no new .xpi was found in ${artifacts}.`);
console.log(`  Signed: ${xpi}`);

// 4. Install ----------------------------------------------------------------
const afterwards = `
  In Firefox: click "Add". The first time, if Firefox asks whether to keep the new tab
  page the extension set, choose "Keep Changes".
  Home page: open a new tab → ⚙ → "Use as home page" → Copy, then Firefox Settings →
  Home → Homepage and new windows → Custom URLs… and paste.`;

if (args.has('--no-open')) {
  say(`Done. Open ${xpi} in Firefox to install it.${afterwards}`);
  process.exit(0);
}

say('Opening it in Firefox');
const [command, commandArgs] =
  process.platform === 'darwin'
    ? ['open', ['-a', 'Firefox', xpi]]
    : isWindows
      ? ['cmd', ['/c', 'start', '""', 'firefox', xpi]]
      : ['firefox', [xpi]];
const child = spawn(command, commandArgs, { detached: true, stdio: 'ignore' });
child.on('error', () => {
  say(`Couldn't start Firefox from here. Drag this file into a Firefox window:\n  ${xpi}${afterwards}`);
});
child.on('spawn', () => {
  child.unref();
  say(`Done.${afterwards}`);
});
