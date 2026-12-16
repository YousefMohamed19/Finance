import { Module } from '@nestjs/common';
import { PaymentsService } from './payments.service';
import { PaymentsController } from './payments.controller';
import { EntriesModule } from '../entries/entries.module';
import { TelegramModule } from '../telegram/telegram.module';

@Module({ imports: [EntriesModule, TelegramModule], providers: [PaymentsService], controllers: [PaymentsController] })
export class PaymentsModule {}
