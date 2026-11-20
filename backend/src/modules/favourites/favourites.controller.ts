import { Body, Controller, Delete, Get, Param, Post, Req } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { AuthenticatedRequest } from '../auth/access-token.guard';
import { UserRole } from '../auth/schemas/user.schema';
import { Authorize } from '../authorization/authorize.decorator';
import { AddFavouriteDto } from './dto/add-favourite.dto';
import { FavouriteResponseDto, FavouritesListResponseDto } from './dto/favourite-response.dto';
import { FavouritesService } from './favourites.service';

@ApiTags('Favourites')
@ApiCookieAuth('accessCookie')
@ApiUnauthorizedResponse({ description: 'Authentication is missing or invalid.' })
@ApiForbiddenResponse({ description: 'Only registered users can use favourites.' })
@Authorize(UserRole.RegisteredUser)
@Controller('favourites')
export class FavouritesController {
  constructor(private readonly favourites: FavouritesService) {}

  @Post()
  @ApiOperation({ summary: 'Save an active hotel or public itinerary' })
  @ApiCreatedResponse({ type: FavouriteResponseDto })
  @ApiBadRequestResponse({ description: 'itemType or itemId is invalid.' })
  @ApiNotFoundResponse({ description: 'Hotel is inactive/missing, or itinerary is private/missing.' })
  @ApiConflictResponse({ description: 'Item is already in the favourites list.' })
  @ApiServiceUnavailableResponse({ description: 'Favourites persistence or resource integration is unavailable.' })
  add(@Body() input: AddFavouriteDto, @Req() request: AuthenticatedRequest) {
    return this.favourites.add(request.authUser.id, request.authUser.role, input);
  }

  @Get('me')
  @ApiOperation({ summary: 'Retrieve the authenticated user favourites' })
  @ApiOkResponse({ type: FavouritesListResponseDto })
  @ApiServiceUnavailableResponse({ description: 'Favourites persistence or resource integration is unavailable.' })
  list(@Req() request: AuthenticatedRequest) {
    return this.favourites.list(request.authUser.id, request.authUser.role);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Remove one of the authenticated user favourites' })
  @ApiOkResponse({ schema: { example: { message: 'Favourite removed successfully' } } })
  @ApiNotFoundResponse({ description: 'Favourite does not exist or is not owned by this user.' })
  remove(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    return this.favourites.remove(request.authUser.id, request.authUser.role, id);
  }
}
