// Une base MongoDB pour les tests, sans rien installer :
//  - si MONGODB_TEST_URI est donnée (service MongoDB de la CI, Docker, Atlas…), on l'utilise ;
//  - sinon mongodb-memory-server télécharge une fois un vrai `mongod` et le lance en mémoire.
// Chaque appel à testDatabaseUri() renvoie une base neuve (nom unique) : les tests ne se
// gênent pas entre eux et ne touchent jamais une vraie base.
let server = null;
let counter = 0;

async function baseUri() {
  if (process.env.MONGODB_TEST_URI) return process.env.MONGODB_TEST_URI; // le nom de la base est remplacé plus bas
  if (!server) {
    const { MongoMemoryServer } = await import('mongodb-memory-server');
    server = await MongoMemoryServer.create();
  }
  return server.getUri();
}

/** @returns {Promise<string>} l'adresse d'une base MongoDB vide, réservée à l'appelant */
export async function testDatabaseUri(label = 'test') {
  const uri = new URL(await baseUri());
  uri.pathname = `/fhemt-${label}-${process.pid}-${++counter}`;
  return uri.toString();
}

export async function stopTestMongo() {
  await server?.stop();
  server = null;
}
