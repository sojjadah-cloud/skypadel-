/**
 * Runs a real PostgreSQL server for local development without Docker or a system install.
 * Data lives in backend/.pgdata. Production should use a managed PostgreSQL instead.
 *
 *   npm run db:local          # start (Ctrl+C to stop)
 */
import EmbeddedPostgres from 'embedded-postgres';
import { existsSync } from 'node:fs';
import path from 'node:path';

const port = Number(process.env.LOCAL_PG_PORT ?? 5433);
const dataDir = path.resolve(process.env.LOCAL_PG_DIR ?? '.pgdata');
const database = process.env.LOCAL_PG_DB ?? 'skypadel';

const pg = new EmbeddedPostgres({
  databaseDir: dataDir,
  user: 'skypadel',
  password: 'skypadel',
  port,
  persistent: true,
  // UTF-8 is required for Arabic content (Windows would otherwise default to WIN1252).
  initdbFlags: ['--encoding=UTF8', '--locale=C'],
  onLog: () => {},
});

const fresh = !existsSync(path.join(dataDir, 'PG_VERSION'));
if (fresh) await pg.initialise();
await pg.start();
try {
  await pg.createDatabase(database);
} catch {
  /* already exists */
}
if (process.env.LOCAL_PG_EXTRA_DB) {
  try {
    await pg.createDatabase(process.env.LOCAL_PG_EXTRA_DB);
  } catch {
    /* already exists */
  }
}
console.info(`PostgreSQL ready: postgresql://skypadel:skypadel@localhost:${port}/${database}`);

const stop = async () => {
  await pg.stop();
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
setInterval(() => {}, 1 << 30);
