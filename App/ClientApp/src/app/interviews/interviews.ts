import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ChatApi, ChatSession } from '../chat-api';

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
  startUnavailable = false;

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
}
