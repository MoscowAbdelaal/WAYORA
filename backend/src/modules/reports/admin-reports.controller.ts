import { Controller, Get, Param, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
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

@ApiTags('Admin Content Reports')
@ApiCookieAuth('accessCookie')
@Controller('admin/reports')
export class AdminReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Get()
  @Authorize(UserRole.Administrator)
  @ApiOperation({ summary: 'Paginated list of content reports for administrative moderation (GEN-09, GEN-10)' })
  @ApiOkResponse({ description: 'Paginated reports retrieved successfully.' })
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
}
