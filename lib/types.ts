export const QUEST_TYPES = [
  "errands",
  "fitness",
  "driving",
  "shopping",
  "food",
  "dates",
  "gifts",
  "home",
] as const;

export type QuestType = (typeof QUEST_TYPES)[number];
export type QuestStatus = "sent" | "opened" | "completed";
export type Reward = 1 | 2 | 3;

export interface LatLng {
  lat: number;
  lng: number;
}

/** What anyone may see about an account. */
export interface PublicUser {
  id: string;
  handle: string;
  name: string;
  avatar?: string;
}

export interface Quest extends LatLng {
  id: string;
  fromId: string;
  toId: string;
  title: string;
  details: string;
  type: QuestType;
  reward: Reward;
  place?: string;
  status: QuestStatus;
  createdAt: number;
  /** Time window for time-limited quests such as a meet-up (ms since epoch). Both set or both absent. */
  startsAt?: number;
  endsAt?: number;
  openedAt?: number;
  completedAt?: number;
}

export interface QuestWithPeople extends Quest {
  from: PublicUser;
  to: PublicUser;
}

export interface QuestLists {
  inbox: QuestWithPeople[];
  sent: QuestWithPeople[];
}

export interface FriendsView {
  friends: PublicUser[];
  /** Requests others sent you. */
  incoming: PublicUser[];
  /** Requests you sent that are still pending. */
  outgoing: PublicUser[];
}
