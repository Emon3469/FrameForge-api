import { Logger } from '@nestjs/common';
import type { Connection } from 'mongoose';

const MONITORED_COMMANDS = ['find', 'aggregate', 'insert', 'update', 'delete'];

export function registerQueryMonitoring(connection: Connection, logger: Logger) {
  const client = connection.getClient();
  const queryTime = new Map<string, number>();

  client.on('commandStarted', (event) => {
    if (MONITORED_COMMANDS.includes(event.commandName)) {
      queryTime.set(String(event.requestId), Date.now());
    }
  });

  client.on('commandSucceeded', (event) => {
    const key = String(event.requestId);
    const start = queryTime.get(key);
    if (start) {
      const duration = Date.now() - start;
      queryTime.delete(key);
      if (duration > 1000) {
        logger.warn(`Slow query detected: ${event.commandName} took ${duration}ms`);
      }
    }
  });

  client.on('commandFailed', (event) => {
    queryTime.delete(String(event.requestId));
    logger.error(`Query failed: ${event.commandName} with error: ${event.failure.message}`);
  });
}
