/** Turns MEI into SVG by way of the Verovio worker. */

export interface EngraveRequest {
  id: number;
  mei: string;
  /** Available width in pixels. Longer scores wrap onto more systems. */
  width: number;
  /** Distance between staff lines, in pixels. */
  staffSpace: number;
}

export type EngraveResponse = { id: number; svg: string } | { id: number; error: string };

interface Pending {
  resolve: (svg: string) => void;
  reject: (error: Error) => void;
}

export class Engraver {
  #worker: Worker;
  #pending = new Map<number, Pending>();
  #nextId = 0;

  constructor() {
    this.#worker = new Worker(new URL('./engraver.worker.ts', import.meta.url), { type: 'module' });
    this.#worker.addEventListener('message', ({ data }: MessageEvent<EngraveResponse>) => {
      const pending = this.#pending.get(data.id);
      this.#pending.delete(data.id);
      if ('svg' in data) pending?.resolve(data.svg);
      else pending?.reject(new Error(data.error));
    });
    this.#worker.addEventListener('error', () => {
      for (const { reject } of this.#pending.values()) reject(new Error('Verovio failed to load'));
      this.#pending.clear();
    });
  }

  engrave(request: Omit<EngraveRequest, 'id'>): Promise<string> {
    const id = this.#nextId++;
    return new Promise((resolve, reject) => {
      this.#pending.set(id, { resolve, reject });
      this.#worker.postMessage({ id, ...request } satisfies EngraveRequest);
    });
  }
}
