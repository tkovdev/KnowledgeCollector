import { HTTP_INTERCEPTORS, provideHttpClient, withInterceptorsFromDi } from '@angular/common/http';
import { ApplicationConfig, inject, Injector, provideAppInitializer, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter, withHashLocation } from '@angular/router';
import {
  MSAL_GUARD_CONFIG, MSAL_INSTANCE, MSAL_INTERCEPTOR_CONFIG,
  MsalBroadcastService, MsalGuard, MsalInterceptor, MsalService,
} from '@azure/msal-angular';
import { firstValueFrom } from 'rxjs';

import { AppInfoService } from './app-info.service';
import { routes } from './app.routes';
import { msalGuardConfigFactory, msalInstanceFactory, msalInterceptorConfigFactory } from './msal.config';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes, withHashLocation()),
    provideHttpClient(withInterceptorsFromDi()),
    { provide: MSAL_INSTANCE, useFactory: msalInstanceFactory, deps: [AppInfoService] },
    { provide: MSAL_GUARD_CONFIG, useFactory: msalGuardConfigFactory, deps: [AppInfoService] },
    { provide: MSAL_INTERCEPTOR_CONFIG, useFactory: msalInterceptorConfigFactory, deps: [AppInfoService] },
    { provide: HTTP_INTERCEPTORS, useClass: MsalInterceptor, multi: true },
    MsalService,
    MsalBroadcastService,
    MsalGuard,
    provideAppInitializer(() => {
      const appInfo = inject(AppInfoService);
      const injector = inject(Injector);
      return firstValueFrom(appInfo.load()).then(async () => {
        // Resolve MSAL only after runtime configuration has loaded.
        const msal = injector.get(MsalService);
        const result = await firstValueFrom(msal.handleRedirectObservable());
        if (result?.account) {
          msal.instance.setActiveAccount(result.account);
        }
        injector.get(MSAL_INTERCEPTOR_CONFIG);
      });
    })
  ]
};
