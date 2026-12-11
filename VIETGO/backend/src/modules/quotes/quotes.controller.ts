import { Body, Controller, Get, HttpCode, Inject, Param, Post } from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import type { AuthenticatedUser } from '../../common/guards/jwt-auth.guard.js';
import { QuoteInputDto } from './quote-input.dto.js';
import { QuotesService } from './quotes.service.js';

@Controller('quotes')
@Roles('USER')
export class QuotesController {
  constructor(@Inject(QuotesService) private readonly quotes: QuotesService) {}
  @Post() @HttpCode(201)
  create(@CurrentUser() user: AuthenticatedUser, @Body() input: QuoteInputDto) { return this.quotes.create(user.id, input); }
  @Get(':quoteId')
  get(@CurrentUser() user: AuthenticatedUser, @Param('quoteId') quoteId: string) { return this.quotes.get(user.id, quoteId); }
}
