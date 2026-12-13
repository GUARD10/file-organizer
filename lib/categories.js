import path from 'node:path';

export const CATEGORIES = Object.freeze({
  Documents: ['.pdf', '.doc', '.docx', '.txt', '.xlsx', '.xls', '.ppt', '.pptx', '.odt'],
  Images: ['.jpg', '.jpeg', '.png', '.gif', '.svg', '.webp', '.bmp'],
  Archives: ['.zip', '.rar', '.7z', '.tar', '.gz'],
  Code: ['.js', '.py', '.java', '.cpp', '.html', '.css', '.json', '.ts'],
  Videos: ['.mp4', '.avi', '.mkv', '.mov', '.webm'],
  Other: [],
});

export function getCategory(filePath) {
  const extension = path.extname(filePath).toLowerCase();

  return Object.entries(CATEGORIES).find(([, extensions]) => extensions.includes(extension))?.[0] ?? 'Other';
}
