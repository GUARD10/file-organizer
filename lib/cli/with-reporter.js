export async function withReporter(service, reporter, action) {
  const subscriptions = Object.entries(reporter.handlers);

  for (const [event, handler] of subscriptions) {
    service.on(event, handler);
  }

  try {
    return await action();
  } finally {
    for (const [event, handler] of subscriptions) {
      service.off(event, handler);
    }

    reporter.finish();
  }
}
