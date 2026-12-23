export function explicitFoodPreferenceContext(
  preferences: Array<{
    food_name_vi?: string | null;
    preference?: string;
  }> = [],
): string {
  const liked = preferences
    .filter((item) => item.preference === 'LIKE' && item.food_name_vi?.trim())
    .map((item) => item.food_name_vi!.trim())
    .slice(0, 20);
  const disliked = preferences
    .filter(
      (item) => item.preference === 'DISLIKE' && item.food_name_vi?.trim(),
    )
    .map((item) => item.food_name_vi!.trim())
    .slice(0, 20);
  const parts = [
    liked.length ? `Explicitly liked foods: ${liked.join(', ')}.` : '',
    disliked.length ? `Explicitly disliked foods: ${disliked.join(', ')}.` : '',
  ].filter(Boolean);
  return parts.length
    ? `Explicit profile food preferences (soft signal only; never override allergies; use at most one liked-food reference per day and prioritize variety): ${parts.join(' ')}`
    : '';
}
