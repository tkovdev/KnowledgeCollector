import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { AppInfo, AppInfoService } from './app-info.service';

describe('AppInfoService', () => {
  const info: AppInfo = {
    tenantId: 'tenant',
    clientId: 'client',
    redirectUri: 'http://localhost:4200',
    authority: 'https://login.example.com',
    knownAuthorities: ['login.example.com'],
    scopes: ['api.read'],
    apiUri: 'https://api.example.com',
  };
  let service: AppInfoService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(AppInfoService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('loads the public configuration from the app', () => {
    expect(() => service.config).toThrow('Application configuration has not been loaded.');
    service.load().subscribe();
    const request = http.expectOne('/.info');
    expect(request.request.method).toBe('GET');
    request.flush(info);
    expect(service.config).toEqual(info);
  });

  it('reports an unsuccessful request', () => {
    let status: number | undefined;
    service.load().subscribe({ error: error => status = error.status });
    http.expectOne('/.info').flush('Unavailable', { status: 503, statusText: 'Service Unavailable' });
    expect(status).toBe(503);
    expect(() => service.config).toThrow('Application configuration has not been loaded.');
  });
});
