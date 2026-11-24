import { Body, Controller, Get, Param, Patch, Query, Req } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiConflictResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { UserRole } from '../auth/schemas/user.schema';
import { Authorize } from '../authorization/authorize.decorator';
import { ReportsService } from './reports.service';
import { ListReportsQueryDto } from './dto/list-reports-query.dto';
import { ContentReportResponseDto } from './dto/content-report-response.dto';
import { ResolveContentReportDto } from './dto/resolve-content-report.dto';
import type { AuthenticatedRequest } from '../auth/access-token.guard';

@ApiTags('Admin Content Reports')
@ApiCookieAuth('accessCookie')
@Controller('admin/reports')
export class AdminReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Get()
  @Authorize(UserRole.Administrator)
  @ApiOperation({ summary: 'Paginated list of content reports for administrative moderation (GEN-09, GEN-10)' })
  @ApiOkResponse({ description: 'Paginated reports retrieved successfully; no matches return reports: [] with total: 0, totalPages: 0, and false page-navigation flags.' })
  @ApiUnauthorizedResponse({ description: 'Authentication required.' })
  @ApiForbiddenResponse({ description: 'Only administrators may access the moderation queue.' })
  async listReports(@Query() query: ListReportsQueryDto) {
    return this.reportsService.listReports(query);
  }

  @Get(':id')
  @Authorize(UserRole.Administrator)
  @ApiOperation({ summary: 'Retrieve a single content report by ID (GEN-09, GEN-10)' })
  @ApiParam({ name: 'id', description: '24-character hexadecimal ObjectId of the report' })
  @ApiOkResponse({ description: 'Report retrieved successfully.', type: ContentReportResponseDto })
  @ApiBadRequestResponse({ description: 'Invalid report ID.' })
  @ApiNotFoundResponse({ description: 'Report not found.' })
  @ApiUnauthorizedResponse({ description: 'Authentication required.' })
  @ApiForbiddenResponse({ description: 'Only administrators may access report details.' })
  async getReport(@Param('id') id: string): Promise<ContentReportResponseDto> {
    return this.reportsService.getReport(id);
  }

  @Patch(':id')
  @Authorize(UserRole.Administrator)
  @ApiOperation({ summary: 'Resolve a content report by dismissing, hiding, or deleting it (GEN-10)' })
  @ApiParam({ name: 'id', description: '24-character hexadecimal ObjectId of the report' })
  @ApiOkResponse({ description: 'Report resolved successfully.', type: ContentReportResponseDto })
  @ApiConflictResponse({ description: 'The report has already been resolved or the content changed concurrently.' })
  @ApiBadRequestResponse({ description: 'Invalid report ID or resolution action.' })
  async resolveReport(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() body: ResolveContentReportDto,
  ): Promise<ContentReportResponseDto> {
    return this.reportsService.resolveReport(request.authUser.id, id, body);
  }
}
