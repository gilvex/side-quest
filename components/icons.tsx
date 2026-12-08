import { Car, CircleDollarSign, Dumbbell, Gift, Heart, House, Shirt, Utensils, type LucideIcon } from "lucide-react";
import type { QuestType, Reward } from "@/lib/types";

export const TYPE_ICONS: Record<QuestType, LucideIcon> = {
  errands: CircleDollarSign,
  fitness: Dumbbell,
  driving: Car,
  shopping: Shirt,
  food: Utensils,
  dates: Heart,
  gifts: Gift,
  home: House,
};

export function TypeIcon({ type, size = 18 }: { type: QuestType; size?: number }) {
  const Icon = TYPE_ICONS[type];
  return <Icon size={size} strokeWidth={2.2} aria-hidden />;
}

export function Hearts({ count, size = 14 }: { count: Reward; size?: number }) {
  return (
    <span className="hearts" aria-label={`${count} heart${count > 1 ? "s" : ""}`}>
      {Array.from({ length: count }, (_, i) => (
        <Heart key={i} size={size} fill="currentColor" strokeWidth={0} aria-hidden />
      ))}
    </span>
  );
}
