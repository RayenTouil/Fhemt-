// La réponse EN DIRECT de l'assistant, côté site : le flux NDJSON de POST /api/assistant/stream
// est lu morceau par morceau (fetch simulé), et le panneau passe par « statut → texte qui arrive
// → réponse finale avec ses sources ».
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { firstValueFrom, toArray } from 'rxjs';
import { ApiService } from './api';
import { AssistantService } from './assistant';
import { AssistantEvent } from './models';

// Une réponse HTTP dont le corps arrive en plusieurs morceaux, coupés n'importe où.
function streamed(chunks: string[], status = 200): Response {
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const c of chunks) controller.enqueue(new TextEncoder().encode(c));
      controller.close();
    },
  });
  return new Response(body, { status, headers: { 'content-type': 'application/x-ndjson' } });
}

const done = {
  type: 'done',
  id: 'msg-1',
  reply: 'Il faut fe ≥ 2B [1].',
  actions: [],
  sources: [
    {
      n: 1,
      conceptId: 'nyquist',
      chapter: 'Critère de Nyquist et repliement',
      heading: 'Le critère',
      route: ['/lessons', 'nyquist'],
      fragment: 's-1',
    },
  ],
  toolsUsed: [],
};

describe('assistant : réponse en direct', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideRouter([])] });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('lit les événements même coupés au milieu d’une ligne', async () => {
    fetchMock.mockResolvedValue(
      streamed([
        '{"type":"status","text":"Je cherche dans le cours…"}\n{"type":"del',
        'ta","text":"Il faut "}\n{"type":"delta","text":"fe ≥ 2B."}\n',
        JSON.stringify(done) + '\n',
      ]),
    );
    const api = TestBed.inject(ApiService);
    const events = await firstValueFrom(
      api
        .assistantStream({ place: 'lesson', conceptId: 'nyquist' }, 'Pourquoi 2B ?')
        .pipe(toArray()),
    );
    expect(events.map((e: AssistantEvent) => e.type)).toEqual(['status', 'delta', 'delta', 'done']);
    const [, init] = fetchMock.mock.calls[0];
    expect(JSON.parse(init.body)).toEqual({
      place: 'lesson',
      conceptId: 'nyquist',
      message: 'Pourquoi 2B ?',
    });
  });

  it('une erreur HTTP (quota, droits) devient une erreur lisible', async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ error: 'Trop de demandes.' }), { status: 429 }),
    );
    const api = TestBed.inject(ApiService);
    await expect(
      firstValueFrom(api.assistantStream({ place: 'other' }, 'Bonjour')),
    ).rejects.toEqual({ status: 429, error: { error: 'Trop de demandes.' } });
  });

  it('le panneau : statut, texte qui arrive, puis la réponse finale avec ses sources', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    // Le flux s'arrête au milieu : on regarde l'état du panneau pendant la réponse.
    const body = new ReadableStream<Uint8Array>({
      async start(controller) {
        const send = (e: object) =>
          controller.enqueue(new TextEncoder().encode(JSON.stringify(e) + '\n'));
        send({ type: 'status', text: 'Je cherche dans le cours…' });
        send({ type: 'delta', text: 'Il faut ' });
        await gate;
        send(done);
        controller.close();
      },
    });
    fetchMock.mockResolvedValue(new Response(body, { status: 200 }));
    const assistant = TestBed.inject(AssistantService);
    assistant.send('Pourquoi 2B ?');
    await vi.waitFor(() => expect(assistant.messages().at(-1)?.content).toBe('Il faut '));
    expect(assistant.messages().at(-1)?.pending).toBe(true);
    expect(assistant.sending()).toBe(true);

    release();
    await vi.waitFor(() => expect(assistant.sending()).toBe(false));
    const last = assistant.messages().at(-1)!;
    expect(last.pending).toBeUndefined();
    expect(last.content).toBe('Il faut fe ≥ 2B [1].'); // la version finale remplace le texte streamé
    expect(last.sources?.[0].fragment).toBe('s-1');
    expect(assistant.messages().map((m) => m.role)).toEqual(['user', 'assistant']);
  });

  it('en cas d’erreur, la question est retirée et l’erreur affichée', async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ error: 'L’IA locale est injoignable.' }), { status: 503 }),
    );
    const assistant = TestBed.inject(AssistantService);
    assistant.send('Bonjour');
    await vi.waitFor(() => expect(assistant.sending()).toBe(false));
    expect(assistant.messages()).toEqual([]);
    expect(assistant.error()).toBe('L’IA locale est injoignable.');
  });
});
