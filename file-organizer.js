import registry from './lib/command-registry.js';
import { formatError } from './lib/cli/format.js';

async function main() {
  const [name, ...args] = process.argv.slice(2);
  const command = registry.resolve(name);

  await command.run(args);
}

main().catch((error) => {
  console.error(`Error: ${formatError(error)}`);

  process.exitCode = 1;
});
