// Le client de l'API : chaque méthode appelle la bonne route du backend, et l'intercepteur
// ajoute le jeton de session (ou déconnecte quand le serveur répond 401).
// HttpTestingController remplace le réseau : on vérifie les requêtes envoyées, puis on y répond.
import { TestBed } from '@angular/core/testing';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import { API_URL, ApiService, authInterceptor, errorMessage, fieldErrors } from './api';
import { AuthService } from './auth';
import { AuthSession } from './models';

const SESSION: AuthSession = {
  user: { id: 'u-amira', email: 'amira@fhemt.tn', name: 'Amira', role: 'student' },
  token: 'jeton-signe',
};

describe('ApiService et intercepteur', () => {
  let api: ApiService;
  let http: HttpTestingController;
  let auth: AuthService;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    api = TestBed.inject(ApiService);
    http = TestBed.inject(HttpTestingController);
    auth = TestBed.inject(AuthService);
  });

  afterEach(() => http.verify()); // aucune requête inattendue

  it('connexion : POST /auth/login avec l’e-mail et le mot de passe', () => {
    let session: AuthSession | undefined;
    api.login('amira@fhemt.tn', 'secret').subscribe((s) => (session = s));
    const req = http.expectOne(`${API_URL}/auth/login`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ email: 'amira@fhemt.tn', password: 'secret' });
    req.flush(SESSION);
    expect(session).toEqual(SESSION);
  });

  it('les identifiants sont encodés dans l’adresse, le cours passe en paramètre', () => {
    api.course('c/1').subscribe();
    http.expectOne(`${API_URL}/courses/c%2F1`).flush({});
    api.mastery('c-comnum').subscribe();
    const req = http.expectOne((r) => r.url === `${API_URL}/mastery/me`);
    expect(req.request.params.get('courseId')).toBe('c-comnum');
    req.flush({});
  });

  it('sans session : aucune en-tête Authorization', () => {
    api.courses().subscribe();
    const req = http.expectOne(`${API_URL}/courses`);
    expect(req.request.headers.has('Authorization')).toBe(false);
    req.flush({ courses: [] });
  });

  it('avec une session : le jeton part dans Authorization: Bearer', () => {
    auth.signIn(SESSION);
    api.courses().subscribe();
    const req = http.expectOne(`${API_URL}/courses`);
    expect(req.request.headers.get('Authorization')).toBe('Bearer jeton-signe');
    req.flush({ courses: [] });
  });

  it('401 avec un jeton (session expirée) : déconnexion et retour à la connexion', () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    auth.signIn(SESSION);
    api.courses().subscribe({ error: () => undefined });
    http
      .expectOne(`${API_URL}/courses`)
      .flush({ error: 'Session expirée.' }, { status: 401, statusText: 'Unauthorized' });
    expect(auth.token()).toBeNull();
    expect(navigate).toHaveBeenCalledWith(['/login']);
  });

  it('les erreurs du serveur deviennent des messages affichables', () => {
    let caught: unknown;
    api.sendContact({ name: '', email: 'x', subject: 'Autre', message: '' }).subscribe({
      error: (e: unknown) => (caught = e),
    });
    http
      .expectOne(`${API_URL}/contact`)
      .flush(
        { error: 'Le formulaire contient des erreurs.', fields: { name: 'Indique ton nom.' } },
        { status: 400, statusText: 'Bad Request' },
      );
    expect(errorMessage(caught)).toBe('Le formulaire contient des erreurs.');
    expect(fieldErrors(caught)).toEqual({ name: 'Indique ton nom.' });
    expect(errorMessage({ status: 0 })).toContain('injoignable');
  });
});
