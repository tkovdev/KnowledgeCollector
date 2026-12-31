import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { MsalGuard } from '@azure/msal-angular';
import { vi } from 'vitest';
import { App } from '../app';
import { routes } from '../app.routes';
import { AppInfoService } from '../app-info.service';
import { ChatApi } from '../chat-api';
import { Interviews } from './interviews';

describe('Interview URLs', () => {
    const url = 'https://api.example.com/api/chat';
    const firstId = '507f1f77bcf86cd799439011';
    const secondId = '507f1f77bcf86cd799439012';
    let http: HttpTestingController;
    let router: Router;
    let guard: { canActivate: ReturnType<typeof vi.fn> };

    beforeEach(() => {
      guard = { canActivate: vi.fn(() => true) };
      TestBed.configureTestingModule({
        imports: [App],
        providers: [
          provideRouter(routes), provideHttpClient(), provideHttpClientTesting(),
          { provide: MsalGuard, useValue: guard },
          { provide: AppInfoService, useValue: { config: { apiUri: 'https://api.example.com/' } } },
        ],
      });
      http = TestBed.inject(HttpTestingController);
      router = TestBed.inject(Router);
    });

    afterEach(() => http.verify());

    it('does not request interview data when the authentication guard denies access', async () => {
      guard.canActivate.mockReturnValue(false);
      TestBed.createComponent(App);
      expect(await router.navigateByUrl(`/interviews/${firstId}`)).toBe(false);
      http.expectNone(url);
      http.expectNone(`${url}/${firstId}`);
    });

    it('ignores a previous interview response after navigating to another URL', async () => {
      const fixture = TestBed.createComponent(App);
      await router.navigateByUrl(`/interviews/${firstId}`);
      fixture.detectChanges();
      http.expectOne(url).flush([]);
      const firstHistory = http.expectOne(`${url}/${firstId}`);
      await router.navigateByUrl(`/interviews/${secondId}`);
      const secondHistory = http.expectOne(`${url}/${secondId}`);
      firstHistory.flush({ messages: [{ role: 'user', textParts: ['Previous answer'] }] });
      secondHistory.flush({ messages: [{ role: 'user', textParts: ['Current answer'] }] });
      fixture.detectChanges();
      expect(fixture.nativeElement.textContent).not.toContain('Previous answer');
      expect(fixture.nativeElement.textContent).toContain('Current answer');
    });

    it('loads a direct link and follows subsequent URL changes without displaying stale history', async () => {
      const fixture = TestBed.createComponent(App);
      await router.navigateByUrl(`/interviews/${firstId}`);
      fixture.detectChanges();
      http.expectOne(url).flush([{ id: firstId, title: 'First', lastUpdated: '2026-12-20' }]);
      http.expectOne(`${url}/${firstId}`).flush({ messages: [{ role: 'user', textParts: ['First answer'] }] });
      fixture.detectChanges();
      expect(fixture.nativeElement.textContent).toContain('First answer');
      expect(routes.find(route => route.path === 'interviews')?.canActivate).toContain(MsalGuard);

      await router.navigateByUrl(`/interviews/${secondId}`);
      fixture.detectChanges();
      expect(fixture.nativeElement.textContent).not.toContain('First answer');
      http.expectOne(`${url}/${secondId}`).flush({ messages: [{ role: 'user', textParts: ['Second answer'] }] });
      fixture.detectChanges();
      expect(fixture.nativeElement.textContent).toContain('Second answer');

      await router.navigateByUrl('/interviews');
      fixture.detectChanges();
      expect(fixture.nativeElement.textContent).not.toContain('Second answer');
      expect(fixture.nativeElement.textContent).toContain('Existing interviews');
    });

    it('updates the URL when opening, starting, and returning to the list', async () => {
      const fixture = TestBed.createComponent(App);
      await router.navigateByUrl('/interviews');
      fixture.detectChanges();
      http.expectOne(url).flush([{ id: firstId, title: 'First', lastUpdated: '2026-12-20' }]);
      fixture.detectChanges();
      (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.sessions button')!.click();
      http.expectOne(`${url}/${firstId}`).flush({ messages: [] });
      await fixture.whenStable();
      fixture.detectChanges();
      expect(router.url).toBe(`/interviews/${firstId}`);
      (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.back-button')!.click();
      await fixture.whenStable();
      fixture.detectChanges();
      expect(router.url).toBe('/interviews');

      (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.primary')!.click();
      http.expectOne(request => request.url === url && request.method === 'POST').flush({ sessionId: secondId });
      http.expectOne(`${url}/${secondId}`).flush({ messages: [] });
      await fixture.whenStable();
      expect(router.url).toBe(`/interviews/${secondId}`);
    });

    it('rejects invalid URLs without requesting history and offers a way back', async () => {
      const fixture = TestBed.createComponent(App);
      await router.navigateByUrl('/interviews/not-an-id');
      fixture.detectChanges();
      http.expectOne(url).flush([]);
      http.expectNone(`${url}/not-an-id`);
      expect(fixture.nativeElement.querySelector('[role="alert"]')?.textContent).toContain('link is invalid');
      expect(fixture.nativeElement.textContent).toContain('Back to interviews');
    });

    for (const status of [401, 403, 404, 503]) {
      it(`shows recovery guidance for a history response of ${status}`, async () => {
        const fixture = TestBed.createComponent(App);
        await router.navigateByUrl(`/interviews/${firstId}`);
        fixture.detectChanges();
        http.expectOne(url).flush([]);
        http.expectOne(`${url}/${firstId}`).flush('', { status, statusText: 'Error' });
        fixture.detectChanges();
        const page = fixture.nativeElement as HTMLElement;
        const message = page.querySelector('[role="alert"]')?.textContent;
        expect(message).toContain(status === 404 ? 'could not be found'
          : status === 503 ? 'Check your connection' : 'account');
        expect(page.textContent).toContain('Back to interviews');
        expect(page.textContent?.includes('Retry loading conversation')).toBe(status !== 404);
        expect(page.querySelector('.response-form')).toBeNull();
      });
    }
});

describe('Interviews', () => {
  const url = 'https://api.example.com/api/chat';
  const sessions = [
    { id: '507f1f77bcf86cd799439011', title: 'First interview', lastUpdated: '2026-12-20T21:13:27Z' },
    { id: '507f1f77bcf86cd799439012', title: 'Second interview', lastUpdated: '2026-12-20T21:13:26Z' },
  ];
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [Interviews],
      providers: [
        provideRouter([]), provideHttpClient(), provideHttpClientTesting(),
        { provide: AppInfoService, useValue: { config: { apiUri: 'https://api.example.com/' } } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  });

  afterEach(() => http.verify());

  it('requests the configured endpoint and preserves the returned order', () => {
    let result: unknown;
    TestBed.inject(ChatApi).list().subscribe(value => result = value);
    const request = http.expectOne(url);
    expect(request.request.method).toBe('GET');
    expect(request.request.params.keys()).toEqual([]);
    request.flush(sessions);
    expect(result).toEqual(sessions);
  });

  it('starts an interview and retains the returned session ID', () => {
    let result: string | undefined;
    TestBed.inject(ChatApi).start().subscribe(value => result = value);
    const request = http.expectOne(url);
    expect(request.request.method).toBe('POST');
    request.flush({ sessionId: 'session-123' });
    expect(result).toBe('session-123');
  });

  it('retrieves and parses interview history for the requested session', () => {
    let result: unknown;
    TestBed.inject(ChatApi).history('session-123').subscribe(value => result = value);
    const request = http.expectOne(`${url}/session-123`);
    expect(request.request.method).toBe('GET');
    request.flush(JSON.stringify({ messages: [{ role: 'assistant', textParts: ['Welcome'] }] }));
    expect(result).toEqual({ messages: [{ role: 'assistant', textParts: ['Welcome'] }] });
  });

  it('continues the selected session with a PATCH request', () => {
    let result: string | undefined;
    TestBed.inject(ChatApi).continue('session-123', 'My answer').subscribe(value => result = value);
    const request = http.expectOne(url);
    expect(request.request.method).toBe('PATCH');
    expect(request.request.body).toEqual({ sessionId: 'session-123', message: 'My answer' });
    request.flush({ sessionId: 'session-123' });
    expect(result).toBe('session-123');
  });

  it('shows titled interviews with keyboard-accessible open controls', () => {
    const fixture = TestBed.createComponent(Interviews);
    fixture.detectChanges();
    const page = fixture.nativeElement as HTMLElement;
    expect(page.querySelector('[role="status"]')?.textContent).toContain('Loading');
    http.expectOne(url).flush(sessions);
    fixture.detectChanges();
    expect(fixture.componentInstance.sessions()).toEqual(sessions);
    expect(Array.from(page.querySelectorAll('.sessions li span')).map(row => row.textContent?.trim()))
      .toEqual(['First interview', 'Second interview']);
    const openButton = page.querySelector<HTMLButtonElement>('.sessions button')!;
    expect(openButton.textContent).toContain('Open');
    expect(openButton.getAttribute('aria-label')).toBe('Open First interview');
    expect(openButton.tabIndex).toBe(0);
  });

  it('shows an empty state for an empty response', () => {
    const fixture = TestBed.createComponent(Interviews);
    fixture.detectChanges();
    http.expectOne(url).flush([]);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('don’t have any interviews yet');
  });

  it('starts once, shows the opening conversation, and prevents duplicate activation', () => {
    const fixture = TestBed.createComponent(Interviews);
    fixture.detectChanges();
    http.expectOne(url).flush([]);
    const page = fixture.nativeElement as HTMLElement;
    const button = page.querySelector<HTMLButtonElement>('.primary')!;
    button.click();
    fixture.detectChanges();
    expect(page.querySelector('[role="status"]')?.textContent).toContain('Starting your interview');
    expect(button.disabled).toBe(true);
    fixture.componentInstance.startInterview();
    const startRequests = http.match(request => request.url === url && request.method === 'POST');
    expect(startRequests).toHaveLength(1);
    startRequests[0].flush({ sessionId: 'session-123' });
    expect(fixture.componentInstance.sessionId()).toBe('session-123');
    http.expectOne(`${url}/session-123`).flush({
      messages: [
        { role: 'system', textParts: ['Internal instruction'] },
        { role: 'assistant', textParts: ['Welcome to the interview.'] },
      ],
    });
    fixture.detectChanges();
    expect(page.textContent).toContain('Welcome to the interview.');
    expect(page.textContent).not.toContain('Internal instruction');
    expect(page.textContent).not.toContain('Start new interview');
  });

  it('opens the selected interview, renders history in server order, and returns to the list', () => {
      const fixture = TestBed.createComponent(Interviews);
      fixture.detectChanges();
      http.expectOne(url).flush(sessions);
      fixture.detectChanges();
      const page = fixture.nativeElement as HTMLElement;
      page.querySelectorAll<HTMLButtonElement>('.sessions button')[1].click();
      fixture.detectChanges();

      expect(fixture.componentInstance.sessionId()).toBe(sessions[1].id);
      expect(page.querySelector('.conversation [role="status"]')?.textContent).toContain('Loading');
      const historyRequest = http.expectOne(`${url}/${sessions[1].id}`);
      expect(historyRequest.request.method).toBe('GET');
      historyRequest.flush({
        messages: [
          { role: 'assistant', textParts: ['First question'] },
          { role: 'user', textParts: ['My answer'] },
          { role: 'assistant', textParts: ['Next question'] },
        ],
      });
      fixture.detectChanges();

      expect(page.querySelector('#conversation-heading')?.textContent).toContain('Second interview');
      expect(Array.from(page.querySelectorAll('.conversation article p')).map(item => item.textContent))
        .toEqual(['First question', 'My answer', 'Next question']);
      expect(page.querySelector('.response-form label')?.textContent).toContain('Your response');
      http.expectNone(request => request.url === url && request.method === 'POST');
      page.querySelector<HTMLButtonElement>('.back-button')!.click();
      fixture.detectChanges();
      expect(page.querySelectorAll('.sessions li')).toHaveLength(2);
      expect(fixture.componentInstance.sessions()).toEqual(sessions);
    });

  it('retains the selected session on history error and retries without starting', () => {
      const fixture = TestBed.createComponent(Interviews);
      fixture.detectChanges();
      http.expectOne(url).flush(sessions);
      fixture.detectChanges();
      const page = fixture.nativeElement as HTMLElement;
      page.querySelector<HTMLButtonElement>('.sessions button')!.click();
      http.expectOne(`${url}/${sessions[0].id}`)
        .flush('', { status: 403, statusText: 'Forbidden' });
      fixture.detectChanges();

      expect(fixture.componentInstance.sessionId()).toBe(sessions[0].id);
      expect(fixture.componentInstance.sessions()).toEqual(sessions);
      expect(page.querySelector('[role="alert"]')?.textContent).toContain('signed out');
      expect(page.querySelector('[role="alert"]')?.textContent).toContain('access');
      page.querySelector<HTMLButtonElement>('.conversation button:not(.back-button)')!.click();
      fixture.detectChanges();
      expect(page.querySelector('.conversation [role="status"]')?.textContent).toContain('Loading');
      http.expectOne(`${url}/${sessions[0].id}`).flush({ messages: [] });
      http.expectNone(request => request.url === url && request.method === 'POST');
      fixture.detectChanges();
      expect(page.querySelector('.conversation [role="status"]')?.textContent).toContain('no conversation history');
    });

  it('sends a response to the selected session, refreshes history, and never starts another session', () => {
      const fixture = TestBed.createComponent(Interviews);
      fixture.detectChanges();
      http.expectOne(url).flush(sessions);
      fixture.detectChanges();
      const page = fixture.nativeElement as HTMLElement;
      page.querySelector<HTMLButtonElement>('.sessions button')!.click();
      http.expectOne(`${url}/${sessions[0].id}`).flush({
        messages: [{ role: 'assistant', textParts: ['What would you like to share?'] }],
      });
      fixture.detectChanges();

      const textarea = page.querySelector<HTMLTextAreaElement>('#interview-response')!;
      textarea.value = '  A useful answer  ';
      textarea.dispatchEvent(new Event('input', { bubbles: true }));
      fixture.detectChanges();
      page.querySelector<HTMLFormElement>('.response-form')!
        .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      fixture.detectChanges();
      expect(page.querySelector('[role="status"]')?.textContent).toContain('Sending');
      const continuation = http.expectOne(url);
      expect(continuation.request.method).toBe('PATCH');
      expect(continuation.request.body).toEqual({
        sessionId: sessions[0].id,
        message: 'A useful answer',
      });
      continuation.flush({ sessionId: sessions[0].id });
      const history = http.expectOne(`${url}/${sessions[0].id}`);
      history.flush({
        messages: [
          { role: 'assistant', textParts: ['What would you like to share?'] },
          { role: 'user', textParts: ['A useful answer'] },
          { role: 'assistant', textParts: ['Thank you.'] },
        ],
      });
      http.expectNone(request => request.url === url && request.method === 'POST');
      fixture.detectChanges();

      expect(fixture.componentInstance.sessionId()).toBe(sessions[0].id);
      expect(fixture.componentInstance.draft()).toBe('');
      expect(Array.from(page.querySelectorAll('.conversation article p')).map(item => item.textContent))
        .toEqual(['What would you like to share?', 'A useful answer', 'Thank you.']);
    });

  it('rejects whitespace-only responses', () => {
    const fixture = TestBed.createComponent(Interviews);
    fixture.detectChanges();
    http.expectOne(url).flush(sessions);
    fixture.detectChanges();
    const page = fixture.nativeElement as HTMLElement;
    page.querySelector<HTMLButtonElement>('.sessions button')!.click();
    http.expectOne(`${url}/${sessions[0].id}`).flush({ messages: [] });
    fixture.detectChanges();

    const textarea = page.querySelector<HTMLTextAreaElement>('#interview-response')!;
    textarea.value = ' \n\t ';
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
    const form = page.querySelector<HTMLFormElement>('.response-form')!;
    expect(form.querySelector<HTMLButtonElement>('button')!.disabled).toBe(true);
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    http.expectNone(request => request.url === url && request.method === 'PATCH');
    expect(fixture.componentInstance.draft()).toBe(' \n\t ');
  });

  it('prevents duplicate submissions and retains the draft when sending fails', () => {
    const fixture = TestBed.createComponent(Interviews);
    fixture.detectChanges();
    http.expectOne(url).flush(sessions);
    fixture.detectChanges();
    const page = fixture.nativeElement as HTMLElement;
    page.querySelector<HTMLButtonElement>('.sessions button')!.click();
    http.expectOne(`${url}/${sessions[0].id}`).flush({ messages: [] });
    fixture.detectChanges();

    const textarea = page.querySelector<HTMLTextAreaElement>('#interview-response')!;
    textarea.value = 'My answer';
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
    const form = page.querySelector<HTMLFormElement>('.response-form')!;
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    fixture.detectChanges();
    expect(page.querySelector('[role="status"]')?.textContent).toContain('Sending');
    expect(textarea.disabled).toBe(true);
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));

    const submissions = http.match(request => request.url === url && request.method === 'PATCH');
    expect(submissions).toHaveLength(1);
    expect(submissions[0].request.body).toEqual({ sessionId: sessions[0].id, message: 'My answer' });
    submissions[0].flush('Unavailable', { status: 503, statusText: 'Unavailable' });
    fixture.detectChanges();

    expect(fixture.componentInstance.startState()).toBe('send-error');
    expect(fixture.componentInstance.draft()).toBe('My answer');
    expect(page.querySelector('[role="alert"]')?.textContent).toContain('draft is still here');
    expect(page.querySelector<HTMLTextAreaElement>('#interview-response')!.value).toBe('My answer');
  });

  it('does not resend a successful response when only the history refresh fails', () => {
      const fixture = TestBed.createComponent(Interviews);
      fixture.detectChanges();
      http.expectOne(url).flush(sessions);
      fixture.detectChanges();
      const page = fixture.nativeElement as HTMLElement;
      page.querySelector<HTMLButtonElement>('.sessions button')!.click();
      http.expectOne(`${url}/${sessions[0].id}`).flush({
        messages: [{ role: 'assistant', textParts: ['Question'] }],
      });
      fixture.detectChanges();
      const textarea = page.querySelector<HTMLTextAreaElement>('#interview-response')!;
      textarea.value = 'Answer';
      textarea.dispatchEvent(new Event('input', { bubbles: true }));
      page.querySelector<HTMLFormElement>('.response-form')!
        .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      http.expectOne(request => request.url === url && request.method === 'PATCH')
        .flush({ sessionId: sessions[0].id });
      http.expectOne(`${url}/${sessions[0].id}`)
        .flush('', { status: 500, statusText: 'Server error' });
      fixture.detectChanges();

      expect(page.querySelector('[role="alert"]')?.textContent).toContain('response was sent');
      expect(fixture.componentInstance.draft()).toBe('');
      page.querySelector<HTMLButtonElement>('.conversation button:not(.back-button)')!.click();
      http.expectOne(`${url}/${sessions[0].id}`).flush({ messages: [] });
      http.expectNone(request => request.url === url && request.method === 'PATCH');
      http.expectNone(request => request.url === url && request.method === 'POST');
      fixture.detectChanges();
      expect(page.querySelector('.conversation [role="status"]')?.textContent).toContain('no conversation history');
  });

  it('distinguishes an empty interview history from a failed history request', () => {
    const fixture = TestBed.createComponent(Interviews);
    fixture.detectChanges();
    http.expectOne(url).flush([]);
    (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.primary')!.click();
    http.expectOne(request => request.url === url && request.method === 'POST')
      .flush({ sessionId: 'session-empty' });
    http.expectOne(`${url}/session-empty`).flush({ messages: [] });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('no conversation history yet');
    expect(fixture.nativeElement.querySelector('[role="alert"]')).toBeNull();
  });

  it('renders only visible messages and text parts in server order as text', () => {
    const fixture = TestBed.createComponent(Interviews);
    fixture.detectChanges();
    http.expectOne(url).flush([]);
    (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.primary')!.click();
    http.expectOne(request => request.url === url && request.method === 'POST')
      .flush({ sessionId: 'session-123' });
    fixture.detectChanges();
    const page = fixture.nativeElement as HTMLElement;
    expect(page.querySelector('.conversation [role="status"]')?.textContent).toContain('Loading');
    http.expectOne(`${url}/session-123`).flush({
      messages: [
        { role: 'system', textParts: ['Secret instruction'] },
        { role: 'assistant', textParts: [], toolCalls: [{ functionName: 'secretTool' }] },
        { role: 'tool', textParts: ['Secret result'] },
        { role: 'assistant', textParts: ['First\n  question', '<img src=x onerror=alert(1)>'],
          toolCalls: [{ argumentsJson: 'secret arguments' }] },
        { role: 'user', participantName: 'Alex', textParts: ['First answer', 'Second answer'] },
        { role: 'assistant', textParts: ['Next question'] },
      ],
    });
    fixture.detectChanges();
    const articles = Array.from(page.querySelectorAll('.conversation article'));
    expect(articles.map(article => article.querySelector('h3')?.textContent))
      .toEqual(['Interviewer', 'Alex', 'Interviewer']);
    expect(articles.map(article => Array.from(article.querySelectorAll('p')).map(part => part.textContent)))
      .toEqual([['First\n  question', '<img src=x onerror=alert(1)>'], ['First answer', 'Second answer'], ['Next question']]);
    expect(page.querySelector('.conversation img')).toBeNull();
    expect(page.querySelector('.conversation')?.textContent).not.toContain('Secret');
    expect(page.querySelector('.conversation')?.textContent).not.toContain('secret');
  });

  it('shows an empty history when only internal or blank messages are returned', () => {
    const fixture = TestBed.createComponent(Interviews);
    fixture.detectChanges();
    http.expectOne(url).flush([]);
    (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.primary')!.click();
    http.expectOne(request => request.url === url && request.method === 'POST')
      .flush({ sessionId: 'session-empty' });
    http.expectOne(`${url}/session-empty`).flush({
      messages: [
        { role: 'system', textParts: ['Internal'] },
        { role: 'tool', textParts: ['Result'] },
        { role: 'assistant', textParts: [], toolCalls: [{ functionName: 'lookup' }] },
        { role: 'assistant', textParts: [' ', '\n'] },
      ],
    });
    fixture.detectChanges();
    const page = fixture.nativeElement as HTMLElement;
    expect(page.querySelector('.conversation [role="status"]')?.textContent).toContain('no conversation history yet');
    expect(page.querySelector('.conversation article')).toBeNull();
  });

  it('shows a retry and warns when the start outcome is unknown', () => {
    const fixture = TestBed.createComponent(Interviews);
    fixture.detectChanges();
    http.expectOne(url).flush([]);
    (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.primary')!.click();
    http.expectOne(request => request.url === url && request.method === 'POST')
      .flush('Unavailable', { status: 503, statusText: 'Unavailable' });
    fixture.detectChanges();

    const page = fixture.nativeElement as HTMLElement;
    expect(page.querySelector('[role="alert"]')?.textContent).toContain('couldn’t start');
    expect(page.querySelector('[role="alert"]')?.textContent).toContain('retrying may create another interview');
    const retry = page.querySelector<HTMLButtonElement>('.primary')!;
    expect(retry.textContent).toContain('Try starting again');
    retry.click();
    http.expectOne(request => request.url === url && request.method === 'POST')
      .flush({ sessionId: 'session-retried' });
    http.expectOne(`${url}/session-retried`).flush({ messages: [] });
    fixture.detectChanges();
    expect(fixture.componentInstance.sessionId()).toBe('session-retried');
  });

  it('retains the session ID and retries history without starting another interview', () => {
    const fixture = TestBed.createComponent(Interviews);
    fixture.detectChanges();
    http.expectOne(url).flush([]);
    (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.primary')!.click();
    http.expectOne(request => request.url === url && request.method === 'POST')
      .flush({ sessionId: 'session-123' });
    http.expectOne(`${url}/session-123`)
      .flush('Unavailable', { status: 503, statusText: 'Unavailable' });
    fixture.detectChanges();

    const page = fixture.nativeElement as HTMLElement;
    expect(fixture.componentInstance.sessionId()).toBe('session-123');
    expect(page.querySelector('[role="alert"]')?.textContent).toContain('couldn’t load');
    page.querySelector<HTMLButtonElement>('.conversation button:not(.back-button)')!.click();
    fixture.detectChanges();
    http.expectOne(`${url}/session-123`).flush({
      messages: [{ role: 'assistant', textParts: ['Welcome back.'] }],
    });
    http.expectNone(request => request.url === url && request.method === 'POST');
    fixture.detectChanges();
    expect(fixture.componentInstance.sessionId()).toBe('session-123');
    expect(page.textContent).toContain('Welcome back.');
  });

  it('shows a retrieval error and retries without showing an empty list', () => {
    const fixture = TestBed.createComponent(Interviews);
    fixture.detectChanges();
    http.expectOne(url).flush('Unavailable', { status: 503, statusText: 'Unavailable' });
    fixture.detectChanges();
    const page = fixture.nativeElement as HTMLElement;
    expect(page.querySelector('[role="alert"]')?.textContent).toContain('couldn’t load');
    expect(page.textContent).not.toContain('don’t have any interviews');
    page.querySelector<HTMLButtonElement>('section button')!.click();
    fixture.detectChanges();
    expect(page.querySelector('[role="status"]')?.textContent).toContain('Loading');
    http.expectOne(url).flush(sessions);
    fixture.detectChanges();
    expect(page.querySelectorAll('li')).toHaveLength(2);
  });

  for (const status of [401, 403]) {
    it(`shows actionable authorization guidance for ${status}`, () => {
      const fixture = TestBed.createComponent(Interviews);
      fixture.detectChanges();
      http.expectOne(url).flush('', { status, statusText: 'Unauthorized' });
      fixture.detectChanges();
      const page = fixture.nativeElement as HTMLElement;
      expect(page.querySelector('[role="alert"]')?.textContent).toContain('signed in');
      expect(page.querySelector('section button')?.textContent).toContain('Retry');
      expect(page.textContent).not.toContain('don’t have any interviews');
    });
  }

  it('treats a malformed successful response as an error', () => {
    const fixture = TestBed.createComponent(Interviews);
    fixture.detectChanges();
    http.expectOne(url).flush({ sessions: [] });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="alert"]')?.textContent).toContain('couldn’t load');
  });
});
