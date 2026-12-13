const COLORS = Object.freeze({
  heading: '1;36',
  success: '1;32',
  warning: '1;33',
  danger: '1;31',
  muted: '90',
  path: '36',
  value: '33',
});

export function createStyles(output = process.stdout, environment = process.env) {
  const enabled = Boolean(output.isTTY)
    && environment.TERM !== 'dumb'
    && !Object.hasOwn(environment, 'NO_COLOR');

  return Object.fromEntries(
    Object.entries(COLORS).map(([name, code]) => [
      name,
      (text) => enabled ? `\x1b[${code}m${text}\x1b[0m` : String(text),
    ]),
  );
}
