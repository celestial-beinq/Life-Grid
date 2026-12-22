import { inject } from '@angular/core';
import { CanActivateFn, Router, UrlTree } from '@angular/router';
import { AuthService } from './services/auth.service';
import { UserRole } from './models';

/**
 * Runs `decide` once the session is known. With Supabase the stored session is
 * read asynchronously, so a reload waits a moment instead of bouncing to /login.
 */
function whenReady(decide: (auth: AuthService, router: Router) => boolean | UrlTree): boolean | UrlTree | Promise<boolean | UrlTree> {
  const auth = inject(AuthService);
  const router = inject(Router);
  if (auth.ready()) return decide(auth, router);
  return auth.whenReady().then(() => decide(auth, router));
}

/** AuthGuard (Ch. 3.7): any signed-in user. */
export const authGuard: CanActivateFn = (_route, state) =>
  whenReady((auth, router) => auth.isSignedIn() || router.createUrlTree(['/login'], { queryParams: { next: state.url } }));

/** RoleGuard (Ch. 3.7): only the listed roles; others go to their own home. */
export const roleGuard =
  (...roles: UserRole[]): CanActivateFn =>
  () =>
    whenReady((auth, router) => {
      const user = auth.user();
      return (user && roles.includes(user.role)) || router.createUrlTree([auth.homeFor(user)]);
    });

/** Accounts an admin created must replace the temporary password before anything else. */
export const passwordChosenGuard: CanActivateFn = () =>
  whenReady((auth, router) => !auth.user()?.must_change_password || router.createUrlTree(['/set-password']));

/** Only while the temporary password is still in use. */
export const mustChangePasswordGuard: CanActivateFn = () =>
  whenReady((auth, router) => !!auth.user()?.must_change_password || router.createUrlTree([auth.homeFor()]));

/** Keeps signed-in users off the login/register pages. */
export const guestGuard: CanActivateFn = () =>
  whenReady((auth, router) => (auth.isSignedIn() ? router.createUrlTree([auth.homeFor()]) : true));
