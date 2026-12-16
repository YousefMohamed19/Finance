import { BadRequestException, Injectable, UnauthorizedException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { createHash, randomBytes } from 'crypto';
import { User } from '../schemas';
import { EntriesService } from '../entries/entries.service';
import { TelegramService } from '../telegram/telegram.service';
import { BANKS } from '../domain/payment';

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
const TOKEN_PREFIX = 'sms_';

export interface CardInput {
  last4: string;
  label?: string;
  network?: string | null;
  cardKind?: string | null;
  bank?: string | null;
}

/**
 * Cards you own, and automatic import of bank SMS.
 *
 * Automatic import works with any free "SMS forwarder" app on Android or an iPhone Shortcuts automation:
 * the phone POSTs each bank SMS to /api/sms/ingest with your personal token. The message is read by the
 * rule-based parser (no AI, no paid API) and lands in the drafts inbox; OTP codes and declined payments are dropped.
 */
@Injectable()
export class PaymentsService {
  constructor(
    @InjectModel(User.name) private readonly users: Model<User>,
    private readonly entries: EntriesService,
    private readonly telegram: TelegramService,
  ) {}

  async listCards(userId: string) {
    const user = await this.users.findById(userId, { cards: 1 }).lean();
    return user?.cards ?? [];
  }

  async saveCards(userId: string, cards: CardInput[]) {
    const seen = new Set<string>();
    for (const c of cards) {
      if (seen.has(c.last4)) throw new BadRequestException(`Card ending ${c.last4} is listed twice`);
      seen.add(c.last4);
    }
    await this.users.updateOne(
      { _id: userId },
      {
        cards: cards.map((c) => ({
          last4: c.last4,
          label: c.label?.trim() || undefined,
          network: c.network ?? null,
          cardKind: c.cardKind ?? null,
          bank: c.bank ?? null,
        })),
      },
    );
    return this.listCards(userId);
  }

  banks() {
    return BANKS.map(([name]) => name);
  }

  /** Creates (or replaces) the personal token an SMS-forwarding app uses. Shown once; only its hash is stored. */
  async createToken(userId: string) {
    const token = TOKEN_PREFIX + randomBytes(24).toString('base64url');
    await this.users.updateOne({ _id: userId }, { smsTokenHash: sha256(token) });
    return { token };
  }

  async revokeToken(userId: string) {
    await this.users.updateOne({ _id: userId }, { $unset: { smsTokenHash: 1 } });
    return { ok: true };
  }

  async status(userId: string) {
    const user = await this.users.findById(userId, { smsTokenHash: 1, smsLastReceivedAt: 1 }).lean();
    return { enabled: !!user?.smsTokenHash, lastReceivedAt: user?.smsLastReceivedAt ?? null };
  }

  /** Called by the phone. Accepts many body shapes so it works with most forwarder apps without configuration. */
  async ingest(token: string | undefined, body: Record<string, unknown>) {
    if (!token || !token.startsWith(TOKEN_PREFIX) || token.length > 100) throw new UnauthorizedException('Invalid token');
    const user = await this.users.findOne({ smsTokenHash: sha256(token) }, { _id: 1 }).lean();
    if (!user) throw new UnauthorizedException('Invalid token');

    const pick = (...keys: string[]) => {
      for (const k of keys) {
        const v = body?.[k];
        if (typeof v === 'string' && v.trim()) return v.trim();
      }
      return undefined;
    };
    const text = pick('text', 'message', 'msg', 'body', 'content', 'sms', 'key');
    const sender = pick('from', 'sender', 'address', 'phone', 'title', 'originatingAddress');
    if (!text) throw new BadRequestException('Send the SMS text in a "text" (or "message") field');
    if (text.length > 1000) throw new BadRequestException('Message too long');

    const userId = String(user._id);
    await this.users.updateOne({ _id: userId }, { smsLastReceivedAt: new Date() });
    const result = await this.entries.quickAdd(userId, text, 'sms', { sender });
    if (result.status === 'draft') await this.telegram.notifyDraft(userId, result.draft);
    return {
      status: result.status,
      message: 'message' in result ? result.message : undefined,
      draftId: result.status === 'draft' ? String(result.draft._id) : undefined,
    };
  }
}
