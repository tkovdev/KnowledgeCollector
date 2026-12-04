import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApplicationInitStatus } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MsalService } from '@azure/msal-angular';
import { of, Subject, throwError } from 'rxjs';
import { vi } from 'vitest';
import { appConfig } from './app.config';
import { AppInfoService } from './app-info.service';

describe('application configuration', () => {
  it('initializes the real MSAL service after loading configuration', async () => {
    TestBed.configureTestingModule({
      providers: [appConfig.providers, provideHttpClientTesting()],
    });
    const status = TestBed.inject(ApplicationInitStatus);
    const http = TestBed.inject(HttpTestingController);
    http.expectOne('/.info').flush({
      tenantId: 'tenant', clientId: 'client', redirectUri: 'http://localhost/',
      authority: '', knownAuthorities: [], scopes: [], apiUri: '',
    });
    await status.donePromise;
    expect(TestBed.inject(MsalService).instance.getConfiguration().auth.clientId).toBe('client');
    http.verify();
  });

  it('waits for runtime configuration during initialization', async () => {
    const redirect = new Subject<null>();
    const msal = { handleRedirectObservable: vi.fn(() => redirect), instance: { setActiveAccount: vi.fn() } };
    TestBed.configureTestingModule({
      providers: [appConfig.providers, provideHttpClientTesting(), { provide: MsalService, useValue: msal }],
    });

    const status = TestBed.inject(ApplicationInitStatus);
    const http = TestBed.inject(HttpTestingController);
    const service = TestBed.inject(AppInfoService);
    const loading = status.donePromise;
    let completed = false;
    loading.then(() => completed = true);
    await Promise.resolve();
    expect(completed).toBe(false);
    http.expectOne('/.info').flush({
      tenantId: 'tenant',
      clientId: 'client',
      redirectUri: '',
      authority: '',
      knownAuthorities: [],
      scopes: ['api.read'],
      apiUri: 'https://api.example.com',
    });
    await Promise.resolve();
    expect(msal.handleRedirectObservable).toHaveBeenCalledOnce();
    expect(completed).toBe(false);
    redirect.next(null);
    redirect.complete();
    await loading;
    expect(service.config.apiUri).toBe('https://api.example.com');
    http.verify();
  });

  it('sets the redirected account as active', async () => {
    const account = { homeAccountId: 'account' };
    const msal = {
      handleRedirectObservable: vi.fn(() => of({ account })),
      instance: { setActiveAccount: vi.fn() },
    };
    TestBed.configureTestingModule({
      providers: [appConfig.providers, provideHttpClientTesting(), { provide: MsalService, useValue: msal }],
    });
    const status = TestBed.inject(ApplicationInitStatus);
    const http = TestBed.inject(HttpTestingController);
    http.expectOne('/.info').flush({
      tenantId: 'tenant', clientId: 'client', redirectUri: '', authority: '',
      knownAuthorities: [], scopes: [], apiUri: '',
    });
    await status.donePromise;
    expect(msal.instance.setActiveAccount).toHaveBeenCalledWith(account);
    http.verify();
  });

  it('fails initialization when redirect handling fails', async () => {
    const error = new Error('Redirect failed');
    const msal = { handleRedirectObservable: () => throwError(() => error) };
    TestBed.configureTestingModule({
      providers: [appConfig.providers, provideHttpClientTesting(), { provide: MsalService, useValue: msal }],
    });
    const status = TestBed.inject(ApplicationInitStatus);
    const http = TestBed.inject(HttpTestingController);
    const failure = expect(status.donePromise).rejects.toBe(error);
    http.expectOne('/.info').flush({
      tenantId: 'tenant', clientId: 'client', redirectUri: '', authority: '',
      knownAuthorities: [], scopes: [], apiUri: '',
    });
    await failure;
    http.verify();
  });

  it('fails initialization when configuration cannot be loaded', async () => {
    TestBed.configureTestingModule({
      providers: [appConfig.providers, provideHttpClientTesting()],
    });

    const status = TestBed.inject(ApplicationInitStatus);
    const http = TestBed.inject(HttpTestingController);
    const failure = expect(status.donePromise).rejects.toMatchObject({ status: 503 });
    http.expectOne('/.info').flush('Unavailable', { status: 503, statusText: 'Service Unavailable' });
    await failure;
    expect(status.done).toBe(false);
    http.verify();
  });
});
