import { EventEmitter } from 'node:events';
import fs from 'node:fs/promises';
import path from 'node:path';

import {
  collectFilePaths,
  getFileInfo,
  isWithin,
  resolveDestination,
  resolveDirectory,
} from './files.js';
import { CATEGORIES, getCategory } from './categories.js';
import { copyWithoutOverwrite } from './copy-file.js';
import { EVENTS } from './events.js';

export default class Organizer extends EventEmitter {
  async organize(directory, { output } = {}) {
    if (!output) {
      throw new Error('An output directory is required.');
    }

    directory = await resolveDirectory(directory);

    const target = await resolveDestination(output);

    if (isWithin(directory, target) || isWithin(target, directory)) {
      throw new Error('Source and output directories must not contain each other or be the same directory.');
    }

    this.emit(EVENTS.ORGANIZE_START, { directory, target });

    const paths = await collectFilePaths(directory);
    const categories = {};

    for (const category of Object.keys(CATEGORIES)) {
      const categoryPath = path.join(target, category);

      await fs.mkdir(categoryPath, { recursive: true });

      if ((await fs.lstat(categoryPath)).isSymbolicLink()) {
        throw new Error(`Category directory must not be a symbolic link: ${categoryPath}`);
      }

      categories[category] = { count: 0, size: 0, directory: categoryPath };
    }

    const result = {
      directory,
      target,
      totalFiles: 0,
      totalSize: 0,
      categories,
    };

    for (const [index, filePath] of paths.entries()) {
      const file = await getFileInfo(filePath);
      const category = getCategory(filePath);

      this.emit(EVENTS.COPY_START, { ...file, category, processed: index, total: paths.length });

      try {
        const destination = await copyWithoutOverwrite(file, categories[category].directory);

        categories[category].count += 1;
        categories[category].size += file.size;

        result.totalFiles += 1;
        result.totalSize += file.size;

        this.emit(EVENTS.COPY_COMPLETE, {
          ...file,
          category,
          destination,
          processed: index + 1,
          total: paths.length,
        });
      } catch (error) {
        this.emit(EVENTS.COPY_ERROR, { path: filePath, error });

        throw error;
      }
    }

    this.emit(EVENTS.ORGANIZE_COMPLETE, result);

    return result;
  }
}
