import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { EventEmitter } from 'node:events';
import { createHash } from 'node:crypto';

import Scanner from '../lib/scanner.js';
import DuplicateFinder from '../lib/duplicates.js';
import Organizer from '../lib/organizer.js';
import Cleanup from '../lib/cleanup.js';
import { EVENTS } from '../lib/events.js';
import { DAY_MS } from '../lib/files.js';
import { LARGE_FILE_BYTES } from '../lib/copy-file.js';
import { parseArguments } from '../lib/cli/parse-arguments.js';
import { formatError } from '../lib/cli/format.js';
import { withReporter } from '../lib/cli/with-reporter.js';
import Progress from '../lib/cli/progress.js';
import registry, { createCommandRegistry } from '../lib/command-registry.js';
import InvalidCommandError from '../lib/errors/invalid-command-error.js';
import CleanupCommand from '../lib/commands/cleanup-command.js';
import OrganizeCommand from '../lib/commands/organize-command.js';

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'file-organizer-test-'));

  t.after(() => fs.rm(root, { recursive: true, force: true }));

  const source = path.join(root, 'source');
  const output = path.join(root, 'output');

  await fs.mkdir(source);

  return { root, source, output };
}

async function put(directory, name, content, ageDays = 0, now = Date.now()) {
  const filePath = path.join(directory, name);

  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, content);

  const modified = new Date(now - ageDays * DAY_MS);

  await fs.utimes(filePath, modified, modified);

  return filePath;
}

test('scan aggregates recursive metadata, inclusive age counts, top three and oldest file', async (t) => {
  const { source } = await fixture(t);
  const now = Date.UTC(2026, 11, 12, 12);

  t.mock.method(Date, 'now', () => now);

  await put(source, 'fresh.TXT', '123', 0, now);
  await put(source, 'nested/week.txt', '12345', 7, now);
  await put(source, 'nested/month.js', '1234567', 30, now);

  const oldest = await put(source, 'README', '123456789', 31, now);
  const scanner = new Scanner();
  const found = [];
  const order = [];

  scanner.on(EVENTS.SCAN_START, () => order.push('start'));
  scanner.on(EVENTS.FILE_FOUND, (file) => found.push(file));
  scanner.on(EVENTS.SCAN_COMPLETE, () => order.push('complete'));

  const result = await scanner.scan(source);

  assert.equal(result.totalFiles, 4);
  assert.equal(result.totalSize, 24);
  assert.deepEqual(result.byType.find((type) => type.extension === '.txt'), { extension: '.txt', count: 2, size: 8 });
  assert.deepEqual(result.age, { last7Days: 2, last30Days: 3, olderThan30Days: 1 });
  assert.deepEqual(result.largestFiles.map((file) => file.size), [9, 7, 5]);
  assert.equal(result.oldestFile.path, oldest);
  assert.deepEqual(found.map((file) => file.processed), [1, 2, 3, 4]);
  assert.ok(found.every((file) => file.total === 4));
  assert.deepEqual(order, ['start', 'complete']);
});

test('empty directories yield valid empty reports for all services', async (t) => {
  const { source, output } = await fixture(t);
  const scan = await new Scanner().scan(source);

  assert.equal(scan.totalFiles, 0);
  assert.equal(scan.oldestFile, null);
  assert.deepEqual(scan.largestFiles, []);
  assert.deepEqual((await new DuplicateFinder().find(source)).groups, []);
  assert.equal((await new Organizer().organize(source, { output })).totalFiles, 0);

  const cleanup = await new Cleanup().cleanup(source, { olderThan: 90, confirm: true });

  assert.equal(cleanup.deletedFiles, 0);
});

test('duplicates match contents, distinguish same-size files and count only redundant copies', async (t) => {
  const { source } = await fixture(t);

  await put(source, 'one.txt', 'abc');
  await put(source, 'nested/two.bin', 'abc');
  await put(source, 'three.pdf', 'abc');
  await put(source, 'unique.txt', 'xyz');
  await put(source, 'empty-a', '');
  await put(source, 'empty-b', '');

  const finder = new DuplicateFinder();
  let processed = 0;
  let completed;

  finder.on(EVENTS.FILE_PROCESSED, () => processed++);
  finder.on(EVENTS.DUPLICATES_FOUND, (result) => { completed = result; });

  const result = await finder.find(source);

  assert.equal(result.groups.length, 2);
  assert.equal(result.wastedSpace, 6);
  assert.equal(processed, 6);

  const group = result.groups.find((item) => item.files.length === 3);

  assert.equal(group.hash, createHash('sha256').update('abc').digest('hex'));
  assert.equal(completed, result);
});

test('organize routes categories, preserves originals and never overwrites colliding names', async (t) => {
  const { source, output } = await fixture(t);
  const inputs = [
    ['a/report.txt', 'first'], ['b/report.txt', 'second'],
    ['photo.PNG', 'image'], ['archive.zip', 'archive'], ['main.js', 'code'],
    ['movie.mp4', 'video'], ['README', 'other'],
  ];

  for (const [name, content] of inputs) {
    await put(source, name, content);
  }

  await put(output, 'Documents/report.txt', 'existing');

  const organizer = new Organizer();
  let copied = 0;

  organizer.on(EVENTS.COPY_COMPLETE, () => copied++);

  const result = await organizer.organize(source, { output });

  assert.equal(result.totalFiles, 7);
  assert.equal(copied, 7);
  assert.equal(result.categories.Documents.count, 2);
  assert.equal(await fs.readFile(path.join(output, 'Documents/report.txt'), 'utf8'), 'existing');

  const contents = await Promise.all(['report (1).txt', 'report (2).txt'].map((name) => fs.readFile(path.join(output, 'Documents', name), 'utf8')));

  assert.deepEqual(contents.sort(), ['first', 'second']);

  for (const [name, content] of inputs) {
    assert.equal(await fs.readFile(path.join(source, name), 'utf8'), content);
  }

  for (const category of ['Images', 'Archives', 'Code', 'Videos', 'Other']) {
    assert.equal(result.categories[category].count, 1);
  }
});

test('files at the 10 MB threshold use streams and retain exact contents, including collisions', async (t) => {
  const { source, output } = await fixture(t);
  const data = Buffer.alloc(LARGE_FILE_BYTES, 0x5a);

  await put(source, 'large.bin', data);
  await put(output, 'Other/large.bin', 'existing');

  t.mock.method(fs, 'copyFile', () => { throw new Error('Large file must use streams.'); });

  await new Organizer().organize(source, { output });

  assert.deepEqual(await fs.readFile(path.join(output, 'Other/large (1).bin')), data);
  assert.equal(await fs.readFile(path.join(output, 'Other/large.bin'), 'utf8'), 'existing');
});

test('organize rejects overlapping source and target directories before copying', async (t) => {
  const { root, source } = await fixture(t);

  for (const output of [source, path.join(source, 'organized'), root]) {
    await assert.rejects(new Organizer().organize(source, { output }), /must not contain/);
  }

  assert.deepEqual(await fs.readdir(source), []);
});

test('a failed streamed copy removes its partial destination and reports failure', async (t) => {
  const { source, output } = await fixture(t);
  const sourceFile = await put(source, 'large.bin', Buffer.alloc(LARGE_FILE_BYTES));
  const originalOpen = fs.open.bind(fs);

  t.mock.method(fs, 'open', async (...args) => {
    const handle = await originalOpen(...args);

    if (args[1] === 'wx') {
      await fs.unlink(sourceFile);
    }

    return handle;
  });

  await assert.rejects(new Organizer().organize(source, { output }), { code: 'ENOENT' });

  assert.deepEqual(await fs.readdir(path.join(output, 'Other')), []);
});

test('copy failures emit copy-error and do not emit successful completion', async (t) => {
  const { source, output } = await fixture(t);

  await put(source, 'one.txt', 'content');

  const failure = Object.assign(new Error('denied'), { code: 'EACCES' });

  t.mock.method(fs, 'copyFile', async () => { throw failure; });

  const organizer = new Organizer();
  let copyError;
  let complete = false;

  organizer.on(EVENTS.COPY_ERROR, (event) => { copyError = event.error; });
  organizer.on(EVENTS.ORGANIZE_COMPLETE, () => { complete = true; });

  await assert.rejects(organizer.organize(source, { output }), (error) => error === failure);

  assert.equal(copyError, failure);
  assert.equal(complete, false);
});

test('cleanup defaults to dry run and deletes only files strictly older than the threshold', async (t) => {
  const { source } = await fixture(t);
  const now = Date.UTC(2026, 11, 12, 12);

  t.mock.method(Date, 'now', () => now);

  const old = await put(source, 'nested/old.txt', 'old', 91, now);
  const boundary = await put(source, 'boundary.txt', 'boundary', 90, now);
  const recent = await put(source, 'recent.txt', 'recent', 1, now);
  const cleanup = new Cleanup();
  const preview = await cleanup.cleanup(source, { olderThan: 90 });

  assert.equal(preview.dryRun, true);
  assert.equal(preview.files.length, 1);
  assert.equal(preview.deletedFiles, 0);
  assert.equal(await fs.readFile(old, 'utf8'), 'old');

  const deletion = await cleanup.cleanup(source, { olderThan: 90, confirm: true });

  assert.equal(deletion.deletedFiles, 1);
  assert.equal(deletion.freedSpace, 3);

  await assert.rejects(fs.stat(old), { code: 'ENOENT' });
  await fs.stat(boundary);
  await fs.stat(recent);
});

test('cleanup requires a valid age and an explicit boolean confirmation', async (t) => {
  const { source } = await fixture(t);
  const old = await put(source, 'old.txt', 'keep', 100);

  for (const olderThan of [undefined, -1, NaN, Infinity, 1.5, '90']) {
    await assert.rejects(new Cleanup().cleanup(source, { olderThan, confirm: true }), /non-negative integer/);
  }

  const result = await new Cleanup().cleanup(source, { olderThan: 90, confirm: 'true' });

  assert.equal(result.dryRun, true);
  assert.equal(await fs.readFile(old, 'utf8'), 'keep');
});

test('cleanup rechecks candidates that were changed after discovery', async (t) => {
  const { source } = await fixture(t);
  const old = await put(source, 'old.txt', 'keep', 100);
  const cleanup = new Cleanup();

  const originalLstat = fs.lstat.bind(fs);
  let update;

  cleanup.on(EVENTS.CLEANUP_READY, () => { update = fs.utimes(old, new Date(), new Date()); });

  t.mock.method(fs, 'lstat', async (...args) => {
    if (update) {
      await update;
    }

    return originalLstat(...args);
  });

  const result = await cleanup.cleanup(source, { olderThan: 90, confirm: true });

  assert.equal(result.skippedFiles, 1);
  assert.equal(result.deletedFiles, 0);

  await fs.stat(old);
});

test('missing paths, regular-file roots and permission failures propagate with useful messages', async (t) => {
  const { source } = await fixture(t);

  await assert.rejects(new Scanner().scan(path.join(source, 'missing')), { code: 'ENOENT' });

  const file = await put(source, 'file.txt', 'data');

  await assert.rejects(new Scanner().scan(file), { code: 'ENOTDIR' });

  const denied = Object.assign(new Error('denied'), { code: 'EACCES', path: source });

  t.mock.method(fs, 'readdir', async () => { throw denied; });

  await assert.rejects(new Scanner().scan(source), (error) => error === denied);

  assert.equal(formatError(denied), `Permission denied: ${source}`);
});

test('directory links are skipped and output links cannot bypass overlap checks', async (t) => {
  const { source, output } = await fixture(t);

  await put(source, 'one.txt', 'data');

  try {
    await fs.symlink(source, path.join(source, 'loop'), process.platform === 'win32' ? 'junction' : 'dir');
    await fs.symlink(source, output, process.platform === 'win32' ? 'junction' : 'dir');
  } catch (error) {
    if (['EPERM', 'EACCES'].includes(error.code)) {
      return t.skip('Environment does not allow directory links.');
    }

    throw error;
  }

  assert.equal((await new Scanner().scan(source)).totalFiles, 1);

  await assert.rejects(new Organizer().organize(source, { output }), /must not contain/);
});

test('argument parser supports option order and equals syntax, rejects ambiguous or dangerous inputs', () => {
  const schema = {
    '--older-than': { key: 'olderThan', type: 'days', required: true },
    '--confirm': { key: 'confirm', type: 'boolean' },
  };

  assert.deepEqual(parseArguments(['--older-than=90', 'folder with spaces', '--confirm'], schema), {
    directory: 'folder with spaces', options: { olderThan: 90, confirm: true },
  });

  assert.equal(parseArguments(['--older-than', '0', '--', '-folder'], schema).directory, '-folder');

  for (const args of [[], ['folder'], ['folder', '--older-than'], ['folder', '--older-than=-1'],
    ['folder', '--older-than=NaN'], ['folder', '--older-than=1.5'], ['folder', '--older-than=90', '--confirm=false'],
    ['folder', '--older-than=90', '--confirm', '--confirm'], ['folder', '--older-than=90', '--typo'],
    ['folder', 'extra', '--older-than=90']]) {
    assert.throws(() => parseArguments(args, schema));
  }
});

test('commands pass typed options to services and reject invalid arguments before invoking them', async (t) => {
  t.mock.method(console, 'log', () => {});

  const service = new EventEmitter();
  const calls = [];
  service.cleanup = async (...args) => { calls.push(args); return 'done'; };

  const command = new CleanupCommand(service);

  assert.equal(await command.run(['folder', '--older-than', '90']), 'done');
  assert.deepEqual(calls, [['folder', { olderThan: 90 }]]);

  await command.run(['folder', '--older-than=90', '--confirm']);

  assert.equal(calls[1][1].confirm, true);

  await assert.rejects(command.run(['folder', '--confirm']));

  assert.equal(calls.length, 2);
  assert.deepEqual(service.eventNames(), []);
  service.organize = async (...args) => { calls.push(args); };

  await new OrganizeCommand(service).run(['folder', '--output', 'target']);

  assert.deepEqual(calls.at(-1), ['folder', { output: 'target' }]);
});

test('registry keeps the uniform run contract, help aliases, and rejects missing/unknown commands', () => {
  assert.equal(registry.resolve('help'), registry.resolve('-h'));
  assert.equal(registry.resolve('help'), registry.resolve('--help'));

  for (const name of ['help', 'scan', 'duplicates', 'organize', 'cleanup']) {
    assert.equal(typeof registry.resolve(name).run, 'function');
  }

  for (const name of [undefined, '', 'missing', '__proto__', 'toString']) {
    assert.throws(() => registry.resolve(name), /Missing or unknown/);
  }
});

test('registration rejects commands without a callable run with a named custom error', () => {
  for (const command of [undefined, null, {}, { run: null }, { run: 'run' }]) {
    assert.throws(
      () => createCommandRegistry([{ name: 'broken', command }]),
      (error) => {
        assert.ok(error instanceof InvalidCommandError);
        assert.ok(error instanceof Error);
        assert.equal(error.name, 'InvalidCommandError');
        assert.equal(error.commandName, 'broken');
        assert.equal(error.message, 'Command "broken" must implement a run(args) method.');

        return true;
      },
    );
  }
});

test('registration accepts class methods and preserves the instance for aliases', async () => {
  class ExampleCommand {
    async run(args = []) {
      return args;
    }
  }

  const command = new ExampleCommand();
  const customRegistry = createCommandRegistry([
    { name: 'example', aliases: ['ex'], command },
  ]);

  assert.equal(customRegistry.resolve('example'), command);
  assert.equal(customRegistry.resolve('ex'), command);
  assert.deepEqual(await customRegistry.resolve('ex').run(['value']), ['value']);
});

test('reporter subscriptions are removed on failure without removing external listeners', async () => {
  const service = new EventEmitter();
  const external = () => {};

  service.on('progress', external);

  let finished = false;

  await assert.rejects(withReporter(service, {
    handlers: { progress: () => {} }, finish: () => { finished = true; },
  }, async () => { throw new Error('failed'); }), /failed/);

  assert.deepEqual(service.listeners('progress'), [external]);
  assert.equal(finished, true);
});

test('progress updates a terminal and prints only the final counter when redirected', () => {
  const cases = [
    { isTTY: true, environment: {}, interactive: true },
    { isTTY: false, environment: {}, interactive: false },
    { isTTY: true, environment: { TERM: 'dumb' }, interactive: false },
    { isTTY: true, environment: { NO_COLOR: '' }, interactive: true },
  ];

  for (const { isTTY, environment, interactive } of cases) {
    let output = '';
    const stream = { isTTY, write: (text) => { output += text; } };
    const progress = new Progress('Work', stream, environment);

    progress.update({ processed: 1, total: 2 });
    progress.update({ processed: 2, total: 2 });
    progress.finish();

    assert.ok(output.includes('2/2'));
    assert.equal(output.includes('1/2'), interactive);
    assert.ok(output.endsWith('\n'));

    if (!interactive) {
      assert.equal(output.includes('\x1b'), false);
    }

    if (Object.hasOwn(environment, 'NO_COLOR')) {
      assert.equal(/\x1b\[[\d;]*m/.test(output), false);
    }
  }
});
