import { EventEmitter } from 'node:events';
import fs from 'node:fs/promises';

import { collectFilePaths, DAY_MS, getFileInfo, resolveDirectory } from './files.js';
import { EVENTS } from './events.js';

export default class Cleanup extends EventEmitter {
  async cleanup(directory, { olderThan, confirm = false } = {}) {
    if (!Number.isSafeInteger(olderThan) || olderThan < 0) {
      throw new Error('olderThan must be a non-negative integer number of days.');
    }

    directory = await resolveDirectory(directory);

    const cutoff = Date.now() - olderThan * DAY_MS;
    const dryRun = confirm !== true;

    this.emit(EVENTS.CLEANUP_START, { directory, olderThan, dryRun });

    const paths = await collectFilePaths(directory);
    const files = [];

    for (const filePath of paths) {
      const file = await getFileInfo(filePath);

      if (file.modifiedAt.getTime() < cutoff) {
        files.push(file);

        this.emit(EVENTS.FILE_FOUND, file);
      }
    }

    const result = {
      directory,
      olderThan,
      dryRun,
      files,
      totalSize: files.reduce((total, file) => total + file.size, 0),
      deletedFiles: 0,
      freedSpace: 0,
      skippedFiles: 0,
    };

    this.emit(EVENTS.CLEANUP_READY, result);

    if (!dryRun) {
      for (const [index, file] of files.entries()) {
        const current = await fs.lstat(file.path);

        if (!current.isFile() || current.mtimeMs >= cutoff) {
          result.skippedFiles += 1;

          this.emit(EVENTS.FILE_SKIPPED, { ...file, processed: index + 1, total: files.length });

          continue;
        }

        await fs.unlink(file.path);

        result.deletedFiles += 1;
        result.freedSpace += current.size;

        this.emit(EVENTS.FILE_DELETED, { ...file, processed: index + 1, total: files.length });
      }
    }

    this.emit(EVENTS.CLEANUP_COMPLETE, result);

    return result;
  }
}
