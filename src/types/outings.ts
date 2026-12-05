/**
 * Outings (Φ27) — the plan from the competitive analysis, as data.
 * Each type notes the idea it carries and where it came from.
 */

/** Group composition rule (Timeleft-style comfort option). */
export type GroupGenderMode = 'mixed' | 'women_nb';

/** Self-declared, optional, used only for women & non-binary groups. */
export type GenderIdentity = 'woman' | 'man' | 'non_binary' | 'undisclosed';

/** «Το στυλ παρέας μου» — 5 optional answers (Timeleft / Pie quizzes, adapted). */
export interface VibeProfile {
  /** 1 χαλαρά · 2 ενδιάμεσα · 3 έντονα */
  pace: 1 | 2 | 3;
  /** 1 ήσυχα μέρη · 2 ό,τι να 'ναι · 3 ζωηρά μέρη */
  noise: 1 | 2 | 3;
  /** 1 ακούω περισσότερο · 2 ισορροπία · 3 μιλάω περισσότερο */
  talk: 1 | 2 | 3;
  /** 1 € · 2 €€ · 3 €€€ */
  budget: 1 | 2 | 3;
  lang: 'el' | 'en' | 'both';
  answeredAt: string;
}

/** Proof of attendance, written by the host / organizer at the door. */
export interface CheckInRecord {
  at: string;
  /** Who confirmed the arrival. */
  by: string;
  method: 'qr' | 'code' | 'manual';
}

export type StrikeKind = 'no_show' | 'late_cancel' | 'report_upheld';

/** Graduated consequences (Timeleft moderation, adapted to reliability). */
/**
 * «Ξανά μαζί» (Timeleft's mutual «I'd see them again», adapted): after an
 * outing each person privately marks who they'd like to see again. Nothing is
 * shown to anyone unless both marked each other for the same outing.
 */
export interface SeeAgainPick {
  fromUserId: string;
  toUserId: string;
  eventId: string;
  at: string;
}

export interface Strike {
  id: string;
  userId: string;
  kind: StrikeKind;
  at: string;
  groupId?: string;
  eventId?: string;
  /** Reliability points taken (restored if an appeal is upheld for the member). */
  reliabilityDelta: number;
  appeal?: {
    text: string;
    at: string;
    status: 'pending' | 'accepted' | 'rejected';
    decidedAt?: string;
    decidedBy?: string;
  };
}

/** Friend invitation to a group outing; friends answer without an account (Partiful). */
export interface PlanInvite {
  id: string;
  groupId: string;
  eventId: string;
  hostId: string;
  coverId: string;
  createdAt: string;
  responses: InviteResponse[];
  /** Φ28 — held by the inviting device only; proves it may read the names on the server. */
  hostKey?: string;
  /** Φ28 — last time the invite card reached the server (absent = this device only). */
  remoteSyncedAt?: string;
  /**
   * Φ29 — travels inside the invite link; a reply link must carry it back, so
   * only people who received the invite can answer when there is no server.
   */
  replyToken?: string;
}

export interface InviteResponse {
  id: string;
  name: string;
  status: 'going' | 'maybe' | 'no';
  at: string;
}

/** Hiking route shown on the event page (Meetup × komoot, adapted). */
export interface HikeRoute {
  distanceKm: number;
  elevationGainM: number;
  durationH: number;
  difficulty: 'easy' | 'moderate' | 'hard';
  /** Shown to everyone. */
  startArea: string;
  /** Revealed to confirmed members only. */
  startPoint: string;
  /** Simplified elevation profile in metres, for the mini chart. */
  profileM?: number[];
}

/** Partner place for «Συνάντηση πριν» (Loft, adapted). */
export interface PartnerVenue {
  id: string;
  name: string;
  area: string;
  address: string;
  lat: number;
  lng: number;
  /** Group discount the venue gives Nakamas groups. */
  discountPct: number;
  kind: 'cafe' | 'bar' | 'wine_bar';
}

/** Group seats bought together, each member paying their own share (more.com, adapted). */
export interface TicketReservation {
  id: string;
  provider: string;
  /**
   * Φ29 — with the venue provider: awaiting_venue → (venue confirms)
   * awaiting_payments → issued, or → declined. The demo starts at
   * awaiting_payments.
   */
  status: 'awaiting_venue' | 'awaiting_payments' | 'issued' | 'declined' | 'cancelled';
  unitPrice: number;
  createdAt: string;
  payments: Record<string, 'pending' | 'paid'>;
  /** Φ29 — venue confirmation. Host/venue keys stay on the host's device. */
  venue?: {
    holdId: string;
    hostKey?: string;
    venueKey?: string;
    note?: string;
    decidedAt?: string;
  };
}

/** Seat handed to the next person on the group waitlist, at face value (DICE, adapted). */
export interface SeatTransfer {
  fromUserId: string;
  toUserId: string;
  at: string;
  price: number;
}
