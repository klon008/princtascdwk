export type PageTheme = "cosmic" | "summer" | "winter";

export const PAGE_THEME = "winter" as PageTheme;

export const isSummerTheme = PAGE_THEME === "summer";
export const isWinterTheme = PAGE_THEME === "winter";
