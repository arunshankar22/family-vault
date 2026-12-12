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
  CreateEmergencyRequest,
  CreateVaultRequest,
  InviteNomineeRequest,
  PutItemRequest,
  UploadFileRequest,
  WrappedLayerKey,
} from '@familyvault/contract';
import { CurrentUser, RequireScopes, type AuthUser } from '../auth/auth.js';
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
}
