import fs from "fs";
import path from "path";
import { logger } from "../utils/logger";

export interface WatchedFileOptions<T> {
  parse: (raw: unknown) => T;
  fallback: T;
  describe?: (value: T) => string;
}

export function watchedJsonFile<T>(file: string, { parse, fallback, describe }: WatchedFileOptions<T>): () => T {
  const name = path.basename(file);
  let cached: { mtimeMs: number; value: T } | undefined;

  return () => {
    let mtimeMs: number;
    try {
      mtimeMs = fs.statSync(file).mtimeMs;
    } catch {
      return cached?.value ?? fallback;
    }
    if (cached?.mtimeMs === mtimeMs) return cached.value;
    try {
      const text = fs.readFileSync(file, "utf8");
      const value = text.trim() ? parse(JSON.parse(text)) : fallback;
      cached = { mtimeMs, value };
      logger.info(`${name} loaded`, describe?.(value) ?? "");
      return value;
    } catch (error) {
      logger.warn(`${name} is not valid JSON, keeping the last good version`, error instanceof Error ? error.message : String(error));
      cached = { mtimeMs, value: cached?.value ?? fallback };
      return cached.value;
    }
  };
}
