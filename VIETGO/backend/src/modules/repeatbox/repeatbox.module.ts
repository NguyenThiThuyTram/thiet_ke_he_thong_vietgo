import { Body, Controller, Get, HttpCode, Inject, Module, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import type { AuthenticatedUser } from '../../common/guards/jwt-auth.guard.js';
import { ContractPipe, dbId, PageQuery } from '../../common/pipes/contract-validation.js';
import { DraftDto, PlanDto, PlanStatusDto, TemplateDto } from './repeatbox.dto.js';
import { RepeatBoxService } from './repeatbox.service.js';

@Controller('repeatbox')
@Roles('USER')
class RepeatBoxController {
  constructor(@Inject(RepeatBoxService) private readonly repeatBox: RepeatBoxService) {}

  @Get('overview')
  overview(@CurrentUser() user: AuthenticatedUser) { return this.repeatBox.overview(user); }

  @Post('templates')
  createTemplate(@CurrentUser() user: AuthenticatedUser, @Body(new ContractPipe(TemplateDto)) input: TemplateDto) {
    return this.repeatBox.createTemplate(user, input);
  }

  @Get('templates')
  templates(@CurrentUser() user: AuthenticatedUser, @Query(new ContractPipe(PageQuery)) query: PageQuery) {
    return this.repeatBox.templates(user, query);
  }

  @Get('templates/:templateId')
  template(@CurrentUser() user: AuthenticatedUser, @Param('templateId') id: string) {
    return this.repeatBox.template(user, dbId(id, 'templateId'));
  }

  @Put('templates/:templateId')
  updateTemplate(@CurrentUser() user: AuthenticatedUser, @Param('templateId') id: string, @Body(new ContractPipe(TemplateDto)) input: TemplateDto) {
    return this.repeatBox.updateTemplate(user, dbId(id, 'templateId'), input);
  }

  @Post('plans')
  createPlan(@CurrentUser() user: AuthenticatedUser, @Body(new ContractPipe(PlanDto)) input: PlanDto) {
    return this.repeatBox.createPlan(user, input);
  }

  @Get('plans')
  plans(@CurrentUser() user: AuthenticatedUser, @Query(new ContractPipe(PageQuery)) query: PageQuery) {
    return this.repeatBox.plans(user, query);
  }

  @Get('plans/:planId')
  plan(@CurrentUser() user: AuthenticatedUser, @Param('planId') id: string) {
    return this.repeatBox.plan(user, dbId(id, 'planId'));
  }

  @Put('plans/:planId')
  updatePlan(@CurrentUser() user: AuthenticatedUser, @Param('planId') id: string, @Body(new ContractPipe(PlanDto)) input: PlanDto) {
    return this.repeatBox.updatePlan(user, dbId(id, 'planId'), input);
  }

  @Patch('plans/:planId/status')
  changeStatus(@CurrentUser() user: AuthenticatedUser, @Param('planId') id: string, @Body(new ContractPipe(PlanStatusDto)) input: PlanStatusDto) {
    return this.repeatBox.changeStatus(user, dbId(id, 'planId'), input.status);
  }

  @Get('plans/:planId/occurrences')
  occurrences(@CurrentUser() user: AuthenticatedUser, @Param('planId') id: string, @Query(new ContractPipe(PageQuery)) query: PageQuery) {
    return this.repeatBox.occurrences(user, dbId(id, 'planId'), query);
  }

  @Get('occurrences/:occurrenceId')
  occurrence(@CurrentUser() user: AuthenticatedUser, @Param('occurrenceId') id: string) {
    return this.repeatBox.occurrence(user, dbId(id, 'occurrenceId'));
  }

  @Put('occurrences/:occurrenceId/draft')
  updateDraft(@CurrentUser() user: AuthenticatedUser, @Param('occurrenceId') id: string, @Body(new ContractPipe(DraftDto)) input: DraftDto) {
    return this.repeatBox.mutateDraft(user, dbId(id, 'occurrenceId'), input);
  }

  @Post('occurrences/:occurrenceId/skip')
  @HttpCode(200)
  skip(@CurrentUser() user: AuthenticatedUser, @Param('occurrenceId') id: string) {
    return this.repeatBox.mutateDraft(user, dbId(id, 'occurrenceId'));
  }
}

@Module({ controllers: [RepeatBoxController], providers: [RepeatBoxService] })
export class RepeatBoxModule {}
