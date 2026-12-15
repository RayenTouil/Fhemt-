// Tests de la messagerie : la conversation s'affiche (comme du TEXTE, jamais comme du HTML),
// une réponse s'ajoute au fil, et la pastille de la barre de navigation compte les non-lus.
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { API_URL } from '../../core/api';
import { AuthService } from '../../core/auth';
import { InboxThread } from '../../core/models';
import { UnreadMessages } from '../../core/unread-messages';
import { Messages } from './messages';

const thread: InboxThread = {
  id: 'th-1',
  other: { id: 'u-teacher', name: 'Dr. Sami Ben Salah', role: 'teacher' },
  course: { id: 'c-comnum', code: 'COM-NUM', title: 'Communications numériques' },
  lastMessage: { senderId: 'u-teacher', preview: 'Bonjour', at: '2026-12-01T10:00:00.000Z' },
  lastMessageAt: '2026-12-01T10:00:00.000Z',
  unread: 2,
};

describe('Messages', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    TestBed.inject(AuthService).setUser({
      id: 'u-amira',
      email: 'amira@fhemt.tn',
      name: 'Amira',
      role: 'student',
    });
  });

  afterEach(() => http.verify());

  async function openThread() {
    const fixture = TestBed.createComponent(Messages);
    fixture.componentRef.setInput('threadId', 'th-1');
    fixture.detectChanges();
    TestBed.tick(); // les ressources lancent leurs requêtes
    http.expectOne(`${API_URL}/inbox`).flush({ threads: [thread], unread: 2 });
    http.expectOne(`${API_URL}/inbox/th-1`).flush({
      thread: { ...thread, unread: 0 },
      messages: [
        {
          id: 'dm-1',
          threadId: 'th-1',
          senderId: 'u-teacher',
          text: '<b>Bonjour</b>',
          at: thread.lastMessageAt,
        },
      ],
    });
    // Ouvrir le fil met à jour la pastille.
    http.expectOne(`${API_URL}/inbox/unread`).flush({ unread: 0 });
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  }

  it('affiche la conversation, le texte tel quel (jamais du HTML), et la marque comme lue', async () => {
    const fixture = await openThread();
    const el: HTMLElement = fixture.nativeElement;
    const text = el.querySelector('.inbox__text');
    expect(text?.textContent).toBe('<b>Bonjour</b>');
    expect(text?.querySelector('b')).toBeNull();
    expect(el.querySelector('#conversation-title')?.textContent).toContain('Dr. Sami Ben Salah');
    // Le fil n'est plus compté comme non lu dans la liste.
    expect(el.querySelector('.inbox__unread')).toBeNull();
    expect(el.querySelector('.inbox__thread.is-active')?.getAttribute('aria-current')).toBe('page');
  });

  it('une réponse est envoyée puis ajoutée au fil ; un message vide est refusé', async () => {
    const fixture = await openThread();
    const el: HTMLElement = fixture.nativeElement;
    const form = el.querySelector('form') as HTMLFormElement;

    form.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
    expect(el.querySelector('.field__error')?.textContent).toContain('Écris ton message');

    const textarea = el.querySelector('textarea') as HTMLTextAreaElement;
    textarea.value = 'Merci beaucoup !';
    textarea.dispatchEvent(new Event('input'));
    form.dispatchEvent(new Event('submit'));
    const req = http.expectOne(`${API_URL}/inbox/th-1`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ text: 'Merci beaucoup !' });
    req.flush({
      threadId: 'th-1',
      message: {
        id: 'dm-2',
        threadId: 'th-1',
        senderId: 'u-amira',
        text: 'Merci beaucoup !',
        at: '2026-12-01T10:05:00.000Z',
      },
    });
    TestBed.tick();
    http.expectOne(`${API_URL}/inbox`).flush({ threads: [thread], unread: 0 });
    await fixture.whenStable();
    fixture.detectChanges();

    const mine = el.querySelectorAll('.inbox__message.is-mine');
    expect(mine.length).toBe(1);
    expect(mine[0].textContent).toContain('Merci beaucoup !');
    expect(textarea.value).toBe('');
    expect(el.querySelector('[aria-live="polite"]')?.textContent).toContain('Message envoyé.');
  });
});

describe('UnreadMessages', () => {
  it('demande le nombre de non-lus seulement quand on est connecté', () => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    const http = TestBed.inject(HttpTestingController);
    const unread = TestBed.inject(UnreadMessages);

    unread.refresh();
    http.expectNone(`${API_URL}/inbox/unread`);
    expect(unread.count()).toBe(0);

    TestBed.inject(AuthService).setUser({
      id: 't',
      email: 't@t.tn',
      name: 'Prof',
      role: 'teacher',
    });
    unread.refresh();
    http.expectOne(`${API_URL}/inbox/unread`).flush({ unread: 3 });
    expect(unread.count()).toBe(3);
    http.verify();
  });
});
