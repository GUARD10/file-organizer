import { COMMANDS, FLAGS } from './commands.js';

const help = `File Organizer

Usage:
  npm run ${COMMANDS.SCAN} -- <directory>
  npm run ${COMMANDS.DUPLICATES} -- <directory>
  npm run ${COMMANDS.ORGANIZE} -- <directory> ${FLAGS.OUTPUT} <target>
  npm run ${COMMANDS.CLEANUP} -- <directory> ${FLAGS.OLDER_THAN} <days> [${FLAGS.CONFIRM}]

Options:
  ${FLAGS.OUTPUT} <target>      Destination directory (required for organize).
  ${FLAGS.OLDER_THAN} <days>    Non-negative integer age in days (required for cleanup).
  ${FLAGS.CONFIRM}              Actually delete files; otherwise cleanup is a dry run.

Help: node file-organizer.js ${COMMANDS.HELP} (aliases: ${FLAGS.HELP}, ${FLAGS.HELP_SHORT})
Quote paths containing spaces. Symbolic links are skipped.
Organize copies files and preserves originals. Source and target must not overlap.`;

export function showHelp() {
  console.log(help);
}
