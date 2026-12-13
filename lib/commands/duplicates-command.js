import DuplicateFinder from '../duplicates.js';
import { parseArguments } from '../cli/parse-arguments.js';
import { duplicatesReporter } from '../cli/reporters.js';
import { withReporter } from '../cli/with-reporter.js';

export default class DuplicatesCommand {
  constructor(service = new DuplicateFinder()) {
    this.service = service;
  }

  async run(args = []) {
    const { directory } = parseArguments(args);

    return withReporter(this.service, duplicatesReporter(), () => this.service.find(directory));
  }
}
