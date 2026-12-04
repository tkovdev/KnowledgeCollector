import { Routes } from '@angular/router';
import { MsalGuard } from '@azure/msal-angular';
import { Interview } from './interview/interview';

export const routes: Routes = [
  { path: '', pathMatch: 'full', children: [] },
  { path: 'interview', component: Interview, canActivate: [MsalGuard] },
  { path: '**', redirectTo: '' },
];
