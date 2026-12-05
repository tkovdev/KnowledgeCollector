import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { MsalGuard } from '@azure/msal-angular';
import { of } from 'rxjs';
import { App } from './app';
import { routes } from './app.routes';
import { ChatApi } from './chat-api';

describe('App routing', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideRouter(routes),
        { provide: MsalGuard, useValue: { canActivate: () => true } },
        { provide: ChatApi, useValue: { list: () => of([]) } },
      ],
    });
  });

  it('shows the landing page and navigates to the guarded interview page', async () => {
    const fixture = TestBed.createComponent(App);
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/');
    fixture.detectChanges();
    const page = fixture.nativeElement as HTMLElement;
    expect(page.querySelector('h1')?.textContent).toContain('Share the knowledge');
    expect(page.textContent).toContain('processes and practical knowledge');
    expect(page.querySelector('#interview h2')?.textContent).toContain('Interview');
    const link = page.querySelector<HTMLAnchorElement>('a[href="/interviews"]');
    expect(link?.textContent).toContain('Go to the interview');
    expect(link?.tabIndex).toBe(0);
    link?.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(router.url).toBe('/interviews');
    expect(page.querySelector('h1')?.textContent).toContain('Your interviews');
    expect(routes.find(route => route.path === 'interviews')?.canActivate).toContain(MsalGuard);
  });
});
