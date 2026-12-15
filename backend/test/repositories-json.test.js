// Les tests de contrat (test/contracts/repositories.js) sur l'implémentation JSON.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadConfig } from '../src/config.js';
import { JsonFileDatabase, loadSeed } from '../src/repositories/json/JsonFileDatabase.js';
import { createJsonRepositories } from '../src/repositories/json/repositories.js';
import { defineRepositoryContract } from './contracts/repositories.js';

const { seedDir } = loadConfig({});
const seed = await loadSeed(seedDir);
let n = 0;

defineRepositoryContract(
  'JSON',
  async () => {
    const file = path.join(os.tmpdir(), `fhemt-contract-${process.pid}-${(n += 1)}.json`);
    fs.rmSync(file, { force: true });
    const db = new JsonFileDatabase({ file, seedDir });
    await db.open(); // fichier absent : créé à partir des seeds
    return {
      repos: createJsonRepositories(db),
      close: async () => {
        await db.close();
        fs.rmSync(file, { force: true });
      },
    };
  },
  seed,
);
