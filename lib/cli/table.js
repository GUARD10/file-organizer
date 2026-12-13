export function formatTable(rows, { rightAlign = [] } = {}) {
  const cells = rows.map((row) => row.map(String));
  const widths = [];

  for (const row of cells) {
    for (const [index, cell] of row.entries()) {
      widths[index] = Math.max(widths[index] ?? 0, [...cell].length);
    }
  }

  return cells.map((row) => {
    const columns = row.map((cell, index) => {
      const padding = ' '.repeat(widths[index] - [...cell].length);

      return rightAlign.includes(index) ? padding + cell : cell + padding;
    });

    return `  ${columns.join('   ').trimEnd()}`;
  }).join('\n');
}
