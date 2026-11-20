import { Controller, Get, Param, Patch, Query, Req } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiCookieAuth,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiParam,
} from '@nestjs/swagger';
import { Authorize } from '../authorization/authorize.decorator';
import type { AuthenticatedRequest } from '../auth/access-token.guard';
import { AccountStatus, UserRole } from '../auth/schemas/user.schema';
import { AdminAccountsService } from './admin-accounts.service';
import { ListAccountsQueryDto } from './dto/list-accounts-query.dto';

@ApiTags('Admin Accounts')
@ApiCookieAuth('accessCookie')
@Controller('admin/accounts')
export class AdminAccountsController {
  constructor(private readonly accounts: AdminAccountsService) {}

  @Get()
  @Authorize(UserRole.Administrator)
  @ApiOperation({ summary: 'List, search, and filter accounts (ACC-14)' })
  @ApiQuery({ name: 'search', required: false, description: 'Case-insensitive name or email search.' })
  @ApiQuery({ name: 'role', required: false, enum: UserRole })
  @ApiQuery({ name: 'status', required: false, enum: AccountStatus })
  @ApiQuery({ name: 'page', required: false, type: Number, example: 1 })
  @ApiQuery({ name: 'limit', required: false, type: Number, example: 20, description: 'Maximum 100.' })
  @ApiOkResponse({
    description: 'Account page. Each account contains only name, email, role, status, and registration date.',
    schema: {
      example: {
        accounts: [
          {
            name: 'Amina Hassan',
            email: 'amina@example.com',
            role: 'Registered User',
            status: 'Active',
            registrationDate: '2026-10-16T10:30:00.000Z',
          },
        ],
        pagination: {
          page: 1,
          limit: 20,
          total: 1,
          totalPages: 1,
          hasNextPage: false,
          hasPreviousPage: false,
        },
      examples: {
        populated: {
          summary: 'Page containing accounts',
          value: {
            accounts: [
              {
                name: 'Amina Hassan',
                email: 'amina@example.com',
                role: 'Registered User',
                status: 'Active',
                registrationDate: '2026-10-16T10:30:00.000Z',
              },
            ],
            pagination: {
              page: 1,
              limit: 20,
              total: 1,
              totalPages: 1,
              hasNextPage: false,
              hasPreviousPage: false,
            },
          },
        },
        empty: {
          summary: 'No accounts match the search or filters',
          value: {
            accounts: [],
            pagination: {
              page: 1,
              limit: 20,
              total: 0,
              totalPages: 0,
              hasNextPage: false,
              hasPreviousPage: false,
            },
          },
        },
      },
      },
    },
  })
  @ApiBadRequestResponse({ description: 'Invalid query parameter; validation errors identify the field.' })
  @ApiUnauthorizedResponse({ description: 'Authentication is missing or invalid.' })
  @ApiForbiddenResponse({ description: 'Only administrators may list accounts.' })
  @ApiServiceUnavailableResponse({ description: 'Account listing is unavailable because the database is not configured.' })
  listAccounts(@Query() query: ListAccountsQueryDto) {
    return this.accounts.listAccounts(query);
  }

  @Patch(':id/suspend')
  @Authorize(UserRole.Administrator)
  @ApiOperation({ summary: 'Suspend a registered user or moderator account (ACC-15, ACC-16)' })
  @ApiParam({ name: 'id', description: 'Target account ID.' })
  @ApiOkResponse({ description: 'Account suspended.', schema: { example: { id: '6712f8a64ed426807929a123', status: 'Suspended' } } })
  @ApiBadRequestResponse({ description: 'Invalid account ID or target role cannot be suspended.' })
  @ApiUnauthorizedResponse({ description: 'Authentication is missing or invalid.' })
  @ApiForbiddenResponse({ description: 'Only administrators may suspend accounts.' })
  @ApiNotFoundResponse({ description: 'Account not found.' })
  @ApiConflictResponse({ description: 'Account is not active or its status changed concurrently.' })
  @ApiServiceUnavailableResponse({ description: 'Account or notification persistence is unavailable.' })
  suspendAccount(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    return this.accounts.suspendAccount(id, request.authUser.id);
  }

  @Patch(':id/reactivate')
  @Authorize(UserRole.Administrator)
  @ApiOperation({ summary: 'Reactivate a suspended registered user or moderator account (ACC-15, ACC-16)' })
  @ApiParam({ name: 'id', description: 'Target account ID.' })
  @ApiOkResponse({ description: 'Account reactivated.', schema: { example: { id: '6712f8a64ed426807929a123', status: 'Active' } } })
  @ApiBadRequestResponse({ description: 'Invalid account ID or target role cannot be reactivated.' })
  @ApiUnauthorizedResponse({ description: 'Authentication is missing or invalid.' })
  @ApiForbiddenResponse({ description: 'Only administrators may reactivate accounts.' })
  @ApiNotFoundResponse({ description: 'Account not found.' })
  @ApiConflictResponse({ description: 'Account is not suspended or its status changed concurrently.' })
  @ApiServiceUnavailableResponse({ description: 'Account persistence is unavailable.' })
  reactivateAccount(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    return this.accounts.reactivateAccount(id, request.authUser.id);
  }
}
