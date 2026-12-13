export default class InvalidCommandError extends Error {
  constructor(commandName) {
    super(`Command "${commandName}" must implement a run(args) method.`);

    this.name = 'InvalidCommandError';
    this.commandName = commandName;
  }
}
