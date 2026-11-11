import { Logger } from '@nestjs/common';
import { createApp } from './app.js';
import { loadConfig } from './config.js';

async function start() {
  const config = loadConfig();
  const app = await createApp(config);
  app.enableShutdownHooks();
  await app.listen(config.port, config.host);
  new Logger('Bootstrap').log(`API listening on ${config.host}:${config.port}`);
}

void start().catch((error: unknown) => {
  new Logger('Bootstrap').error(
    error instanceof Error ? error.message : 'API failed to start',
  );
  process.exitCode = 1;
});
