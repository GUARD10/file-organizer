import Cleanup from '../cleanup.js';
import { FLAGS } from '../commands.js';
import { parseArguments } from '../cli/parse-arguments.js';
import { cleanupReporter } from '../cli/reporters.js';
import { withReporter } from '../cli/with-reporter.js';

export default class CleanupCommand {
  constructor(service = new Cleanup()) {
    this.service = service;
  }

  async run(args = []) {
    const { directory, options } = parseArguments(args, {
      [FLAGS.OLDER_THAN]: { key: 'olderThan', type: 'days', required: true },
      [FLAGS.CONFIRM]: { key: 'confirm', type: 'boolean' },
    });

    return withReporter(this.service, cleanupReporter(), () => this.service.cleanup(directory, options));
  }
}
