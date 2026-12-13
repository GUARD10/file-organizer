import { EventEmitter } from 'node:events';

import { collectFilePaths, DAY_MS, getFileInfo, resolveDirectory } from './files.js';
import { EVENTS } from './events.js';

export default class Scanner extends EventEmitter {
  async scan(directory) {
    directory = await resolveDirectory(directory);

    this.emit(EVENTS.SCAN_START, { directory });

    const paths = await collectFilePaths(directory, (counts) => {
      this.emit(EVENTS.SCAN_DISCOVERY, counts);
    });
    const now = Date.now();
    const types = new Map();
    const result = {
      directory,
      totalFiles: paths.length,
      totalSize: 0,
      byType: [],
      age: { last7Days: 0, last30Days: 0, olderThan30Days: 0 },
      largestFiles: [],
      oldestFile: null,
    };

    for (const [index, filePath] of paths.entries()) {
      const file = await getFileInfo(filePath);

      result.totalSize += file.size;

      const type = types.get(file.extension) ?? {
        extension: file.extension,
        count: 0,
        size: 0,
      };

      type.count += 1;
      type.size += file.size;

      types.set(file.extension, type);

      const ageDays = (now - file.modifiedAt.getTime()) / DAY_MS;

      if (ageDays <= 7) {
        result.age.last7Days += 1;
      }

      if (ageDays <= 30) {
        result.age.last30Days += 1;
      } else {
        result.age.olderThan30Days += 1;
      }

      result.largestFiles.push(file);

      result.largestFiles.sort((a, b) => b.size - a.size || a.path.localeCompare(b.path));

      result.largestFiles = result.largestFiles.slice(0, 3);

      if (!result.oldestFile || file.modifiedAt < result.oldestFile.modifiedAt) {
        result.oldestFile = file;
      }

      this.emit(EVENTS.FILE_FOUND, { ...file, processed: index + 1, total: paths.length });
    }

    result.byType = [...types.values()].sort((a, b) => b.size - a.size || a.extension.localeCompare(b.extension));

    this.emit(EVENTS.SCAN_COMPLETE, result);

    return result;
  }
}
