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

  it('explains that starting is not yet available', () => {
    const fixture = TestBed.createComponent(Interviews);
    fixture.detectChanges();
    http.expectOne(url).flush([]);
    const page = fixture.nativeElement as HTMLElement;
    const button = page.querySelector<HTMLButtonElement>('.primary')!;
    expect(button.textContent).toContain('Start new interview');
    button.click();
    fixture.detectChanges();
    expect(page.querySelector('[role="status"]')?.textContent).toContain('not available yet');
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
