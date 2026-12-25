import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
} from '@nestjs/common';
import type {
  AccountKeyBundle,
  CheckInSettings,
  CreateEmergencyRequest,
  CreateLinkRequest,
  CreateVaultRequest,
  ItemShareGrant,
  Layer,
  InviteNomineeRequest,
  PutItemRequest,
  UploadFileRequest,
  UploadProofRequest,
  WrappedLayerKey,
} from '@familyvault/contract';
import { CurrentUser, Public, RequireScopes, type AuthUser } from '../auth/auth.js';
import { ContractBody } from '../contract/validation.js';
import { VaultService } from '../domain/vault.service.js';

const uuid = new ParseUUIDPipe({ version: '4' });

@Controller('v1')
export class AccountController {
  constructor(@Inject(VaultService) private readonly svc: VaultService) {}

  @Get('me')
  @RequireScopes('vault.read')
  me(@CurrentUser() user: AuthUser) {
    return this.svc.me(user.id);
  }

  @Put('me/keys')
  @HttpCode(204)
  @RequireScopes('vault.write')
  putKeys(@CurrentUser() user: AuthUser, @Body(new ContractBody('AccountKeyBundle')) body: AccountKeyBundle) {
    return this.svc.putKeys(user.id, body);
  }

  @Put('me/push-token')
  @HttpCode(204)
  @RequireScopes('vault.read')
  putPushToken(
    @CurrentUser() user: AuthUser,
    @Body(ContractBody.inline('/v1/me/push-token', 'put')) body: { token: string; active: boolean },
  ) {
    return this.svc.setPushToken(user.id, body.token, body.active);
  }

  @Post('me/push-test')
  @HttpCode(200)
  @RequireScopes('vault.read')
  testPush(@CurrentUser() user: AuthUser) {
    return this.svc.testPush(user.id);
  }
}

@Controller('v1/vaults')
export class VaultsController {
  constructor(@Inject(VaultService) private readonly svc: VaultService) {}

  @Post()
  @RequireScopes('vault.write')
  create(@CurrentUser() user: AuthUser, @Body(new ContractBody('CreateVaultRequest')) body: CreateVaultRequest) {
    return this.svc.createVault(user.id, body);
  }

  @Get(':vaultId')
  @RequireScopes('vault.read')
  get(@CurrentUser() user: AuthUser, @Param('vaultId', uuid) vaultId: string) {
    return this.svc.getVault(user.id, vaultId);
  }

  @Get(':vaultId/key-grants')
  @RequireScopes('vault.read')
  grants(@CurrentUser() user: AuthUser, @Param('vaultId', uuid) vaultId: string) {
    return this.svc.myKeyGrants(user.id, vaultId);
  }

  @Put(':vaultId/key-grants')
  @RequireScopes('share.manage')
  @HttpCode(204)
  async replaceGrants(
    @CurrentUser() user: AuthUser,
    @Param('vaultId', uuid) vaultId: string,
    @Body(ContractBody.inline('/v1/vaults/{vaultId}/key-grants', 'put')) body: { grants: WrappedLayerKey[] },
  ) {
    await this.svc.replaceOwnerKeyGrants(user.id, vaultId, body.grants);
  }

  @Get(':vaultId/items')
  @RequireScopes('vault.read')
  items(@CurrentUser() user: AuthUser, @Param('vaultId', uuid) vaultId: string) {
    return this.svc.listItems(user.id, vaultId);
  }

  @Put(':vaultId/items/:itemId')
  @RequireScopes('vault.write')
  putItem(
    @CurrentUser() user: AuthUser,
    @Param('vaultId', uuid) vaultId: string,
    @Param('itemId', uuid) itemId: string,
    @Body(new ContractBody('PutItemRequest')) body: PutItemRequest,
  ) {
    return this.svc.putItem(user.id, vaultId, itemId, body);
  }

  @Delete(':vaultId/items/:itemId')
  @HttpCode(204)
  @RequireScopes('vault.write')
  deleteItem(
    @CurrentUser() user: AuthUser,
    @Param('vaultId', uuid) vaultId: string,
    @Param('itemId', uuid) itemId: string,
  ) {
    return this.svc.deleteItem(user.id, vaultId, itemId);
  }

  @Post(':vaultId/files')
  @RequireScopes('vault.write')
  upload(
    @CurrentUser() user: AuthUser,
    @Param('vaultId', uuid) vaultId: string,
    @Body(new ContractBody('UploadFileRequest')) body: UploadFileRequest,
  ) {
    return this.svc.uploadFile(user.id, vaultId, body);
  }

  @Post(':vaultId/files/:fileId/upload-link')
  @RequireScopes('vault.write')
  @HttpCode(200)
  uploadLink(
    @CurrentUser() user: AuthUser,
    @Param('vaultId', uuid) vaultId: string,
    @Param('fileId', uuid) fileId: string,
    @Body(ContractBody.inline('/v1/vaults/{vaultId}/files/{fileId}/upload-link', 'post')) body: { layer: Layer; sizeBytes: number },
  ) {
    return this.svc.createUploadLink(user.id, vaultId, fileId, body);
  }

  @Post(':vaultId/files/:fileId/complete')
  @RequireScopes('vault.write')
  completeUpload(
    @CurrentUser() user: AuthUser,
    @Param('vaultId', uuid) vaultId: string,
    @Param('fileId', uuid) fileId: string,
    @Body(ContractBody.inline('/v1/vaults/{vaultId}/files/{fileId}/complete', 'post')) body: { layer: Layer },
  ) {
    return this.svc.completeUpload(user.id, vaultId, fileId, body.layer);
  }

  @Get(':vaultId/files/:fileId/download-link')
  @RequireScopes('vault.read')
  downloadLink(@CurrentUser() user: AuthUser, @Param('vaultId', uuid) vaultId: string, @Param('fileId', uuid) fileId: string) {
    return this.svc.fileDownloadLink(user.id, vaultId, fileId);
  }

  @Get(':vaultId/files/:fileId')
  @RequireScopes('vault.read')
  file(@CurrentUser() user: AuthUser, @Param('vaultId', uuid) vaultId: string, @Param('fileId', uuid) fileId: string) {
    return this.svc.getFile(user.id, vaultId, fileId);
  }

  @Get(':vaultId/nominees')
  @RequireScopes('share.manage')
  nominees(@CurrentUser() user: AuthUser, @Param('vaultId', uuid) vaultId: string) {
    return this.svc.listNominees(user.id, vaultId);
  }

  @Post(':vaultId/nominees')
  @RequireScopes('share.manage')
  invite(
    @CurrentUser() user: AuthUser,
    @Param('vaultId', uuid) vaultId: string,
    @Body(new ContractBody('InviteNomineeRequest')) body: InviteNomineeRequest,
  ) {
    return this.svc.inviteNominee(user.id, vaultId, body);
  }

  @Delete(':vaultId/nominees/:nomineeId')
  @HttpCode(204)
  @RequireScopes('share.manage')
  removeNominee(
    @CurrentUser() user: AuthUser,
    @Param('vaultId', uuid) vaultId: string,
    @Param('nomineeId', uuid) nomineeId: string,
  ) {
    return this.svc.removeNominee(user.id, vaultId, nomineeId);
  }

  @Put(':vaultId/nominees/:nomineeId/grants')
  @RequireScopes('share.manage')
  nomineeGrants(
    @CurrentUser() user: AuthUser,
    @Param('vaultId', uuid) vaultId: string,
    @Param('nomineeId', uuid) nomineeId: string,
    @Body(ContractBody.inline('/v1/vaults/{vaultId}/nominees/{nomineeId}/grants', 'put'))
    body: { grants: WrappedLayerKey[] },
  ) {
    return this.svc.putNomineeGrants(user.id, vaultId, nomineeId, body.grants);
  }

  @Get(':vaultId/check-in')
  @RequireScopes('share.manage')
  getCheckIn(@CurrentUser() user: AuthUser, @Param('vaultId', uuid) vaultId: string) {
    return this.svc.getCheckIn(user.id, vaultId);
  }

  @Put(':vaultId/check-in')
  @RequireScopes('share.manage')
  putCheckIn(
    @CurrentUser() user: AuthUser,
    @Param('vaultId', uuid) vaultId: string,
    @Body(new ContractBody('CheckInSettings')) body: CheckInSettings,
  ) {
    return this.svc.putCheckIn(user.id, vaultId, body);
  }

  @Post(':vaultId/check-in')
  @HttpCode(200)
  @RequireScopes('share.manage')
  checkIn(@CurrentUser() user: AuthUser, @Param('vaultId', uuid) vaultId: string) {
    return this.svc.checkIn(user.id, vaultId);
  }

  @Put(':vaultId/nominees/:nomineeId/waiting-period')
  @RequireScopes('share.manage')
  waitingPeriod(
    @CurrentUser() user: AuthUser,
    @Param('vaultId', uuid) vaultId: string,
    @Param('nomineeId', uuid) nomineeId: string,
    @Body(ContractBody.inline('/v1/vaults/{vaultId}/nominees/{nomineeId}/waiting-period', 'put')) body: { waitHours: number | null },
  ) {
    return this.svc.setNomineeWaitHours(user.id, vaultId, nomineeId, body.waitHours);
  }

  @Put(':vaultId/nominees/:nomineeId/access')
  @RequireScopes('share.manage')
  nomineeAccess(
    @CurrentUser() user: AuthUser,
    @Param('vaultId', uuid) vaultId: string,
    @Param('nomineeId', uuid) nomineeId: string,
    @Body(ContractBody.inline('/v1/vaults/{vaultId}/nominees/{nomineeId}/access', 'put')) body: { layers: Layer[]; grants: WrappedLayerKey[] },
  ) {
    return this.svc.setNomineeAccess(user.id, vaultId, nomineeId, body.layers, body.grants);
  }

  @Get(':vaultId/emergency-requests')
  @RequireScopes('vault.read')
  emergencyRequests(@CurrentUser() user: AuthUser, @Param('vaultId', uuid) vaultId: string) {
    return this.svc.listEmergencyRequests(user.id, vaultId);
  }

  @Post(':vaultId/emergency-requests')
  @RequireScopes('emergency.request')
  requestEmergency(
    @CurrentUser() user: AuthUser,
    @Param('vaultId', uuid) vaultId: string,
    @Body(new ContractBody('CreateEmergencyRequest')) body: CreateEmergencyRequest,
  ) {
    return this.svc.createEmergencyRequest(user.id, vaultId, body);
  }

  @Post(':vaultId/proofs')
  @RequireScopes('emergency.request')
  uploadProof(
    @CurrentUser() user: AuthUser,
    @Param('vaultId', uuid) vaultId: string,
    @Body(new ContractBody('UploadProofRequest')) body: UploadProofRequest,
  ) {
    return this.svc.uploadProof(user.id, vaultId, body);
  }

  @Put(':vaultId/items/:itemId/shares')
  @RequireScopes('share.manage')
  shareItem(
    @CurrentUser() user: AuthUser,
    @Param('vaultId', uuid) vaultId: string,
    @Param('itemId', uuid) itemId: string,
    @Body(ContractBody.inline('/v1/vaults/{vaultId}/items/{itemId}/shares', 'put')) body: { shares: ItemShareGrant[] },
  ) {
    return this.svc.putItemShares(user.id, vaultId, itemId, body.shares);
  }

  @Get(':vaultId/shared-files/:fileId/download-link')
  @RequireScopes('vault.read')
  sharedDownloadLink(@CurrentUser() user: AuthUser, @Param('vaultId', uuid) vaultId: string, @Param('fileId', uuid) fileId: string) {
    return this.svc.sharedFileDownloadLink(user.id, vaultId, fileId);
  }

  @Get(':vaultId/shared-files/:fileId')
  @RequireScopes('vault.read')
  sharedFile(@CurrentUser() user: AuthUser, @Param('vaultId', uuid) vaultId: string, @Param('fileId', uuid) fileId: string) {
    return this.svc.getSharedFile(user.id, vaultId, fileId);
  }

  @Get(':vaultId/links')
  @RequireScopes('share.manage')
  links(@CurrentUser() user: AuthUser, @Param('vaultId', uuid) vaultId: string) {
    return this.svc.listLinks(user.id, vaultId);
  }

  @Post(':vaultId/links')
  @RequireScopes('share.manage')
  createLink(
    @CurrentUser() user: AuthUser,
    @Param('vaultId', uuid) vaultId: string,
    @Body(new ContractBody('CreateLinkRequest')) body: CreateLinkRequest,
  ) {
    return this.svc.createLink(user.id, vaultId, body);
  }

  @Delete(':vaultId/links/:linkId')
  @HttpCode(204)
  @RequireScopes('share.manage')
  revokeLink(@CurrentUser() user: AuthUser, @Param('vaultId', uuid) vaultId: string, @Param('linkId', uuid) linkId: string) {
    return this.svc.revokeLink(user.id, vaultId, linkId);
  }

  // ---------- child vaults: handover at 18 ----------

  @Get(':vaultId/handover')
  @RequireScopes('share.manage')
  getHandover(@CurrentUser() user: AuthUser, @Param('vaultId', uuid) vaultId: string) {
    return this.svc.getHandover(user.id, vaultId);
  }

  @Post(':vaultId/handover')
  @RequireScopes('share.manage')
  startHandover(@CurrentUser() user: AuthUser, @Param('vaultId', uuid) vaultId: string) {
    return this.svc.startHandover(user.id, vaultId);
  }

  @Delete(':vaultId/handover')
  @HttpCode(204)
  @RequireScopes('share.manage')
  cancelHandover(@CurrentUser() user: AuthUser, @Param('vaultId', uuid) vaultId: string) {
    return this.svc.cancelHandover(user.id, vaultId);
  }

  @Post(':vaultId/handover/complete')
  @HttpCode(200)
  @RequireScopes('share.manage')
  completeHandover(
    @CurrentUser() user: AuthUser,
    @Param('vaultId', uuid) vaultId: string,
    @Body(ContractBody.inline('/v1/vaults/{vaultId}/handover/complete', 'post')) body: { ownerGrants: WrappedLayerKey[] },
  ) {
    return this.svc.completeHandover(user.id, vaultId, body.ownerGrants);
  }
}

@Controller('v1')
export class SharingController {
  constructor(@Inject(VaultService) private readonly svc: VaultService) {}

  @Post('invites/:inviteCode/accept')
  @HttpCode(200)
  @RequireScopes('vault.read')
  accept(@CurrentUser() user: AuthUser, @Param('inviteCode') inviteCode: string) {
    return this.svc.acceptInvite(user.id, inviteCode);
  }

  @Get('handovers')
  @RequireScopes('vault.read')
  myHandovers(@CurrentUser() user: AuthUser) {
    return this.svc.myHandovers(user.id);
  }

  @Post('handovers/:inviteCode/accept')
  @HttpCode(200)
  @RequireScopes('vault.write')
  acceptHandover(@CurrentUser() user: AuthUser, @Param('inviteCode') inviteCode: string) {
    return this.svc.acceptHandover(user.id, inviteCode);
  }

  @Get('shared-with-me')
  @RequireScopes('vault.read')
  sharedWithMe(@CurrentUser() user: AuthUser) {
    return this.svc.sharedWithMe(user.id);
  }

  @Get('contacts')
  @RequireScopes('vault.read')
  contacts(@CurrentUser() user: AuthUser) {
    return this.svc.contacts(user.id);
  }

  @Get('verifier-key')
  @RequireScopes('emergency.request')
  verifierKey() {
    return this.svc.verifierKey();
  }

  @Post('emergency-requests/:requestId/proof')
  @HttpCode(200)
  @RequireScopes('emergency.request')
  attachProof(
    @CurrentUser() user: AuthUser,
    @Param('requestId', uuid) requestId: string,
    @Body(ContractBody.inline('/v1/emergency-requests/{requestId}/proof', 'post')) body: { proofFileId: string },
  ) {
    return this.svc.attachProof(user.id, requestId, body.proofFileId);
  }

  @Post('emergency-requests/:requestId/cancel')
  @HttpCode(200)
  @RequireScopes('share.manage')
  cancel(@CurrentUser() user: AuthUser, @Param('requestId', uuid) requestId: string) {
    return this.svc.cancelEmergencyRequest(user.id, requestId);
  }
}

@Controller('v1/admin')
export class AdminController {
  constructor(@Inject(VaultService) private readonly svc: VaultService) {}

  @Get('emergency-requests')
  @RequireScopes('admin.verify')
  pending() {
    return this.svc.adminPending();
  }

  @Post('emergency-requests/:requestId/decision')
  @HttpCode(200)
  @RequireScopes('admin.verify')
  decide(
    @Param('requestId', uuid) requestId: string,
    @Body(ContractBody.inline('/v1/admin/emergency-requests/{requestId}/decision', 'post'))
    body: { decision: 'verified' | 'rejected' },
  ) {
    return this.svc.adminDecide(requestId, body.decision);
  }

  @Get('emergency-requests/:requestId/proof')
  @RequireScopes('admin.verify')
  proof(@Param('requestId', uuid) requestId: string) {
    return this.svc.adminGetProof(requestId);
  }
}

/** Anyone with a link. Returns only a sealed package; the key stays in the link. */
@Controller('public')
export class PublicLinksController {
  constructor(@Inject(VaultService) private readonly svc: VaultService) {}

  @Get('links/:linkId')
  @Public()
  open(@Param('linkId', uuid) linkId: string) {
    return this.svc.openLink(linkId);
  }
}
