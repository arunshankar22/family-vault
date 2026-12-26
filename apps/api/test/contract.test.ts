import 'reflect-metadata';
import { describe, expect, it } from 'vitest';
import { RequestMethod } from '@nestjs/common';
import { PATH_METADATA, METHOD_METADATA } from '@nestjs/common/constants.js';
import { AccountController, AdminController, PublicLinksController, SharingController, VaultsController } from '../src/http/controllers.js';
import { openapi } from '../src/contract/validation.js';
import { AuthController, SignInMethodsController } from '../src/http/auth.controller.js';
import { FeedbackController } from '../src/http/feedback.controller.js';
import { AppearanceController } from '../src/http/appearance.controller.js';
import { ActivityController } from '../src/http/activity.controller.js';

/** Fails the build if the API drifts from the OpenAPI contract (routes added, removed or renamed). */
describe('OpenAPI contract', () => {
  const controllers = [AccountController, VaultsController, SharingController, AdminController, PublicLinksController, AuthController, SignInMethodsController, FeedbackController, ActivityController, AppearanceController];

  const implemented = new Set<string>();
  for (const c of controllers) {
    const base = String(Reflect.getMetadata(PATH_METADATA, c) ?? '');
    for (const name of Object.getOwnPropertyNames(c.prototype)) {
      const handler = (c.prototype as unknown as Record<string, unknown>)[name];
      if (name === 'constructor' || typeof handler !== 'function') continue;
      const path = Reflect.getMetadata(PATH_METADATA, handler);
      const method = Reflect.getMetadata(METHOD_METADATA, handler);
      if (path === undefined || method === undefined) continue;
      const full = ('/' + [base, path].filter((p) => p && p !== '/').join('/')).replace(/:(\w+)/g, '{$1}');
      implemented.add(`${RequestMethod[method].toLowerCase()} ${full}`);
    }
  }

  const specified = new Set<string>();
  for (const [path, ops] of Object.entries<any>(openapi.paths)) {
    for (const method of Object.keys(ops)) {
      if (['get', 'put', 'post', 'delete', 'patch'].includes(method)) specified.add(`${method} ${path}`);
    }
  }

  it('implements every operation in the spec', () => {
    expect([...specified].filter((op) => !implemented.has(op))).toEqual([]);
  });

  it('implements nothing outside the spec', () => {
    expect([...implemented].filter((op) => !specified.has(op))).toEqual([]);
  });

  it('every operation declares an OAuth scope, except /public', () => {
    for (const [path, ops] of Object.entries<any>(openapi.paths)) {
      for (const [method, op] of Object.entries<any>(ops)) {
        if (method === 'parameters') continue;
        if (path.startsWith('/public/')) {
          expect(op.security, `${method} ${path}`).toEqual([]);
          continue;
        }
        expect(op.security?.[0]?.oauth2?.length, `${method} ${path}`).toBeGreaterThan(0);
      }
    }
  });
});
