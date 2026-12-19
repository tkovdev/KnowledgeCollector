import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ChatApi, ChatMessage, ChatSession } from '../chat-api';

@Component({
  imports: [RouterLink],
  selector: 'app-interviews',
  styleUrl: './interviews.scss',
  templateUrl: './interviews.html',
})
export class Interviews implements OnInit {
  private readonly chatApi = inject(ChatApi);
  sessions = signal<ChatSession[]>([]);
  state = signal<'loading' | 'loaded' | 'error'>('loading');
  authorizationError = signal(false);
  startState = signal<'idle' | 'starting' | 'start-error' | 'loading-history' | 'history-error' | 'loaded'>('idle');
  startOutcomeUnknown = signal(false);
  sessionId = signal<string | null>(null);
  messages = signal<ChatMessage[]>([]);
  visibleMessages = computed(() => this.messages().filter(message =>
    (message.role === 'assistant' || message.role === 'user') &&
    message.textParts.some(part => part.trim().length > 0),
  ));

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.state.set('loading');
    this.authorizationError.set(false);
    this.chatApi.list().subscribe({
      next: sessions => {
        this.sessions.set(sessions);
        this.state.set('loaded');
      },
      error: error => {
        this.authorizationError.set(error instanceof HttpErrorResponse &&
          (error.status === 401 || error.status === 403));
        this.state.set('error');
      },
    });
  }

  startInterview(): void {
    if (this.isStartBusy() || this.sessionId()) return;

    this.startOutcomeUnknown.set(false);
    this.startState.set('starting');
    this.chatApi.start().subscribe({
      next: sessionId => {
        this.sessionId.set(sessionId);
        this.loadHistory();
      },
      error: error => {
        this.startOutcomeUnknown.set(this.isStartOutcomeUnknown(error));
        this.startState.set('start-error');
      },
    });
  }

  loadHistory(): void {
    const sessionId = this.sessionId();
    if (!sessionId) return;

    this.startState.set('loading-history');
    this.chatApi.history(sessionId).subscribe({
      next: history => {
        this.messages.set(history.messages);
        this.startState.set('loaded');
      },
      error: () => this.startState.set('history-error'),
    });
  }

  isStartBusy(): boolean {
    return this.startState() === 'starting' || this.startState() === 'loading-history';
  }

  private isStartOutcomeUnknown(error: unknown): boolean {
    if (!(error instanceof HttpErrorResponse)) return true;
    return error.status === 0 || error.status >= 500;
  }
}
