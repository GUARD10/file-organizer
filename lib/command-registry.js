import { COMMANDS, FLAGS } from './commands.js';
import HelpCommand from './commands/help-command.js';
import ScanCommand from './commands/scan-command.js';
import DuplicatesCommand from './commands/duplicates-command.js';
import OrganizeCommand from './commands/organize-command.js';
import CleanupCommand from './commands/cleanup-command.js';
import InvalidCommandError from './errors/invalid-command-error.js';

const definitions = [
  {
    name: COMMANDS.HELP,
    aliases: [FLAGS.HELP, FLAGS.HELP_SHORT],
    command: new HelpCommand(),
  },
  { name: COMMANDS.SCAN, command: new ScanCommand() },
  { name: COMMANDS.DUPLICATES, command: new DuplicatesCommand() },
  { name: COMMANDS.ORGANIZE, command: new OrganizeCommand() },
  { name: COMMANDS.CLEANUP, command: new CleanupCommand() },
];

export function createCommandRegistry(definitions) {
  const commands = new Map();

  for (const { name, aliases = [], command } of definitions) {
    if (typeof command?.run !== 'function') {
      throw new InvalidCommandError(name);
    }

    for (const key of [name, ...aliases]) {
      if (commands.has(key)) {
        throw new Error(`Command or alias already registered: ${key}`);
      }

      commands.set(key, command);
    }
  }

  return {
    resolve(name) {
      const command = commands.get(name);

      if (!command) {
        throw new Error(`Missing or unknown command. Run "node file-organizer.js ${COMMANDS.HELP}" for usage.`);
      }

      return command;
    },
  };
}

export default createCommandRegistry(definitions);
