import {
  Controller,
  Get,
  Patch,
  Put,
  Post,
  Param,
  Body,
  UseGuards,
  Request,
} from '@nestjs/common';
import { AdminService } from './admin.service';
import { RegistrationsService } from '../auth/registrations.service';
import { CredentialsService } from '../auth/credentials.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import type { AuthenticatedRequest } from '../auth/auth-policy';

@Controller('admin')
@UseGuards(JwtAuthGuard)
export class AdminController {
  constructor(
    private readonly adminService: AdminService,
    private readonly credentials: CredentialsService,
    private readonly registrations: RegistrationsService,
  ) {}

  @Get('users')
  getAllUsers(@Request() req: AuthenticatedRequest) {
    return this.adminService.getAllUsers(req.user);
  }

  @Patch('users/:id/warn')
  warnUser(@Request() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.adminService.warnUser(req.user, id);
  }

  @Patch('users/:id/block')
  blockUser(@Request() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.adminService.blockUser(req.user, id);
  }

  @Patch('users/:id/activate')
  activateUser(@Request() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.adminService.activateUser(req.user, id);
  }

  @Patch('users/:id/promote')
  promoteUser(@Request() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.adminService.promoteUser(req.user, id);
  }

  @Patch('users/:id/role')
  changeRole(
    @Request() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.adminService.changeUserRole(req.user, id, body);
  }

  @Get('users/:id/neighborhood-assignments')
  getAssignments(
    @Request() req: AuthenticatedRequest,
    @Param('id') id: string,
  ) {
    return this.adminService.getNeighborhoodAssignments(req.user, id);
  }

  @Put('users/:id/neighborhood-assignments')
  setAssignments(
    @Request() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.adminService.setNeighborhoodAssignments(req.user, id, body);
  }

  @Get('tickets')
  getAllTickets(@Request() req: AuthenticatedRequest) {
    return this.adminService.getAllTickets(req.user);
  }

  @Patch('tickets/:id/resolve')
  resolveTicket(@Request() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.adminService.resolveTicket(req.user, id);
  }

  @Get('initiatives')
  getAllInitiatives(@Request() req: AuthenticatedRequest) {
    return this.adminService.getAllInitiatives(req.user);
  }

  @Patch('initiatives/:id/approve')
  approveInitiative(@Request() req: AuthenticatedRequest) {
    return this.adminService.denyInitiativeCuration(req.user);
  }

  @Patch('initiatives/:id/reject')
  rejectInitiative(@Request() req: AuthenticatedRequest) {
    return this.adminService.denyInitiativeCuration(req.user);
  }

  // invitations
  @Post('invitations')
  createInvitation(
    @Request() req: AuthenticatedRequest,
    @Body() body: Record<string, unknown>,
  ) {
    return this.credentials.issueInvitation(req.user, body);
  }

  @Get('invitations')
  listInvitations(@Request() req: AuthenticatedRequest) {
    return this.credentials.listInvitations(req.user);
  }

  @Get('invitations/:id')
  getInvitation(@Request() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.credentials.getInvitation(req.user, id);
  }

  @Post('invitations/:id/setup')
  issueInvitationSetup(
    @Request() req: AuthenticatedRequest,
    @Param('id') id: string,
  ) {
    return this.credentials.issueAdmissionSetup(req.user, id);
  }

  @Post('credential-setups')
  issueCredentialSetup(
    @Request() req: AuthenticatedRequest,
    @Body() body: Record<string, unknown>,
  ) {
    return this.credentials.issueCredentialSetupForInvitation(req.user, body);
  }

  // phone challenges
  @Post('phone-challenges')
  issueChallenge(
    @Request() req: AuthenticatedRequest,
    @Body() body: Record<string, unknown>,
  ) {
    return this.credentials.issueChallenge(req.user, body);
  }

  @Post('phone-challenges/:id/verify')
  verifyChallenge(
    @Request() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.credentials.verifyChallenge(req.user, id, body);
  }

  // self-registrations (A49)
  @Get('registrations')
  listRegistrations(@Request() req: AuthenticatedRequest) {
    return this.registrations.list(req.user);
  }

  @Post('registrations/:id/approve')
  approveRegistration(
    @Request() req: AuthenticatedRequest,
    @Param('id') id: string,
  ) {
    return this.registrations.approve(req.user, id);
  }

  @Post('registrations/:id/reject')
  rejectRegistration(
    @Request() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.registrations.reject(req.user, id, body);
  }

  // recoveries
  @Get('recoveries')
  listRecoveries(@Request() req: AuthenticatedRequest) {
    return this.credentials.listRecoveries(req.user);
  }

  // Before ':id': the dashboard polls this count from every tab.
  @Get('recoveries/summary')
  recoverySummary(@Request() req: AuthenticatedRequest) {
    return this.credentials.recoverySummary(req.user);
  }

  @Get('recoveries/:id')
  getRecovery(@Request() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.credentials.getRecovery(req.user, id);
  }

  @Get('recoveries/:id/witnesses')
  recoveryWitnesses(
    @Request() req: AuthenticatedRequest,
    @Param('id') id: string,
  ) {
    return this.credentials.recoveryWitnesses(req.user, id);
  }

  @Post('recoveries/:id/authorize')
  authorizeRecovery(
    @Request() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.credentials.authorizeRecovery(req.user, id, body);
  }

  // phone changes
  @Get('phone-changes')
  listPhoneChanges(@Request() req: AuthenticatedRequest) {
    return this.credentials.listRecoveries(req.user, 'PHONE_CHANGE');
  }

  @Get('phone-changes/:id')
  getPhoneChange(
    @Request() req: AuthenticatedRequest,
    @Param('id') id: string,
  ) {
    return this.credentials.getRecovery(req.user, id);
  }

  @Post('phone-changes/:id/authorize')
  authorizePhoneChange(
    @Request() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.credentials.authorizePhoneChange(req.user, id, body);
  }
}
