import { Body, Controller, HttpCode, HttpStatus, Param, Post, Req } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { AuthenticatedRequest } from '../auth/access-token.guard';
import { UserRole } from '../auth/schemas/user.schema';
import { Authorize } from '../authorization/authorize.decorator';
import { ReportsService } from './reports.service';
import {
  CreateContentReportDto,
  CreateReportReasonDto,
  ReportContentParamDto,
} from './dto/create-content-report.dto';
import { ContentReportResponseDto } from './dto/content-report-response.dto';

@ApiTags('Content Reporting')
@ApiCookieAuth('accessCookie')
@Controller('reports')
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @Authorize(UserRole.RegisteredUser)
  @ApiOperation({ summary: 'Submit a content report (GEN-09)' })
  @ApiCreatedResponse({ description: 'Report submitted successfully.', type: ContentReportResponseDto })
  @ApiBadRequestResponse({ description: 'Invalid payload, missing reason, or invalid content ID.' })
  @ApiConflictResponse({ description: 'User has already reported this content item.' })
  @ApiNotFoundResponse({ description: 'Target content item not found or not eligible for reporting.' })
  @ApiUnauthorizedResponse({ description: 'Authentication required.' })
  async createReport(
    @Req() request: AuthenticatedRequest,
    @Body() body: CreateContentReportDto,
  ): Promise<ContentReportResponseDto> {
    return this.reportsService.createReport(request.authUser.id, body);
  }

  @Post(':type/:id')
  @HttpCode(HttpStatus.CREATED)
  @Authorize(UserRole.RegisteredUser)
  @ApiOperation({ summary: 'Submit a content report using route parameters (GEN-09)' })
  @ApiParam({ name: 'type', enum: ['post', 'comment', 'review', 'itinerary'] })
  @ApiParam({ name: 'id', description: '24-character hexadecimal ObjectId of the content' })
  @ApiCreatedResponse({ description: 'Report submitted successfully.', type: ContentReportResponseDto })
  @ApiBadRequestResponse({ description: 'Invalid content type, missing reason, or invalid content ID.' })
  @ApiConflictResponse({ description: 'User has already reported this content item.' })
  @ApiNotFoundResponse({ description: 'Target content item not found or not eligible for reporting.' })
  @ApiUnauthorizedResponse({ description: 'Authentication required.' })
  async reportContentByParam(
    @Req() request: AuthenticatedRequest,
    @Param() params: ReportContentParamDto,
    @Body() body: CreateReportReasonDto,
  ): Promise<ContentReportResponseDto> {
    return this.reportsService.createReport(request.authUser.id, {
      contentType: params.type,
      contentId: params.id,
      reason: body.reason,
    });
  }
}
