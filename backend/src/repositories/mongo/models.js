// Les SCHÉMAS MongoDB (Mongoose), un par collection, avec les règles de
// docs/conception/03-architecture-et-choix.md §3.1.1 :
//  - chaque enregistrement garde son identifiant lisible `id` (index unique) ; l'_id interne
//    de MongoDB ne sort jamais des repositories ;
//  - un index UNIQUE pour chaque règle « un seul » (un e-mail, une inscription par cours…) ;
//  - un index pour chaque liste affichée (les chapitres d'un cours, les questions d'un chapitre…) ;
//  - les dates sont du texte ISO 8601, comme dans le reste de l'application.
//
// Deux familles de collections :
//  - les DONNÉES DES UTILISATEURS (comptes, inscriptions, maîtrise) : schéma strict, un champ
//    inconnu est ignoré ;
//  - le CONTENU (cours, leçons, questions, examens) : les champs communs sont typés et
//    obligatoires, les autres sont libres (`strict: false`), car une question numérique n'a
//    pas les mêmes champs qu'une question à choix. La validation fine de ce contenu est faite
//    par shared/question-types.js et shared/validation.js.
import mongoose from 'mongoose';

const { Schema } = mongoose;
const required = (type) => ({ type, required: true });
const options = (strict) => ({ versionKey: false, id: false, strict });

const user = new Schema(
  {
    id: required(String),
    email: { type: String, required: true, lowercase: true, trim: true },
    name: required(String),
    role: { type: String, required: true, enum: ['student', 'teacher', 'admin'] },
    preferences: Schema.Types.Mixed,
    createdAt: String,
    updatedAt: String,
  },
  options(true),
);
user.index({ id: 1 }, { unique: true });
user.index({ email: 1 }, { unique: true });
user.index({ role: 1 });

// Les empreintes des mots de passe, À PART des comptes (voir contracts.js).
const credential = new Schema(
  { userId: required(String), passwordHash: required(String), updatedAt: String },
  options(true),
);
credential.index({ userId: 1 }, { unique: true });

const course = new Schema(
  {
    id: required(String),
    code: required(String),
    title: required(String),
    ownerId: required(String),
    published: Boolean,
    createdAt: String,
    updatedAt: String,
  },
  options(false),
);
course.index({ id: 1 }, { unique: true });
course.index({ code: 1 });

const enrollment = new Schema(
  { userId: required(String), courseId: required(String), enrolledAt: String },
  options(true),
);
enrollment.index({ userId: 1, courseId: 1 }, { unique: true });
enrollment.index({ courseId: 1 });

// `order` range les chapitres d'un cours (dans le fichier JSON, c'était l'ordre du tableau).
const chapter = new Schema(
  {
    id: required(String),
    courseId: required(String),
    title: required(String),
    order: required(Number),
    prerequisites: { type: [String], default: undefined }, // pas de [] ajouté d'office
  },
  options(false),
);
chapter.index({ id: 1 }, { unique: true });
chapter.index({ courseId: 1, order: 1 });

const lesson = new Schema({ chapterId: required(String) }, options(false));
lesson.index({ chapterId: 1 }, { unique: true });

const question = new Schema(
  { id: required(String), chapterId: required(String), type: required(String) },
  options(false),
);
question.index({ id: 1 }, { unique: true });
question.index({ chapterId: 1 });

const mastery = new Schema(
  {
    userId: required(String),
    chapterId: required(String),
    level: { type: Number, required: true, min: 0, max: 100 },
    updatedAt: String,
  },
  options(true),
);
mastery.index({ userId: 1, chapterId: 1 }, { unique: true });

// L'historique des réponses : on les relit de la plus récente à la plus ancienne (_id décroissant).
const answer = new Schema({ userId: required(String), chapterId: required(String) }, options(false));
answer.index({ chapterId: 1, userId: 1 });

const message = new Schema({ id: required(String) }, options(false));
message.index({ id: 1 }, { unique: true });

const conversation = new Schema(
  {
    userId: required(String),
    threadKey: required(String),
    courseId: { type: String, default: null },
    chapterId: { type: String, default: null },
    messages: { type: [Schema.Types.Mixed], default: [] },
    createdAt: String,
    updatedAt: String,
  },
  options(true),
);
conversation.index({ userId: 1, threadKey: 1 }, { unique: true });
conversation.index({ courseId: 1 });

const exam = new Schema({ id: required(String), courseId: required(String) }, options(false));
exam.index({ id: 1 }, { unique: true });
exam.index({ courseId: 1 });

const examAttempt = new Schema(
  { id: required(String), userId: required(String), examId: required(String), submittedAt: String },
  options(false),
);
examAttempt.index({ id: 1 }, { unique: true });
examAttempt.index({ userId: 1, examId: 1 });
examAttempt.index({ examId: 1 });

// Nom de la collection (le même que dans le fichier JSON) → schéma.
export const SCHEMAS = {
  courses: course,
  enrollments: enrollment,
  chapters: chapter,
  lessons: lesson,
  questions: question,
  users: user,
  credentials: credential,
  mastery,
  messages: message,
  answers: answer,
  conversations: conversation,
  exams: exam,
  examAttempts: examAttempt,
};
