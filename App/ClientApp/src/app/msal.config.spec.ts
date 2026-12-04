import { HTTP_INTERCEPTORS, HttpClient, provideHttpClient, withInterceptorsFromDi } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import {
  MSAL_INTERCEPTOR_CONFIG, MsalBroadcastService, MsalInterceptor, MsalService,
} from '@azure/msal-angular';
import { InteractionStatus, InteractionType } from '@azure/msal-browser';
import { BehaviorSubject, of } from 'rxjs';
import { vi } from 'vitest';
import { AppInfo, AppInfoService } from './app-info.service';
import { msalGuardConfigFactory, msalInstanceFactory, msalInterceptorConfigFactory } from './msal.config';

describe('MSAL runtime configuration', () => {
  const info: AppInfo = {
    tenantId: 'tenant',
    clientId: 'client',
    authority: '',
    redirectUri: 'https://app.example.com/',
    knownAuthorities: [''],
    apiUri: 'https://api.example.com/v1/',
    scopes: ['api.read'],
  };
  const service = (config: AppInfo) => ({ config });

  it('uses the tenant authority when no explicit authority is provided', () => {
    const instance = msalInstanceFactory(service(info));
    const auth = instance.getConfiguration().auth;
    expect(auth.clientId).toBe('client');
    expect(auth.authority).toBe('https://login.microsoftonline.com/tenant');
    expect(auth.redirectUri).toBe(info.redirectUri);
    expect(auth.knownAuthorities).toEqual([]);
    expect(msalGuardConfigFactory(service(info))).toEqual({
      interactionType: InteractionType.Redirect,
      authRequest: { scopes: ['api.read'] },
    });
  });

  it('uses a configured authority and known authorities', () => {
    const instance = msalInstanceFactory(service({
      ...info, authority: 'https://login.example.com/tenant', knownAuthorities: ['login.example.com'],
    }));
    expect(instance.getConfiguration().auth.authority).toBe('https://login.example.com/tenant');
    expect(instance.getConfiguration().auth.knownAuthorities).toEqual(['login.example.com']);
  });

  it('rejects incomplete or unsafe configuration', () => {
    expect(() => msalInstanceFactory(service({ ...info, clientId: '' }))).toThrow('client ID');
    expect(() => msalInstanceFactory(service({ ...info, tenantId: '', authority: '' }))).toThrow('tenant ID');
    expect(() => msalInterceptorConfigFactory(service({ ...info, apiUri: '' }))).toThrow('API URI');
    expect(() => msalInterceptorConfigFactory(service({ ...info, scopes: [] }))).toThrow('scope');
    expect(() => msalInterceptorConfigFactory(service({ ...info, apiUri: 'https://api.example.com/*' }))).toThrow('wildcards');
    expect(() => msalInterceptorConfigFactory(service({ ...info, apiUri: 'https://api.example.com/%2a' }))).toThrow('wildcards');
    expect(() => msalInterceptorConfigFactory(service({ ...info, apiUri: '/api' }))).toThrow('absolute');
    expect(msalInterceptorConfigFactory(service({ ...info, apiUri: '', scopes: [] })).protectedResourceMap.size).toBe(0);
  });

  it('attaches tokens only to the configured API base and descendants', () => {
    const logger = { verbose: vi.fn(), info: vi.fn(), infoPii: vi.fn(), warning: vi.fn(), error: vi.fn() };
    const account = { homeAccountId: 'account' };
    const msal = {
      instance: { getActiveAccount: () => account, getAllAccounts: () => [account] },
      getLogger: () => logger,
      acquireTokenSilent: vi.fn(() => of({ accessToken: 'test-token' })),
    };
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptorsFromDi()),
        provideHttpClientTesting(),
        { provide: AppInfoService, useValue: service(info) },
        { provide: MSAL_INTERCEPTOR_CONFIG, useFactory: msalInterceptorConfigFactory, deps: [AppInfoService] },
        { provide: HTTP_INTERCEPTORS, useClass: MsalInterceptor, multi: true },
        { provide: MsalService, useValue: msal },
        { provide: MsalBroadcastService, useValue: { inProgress$: new BehaviorSubject(InteractionStatus.None) } },
      ],
    });
    const http = TestBed.inject(HttpClient);
    const requests = TestBed.inject(HttpTestingController);

    for (const url of ['https://api.example.com/v1', 'https://api.example.com/v1/chats/123?detail=1']) {
      http.get(url).subscribe();
      const request = requests.expectOne(url);
      expect(request.request.headers.get('Authorization')).toBe('Bearer test-token');
      request.flush({});
    }
    for (const url of ['https://api.example.com/v10', 'https://other.example.com/v1/chats', '/.info']) {
      http.get(url).subscribe();
      const request = requests.expectOne(url);
      expect(request.request.headers.has('Authorization')).toBe(false);
      request.flush({});
    }
    expect(msal.acquireTokenSilent).toHaveBeenCalledTimes(2);
    expect(msal.acquireTokenSilent).toHaveBeenCalledWith(expect.objectContaining({ scopes: ['api.read'], account }));
    requests.verify();
  });
});
