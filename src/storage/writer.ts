import fs from "fs";
import path from "path";
import { logger } from "../utils/logger";

type Producer = () => string | Uint8Array;

const FLUSH_DELAY_MS = 200;

class WriteQueue {
  private readonly pending = new Map<string, Producer>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private running: Promise<void> = Promise.resolve();

  schedule(filePath: string, produce: Producer) {
    this.pending.set(filePath, produce);
    this.timer ??= setTimeout(() => {
      this.timer = undefined;
      void this.flush();
    }, FLUSH_DELAY_MS);
  }

  cancel(filePath: string) {
    this.pending.delete(filePath);
  }

  flush(): Promise<void> {
    const batch = [...this.pending];
    this.pending.clear();
    this.running = this.running.then(async () => {
      for (const [filePath, produce] of batch) {
        try {
          await writeAtomic(filePath, produce());
        } catch (error) {
          logger.error("Failed to save", `${filePath}: ${error instanceof Error ? error.message : String(error)}`);
        }
      }
    });
    return this.running;
  }

  flushSync() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = undefined;
    for (const [filePath, produce] of this.pending) {
      try {
        writeAtomicSync(filePath, produce());
      } catch (error) {
        logger.error("Failed to save", `${filePath}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    this.pending.clear();
  }
}

function temporaryPathFor(filePath: string): string {
  return `${filePath}.${process.pid}.${Date.now().toString(36)}.tmp`;
}

async function writeAtomic(filePath: string, content: string | Uint8Array) {
  await fs.promises.mkdir(path.dirname(filePath), { recursive: true });
  const temporaryPath = temporaryPathFor(filePath);
  await fs.promises.writeFile(temporaryPath, content);
  await fs.promises.rename(temporaryPath, filePath);
}

export function writeAtomicSync(filePath: string, content: string | Uint8Array) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const temporaryPath = temporaryPathFor(filePath);
  fs.writeFileSync(temporaryPath, content);
  fs.renameSync(temporaryPath, filePath);
}

export const writer = new WriteQueue();

let hooked = false;

export function flushOnExit() {
  if (hooked) return;
  hooked = true;
  const finish = (code: number) => {
    writer.flushSync();
    process.exit(code);
  };
  process.on("SIGINT", () => finish(0));
  process.on("SIGTERM", () => finish(0));
  process.on("beforeExit", () => writer.flushSync());
}
