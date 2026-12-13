import Scanner from '../scanner.js';
import { parseArguments } from '../cli/parse-arguments.js';
import { scanReporter } from '../cli/reporters.js';
import { withReporter } from '../cli/with-reporter.js';

export default class ScanCommand {
  constructor(service = new Scanner()) {
    this.service = service;
  }

  async run(args = []) {
    const { directory } = parseArguments(args);

    return withReporter(this.service, scanReporter(), () => this.service.scan(directory));
  }
}
