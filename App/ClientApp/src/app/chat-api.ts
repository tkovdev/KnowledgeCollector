import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { map, Observable } from 'rxjs';
import { AppInfoService } from './app-info.service';

export interface ChatSession {
  id: {
    timestamp: number;
    creationTime: string;
  };
}

@Injectable({ providedIn: 'root' })
export class ChatApi {
  private readonly http = inject(HttpClient);
  private readonly appInfo = inject(AppInfoService);

  list(): Observable<ChatSession[]> {
    const baseUri = this.appInfo.config.apiUri.trim().replace(/\/+$/, '');
    return this.http.get<unknown>(`${baseUri}/api/chat`).pipe(
      map(response => {
        if (!Array.isArray(response) || !response.every(isChatSession)) {
          throw new Error('Invalid interview list response');
        }
        return response;
      }),
    );
  }
}

function isChatSession(value: unknown): value is ChatSession {
  if (!value || typeof value !== 'object' || !('id' in value)) return false;
  const id = value.id;
  return !!id && typeof id === 'object' && 'timestamp' in id &&
    typeof id.timestamp === 'number' && 'creationTime' in id && typeof id.creationTime === 'string';
}
