import type { components, paths } from './generated/schema';

export type { components, paths };
type S = components['schemas'];

export type Layer = S['Layer'];
export type SealedBox = S['SealedBox'];
export type AccountKeyBundle = S['AccountKeyBundle'];
export type EncryptedItem = S['EncryptedItem'];
export type WrappedLayerKey = S['WrappedLayerKey'];
export type Me = S['Me'];
export type Vault = S['Vault'];
export type CreateVaultRequest = S['CreateVaultRequest'];
export type KeyGrant = S['KeyGrant'];
export type PutItemRequest = S['PutItemRequest'];
export type StoredItem = S['StoredItem'];
export type UploadFileRequest = S['UploadFileRequest'];
export type StoredFileRef = S['StoredFileRef'];
export type StoredFile = S['StoredFile'];
export type TransferLink = S['TransferLink'];
export type InviteNomineeRequest = S['InviteNomineeRequest'];
export type NomineeInvitation = S['NomineeInvitation'];
export type Nominee = S['Nominee'];
export type Nomination = S['Nomination'];
export type CreateEmergencyRequest = S['CreateEmergencyRequest'];
export type EmergencyRequest = S['EmergencyRequest'];
export type ItemShareGrant = S['ItemShareGrant'];
export type SharedRecord = S['SharedRecord'];
export type Contact = S['Contact'];
export type CreateLinkRequest = S['CreateLinkRequest'];
export type SharedLink = S['SharedLink'];
export type UploadProofRequest = S['UploadProofRequest'];
export type Proof = S['Proof'];
export type CheckInSettings = S['CheckInSettings'];
export type CheckIn = S['CheckIn'];
export type ApiError = S['Error'];

export const SCOPES = ['vault.read', 'vault.write', 'share.manage', 'emergency.request', 'admin.verify'] as const;
export type Scope = (typeof SCOPES)[number];
