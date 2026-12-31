import { Routes } from '@angular/router';
import { MsalGuard } from '@azure/msal-angular';
import { Home } from './home/home';
import { Interviews } from './interviews/interviews';

export const routes: Routes = [
  { path: '', component: Home },
  {
    path: 'interviews',
    component: Interviews,
    canActivate: [MsalGuard],
    children: [{ path: ':sessionId', children: [] }],
  },
];
