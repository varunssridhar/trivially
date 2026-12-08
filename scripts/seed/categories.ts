/** Our 15 categories, in display order. */
export const CATEGORIES = [
  "General Knowledge",
  "Books & Comics",
  "Film & Theatre",
  "Music",
  "TV & Animation",
  "Games",
  "Science & Nature",
  "Computers",
  "Mythology",
  "Sports",
  "Geography",
  "History & Politics",
  "Art",
  "Celebrities",
  "Animals",
] as const;

export type Category = (typeof CATEGORIES)[number];

/** Open Trivia DB category id -> our category. Ids 9 to 32. */
export const OPENTDB_CATEGORIES: Record<number, Category> = {
  9: "General Knowledge",
  10: "Books & Comics",
  11: "Film & Theatre",
  12: "Music",
  13: "Film & Theatre", // Musicals & Theatres
  14: "TV & Animation",
  15: "Games", // Video Games
  16: "Games", // Board Games
  17: "Science & Nature",
  18: "Computers",
  19: "Science & Nature", // Mathematics
  20: "Mythology",
  21: "Sports",
  22: "Geography",
  23: "History & Politics",
  24: "History & Politics", // Politics
  25: "Art",
  26: "Celebrities",
  27: "Animals",
  28: "General Knowledge", // Vehicles
  29: "Books & Comics", // Comics
  30: "Science & Nature", // Gadgets
  31: "TV & Animation", // Japanese Anime & Manga
  32: "TV & Animation", // Cartoon & Animations
};

export const OPENTDB_CATEGORY_IDS = Object.keys(OPENTDB_CATEGORIES).map(Number);
