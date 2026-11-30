import type { Issue } from "./model";

const worker = new Worker(new URL("./ml.worker.ts", import.meta.url), {
  type: "module",
});
let nextId = 0;
const pending = new Map<
  number,
  {
    resolve: (value: {
      revision: number;
      issues: Issue[];
      checked: number;
    }) => void;
    reject: (error: Error) => void;
  }
>();
worker.onmessage = ({ data }) => {
  const job = pending.get(data.id);
  if (!job) return;
  pending.delete(data.id);
  if (data.error) job.reject(Error(data.error));
  else job.resolve(data);
};
worker.onerror = () => {
  for (const job of pending.values())
    job.reject(Error("Local ML worker failed."));
  pending.clear();
};
export function checkWithLocalMl(
  text: string,
  revision: number,
  existing: Issue[],
  words: string[],
  ignoredWords: string[],
): Promise<{ revision: number; issues: Issue[]; checked: number }> {
  return new Promise((resolve, reject) => {
    const id = ++nextId;
    pending.set(id, { resolve, reject });
    worker.postMessage({ id, text, revision, existing, words, ignoredWords });
  });
}
