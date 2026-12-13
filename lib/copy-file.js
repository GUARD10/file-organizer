import fs from 'node:fs/promises';
import { constants, createReadStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import path from 'node:path';

export const LARGE_FILE_BYTES = 10 * 1024 * 1024;

export async function copyWithoutOverwrite(file, directory) {
  const { name, ext } = path.parse(file.path);

  for (let suffix = 0; ; suffix += 1) {
    const filename = suffix === 0 ? `${name}${ext}` : `${name} (${suffix})${ext}`;
    const destination = path.join(directory, filename);
    let handle;

    try {
      if (file.size < LARGE_FILE_BYTES) {
        await fs.copyFile(file.path, destination, constants.COPYFILE_EXCL);
      } else {
        handle = await fs.open(destination, 'wx');

        await pipeline(createReadStream(file.path), handle.createWriteStream());
      }

      return destination;
    } catch (error) {
      if (handle) {
        await handle.close().catch(() => {});

        await fs.unlink(destination).catch(() => {});
      }

      if (error.code !== 'EEXIST') {
        throw error;
      }
    }
  }
}
