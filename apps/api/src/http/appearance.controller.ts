import { Controller, Get, Header, Inject } from '@nestjs/common';
import type { Appearance } from '@familyvault/contract';
import { Public } from '../auth/auth.js';
import { STORE, type Store } from '../store/store.js';

export const LOOK_KEY = 'look';
export const LOOKS = ['mono', 'emerald'] as const;
export type Look = (typeof LOOKS)[number];

/** The look chosen by staff, or black and white when nobody has chosen. */
export async function currentLook(store: Store): Promise<Look> {
  const saved = await store.getSetting(LOOK_KEY);
  return LOOKS.find((l) => l === saved) ?? 'mono';
}

/** Tells the app which look to start with, before anyone signs in. Says nothing about any person. */
@Controller('public/appearance')
export class AppearanceController {
  constructor(@Inject(STORE) private readonly store: Store) {}

  @Get()
  @Public()
  @Header('Cache-Control', 'no-store')
  async appearance(): Promise<Appearance> {
    return { look: await currentLook(this.store) };
  }
}
