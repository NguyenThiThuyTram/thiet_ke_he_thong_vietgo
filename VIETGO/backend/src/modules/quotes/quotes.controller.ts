import { Body, Controller, Get, HttpCode, Inject, Param, Post, ValidationPipe } from '@nestjs/common';
import type { ValidationError } from 'class-validator';
import { ApiException, type ErrorDetail } from '../../common/filters/api-exception.filter.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import type { AuthenticatedUser } from '../../common/guards/jwt-auth.guard.js';
import { QuoteInputDto } from './quote-input.dto.js';
import { QuotesService } from './quotes.service.js';

function details(errors: ValidationError[], parent = ''): ErrorDetail[] {
  return errors.flatMap(error => {
    const field = parent ? `${parent}.${error.property}` : error.property;
    return [...Object.values(error.constraints ?? {}).map(reason => ({ field, reason })), ...details(error.children ?? [], field)];
  });
}
// tsx dev mode does not emit design:paramtypes. Pin the DTO explicitly so the
// real route cannot silently skip validation when running the documented dev command.
const inputPipe = new ValidationPipe({ expectedType: QuoteInputDto, transform: true, whitelist: true, forbidNonWhitelisted: true,
  exceptionFactory: errors => new ApiException(400, 'VALIDATION_ERROR', 'Dữ liệu không hợp lệ', details(errors)) });

@Controller('quotes')
@Roles('USER')
export class QuotesController {
  constructor(@Inject(QuotesService) private readonly quotes: QuotesService) {}
  @Post() @HttpCode(201)
  create(@CurrentUser() user: AuthenticatedUser, @Body(inputPipe) input: QuoteInputDto) { return this.quotes.create(user.id, input); }
  @Get(':quoteId')
  get(@CurrentUser() user: AuthenticatedUser, @Param('quoteId') quoteId: string) { return this.quotes.get(user.id, quoteId); }
}
