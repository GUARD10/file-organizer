import fs from 'node:fs/promises';
import path from 'node:path';

export const DAY_MS = 24 * 60 * 60 * 1000;

export async function resolveDirectory(directory) {
  const resolved = await fs.realpath(directory);
  const stats = await fs.stat(resolved);

  if (!stats.isDirectory()) {
    const error = new Error(`Not a directory: ${directory}`);

    error.code = 'ENOTDIR';
    error.path = directory;

    throw error;
  }

  return resolved;
}

export async function collectFilePaths(directory, onDirectoryRead) {
  const files = [];
  const pending = [directory];
  let directories = 0;

  while (pending.length > 0) {
    const current = pending.pop();
    const entries = await fs.readdir(current, { withFileTypes: true });

    entries.sort((a, b) => a.name.localeCompare(b.name));

    for (const entry of entries) {
      const filePath = path.join(current, entry.name);

      if (entry.isDirectory()) {
        pending.push(filePath);
      } else if (entry.isFile()) {
        files.push(filePath);
      }
    }

    directories += 1;
    onDirectoryRead?.({ directories, files: files.length });
  }

  return files;
}

export async function getFileInfo(filePath) {
  const stats = await fs.lstat(filePath);

  if (!stats.isFile()) {
    throw new Error(`Expected a regular file: ${filePath}`);
  }

  return {
    path: filePath,
    size: stats.size,
    modifiedAt: stats.mtime,
    extension: path.extname(filePath).toLowerCase() || '(no extension)',
  };
}

export async function resolveDestination(destination) {
  let current = path.resolve(destination);
  const missing = [];

  while (true) {
    try {
      return path.join(await fs.realpath(current), ...missing);
    } catch (error) {
      if (error.code !== 'ENOENT') {
        throw error;
      }

      const parent = path.dirname(current);

      if (parent === current) {
        throw error;
      }

      missing.unshift(path.basename(current));

      current = parent;
    }
  }
}

export function isWithin(parent, child) {
  const relative = path.relative(parent, child);

  return relative === '' || (
    !path.isAbsolute(relative)
    && relative !== '..'
    && !relative.startsWith(`..${path.sep}`)
  );
}
