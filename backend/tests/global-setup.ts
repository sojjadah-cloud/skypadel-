import { execSync } from 'node:child_process';

/**
 * Apply migrations to the dedicated test database (non-destructive). Each test file then
 * truncates the tables it uses via resetDb(), so the suite never touches the dev database.
 */
export default function setup() {
  const url = process.env.TEST_DATABASE_URL ?? 'postgresql://skypadel:skypadel@localhost:5433/skypadel_test?schema=public';
  if (!/skypadel_test|_test\b/.test(url)) throw new Error('Refusing to run tests against a non-test database');
  execSync('npx prisma migrate deploy', { stdio: 'inherit', env: { ...process.env, DATABASE_URL: url } });
}
