import { EventEmitter } from 'node:events';
import { createReadStream } from 'node:fs';
import { createHash } from 'node:crypto';

import { collectFilePaths, getFileInfo, resolveDirectory } from './files.js';
import { EVENTS } from './events.js';

async function calculateHash(filePath) {
  const hash = createHash('sha256');

  for await (const chunk of createReadStream(filePath)) {
    hash.update(chunk);
  }

  return hash.digest('hex');
}

export default class DuplicateFinder extends EventEmitter {
  async find(directory) {
    directory = await resolveDirectory(directory);

    this.emit(EVENTS.DUPLICATES_START, { directory });

    const paths = await collectFilePaths(directory);
    const hashes = new Map();

    for (const [index, filePath] of paths.entries()) {
      const file = await getFileInfo(filePath);
      const hash = await calculateHash(filePath);
      const group = hashes.get(hash) ?? [];

      group.push(file);

      hashes.set(hash, group);

      this.emit(EVENTS.FILE_PROCESSED, { ...file, processed: index + 1, total: paths.length });
    }

    const groups = [...hashes.entries()]
      .filter(([, files]) => files.length > 1)
      .map(([hash, files]) => ({
        hash,
        files,
        wastedSpace: (files.length - 1) * files[0].size,
      }));
    const result = {
      directory,
      totalFiles: paths.length,
      groups,
      wastedSpace: groups.reduce((total, group) => total + group.wastedSpace, 0),
    };

    this.emit(EVENTS.DUPLICATES_FOUND, result);

    return result;
  }
}
