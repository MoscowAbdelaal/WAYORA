import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Req,
} from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { AuthenticatedRequest } from '../modules/auth/access-token.guard';
import { UserRole } from '../modules/auth/schemas/user.schema';
import { Authorize } from '../modules/authorization/authorize.decorator';
import {
  FavouriteListResponseDto,
  FavouriteRemovalResponseDto,
} from './dto/favourite-response.dto';
import { FavouritesService } from './favourites.service';

@ApiTags('Favourites')
@ApiCookieAuth('accessCookie')
@Controller('favourites')
@Authorize(UserRole.RegisteredUser)
export class FavouritesController {
  constructor(private readonly favourites: FavouritesService) {}

  @Post('hotels/:hotelId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Save an active hotel to favourites (BON-02)' })
  @ApiOkResponse({ description: 'Hotel favourite created or already existed.' })
  @ApiUnauthorizedResponse({
    description: 'Authentication is missing or invalid.',
  })
  @ApiForbiddenResponse({
    description: 'Only registered users may manage favourites.',
  })
  @ApiNotFoundResponse({ description: 'Hotel not found or unavailable.' })
  @ApiServiceUnavailableResponse({ description: 'Hotel data is unavailable.' })
  saveHotel(
    @Param('hotelId') id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.favourites.saveHotel(request.authUser, id);
  }

  @Post('itineraries/:itineraryId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Save a currently public itinerary to favourites (BON-02)',
  })
  @ApiOkResponse({
    description: 'Itinerary favourite created or already existed.',
  })
  @ApiUnauthorizedResponse({
    description: 'Authentication is missing or invalid.',
  })
  @ApiForbiddenResponse({
    description: 'Only registered users may manage favourites.',
  })
  @ApiNotFoundResponse({
    description:
      'Itinerary is missing, private, hidden, deleted, or unavailable.',
  })
  @ApiServiceUnavailableResponse({
    description: 'Itinerary data is unavailable.',
  })
  saveItinerary(
    @Param('itineraryId') id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.favourites.saveItinerary(request.authUser, id);
  }

  @Get()
  @ApiOperation({
    summary:
      'List the authenticated user’s saved hotels and public itineraries (BON-02)',
  })
  @ApiOkResponse({ type: FavouriteListResponseDto })
  @ApiUnauthorizedResponse({
    description: 'Authentication is missing or invalid.',
  })
  @ApiForbiddenResponse({
    description: 'Only registered users may view favourites.',
  })
  @ApiServiceUnavailableResponse({
    description: 'Favourite or referenced data is unavailable.',
  })
  list(
    @Req() request: AuthenticatedRequest,
  ): Promise<FavouriteListResponseDto> {
    return this.favourites.list(request.authUser);
  }

  @Delete('hotels/:hotelId')
  @ApiOperation({
    summary: 'Remove a hotel from favourites (BON-02)',
    description: 'Idempotent: returns { removed: true } whether or not the favourite existed.',
  })
  @ApiOkResponse({ type: FavouriteRemovalResponseDto })
  @ApiUnauthorizedResponse({
    description: 'Authentication is missing or invalid.',
  })
  @ApiForbiddenResponse({
    description: 'Only registered users may manage favourites.',
  })
  removeHotel(
    @Param('hotelId') id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.favourites.remove(request.authUser, 'hotel', id);
  }

  @Delete('itineraries/:itineraryId')
  @ApiOperation({
    summary: 'Remove an itinerary from favourites (BON-02)',
    description: 'Idempotent: returns { removed: true } whether or not the favourite existed.',
  })
  @ApiOkResponse({ type: FavouriteRemovalResponseDto })
  @ApiUnauthorizedResponse({
    description: 'Authentication is missing or invalid.',
  })
  @ApiForbiddenResponse({
    description: 'Only registered users may manage favourites.',
  })
  removeItinerary(
    @Param('itineraryId') id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.favourites.remove(request.authUser, 'itinerary', id);
  }
}
