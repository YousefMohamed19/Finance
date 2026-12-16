import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { DraftEntry, User } from '../schemas';
import { AUTO_SAVE_CONFIDENCE, ParsedEntry, parseEntry } from '../domain/parser';
import { KnownCard, looksLikeBankMessage, PaymentInfo } from '../domain/payment';
import { blindIndex } from '../common/crypto';
import { normalizePayment } from '../transactions/transactions.service';
import { JarsService } from '../jars/jars.service';
import { CounterpartiesService } from '../counterparties/counterparties.service';
import { TransactionsService } from '../transactions/transactions.service';
import { AuditService } from '../audit/audit.service';
import { nowInZone } from '../common/dates';

/** quick = typed in the app, bank = pasted bank SMS, sms = forwarded automatically by a phone app. */
export type EntryOrigin = 'quick' | 'telegram' | 'bank' | 'sms';

const isBankOrigin = (o: EntryOrigin) => o === 'bank' || o === 'sms';

const SKIP_TEXT = {
  otp: 'This is a one-time password (OTP) message, not a payment. It was not saved.',
  declined: 'This payment was declined, so no money moved. It was not saved.',
  not_transaction: 'No money movement found in this message (no amount or no debit/credit). It was not saved.',
} as const;

type LoosePayment = Partial<Record<keyof PaymentInfo, string | null>>;

export interface ConfirmOverrides {
  payment?: LoosePayment | null;
  type?: 'income' | 'expense';
  amount?: number;
  jarKey?: string;
  counterparty?: string;
  date?: string;
}

/**
 * Quick add and the drafts inbox. Parsing is rule-based (see domain/parser.ts):
 * free, offline, no AI model or API key involved.
 */
@Injectable()
export class EntriesService {
  constructor(
    @InjectModel(DraftEntry.name) private readonly drafts: Model<DraftEntry>,
    @InjectModel(User.name) private readonly users: Model<User>,
    private readonly jars: JarsService,
    private readonly counterparties: CounterpartiesService,
    private readonly txs: TransactionsService,
    private readonly audit: AuditService,
  ) {}

  async parse(userId: string, text: string, bankMessage = false, sender?: string): Promise<ParsedEntry> {
    const [user, jars, hints] = await Promise.all([
      this.users.findById(userId).lean(),
      this.jars.findAll(userId),
      this.counterparties.parserHints(userId),
    ]);
    return parseEntry(
      text,
      {
        now: nowInZone(user?.timezone ?? 'Africa/Cairo'),
        jars: jars.map((j) => ({ key: j.key, name: j.name })),
        counterparties: hints,
        cards: (user?.cards ?? []) as KnownCard[],
      },
      { bankMessage, sender },
    );
  }

  /** The first time an SMS names a card's network or kind ("Visa credit card ending 4421"), remember it. */
  private async learnCard(userId: string, p: PaymentInfo | null) {
    if (!p?.last4 || (!p.network && !p.cardKind)) return;
    await this.users.updateOne(
      { _id: userId, 'cards.last4': { $ne: p.last4 } },
      { $push: { cards: { last4: p.last4, network: p.network, cardKind: p.cardKind, bank: p.bank } } },
    );
  }

  /** Saves the entry directly when the parser is confident, otherwise parks it in the drafts inbox. */
  async quickAdd(userId: string, text: string, origin: EntryOrigin = 'quick', opts: { sender?: string } = {}) {
    // A bank SMS pasted into quick add or Telegram is handled as one, even without /bank.
    if (!isBankOrigin(origin) && looksLikeBankMessage(text)) origin = 'bank';
    const bankLike = isBankOrigin(origin);
    const parsed = await this.parse(userId, text, bankLike, opts.sender);

    if (bankLike && parsed.skip) {
      return { status: 'ignored' as const, reason: parsed.skip, message: SKIP_TEXT[parsed.skip], parsed };
    }
    let rawHash: string | undefined;
    if (bankLike) {
      rawHash = blindIndex(text.replace(/\s+/g, ' '));
      const existing = await this.drafts.findOne({ user: userId, rawHash }).lean();
      if (existing) {
        return { status: 'duplicate' as const, message: 'This bank message was already imported.', parsed, draft: existing };
      }
      await this.learnCard(userId, parsed.payment);
    }

    const complete = parsed.amount !== null && (parsed.type === 'income' || parsed.jarKey !== null);
    if (complete && parsed.confidence >= AUTO_SAVE_CONFIDENCE) {
      const transaction = await this.save(userId, parsed, origin);
      return { status: 'saved' as const, parsed, transaction };
    }
    const draft = await this.drafts.create({
      user: new Types.ObjectId(userId),
      raw: text,
      type: parsed.type,
      amount: parsed.amount ?? undefined,
      jarKey: parsed.jarKey ?? undefined,
      counterparty: parsed.counterparty ?? undefined,
      date: parsed.date,
      confidence: parsed.confidence,
      reasons: parsed.reasons,
      payment: parsed.payment,
      currency: parsed.currency,
      balance: parsed.balance ?? undefined,
      internalMove: parsed.internalMove,
      rawHash,
      origin,
    });
    return { status: 'draft' as const, parsed, draft: draft.toJSON() };
  }

  private async save(
    userId: string,
    p: Pick<ParsedEntry, 'type' | 'amount' | 'jarKey' | 'counterparty' | 'date' | 'note'> & { payment?: LoosePayment | PaymentInfo | null },
    origin: EntryOrigin | 'draft',
  ) {
    if (!p.amount) throw new BadRequestException('Amount is required');
    const txOrigin = origin === 'quick' ? 'quick' : origin;
    const base = {
      amount: p.amount,
      date: p.date,
      counterparty: p.counterparty ?? undefined,
      note: p.note,
      payment: normalizePayment(p.payment),
    };
    if (p.type === 'income') return this.txs.createIncome(userId, base, { origin: txOrigin });
    const jar = p.jarKey ? await this.jars.findByKey(userId, p.jarKey) : null;
    if (!jar) throw new BadRequestException('Choose a jar for this expense');
    return this.txs.createExpense(userId, { ...base, jar: String(jar._id) }, { origin: txOrigin });
  }

  listDrafts(userId: string) {
    return this.drafts.find({ user: userId, status: 'pending' }).sort({ createdAt: -1 }).then((d) => d.map((x) => x.toJSON()));
  }

  countDrafts(userId: string) {
    return this.drafts.countDocuments({ user: userId, status: 'pending' });
  }

  private async pendingDraft(userId: string, id: string) {
    const draft = Types.ObjectId.isValid(id) ? await this.drafts.findOne({ _id: id, user: userId, status: 'pending' }) : null;
    if (!draft) throw new NotFoundException('Draft not found');
    return draft;
  }

  /** One-tap confirm, optionally fixing any field the parser got wrong. */
  async confirm(userId: string, id: string, overrides: ConfirmOverrides = {}) {
    const draft = await this.pendingDraft(userId, id);
    if (draft.currency && draft.currency !== 'EGP' && overrides.amount === undefined) {
      throw new BadRequestException(`The bank reported ${draft.currency}. Enter the amount in EGP before confirming.`);
    }
    // Claim the draft atomically so a double tap (app or Telegram button) cannot save it twice.
    const claimed = await this.drafts.updateOne({ _id: draft._id, status: 'pending' }, { status: 'confirming' });
    if (claimed.modifiedCount !== 1) throw new NotFoundException('Draft not found');
    let transaction;
    try {
      transaction = await this.save(
        userId,
        {
          type: overrides.type ?? draft.type,
          amount: overrides.amount ?? draft.amount ?? null,
          jarKey: overrides.jarKey ?? draft.jarKey ?? null,
          counterparty: overrides.counterparty ?? draft.counterparty ?? null,
          date: overrides.date ?? draft.date,
          note: draft.raw,
          payment: overrides.payment !== undefined ? overrides.payment : ((draft.toObject().payment as PaymentInfo | null) ?? null),
        },
        'draft',
      );
    } catch (e) {
      await this.drafts.updateOne({ _id: draft._id, status: 'confirming' }, { status: 'pending' });
      throw e;
    }
    draft.status = 'confirmed';
    draft.transaction = new Types.ObjectId(String(transaction._id));
    await draft.save();
    return transaction;
  }

  async discard(userId: string, id: string) {
    const draft = await this.pendingDraft(userId, id);
    draft.status = 'discarded';
    await draft.save();
    await this.audit.log(userId, 'draft.discard', 'DraftEntry', draft._id, undefined, draft);
    return { ok: true };
  }
}
