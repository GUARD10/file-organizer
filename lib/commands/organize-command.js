import Organizer from '../organizer.js';
import { FLAGS } from '../commands.js';
import { parseArguments } from '../cli/parse-arguments.js';
import { organizeReporter } from '../cli/reporters.js';
import { withReporter } from '../cli/with-reporter.js';

export default class OrganizeCommand {
  constructor(service = new Organizer()) {
    this.service = service;
  }

  async run(args = []) {
    const { directory, options } = parseArguments(args, {
      [FLAGS.OUTPUT]: { key: 'output', type: 'string', required: true },
    });

    return withReporter(this.service, organizeReporter(), () => this.service.organize(directory, options));
  }
}
