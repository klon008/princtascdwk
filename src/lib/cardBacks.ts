/**
 * Каталог рубашек серий.
 * id совпадает с card_series.card_back_id и файлом imports/{id}.svg
 */
import defaultBack from "@/imports/card-back.svg";
import classicBack from "@/imports/card-back-classic.svg";
// series-pack:generated:back-imports:start
import cardBackSummer2026Img from "@/imports/card-back-summer-2026.svg";
import cardBackVillainsImg from "@/imports/card-back-villains.svg";
import cardBackHalloween_2026Img from "@/imports/card-back-halloween_2026.svg";
import cardBackNew_Year_2027Img from "@/imports/card-back-new_year_2027.svg";
// series-pack:generated:back-imports:end

const CARD_BACKS: Record<string, string> = {
  "card-back": defaultBack,
  "card-back-classic": classicBack,
  // series-pack:generated:back-map:start
  
  "card-back-summer-2026": cardBackSummer2026Img,
  "card-back-villains": cardBackVillainsImg,
  "card-back-halloween_2026": cardBackHalloween_2026Img,
  "card-back-new_year_2027": cardBackNew_Year_2027Img,
// series-pack:generated:back-map:end
};

export const DEFAULT_CARD_BACK_ID = "card-back";

export function resolveCardBack(cardBackId?: string | null): string {
  const id = (cardBackId || DEFAULT_CARD_BACK_ID).trim() || DEFAULT_CARD_BACK_ID;
  return CARD_BACKS[id] ?? CARD_BACKS[DEFAULT_CARD_BACK_ID];
}
