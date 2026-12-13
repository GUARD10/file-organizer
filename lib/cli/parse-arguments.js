export function parseArguments(args, schema = {}) {
  const options = {};
  const positional = [];
  let positionalOnly = false;

  for (let index = 0; index < args.length; index += 1) {
    const token = args[index];

    if (!positionalOnly && token === '--') {
      positionalOnly = true;

      continue;
    }

    if (positionalOnly || !token.startsWith('-')) {
      positional.push(token);

      continue;
    }

    const equals = token.indexOf('=');
    const flag = equals === -1 ? token : token.slice(0, equals);

    if (!Object.hasOwn(schema, flag)) {
      throw new Error(`Unknown option: ${flag}`);
    }

    const { key, type } = schema[flag];

    if (Object.hasOwn(options, key)) {
      throw new Error(`Option provided more than once: ${flag}`);
    }

    if (type === 'boolean') {
      if (equals !== -1) {
        throw new Error(`${flag} does not accept a value.`);
      }

      options[key] = true;

      continue;
    }

    const value = equals === -1 ? args[++index] : token.slice(equals + 1);

    if (!value || (equals === -1 && value.startsWith('-'))) {
      throw new Error(`Provide a value for ${flag}.`);
    }

    if (type === 'days') {
      if (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value))) {
        throw new Error(`${flag} must be a non-negative integer number of days.`);
      }

      options[key] = Number(value);
    } else {
      options[key] = value;
    }
  }

  if (positional.length !== 1 || !positional[0]) {
    throw new Error('Provide exactly one source directory.');
  }

  for (const [flag, { key, required }] of Object.entries(schema)) {
    if (required && !Object.hasOwn(options, key)) {
      throw new Error(`Required option: ${flag}`);
    }
  }

  return { directory: positional[0], options };
}
