// End-to-end check: pack the CLI, install it like a user would, generate a project and exercise it.
// Usage: pnpm test   (KEEP=1 keeps the temporary directory; it is also kept on failure)
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const work = await realpath(await mkdtemp(join(tmpdir(), 'create-ts-express-')));
const app = join(work, 'demo-app');

// Hide CI from the generated project: there it skips installing the git hooks, which are tested below.
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(CI|CI_.*|CONTINUOUS_INTEGRATION|BUILD_NUMBER|NODE_ENV)$/.test(key)));
for (const role of ['AUTHOR', 'COMMITTER']) {
  env[`GIT_${role}_NAME`] = 'Smoke Test';
  env[`GIT_${role}_EMAIL`] = 'smoke@example.com';
}

// Quotes and backslashes must survive the trip into package.json.
const DESCRIPTION = 'A "quoted" \\ description';

const live = new Set();

function start(command, args, { cwd = app, env: extra = {} } = {}) {
  // Own process group, so that children (nodemon -> ts-node) can be stopped too.
  const child = spawn(command, args, { cwd, env: { ...env, ...extra }, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  const proc = { child, output: '' };
  child.stdout.on('data', (data) => (proc.output += data));
  child.stderr.on('data', (data) => (proc.output += data));
  proc.done = new Promise((done, fail) => {
    child.on('error', fail);
    child.on('close', (code) => (live.delete(proc), done(code)));
  });
  proc.stop = async () => {
    if (live.has(proc)) {
      try {
        process.kill(-child.pid, 'SIGKILL');
      } catch (error) {
        if (error.code !== 'ESRCH') throw error;
      }
    }
    await proc.done;
  };
  live.add(proc);
  return proc;
}

async function run(command, args, { fails = false, timeout = 180_000, ...options } = {}) {
  const proc = start(command, args, options);
  const timer = setTimeout(() => ((proc.output += `\nTimed out after ${timeout} ms`), void proc.stop()), timeout);
  const code = await proc.done;
  clearTimeout(timer);
  const ok = fails ? typeof code === 'number' && code !== 0 : code === 0;
  assert.ok(ok, `"${[command, ...args].join(' ')}" exited with ${code}\n${proc.output}`);
  return proc.output;
}

async function step(name, action) {
  const began = performance.now();
  try {
    const result = await action();
    console.log(`ok    ${name} (${((performance.now() - began) / 1000).toFixed(1)}s)`);
    return result;
  } catch (error) {
    console.error(`FAIL  ${name}`);
    throw error;
  }
}

async function freePort() {
  const server = createServer();
  await new Promise((done, fail) => server.once('error', fail).listen(0, done));
  const { port } = server.address();
  await new Promise((done) => server.close(done));
  return port;
}

async function checkHttp(proc, port) {
  const deadline = Date.now() + 20_000;
  for (;;) {
    try {
      const response = await fetch(`http://localhost:${port}/`, { headers: { Origin: 'http://example.com' }, signal: AbortSignal.timeout(2000) });
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('access-control-allow-origin'), '*', 'CORS header missing');
      return;
    } catch (error) {
      if (error instanceof assert.AssertionError) throw error;
      if (!live.has(proc) || Date.now() > deadline) throw new Error(`No response on port ${port}\n${proc.output}`, { cause: error });
      await new Promise((done) => setTimeout(done, 100));
    }
  }
}

async function checkGeneratedFiles() {
  const manifest = JSON.parse(await readFile(join(app, 'package.json'), 'utf8'));
  assert.equal(manifest.name, 'demo-app');
  assert.equal(manifest.version, '0.1.0');
  assert.equal(manifest.author, 'Smoke Test <smoke@example.com>');
  assert.equal(manifest.license, 'MIT');
  assert.equal(manifest.description, DESCRIPTION);

  const files = (await readdir(app, { recursive: true, withFileTypes: true })).filter((entry) => entry.isFile()).map((entry) => join(entry.parentPath, entry.name)).filter((file) => !/[\\/](node_modules|\.git)[\\/]/.test(file));
  for (const name of ['.gitignore', 'LICENSE', 'README.md', '.husky/pre-commit', 'pnpm-lock.yaml']) {
    assert.ok(files.includes(join(app, name)), `${name} was not generated`);
  }
  for (const file of files) {
    assert.ok(!(await readFile(file, 'utf8')).includes('{{'), `Unrendered placeholder in ${file}`);
  }
}

async function checkProduction() {
  const port = await freePort();
  const options = { env: { NODE_ENV: 'production', PORT: String(port) } };
  const server = start(process.execPath, ['dist/index.js'], options);
  try {
    await checkHttp(server, port);
    // A second instance must fail loudly because the port is taken.
    assert.match(await run(process.execPath, ['dist/index.js'], { ...options, fails: true, timeout: 20_000 }), /EADDRINUSE/);
  } finally {
    await server.stop();
  }
}

async function checkDevelopment() {
  const port = await freePort();
  const server = start('pnpm', ['dev'], { env: { NODE_ENV: 'development', PORT: String(port) } });
  try {
    await checkHttp(server, port);
  } finally {
    await server.stop();
  }
}

async function checkHooks() {
  await run('git', ['add', '-A']);
  const tracked = (await run('git', ['ls-files'])).split('\n');
  assert.ok(tracked.includes('pnpm-lock.yaml'), 'the lockfile is not tracked');
  assert.ok(!tracked.some((file) => /^(node_modules|dist|logs)\//.test(file)), 'build output is tracked');
  assert.match(await run('git', ['commit', '-m', 'not conventional'], { fails: true }), /type-empty/);
  await run('git', ['commit', '-m', 'feat: initial project']);
}

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => void Promise.all([...live].map((proc) => proc.stop())).then(() => process.exit(1)));
}

let failed = false;
try {
  await step('pack and install the CLI', async () => {
    await run('pnpm', ['pack', '--pack-destination', work], { cwd: root });
    const tarball = (await readdir(work)).find((file) => file.endsWith('.tgz'));
    await writeFile(join(work, 'package.json'), JSON.stringify({ private: true, dependencies: { '@rubenqba/create-ts-express': `file:${tarball}` } }));
    await run('pnpm', ['install', '--ignore-scripts'], { cwd: work });
  });
  await step('generate a project', async () => {
    const bin = join(work, 'node_modules', '.bin', 'create-ts-express');
    const options = ['--description', DESCRIPTION, '--author', 'Smoke Test', '--email', 'smoke@example.com', '--license', 'MIT', '--node-pm', 'pnpm'];
    await run(bin, ['demo-app', ...options], { cwd: work });
    // It must refuse to overwrite the project, and reject bad input before writing anything.
    assert.match(await run(bin, ['demo-app'], { cwd: work, fails: true }), /not empty/);
    assert.match(await run(bin, ['Bad Name'], { cwd: work, fails: true }), /not a valid package name/);
    assert.match(await run(bin, ['other', '--license', 'WTFPL'], { cwd: work, fails: true }), /Invalid --license/);
    assert.ok(!(await readdir(work)).includes('other'));
  });
  await step('generated files', checkGeneratedFiles);
  await Promise.all([step('lint', () => run('pnpm', ['lint'])), step('build', () => run('pnpm', ['build']))]);
  await Promise.all([step('production server', checkProduction), step('development server', checkDevelopment)]);
  await step('git hooks', checkHooks);
} catch (error) {
  failed = true;
  console.error(error.message);
}

await Promise.all([...live].map((proc) => proc.stop()));
if (failed || process.env.KEEP) console.log(`Files kept in ${work}`);
else await rm(work, { recursive: true, force: true });
process.exitCode = failed ? 1 : 0;
