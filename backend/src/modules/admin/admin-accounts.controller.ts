import { Controller, Get, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Authorize } from '../authorization/authorize.decorator';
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
}
