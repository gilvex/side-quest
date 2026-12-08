import type { QuestType, Reward } from "./types";

export interface Preset {
  chip: string;
  title: string;
  details: string;
  type: QuestType;
  reward: Reward;
  /** Makes the quest time-limited: starts at the next full hour and lasts this many minutes. */
  duration?: number;
}

export const PRESETS: Preset[] = [
  { chip: "Flowers", title: "Bring me flowers", details: "Grab a bouquet on the way. Extra credit for my favorites.", type: "gifts", reward: 2 },
  { chip: "Coffee", title: "Coffee run", details: "My usual order, delivered while it's still hot.", type: "food", reward: 1 },
  { chip: "Dessert", title: "Dessert drop", details: "Something sweet. Surprise me.", type: "food", reward: 1 },
  { chip: "Dinner", title: "Dinner pickup", details: "I'm not cooking tonight. Bring home something good.", type: "food", reward: 2 },
  { chip: "Date night", title: "Plan a date night", details: "Pick the place, book it, and keep it a secret until we get there.", type: "dates", reward: 3 },
  { chip: "Pick me up", title: "Pick me up", details: "Be on time. Bonus if the music is already queued.", type: "driving", reward: 2 },
  { chip: "Groceries", title: "Grocery run", details: "The usual list, plus one snack I didn't ask for.", type: "errands", reward: 2 },
  { chip: "Meet up", title: "Meet me here", details: "Same spot, this time. First one there picks the drinks.", type: "dates", reward: 2, duration: 60 },
  { chip: "Walk", title: "Take me on a walk", details: "Phones in pockets. I pick the route.", type: "fitness", reward: 1 },
];

export const TYPE_LABELS: Record<QuestType, string> = {
  errands: "Errands",
  fitness: "Fitness",
  driving: "Driving",
  shopping: "Shopping",
  food: "Food",
  dates: "Dates",
  gifts: "Gifts",
  home: "Home",
};
