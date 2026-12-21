import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AppInfoService } from '../app-info.service';
import { ChatApi } from '../chat-api';
import { Interviews } from './interviews';

describe('Interviews', () => {
  const url = 'https://api.example.com/api/chat';
  const sessions = [
    { id: { timestamp: 1350508407, creationTime: '2012-10-17T21:13:27Z' } },
    { id: { timestamp: 1350508406, creationTime: '2012-10-17T21:13:26Z' } },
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

  it('shows loading and the returned interviews without claiming they can be opened', () => {
    const fixture = TestBed.createComponent(Interviews);
    fixture.detectChanges();
    const page = fixture.nativeElement as HTMLElement;
    expect(page.querySelector('[role="status"]')?.textContent).toContain('Loading');
    http.expectOne(url).flush(sessions);
    fixture.detectChanges();
    expect(fixture.componentInstance.sessions()).toEqual(sessions);
    expect(Array.from(page.querySelectorAll('li')).map(row => row.textContent?.trim()))
      .toEqual(['Interview 1', 'Interview 2']);
    expect(page.textContent).toContain('does not provide usable session IDs');
    expect(page.querySelector('.sessions a, .sessions button')).toBeNull();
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
    expect(page.querySelector('.primary')).toBeNull();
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
    page.querySelector<HTMLButtonElement>('.conversation button')!.click();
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
