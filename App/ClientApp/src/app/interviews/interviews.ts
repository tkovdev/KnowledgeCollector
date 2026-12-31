import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, NavigationEnd, Router, RouterLink, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { ChatApi, ChatMessage, ChatSession } from '../chat-api';

@Component({
  imports: [RouterLink, RouterOutlet],
  selector: 'app-interviews',
  styleUrl: './interviews.scss',
  templateUrl: './interviews.html',
})
export class Interviews implements OnInit {
  private readonly chatApi = inject(ChatApi);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  sessions = signal<ChatSession[]>([]);
  state = signal<'loading' | 'loaded' | 'error'>('loading');
  authorizationError = signal(false);
  startState = signal<'idle' | 'starting' | 'start-error' | 'loading-history' | 'history-error' |
    'loaded' | 'sending' | 'send-error'>('idle');
  startOutcomeUnknown = signal(false);
  sessionId = signal<string | null>(null);
  messages = signal<ChatMessage[]>([]);
  draft = signal('');
  historyAuthorizationError = signal(false);
  historyNotFound = signal(false);
  invalidSessionId = signal(false);
  sendAuthorizationError = signal(false);
  historyErrorAfterSend = signal(false);
  selectedInterview = computed(() => this.sessions().find(session => session.id === this.sessionId()));
  conversationTitle = computed(() => this.selectedInterview()?.title || 'Your interview');
  visibleMessages = computed(() => this.messages().filter(message =>
    (message.role === 'assistant' || message.role === 'user') &&
    message.textParts.some(part => part.trim().length > 0),
  ));

  ngOnInit(): void {
    this.load();
    this.syncRoute();
    this.router.events.pipe(
      filter(event => event instanceof NavigationEnd),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(() => this.syncRoute());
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
    this.draft.set('');
    this.startState.set('starting');
    this.chatApi.start().subscribe({
      next: sessionId => {
        this.sessionId.set(sessionId);
        void this.router.navigate(['/interviews', sessionId]);
        this.loadHistory();
      },
      error: error => {
        this.startOutcomeUnknown.set(this.isStartOutcomeUnknown(error));
        this.startState.set('start-error');
      },
    });
  }

  openInterview(session: ChatSession): void {
    if (this.sessionId() || this.isStartBusy()) return;
    this.sessionId.set(session.id);
    this.messages.set([]);
    this.draft.set('');
    void this.router.navigate(['/interviews', session.id]);
    this.loadHistory();
  }

  backToList(): void {
    void this.router.navigate(['/interviews']);
    this.clearSelection();
  }

  private clearSelection(): void {
    this.sessionId.set(null);
    this.messages.set([]);
    this.draft.set('');
    this.historyAuthorizationError.set(false);
    this.historyNotFound.set(false);
    this.invalidSessionId.set(false);
    this.sendAuthorizationError.set(false);
    this.historyErrorAfterSend.set(false);
    this.startState.set('idle');
  }

  loadHistory(afterSend = false): void {
    const sessionId = this.sessionId();
    if (!sessionId) return;

    this.historyAuthorizationError.set(false);
    this.historyNotFound.set(false);
    this.historyErrorAfterSend.set(afterSend);
    this.startState.set('loading-history');
    this.chatApi.history(sessionId).subscribe({
      next: history => {
        if (this.sessionId() !== sessionId) return;
        this.messages.set(history.messages);
        this.startState.set('loaded');
      },
      error: error => {
        if (this.sessionId() !== sessionId) return;
        this.historyAuthorizationError.set(this.isAuthorizationError(error));
        this.historyNotFound.set(error instanceof HttpErrorResponse && error.status === 404);
        this.startState.set('history-error');
      },
    });
  }

  sendResponse(event: Event): void {
    event.preventDefault();
    const sessionId = this.sessionId();
    const message = this.draft().trim();
    if (!sessionId || !message ||
        (this.startState() !== 'loaded' && this.startState() !== 'send-error')) return;

    this.sendAuthorizationError.set(false);
    this.startState.set('sending');
    this.chatApi.continue(sessionId, message).subscribe({
      next: () => {
        if (this.sessionId() !== sessionId) return;
        this.draft.set('');
        this.loadHistory(true);
      },
      error: error => {
        if (this.sessionId() !== sessionId) return;
        this.sendAuthorizationError.set(this.isAuthorizationError(error));
        this.startState.set('send-error');
      },
    });
  }

  updateDraft(event: Event): void {
    this.draft.set((event.target as HTMLTextAreaElement).value);
  }

  isStartBusy(): boolean {
    return this.startState() === 'starting' || this.startState() === 'loading-history' ||
      this.startState() === 'sending';
  }

  private syncRoute(): void {
    const sessionId = this.route.firstChild?.snapshot.paramMap.get('sessionId') ?? null;
    if (sessionId === this.sessionId()) return;
    this.clearSelection();
    if (!sessionId) return;
    this.sessionId.set(sessionId);
    if (!/^[0-9a-f]{24}$/i.test(sessionId)) {
      this.invalidSessionId.set(true);
      this.startState.set('history-error');
      return;
    }
    this.loadHistory();
  }

  private isAuthorizationError(error: unknown): boolean {
    return error instanceof HttpErrorResponse && (error.status === 401 || error.status === 403);
  }

  private isStartOutcomeUnknown(error: unknown): boolean {
    if (!(error instanceof HttpErrorResponse)) return true;
    return error.status === 0 || error.status >= 500;
  }
}
