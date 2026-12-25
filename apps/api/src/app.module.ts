import 'reflect-metadata';
import { type DynamicModule, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AuthGuard } from './auth/auth.js';
import { CONFIG, type AppConfig } from './config.js';
import { CLOCK, VaultService, type Clock } from './domain/vault.service.js';
import { CheckInTimer } from './domain/check-in.timer.js';
import { LogNotifier, NOTIFIER, type Notifier } from './domain/notifier.js';
import { AccountController, AdminController, PublicLinksController, SharingController, VaultsController } from './http/controllers.js';
import { LinkViewerController } from './http/link-viewer.controller.js';
import { AuthController, SignInMethodsController } from './http/auth.controller.js';
import { DevTokenController } from './http/dev-token.controller.js';
import { SOCIAL_KEYS, type ProviderKeys } from './auth/social.js';
import { FeedbackController } from './http/feedback.controller.js';
import { FeedbackPageController } from './http/feedback-page.controller.js';
import { FeedbackService } from './domain/feedback.service.js';
import { ActivityController } from './http/activity.controller.js';
import { ActivityPageController } from './http/activity-page.controller.js';
import { AppearanceController } from './http/appearance.controller.js';
import { AppearancePageController } from './http/appearance-page.controller.js';
import { AdminGate } from './http/admin-gate.js';
import { ActivityService } from './domain/activity.service.js';
import { HealthController } from './http/health.controller.js';
import { BLOB_STORAGE, type BlobStorage } from './store/blob-storage.js';
import { STORE, type Store } from './store/store.js';

export interface AppDeps {
  config: AppConfig;
  store: Store;
  blobs: BlobStorage;
  notifier?: Notifier;
  clock?: Clock;
  /** Provider signing keys for Google/Apple/Microsoft ID tokens (tests pass local keys). */
  socialKeys?: ProviderKeys;
}

@Module({})
export class AppModule {
  static create(deps: AppDeps): DynamicModule {
    return {
      module: AppModule,
      controllers: [
        AccountController,
        VaultsController,
        SharingController,
        AdminController,
        PublicLinksController,
        LinkViewerController,
        HealthController,
        FeedbackController,
        FeedbackPageController,
        ActivityController,
        ActivityPageController,
        AppearanceController,
        AppearancePageController,
        AuthController,
        SignInMethodsController,
        ...(deps.config.auth.mode === 'dev' ? [DevTokenController] : []),
      ],
      providers: [
        { provide: CONFIG, useValue: deps.config },
        { provide: STORE, useValue: deps.store },
        { provide: BLOB_STORAGE, useValue: deps.blobs },
        { provide: NOTIFIER, useValue: deps.notifier ?? new LogNotifier() },
        { provide: CLOCK, useValue: deps.clock ?? (() => new Date()) },
        ...(deps.socialKeys ? [{ provide: SOCIAL_KEYS, useValue: deps.socialKeys }] : []),
        VaultService,
        CheckInTimer,
        AdminGate,
        ActivityService,
        FeedbackService,
        { provide: APP_GUARD, useClass: AuthGuard },
      ],
    };
  }
}
