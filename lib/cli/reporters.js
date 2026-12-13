import path from 'node:path';

import { EVENTS } from '../events.js';
import { COMMANDS, FLAGS } from '../commands.js';
import { DAY_MS } from '../files.js';
import { formatSize } from './format.js';
import Progress from './progress.js';
import { createStyles } from './styles.js';
import { formatTable } from './table.js';

function divider(styles) {
  const width = Math.max(12, Math.min(64, (process.stdout.columns ?? 80) - 2));

  console.log(styles.muted(`  ${'─'.repeat(width)}`));
}

function section(title, styles) {
  console.log(`\n${styles.heading(title)}`);
}

function createReporter(label, handlers) {
  const progress = new Progress(label);
  const styles = createStyles();

  return {
    handlers: handlers(progress, styles),
    finish: () => progress.finish(),
  };
}

export function scanReporter() {
  return createReporter('Processing', (progress, styles) => ({
    [EVENTS.SCAN_START]: ({ directory }) => {
      section('📁 Scanning', styles);

      console.log(`  ${styles.path(directory)}\n`);

      progress.startDiscovery();
    },

    [EVENTS.SCAN_DISCOVERY]: (counts) => progress.setDiscoveryCounts(counts),

    [EVENTS.FILE_FOUND]: (file) => progress.update(file),

    [EVENTS.SCAN_COMPLETE]: (result) => {
      progress.finish();

      section('📊 Scan results', styles);

      divider(styles);

      console.log(formatTable([
        ['Total files:', result.totalFiles],
        ['Total size:', formatSize(result.totalSize)],
      ], { rightAlign: [1] }));

      section('By file type', styles);

      console.log(formatTable([
        ['Extension', 'Files', 'Size'],
        ...result.byType.map((type) => [type.extension, type.count, formatSize(type.size)]),
      ], { rightAlign: [1, 2] }));

      section('File age', styles);

      console.log(formatTable([
        ['Last 7 days', result.age.last7Days],
        ['Last 30 days (includes last 7)', result.age.last30Days],
        ['Older than 30 days', result.age.olderThan30Days],
      ], { rightAlign: [1] }));

      section('Largest files', styles);

      console.log(formatTable(result.largestFiles.map((file, index) => [
        `${index + 1}.`,
        path.relative(result.directory, file.path),
        formatSize(file.size),
      ]), { rightAlign: [2] }));

      if (result.oldestFile) {
        const file = result.oldestFile;
        const days = Math.max(0, Math.floor((Date.now() - file.modifiedAt.getTime()) / DAY_MS));

        section('Oldest file', styles);

        console.log(`  ${styles.path(path.relative(result.directory, file.path))}`);
        console.log(styles.muted(`  Modified ${days} days ago`));
      } else {
        console.log(styles.muted('  No files found.'));
      }

      console.log();
    },
  }));
}

export function duplicatesReporter() {
  return createReporter('Calculating hashes', (progress, styles) => ({
    [EVENTS.DUPLICATES_START]: ({ directory }) => {
      section('🔍 Searching for duplicates', styles);

      console.log(`  ${styles.path(directory)}\n`);
    },

    [EVENTS.FILE_PROCESSED]: (file) => progress.update(file),

    [EVENTS.DUPLICATES_FOUND]: (result) => {
      progress.finish();

      section(`Found ${result.groups.length} duplicate groups`, styles);

      for (const [index, group] of result.groups.entries()) {
        console.log();

        divider(styles);

        console.log(styles.heading(`  Group ${index + 1}`));
        console.log(`  ${group.files.length} copies · ${formatSize(group.files[0].size)} each`);
        console.log(styles.muted(`  SHA-256: ${group.hash}\n`));

        for (const file of group.files) {
          console.log(`  📄 ${styles.path(path.relative(result.directory, file.path))}`);
        }

        console.log(`\n  Wasted space: ${styles.value(formatSize(group.wastedSpace))}`);
      }

      console.log();

      divider(styles);

      console.log(styles.warning(`  Total wasted space: ${formatSize(result.wastedSpace)}\n`));
    },
  }));
}

export function organizeReporter() {
  return createReporter('Copying files', (progress, styles) => ({
    [EVENTS.ORGANIZE_START]: ({ directory, target }) => {
      section('📦 Organizing files', styles);

      console.log(`  Source: ${styles.path(directory)}`);
      console.log(`  Target: ${styles.path(target)}\n`);
    },

    [EVENTS.COPY_START]: (file) => progress.update(file),

    [EVENTS.COPY_COMPLETE]: (file) => progress.update(file),

    [EVENTS.COPY_ERROR]: ({ path: filePath }) => {
      progress.finish();

      const errorStyles = createStyles(process.stderr);

      console.error(errorStyles.danger(`❌ Could not copy: ${filePath}`));
    },

    [EVENTS.ORGANIZE_COMPLETE]: (result) => {
      progress.finish();

      console.log(`\n${styles.success('✅ Organization complete!')}`);

      section('Summary', styles);

      console.log(formatTable([
        ['Category', 'Files', 'Size', 'Destination'],
        ...Object.entries(result.categories).map(([category, info]) => [
          category,
          info.count,
          formatSize(info.size),
          `${path.relative(result.target, info.directory)}${path.sep}`,
        ]),
      ], { rightAlign: [1, 2] }));

      console.log();

      divider(styles);

      console.log(styles.success(`  Total copied: ${result.totalFiles} files (${formatSize(result.totalSize)})\n`));
    },
  }));
}

export function cleanupReporter() {
  return createReporter('Deleting files', (progress, styles) => ({
    [EVENTS.CLEANUP_START]: ({ directory, olderThan, dryRun }) => {
      section('🧹 Cleanup', styles);

      console.log(`  ${styles.path(directory)}`);
      console.log(`  Looking for files older than ${olderThan} days`);
      console.log(dryRun ? styles.warning('  Mode: DRY RUN — preview only') : styles.danger('  Mode: DELETE — confirmed'));
    },

    [EVENTS.FILE_FOUND]: (file) => {
      const days = Math.max(0, Math.floor((Date.now() - file.modifiedAt.getTime()) / DAY_MS));

      console.log(`\n  📄 ${styles.path(file.path)}`);
      console.log(`     Size: ${styles.value(formatSize(file.size))}`);
      console.log(styles.muted(`     Modified: ${days} days ago (${file.modifiedAt.toISOString().slice(0, 10)})`));
    },

    [EVENTS.CLEANUP_READY]: ({ files, totalSize, dryRun }) => {
      console.log();

      divider(styles);

      console.log(`  Found ${files.length} files (${styles.value(formatSize(totalSize))})`);

      if (!dryRun && files.length > 0) {
        console.log(`\n${styles.danger('⚠ DELETING these files. This action cannot be undone.')}\n`);
      }
    },

    [EVENTS.FILE_DELETED]: (file) => progress.update(file),

    [EVENTS.FILE_SKIPPED]: (file) => {
      progress.finish();

      console.log(styles.warning(`  ⚠ Skipped changed file: ${file.path}`));

      progress.update(file);
    },

    [EVENTS.CLEANUP_COMPLETE]: (result) => {
      progress.finish();

      if (result.dryRun) {
        console.log(`\n${styles.warning('⚠ DRY RUN: No files were deleted.')}`);
        console.log(`  To delete, run ${COMMANDS.CLEANUP} again with ${styles.warning(FLAGS.CONFIRM)}.\n`);
      } else {
        console.log(`\n${styles.success('✅ Cleanup complete!')}`);
        console.log(`  Deleted: ${result.deletedFiles} files (${styles.value(formatSize(result.freedSpace))} freed)`);
        console.log(`  Skipped: ${result.skippedFiles}\n`);
      }
    },
  }));
}
