// LES PAGES SANS PARAMÈTRE DU SITE, écrites à UN seul endroit.
//
// À quoi sert cette liste ?
//   - scripts/deploy.mjs écrit une copie de index.html pour chacune (about.html, teacher/questions.html…)
//     avec son titre, sa description, son adresse canonique et ses balises de partage. GitHub Pages
//     répond alors 200 sur fhemt.me/about au lieu de 404 ;
//   - scripts/deploy.mjs génère aussi sitemap.xml avec les pages publiques (index: true).
// Les pages avec un paramètre (/quiz/:id, /courses/:id…) restent servies par 404.html.
//
// Un test (src/app/site-pages.spec.ts) vérifie que cette liste et src/app/app.routes.ts ont les mêmes
// chemins et les mêmes titres : ajouter une page à l'un sans l'autre fait échouer `ng test`.
//
// index: true  = page publique, annoncée aux moteurs de recherche ;
// index: false = <meta name="robots" content="noindex"> : toute page réservée (connexion
//                obligatoire), et les pages publiques sans intérêt pour un moteur de recherche
//                (le lien « nouveau mot de passe » reçu par e-mail).

export const SITE_URL = 'https://fhemt.me';

export const PAGES = [
  {
    path: '',
    title: 'Fhemt ? · Sache ce que tu maîtrises',
    description:
      "Fhemt ? (فهمت؟) : plateforme d'apprentissage adaptatif. Plusieurs cours, des leçons, des quiz et des examens blancs : un niveau de maîtrise par chapitre et un parcours de révision où chaque étape a sa raison.",
    index: true,
  },
  {
    path: 'about',
    title: 'À propos · Fhemt ?',
    description:
      "Fhemt ? veut dire « as-tu compris ? » : pourquoi cette plateforme d'apprentissage adaptatif, l'équipe fondatrice et les technologies utilisées.",
    index: true,
  },
  {
    path: 'contact',
    title: 'Contact · Fhemt ?',
    description:
      "Une question sur un cours, un problème sur le site, une idée : écris à l'équipe de Fhemt ?.",
    index: true,
  },
  {
    path: 'mentions-legales',
    title: 'Mentions légales · Fhemt ?',
    description: 'Qui publie Fhemt ?, qui héberge le site et sous quelle licence est son code.',
    index: true,
  },
  {
    path: 'confidentialite',
    title: 'Confidentialité · Fhemt ?',
    description:
      "Ce que Fhemt ? enregistre, où, combien de temps, et comment demander l'accès à tes données ou leur suppression.",
    index: true,
  },
  {
    path: 'login',
    title: 'Connexion · Fhemt ?',
    description:
      'Connecte-toi ou crée ton compte Fhemt ? pour suivre ta maîtrise, chapitre par chapitre.',
    index: true,
  },
  {
    path: 'forgot-password',
    title: 'Mot de passe oublié · Fhemt ?',
    description:
      'Mot de passe oublié ? Reçois par e-mail un lien pour choisir un nouveau mot de passe Fhemt ?.',
    index: false,
  },
  {
    path: 'reset-password',
    title: 'Nouveau mot de passe · Fhemt ?',
    description: 'Choisis un nouveau mot de passe pour ton compte Fhemt ?.',
    index: false,
  },
  {
    path: 'messages',
    title: 'Messages · Fhemt ?',
    description: 'La messagerie de Fhemt ? : écris à tes enseignants ou à tes étudiants.',
    index: false,
  },
  {
    path: 'courses',
    title: 'Les cours · Fhemt ?',
    description: 'Le catalogue des cours de Fhemt ? : inscris-toi et révise chapitre par chapitre.',
    index: false,
  },
  {
    path: 'dashboard',
    title: 'Ma maîtrise · Fhemt ?',
    description: 'Ton niveau de maîtrise, chapitre par chapitre, dans chacun de tes cours.',
    index: false,
  },
  {
    path: 'path',
    title: 'Mon parcours · Fhemt ?',
    description: 'Ton parcours de révision : quoi faire ensuite, et pourquoi.',
    index: false,
  },
  {
    path: 'concepts',
    title: 'Carte des concepts · Fhemt ?',
    description: "Les chapitres d'un cours et leurs prérequis, sous forme de graphe.",
    index: false,
  },
  {
    path: 'profile',
    title: 'Mon profil · Fhemt ?',
    description: "Ton nom, ton adresse e-mail et tes préférences d'affichage.",
    index: false,
  },
  {
    path: 'teacher',
    title: 'Ma classe · Fhemt ?',
    description: 'La carte de chaleur de la classe : le chapitre où les étudiants bloquent.',
    index: false,
  },
  {
    path: 'teacher/questions',
    title: 'Exercices · Fhemt ?',
    description: "Créer et modifier les exercices d'un cours.",
    index: false,
  },
  {
    path: 'teacher/courses/new',
    title: 'Nouveau cours · Fhemt ?',
    description: 'Créer un nouveau cours : ses chapitres, leurs prérequis, puis le publier.',
    index: false,
  },
];
