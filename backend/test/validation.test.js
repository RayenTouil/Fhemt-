// Tests des règles de validation (fonctions pures : pas besoin de serveur).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  validateContact,
  validateLogin,
  validateProfile,
  validateQuestion,
  validateRegistration,
} from '../../shared/validation.js';

test('contact : un message complet est accepté et nettoyé', () => {
  const { value, errors } = validateContact({
    name: ' Amira ',
    email: 'AMIRA@fhemt.tn',
    subject: 'Autre',
    message: 'Bonjour, une question sur le quiz.',
  });
  assert.deepEqual(errors, {});
  assert.equal(value.name, 'Amira');
  assert.equal(value.email, 'amira@fhemt.tn');
});

test('contact : chaque champ manquant a son message', () => {
  const { errors } = validateContact({});
  assert.deepEqual(Object.keys(errors).sort(), ['email', 'message', 'name', 'subject']);
});

test('profil : seuls les champs envoyés sont validés', () => {
  assert.deepEqual(validateProfile({ preferences: { reduceMotion: true } }), {
    value: { preferences: { reduceMotion: true } },
    errors: {},
  });
  assert.ok(validateProfile({ name: 'x'.repeat(61) }).errors.name);
  assert.ok(validateProfile({ preferences: { reduceMotion: 'oui' } }).errors.reduceMotion);
});

test('question : 2 à 4 choix, tous différents, et une bonne réponse parmi eux', () => {
  const base = { conceptId: 'a', text: 'Une question assez longue ?', explanation: 'Une explication.' };
  const ok = validateQuestion({ ...base, choices: ['Oui', 'Non'], correctIndex: 1 }, ['a']);
  assert.deepEqual(ok.errors, {});
  assert.ok(validateQuestion({ ...base, choices: ['Seul'], correctIndex: 0 }, ['a']).errors.choices);
  assert.equal(
    validateQuestion({ ...base, choices: ['Oui', 'oui'], correctIndex: 0 }, ['a']).errors.choices,
    'Deux choix sont identiques.',
  );
  assert.ok(validateQuestion({ ...base, choices: ['Oui', 'Non'], correctIndex: 2 }, ['a']).errors.correctIndex);
  assert.ok(validateQuestion({ ...base, choices: ['Oui', 'Non'], correctIndex: 0 }, ['b']).errors.conceptId);
});

test('connexion : e-mail valide et mot de passe obligatoire (jamais nettoyé)', () => {
  const ok = validateLogin({ email: ' Amira@Fhemt.tn ', password: ' secret ' });
  assert.deepEqual(ok.errors, {});
  assert.equal(ok.value.email, 'amira@fhemt.tn');
  assert.equal(ok.value.password, ' secret '); // les espaces font partie du mot de passe
  const bad = validateLogin({ email: 'nope', password: '' });
  assert.ok(bad.errors.email);
  assert.equal(bad.errors.password, 'Ce champ est obligatoire.');
});

test('inscription : nom et mot de passe de 8 caractères minimum', () => {
  const { errors } = validateRegistration({ email: 'new@fhemt.tn', name: 'A', password: 'court' });
  assert.equal(errors.name, 'Au moins 2 caractères.');
  assert.equal(errors.password, 'Au moins 8 caractères.');
  assert.deepEqual(validateRegistration({ email: 'new@fhemt.tn', name: 'Nour', password: 'assez-long' }).errors, {});
});
