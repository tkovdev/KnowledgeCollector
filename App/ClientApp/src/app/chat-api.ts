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

export interface ChatMessage {
  role: string;
  textParts: string[];
  participantName?: string | null;
}

export interface ChatHistory {
  messages: ChatMessage[];
}

@Injectable({ providedIn: 'root' })
export class ChatApi {
  private readonly http = inject(HttpClient);
  private readonly appInfo = inject(AppInfoService);

  start(): Observable<string> {
    const baseUri = this.appInfo.config.apiUri.trim().replace(/\/+$/, '');
    return this.http.post<unknown>(`${baseUri}/api/chat`, null).pipe(
      map(response => {
        if (!response || typeof response !== 'object') {
          throw new Error('Invalid interview start response');
        }
        const sessionId = 'sessionId' in response ? response.sessionId
          : 'SessionId' in response ? response.SessionId : undefined;
        if (typeof sessionId !== 'string' || sessionId.trim().length === 0) {
          throw new Error('Invalid interview start response');
        }
        return sessionId;
      }),
    );
  }

  history(sessionId: string): Observable<ChatHistory> {
    const baseUri = this.appInfo.config.apiUri.trim().replace(/\/+$/, '');
    return this.http.get<unknown>(`${baseUri}/api/chat/${encodeURIComponent(sessionId)}`).pipe(
      map(parseHistory),
    );
  }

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

function parseHistory(response: unknown): ChatHistory {
  let value = response;
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      throw new Error('Invalid interview history response');
    }
  }
  if (!value || typeof value !== 'object' || !('messages' in value) ||
      !Array.isArray(value.messages) || !value.messages.every(isChatMessage)) {
    throw new Error('Invalid interview history response');
  }
  return value as ChatHistory;
}

function isChatMessage(value: unknown): value is ChatMessage {
  if (!value || typeof value !== 'object' || !('role' in value) ||
      typeof value.role !== 'string' || !('textParts' in value) ||
      !Array.isArray(value.textParts) ||
      !value.textParts.every(part => typeof part === 'string')) {
    return false;
  }
  return !('participantName' in value) || value.participantName === null ||
    typeof value.participantName === 'string';
}

function isChatSession(value: unknown): value is ChatSession {
  if (!value || typeof value !== 'object' || !('id' in value)) return false;
  const id = value.id;
  return !!id && typeof id === 'object' && 'timestamp' in id &&
    typeof id.timestamp === 'number' && 'creationTime' in id && typeof id.creationTime === 'string';
}
