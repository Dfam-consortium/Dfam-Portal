import { NgModule } from '@angular/core';
import { Routes, RouterModule } from '@angular/router';

import { WorkbenchLayoutComponent } from './layout/workbench-layout.component';
import { WorkbenchUserComponent } from './user/user.component';
import { WorkbenchUsersComponent } from './users/users.component';
import { WorkbenchUploadsComponent, CanDeactivateWorkbenchUploadsComponent } from './uploads/uploads.component';

import { AuthService } from '../shared';

const SECURE_ROUTES: Routes = [
  { path: 'user', component: WorkbenchUserComponent },
  { path: 'users', component: WorkbenchUsersComponent },
  { path: 'uploads', component: WorkbenchUploadsComponent,
    canDeactivate: [CanDeactivateWorkbenchUploadsComponent] },
  // Family editing is off: from Dfam 5.1 families are curated in the review database,
  // and the Backend API refuses PATCH /families (the user, 2026-12-18). The old
  // workbench addresses lead to the public pages.
  { path: 'browse', redirectTo: '/browse' },
  { path: 'family/:id', redirectTo: '/family/:id' },
];

const routes: Routes = [
  { path: '', redirectTo: 'user', pathMatch: 'full' },
  { path: '', component: WorkbenchLayoutComponent, canActivate: [AuthService],
    data: { title: 'Workbench Views' }, children: SECURE_ROUTES },
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
  providers: [
    CanDeactivateWorkbenchUploadsComponent,
  ],
})
export class WorkbenchRoutingModule { }
