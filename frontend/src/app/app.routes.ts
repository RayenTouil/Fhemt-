import { Routes } from '@angular/router';
import { authGuard, teacherGuard } from './core/guards';
import { Home } from './pages/home/home';

// Le plan du site (sitemap). Chaque route = une page du dossier pages/.
//
// LAZY LOADING : `loadComponent` ne charge le code d'une page qu'au moment où on l'ouvre
// (import() dynamique). Au premier affichage, le navigateur ne télécharge donc que la coquille
// de l'application et la page demandée, au lieu des 12 pages d'un coup.
// Exception : l'accueil (4 kB), la page d'entrée du site, est livré avec la coquille. Mesuré avec
// Lighthouse : en lazy loading, il arrivait après un aller-retour réseau de plus (affichage
// principal à 2,9 s sur mobile au lieu de 0,6 s, et décalage de la mise en page).
//
// Guards : authGuard = il faut être connecté ; teacherGuard = enseignant ou admin.
// `title` devient le titre de l'onglet du navigateur (et ce que lit un lecteur d'écran).
export const routes: Routes = [
  // Pages publiques
  {
    path: '',
    component: Home, // chargé tout de suite : voir l'exception ci-dessus
    title: 'Fhemt ? · Sache ce que tu maîtrises',
  },
  {
    path: 'about',
    loadComponent: () => import('./pages/about/about').then((m) => m.About),
    title: 'À propos · Fhemt ?',
  },
  {
    path: 'contact',
    loadComponent: () => import('./pages/contact/contact').then((m) => m.Contact),
    title: 'Contact · Fhemt ?',
  },
  {
    path: 'mentions-legales',
    loadComponent: () => import('./pages/legal/legal-notice').then((m) => m.LegalNotice),
    title: 'Mentions légales · Fhemt ?',
  },
  {
    path: 'confidentialite',
    loadComponent: () => import('./pages/legal/privacy').then((m) => m.Privacy),
    title: 'Confidentialité · Fhemt ?',
  },
  {
    path: 'login',
    loadComponent: () => import('./pages/login/login').then((m) => m.Login),
    title: 'Connexion · Fhemt ?',
  },
  {
    path: 'forgot-password',
    loadComponent: () =>
      import('./pages/forgot-password/forgot-password').then((m) => m.ForgotPassword),
    title: 'Mot de passe oublié · Fhemt ?',
  },
  {
    path: 'reset-password',
    loadComponent: () =>
      import('./pages/reset-password/reset-password').then((m) => m.ResetPassword),
    title: 'Nouveau mot de passe · Fhemt ?',
  },

  // Cours et leçons (connexion obligatoire)
  {
    path: 'courses',
    loadComponent: () => import('./pages/courses/courses').then((m) => m.Courses),
    canActivate: [authGuard],
    title: 'Les cours · Fhemt ?',
  },
  {
    path: 'courses/:courseId',
    loadComponent: () => import('./pages/course/course').then((m) => m.CoursePage),
    canActivate: [authGuard],
    title: 'Cours · Fhemt ?',
  },
  {
    path: 'lessons/:conceptId',
    loadComponent: () => import('./pages/lesson/lesson').then((m) => m.LessonPage),
    canActivate: [authGuard],
    title: 'Leçon · Fhemt ?',
  },

  // Messagerie (connexion obligatoire)
  {
    path: 'messages',
    loadComponent: () => import('./pages/messages/messages').then((m) => m.Messages),
    canActivate: [authGuard],
    title: 'Messages · Fhemt ?',
  },
  {
    path: 'messages/:threadId',
    loadComponent: () => import('./pages/messages/messages').then((m) => m.Messages),
    canActivate: [authGuard],
    title: 'Messages · Fhemt ?',
  },

  // Espace étudiant (connexion obligatoire)
  {
    path: 'dashboard',
    loadComponent: () => import('./pages/dashboard/dashboard').then((m) => m.Dashboard),
    canActivate: [authGuard],
    title: 'Ma maîtrise · Fhemt ?',
  },
  {
    path: 'path',
    loadComponent: () => import('./pages/path/path').then((m) => m.PathPage),
    canActivate: [authGuard],
    title: 'Mon parcours · Fhemt ?',
  },
  {
    path: 'concepts',
    loadComponent: () => import('./pages/concept-map/concept-map').then((m) => m.ConceptMap),
    canActivate: [authGuard],
    title: 'Carte des concepts · Fhemt ?',
  },
  {
    path: 'quiz/:conceptId',
    loadComponent: () => import('./pages/quiz/quiz').then((m) => m.Quiz),
    canActivate: [authGuard],
    title: 'Quiz · Fhemt ?',
  },
  {
    path: 'exams/:examId',
    loadComponent: () => import('./pages/exam/exam').then((m) => m.ExamPage),
    canActivate: [authGuard],
    title: 'Examen blanc · Fhemt ?',
  },
  {
    path: 'profile',
    loadComponent: () => import('./pages/profile/profile').then((m) => m.Profile),
    canActivate: [authGuard],
    title: 'Mon profil · Fhemt ?',
  },

  // Espace enseignant (rôle teacher ou admin)
  {
    path: 'teacher',
    loadComponent: () => import('./pages/teacher/teacher').then((m) => m.Teacher),
    canActivate: [authGuard, teacherGuard],
    title: 'Ma classe · Fhemt ?',
  },
  {
    path: 'teacher/questions',
    loadComponent: () =>
      import('./pages/question-editor/question-editor').then((m) => m.QuestionEditor),
    canActivate: [authGuard, teacherGuard],
    title: 'Exercices · Fhemt ?',
  },
  {
    path: 'teacher/courses/new',
    loadComponent: () => import('./pages/course-editor/course-editor').then((m) => m.CourseEditor),
    canActivate: [authGuard, teacherGuard],
    title: 'Nouveau cours · Fhemt ?',
  },
  {
    path: 'teacher/courses/:courseId',
    loadComponent: () => import('./pages/course-editor/course-editor').then((m) => m.CourseEditor),
    canActivate: [authGuard, teacherGuard],
    title: 'Modifier le cours · Fhemt ?',
  },
  {
    path: 'teacher/lessons/:conceptId',
    loadComponent: () => import('./pages/lesson-editor/lesson-editor').then((m) => m.LessonEditor),
    canActivate: [authGuard, teacherGuard],
    title: 'Modifier la leçon · Fhemt ?',
  },

  // Toute autre adresse : la page 404 (au lieu de renvoyer à l'accueil sans rien dire).
  {
    path: '**',
    loadComponent: () => import('./pages/not-found/not-found').then((m) => m.NotFound),
    title: 'Page introuvable · Fhemt ?',
  },
];
