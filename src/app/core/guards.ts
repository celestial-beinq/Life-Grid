import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from './services/auth.service';
import { UserRole } from './models';

/** AuthGuard (Ch. 3.7): any signed-in user. */
export const authGuard: CanActivateFn = (_route, state) => {
  const auth = inject(AuthService);
  if (auth.isSignedIn()) return true;
  return inject(Router).createUrlTree(['/login'], { queryParams: { next: state.url } });
};

/** RoleGuard (Ch. 3.7): only the listed roles; others go to their own home. */
export const roleGuard =
  (...roles: UserRole[]): CanActivateFn =>
  () => {
    const auth = inject(AuthService);
    const user = auth.user();
    if (user && roles.includes(user.role)) return true;
    return inject(Router).createUrlTree([auth.homeFor(user)]);
  };

/** Keeps signed-in users off the login/register pages. */
export const guestGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  return auth.isSignedIn() ? inject(Router).createUrlTree([auth.homeFor()]) : true;
};
