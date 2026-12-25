import { expect, it } from 'vitest';
import { readDatabaseConfig } from '../../server/src/db/pool.ts';

const hosted = 'postgresql://user:secret@db.example.com:5432/postgres';

it('lets a local database run without a certificate', () => {
  const local = 'postgres://postgres:postgres@localhost:5432/krikbuzz_dev';
  expect(readDatabaseConfig({ DATABASE_URL: local })).toEqual({ connectionString: local });
});

it('refuses a hosted database without a certificate', () => {
  expect(() => readDatabaseConfig({ DATABASE_URL: hosted })).toThrow('DATABASE_CA_CERT');
});

it('always checks the certificate of a hosted database, whatever the address says', () => {
  const env = { DATABASE_URL: `${hosted}?sslmode=disable`, DATABASE_CA_CERT: 'certificate text' };
  expect(readDatabaseConfig(env)).toEqual({
    connectionString: hosted,
    ssl: { ca: 'certificate text' },
  });
});
