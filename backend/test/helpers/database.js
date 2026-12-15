// La base utilisée par les tests de l'API : le fichier JSON par défaut (npm test), MongoDB
// quand TEST_DATABASE=mongodb (npm run test:mongo, et la CI). Les mêmes tests vérifient
// ainsi les deux implémentations, de la requête HTTP jusqu'à la base.
import { stopTestMongo, testDatabaseUri } from './mongo.js';

export const usesMongo = () => process.env.TEST_DATABASE === 'mongodb';

/** @returns {Promise<{ mongoUri: string }>} à fusionner dans la configuration du test */
export async function testDatabase(label) {
  return { mongoUri: usesMongo() ? await testDatabaseUri(label) : '' };
}

// À appeler dans after() : efface la base de test MongoDB et ferme la connexion.
export async function closeTestDatabase(container) {
  if (container?.database !== 'mongodb') return;
  await container.db.dropDatabase();
  await container.db.close();
  await stopTestMongo();
}
