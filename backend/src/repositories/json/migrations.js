// La mise à niveau d'un fichier data/db.json créé par une version plus ancienne de l'API.
// Appelée à chaque ouverture (JsonFileDatabase.open) ; renvoie true si elle a changé quelque
// chose (le fichier est alors réenregistré). Une base déjà à jour n'est jamais modifiée.
export function migrateJsonData(data) {
  const courses = migrateToCourses(data);
  const contact = migrateContactMessages(data);
  return courses || contact;
}

// Une base créée avant les cours (un seul cours implicite) : ses chapitres sont rattachés au
// cours « Communications numériques » des seeds, et ses étudiants y sont inscrits.
const LEGACY_COURSE = 'c-comnum';
function migrateToCourses(data) {
  let changed = false;
  for (const concept of data.concepts) {
    if (!concept.courseId) {
      concept.courseId = LEGACY_COURSE;
      changed = true;
    }
  }
  if (changed) {
    for (const user of data.users.filter((u) => u.role === 'student')) {
      if (!data.enrollments.some((e) => e.userId === user.id && e.courseId === LEGACY_COURSE)) {
        data.enrollments.push({ userId: user.id, courseId: LEGACY_COURSE, enrolledAt: new Date().toISOString() });
      }
    }
  }
  return changed;
}

// Les messages du formulaire de contact s'appelaient « messages » : ils deviennent
// « contactMessages » (le nom « messages » prêtait à confusion avec la messagerie).
function migrateContactMessages(data) {
  if (!Array.isArray(data.messages)) return false;
  data.contactMessages = [...(data.contactMessages ?? []), ...data.messages];
  delete data.messages;
  return true;
}
