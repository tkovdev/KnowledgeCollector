import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, withHashLocation } from '@angular/router';
import { MSAL_GUARD_CONFIG, MsalBroadcastService, MsalGuard, MsalService } from '@azure/msal-angular';
import { InteractionStatus, InteractionType } from '@azure/msal-browser';
import { BehaviorSubject, of, throwError } from 'rxjs';
import { vi } from 'vitest';
import { App } from './app';
import { routes } from './app.routes';

describe('interview routing', () => {
  const account = { homeAccountId: 'account' };
  let accounts: typeof account[];
  let msal: {
    instance: { getAllAccounts: ReturnType<typeof vi.fn> };
    initialize: ReturnType<typeof vi.fn>;
    handleRedirectObservable: ReturnType<typeof vi.fn>;
    loginRedirect: ReturnType<typeof vi.fn>;
    getLogger: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    accounts = [];
    const logger = { verbose: vi.fn(), info: vi.fn(), warning: vi.fn(), error: vi.fn(), errorPii: vi.fn() };
    msal = {
      instance: { getAllAccounts: vi.fn(() => accounts) },
      initialize: vi.fn(() => of(undefined)),
      handleRedirectObservable: vi.fn(() => of(null)),
      loginRedirect: vi.fn(() => of(undefined)),
      getLogger: vi.fn(() => logger),
    };
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideRouter(routes, withHashLocation()),
        MsalGuard,
        { provide: MSAL_GUARD_CONFIG, useValue: { interactionType: InteractionType.Redirect, authRequest: { scopes: ['api.read'] } } },
        { provide: MsalService, useValue: msal },
        { provide: MsalBroadcastService, useValue: { inProgress$: new BehaviorSubject(InteractionStatus.None) } },
      ],
    }).compileComponents();
  });

  it('keeps the landing page public and starts sign-in before displaying the interview', async () => {
    const fixture = TestBed.createComponent(App);
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/');
    fixture.detectChanges();
    const page = fixture.nativeElement as HTMLElement;
    expect(page.textContent).toContain('Knowledge Collector');
    expect(page.querySelector('h1')?.textContent).toContain('Share the knowledge');
    expect(page.textContent).toContain('processes and practical knowledge');
    expect(page.querySelector('#interview')).toBeNull();
    const link = page.querySelector<HTMLAnchorElement>('a');
    expect(link?.getAttribute('href')).toBe('#/interview');
    expect(link?.tabIndex).toBe(0);
    expect(msal.loginRedirect).not.toHaveBeenCalled();

    expect(await router.navigateByUrl('/interview')).toBe(false);
    fixture.detectChanges();
    expect(msal.loginRedirect).toHaveBeenCalledWith(expect.objectContaining({
      scopes: ['api.read'], redirectStartPage: expect.stringContaining('#/interview'),
    }));
    expect(page.querySelector('#interview')).toBeNull();
  });

  it('allows a cached account to open the interview and gates it again after sign-out', async () => {
    accounts = [account];
    const fixture = TestBed.createComponent(App);
    const router = TestBed.inject(Router);
    expect(await router.navigateByUrl('/interview')).toBe(true);
    fixture.detectChanges();
    const interview = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('#interview');
    expect(interview?.getAttribute('aria-labelledby')).toBe('interview-heading');
    expect(interview?.querySelector('[role="status"]')?.textContent).toContain('The interview is not available yet');
    expect(msal.handleRedirectObservable).toHaveBeenCalled();
    expect(msal.loginRedirect).not.toHaveBeenCalled();

    accounts = [];
    await router.navigateByUrl('/');
    expect(await router.navigateByUrl('/interview')).toBe(false);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('#interview')).toBeNull();
    expect(msal.loginRedirect).toHaveBeenCalledOnce();
  });

  it('does not open the interview when sign-in fails', async () => {
    msal.loginRedirect.mockReturnValue(throwError(() => new Error('Sign-in failed')));
    const fixture = TestBed.createComponent(App);
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/');
    expect(await router.navigateByUrl('/interview')).toBe(false);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('#interview')).toBeNull();
  });
});
