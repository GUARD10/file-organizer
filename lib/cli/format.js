export function formatSize(bytes) {
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let unit = 0;

  while (bytes >= 1024 && unit < units.length - 1) {
    bytes /= 1024;
    unit += 1;
  }

  return `${unit === 0 ? bytes : bytes.toFixed(2)} ${units[unit]}`;
}

export function formatError(error) {
  const location = error.path ? `: ${error.path}` : '';
  const descriptions = {
    ENOENT: 'File or directory not found',
    EACCES: 'Permission denied',
    EPERM: 'Operation not permitted',
    ENOTDIR: 'Not a directory',
    EISDIR: 'Expected a file, received a directory',
    ENOSPC: 'Not enough disk space',
  };

  return descriptions[error.code] ? `${descriptions[error.code]}${location}` : error.message;
}
