import { HttpBackend, HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, tap } from 'rxjs';

export interface AppInfo {
  azureAd: {
    tenantId: string;
    clientId: string;
    redirectUri: string;
    authority: string;
    knownAuthorities: string[];
    scopes: string[];
  }
  apiUri: string;
}

@Injectable({ providedIn: 'root' })
export class AppInfoService {
  private readonly http = new HttpClient(inject(HttpBackend));
  private appInfo?: AppInfo;

  get config(): AppInfo {
    if (!this.appInfo) {
      throw new Error('Application configuration has not been loaded.');
    }

    return this.appInfo;
  }

  load(): Observable<AppInfo> {
    return this.http.get<AppInfo>('/.info').pipe(
      tap(info => this.appInfo = info),
    );
  }
}
