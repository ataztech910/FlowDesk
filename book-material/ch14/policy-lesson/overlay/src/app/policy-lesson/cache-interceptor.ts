import { inject, Injectable } from '@angular/core';
import { HttpInterceptorFn, HttpResponse } from '@angular/common/http';
import { of, tap } from 'rxjs';
import { WorkspaceAccess } from '../workspace-access/workspace-access';
import { policyConfig } from './generated-policy-config';
@Injectable({ providedIn: 'root' })
export class PolicyResponseCache {
  scope = '';
  readonly entries = new Map<string, { expires: number; response: HttpResponse<unknown> }>();
  sync(scope: string): void {
    if (scope !== this.scope) {
      this.entries.clear();
      this.scope = scope;
    }
  }
}
function copy(response: HttpResponse<unknown>): HttpResponse<unknown> {
  return response.clone({ body: structuredClone(response.body) });
}
// Deliberately conservative public-JSON fixture cache, not a general HTTP cache.
export const cacheInterceptor: HttpInterceptorFn = (request, next) => {
  const cache = inject(PolicyResponseCache),
    access = inject(WorkspaceAccess),
    p = policyConfig.cache;
  const scope = () =>
    JSON.stringify([access.context()?.workspaceId, access.context()?.principalId, access.epoch()]);
  const captured = scope();
  cache.sync(captured);
  const url = new URL(request.urlWithParams, p.origin);
  if (url.origin === p.origin && !['GET', 'HEAD', 'OPTIONS'].includes(request.method))
    cache.entries.clear();
  const forbidden = (value: string | null) => /\b(no-store|no-cache|private)\b/i.test(value ?? '');
  // In this explicit lesson profile * is exactly one nonempty path segment.
  const pattern = new RegExp('^' + p.pattern.slice(4).replace('*', '[^/]+') + '$');
  if (
    !access.active() ||
    url.origin !== p.origin ||
    request.method !== p.method ||
    !pattern.test(url.pathname) ||
    !(p.allowedPaths as readonly string[]).includes(url.pathname) ||
    request.responseType !== 'json' ||
    request.headers.has('Authorization') ||
    forbidden(request.headers.get('Cache-Control'))
  )
    return next(request);
  const key = url.href;
  const entry = cache.entries.get(key);
  if (entry && entry.expires > Date.now()) return of(copy(entry.response));
  cache.entries.delete(key);
  return next(request).pipe(
    tap({
      next: (event) => {
        if (!(event instanceof HttpResponse) || event.status !== 200) return;
        const control = event.headers.get('Cache-Control') ?? '';
        const maxAge = /\bmax-age=(\d+)\b/i.exec(control);
        const age = Number(event.headers.get('Age') ?? '0');
        if (
          scope() !== captured ||
          forbidden(control) ||
          !/(?:^|,)\s*public\b/i.test(control) ||
          !maxAge ||
          !Number.isFinite(age) ||
          age < 0 ||
          event.headers.has('Vary')
        )
          return;
        const ttl = Math.min(p.ttlMs, Math.max(0, Number(maxAge[1]) - age) * 1000);
        if (ttl <= 0) return;
        if (cache.entries.size >= p.maxEntries)
          cache.entries.delete(cache.entries.keys().next().value!);
        cache.entries.set(key, { expires: Date.now() + ttl, response: copy(event) });
      },
      error: () => cache.entries.clear(),
    }),
  );
};
