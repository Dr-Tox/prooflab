import { safeMlIssues, type ModelTokenPrediction } from "./mlPolicy";
import type { Issue } from "./model";

interface Request {
  id: number;
  text: string;
  revision: number;
  existing: Issue[];
  words: string[];
  ignoredWords: string[];
}
type Prediction = {
  entity: string;
  score: number;
  index?: number;
  word?: string;
};
let classifier: Promise<(text: string) => Promise<Prediction[]>> | undefined;

async function getModel() {
  if (!classifier) {
    classifier = (async () => {
      const { env, pipeline } = await import("@huggingface/transformers");
      // The model must be served by ProofLab itself. No fallback to Hugging Face,
      // external inference services, CDNs, or any remote manuscript transmission.
      env.allowRemoteModels = false;
      env.allowLocalModels = true;
      env.localModelPath = import.meta.env.BASE_URL + "ml-models/";
      if (!env.backends.onnx.wasm) {
        throw Error("ONNX WebAssembly is unavailable in this browser.");
      }
      env.backends.onnx.wasm.wasmPaths =
        import.meta.env.BASE_URL + "ml-runtime/";
      const model = await pipeline("token-classification", "prooflab-gec", {
        device: "wasm",
        dtype: "q8",
      });
      return async (sentence: string): Promise<Prediction[]> =>
        (await model(sentence)) as Prediction[];
    })().catch((error: unknown) => {
      classifier = undefined;
      throw error;
    });
  }
  return classifier;
}
function spans(
  sentence: string,
  base: number,
  tokens: Prediction[],
): ModelTokenPrediction[] {
  const out: ModelTokenPrediction[] = [];
  let cursor = 0;
  for (const token of tokens) {
    const part = token.word?.trim();
    if (!part) continue;
    const pos = sentence.indexOf(part, cursor);
    if (pos < 0) {
      // Never guess offsets: tokenization/Unicode mapping is not trustworthy.
      return [];
    }
    cursor = pos + part.length;
    if (!token.entity.startsWith("$REPLACE_")) continue;
    out.push({
      entity: token.entity,
      score: token.score,
      start: base + pos,
      end: base + pos + part.length,
    });
  }
  return out;
}
self.onmessage = async ({ data }: MessageEvent<Request>) => {
  try {
    if (data.text.length > 30_000) {
      throw Error(
        "Local ML currently supports documents up to 30,000 characters per check.",
      );
    }
    const model = await getModel();
    const segmenter = new Intl.Segmenter("en", { granularity: "sentence" });
    const proposals: ModelTokenPrediction[] = [];
    let checked = 0;
    for (const sentence of segmenter.segment(data.text)) {
      const fragment = sentence.segment;
      if (!fragment.trim() || fragment.length > 240 || fragment.length < 8)
        continue;
      if (++checked > 120) break;
      const predictions = await model(fragment);
      proposals.push(...spans(fragment, sentence.index, predictions));
    }
    const issues = safeMlIssues(
      data.text,
      proposals,
      data.revision,
      data.existing,
      data.words,
      data.ignoredWords,
    );
    self.postMessage({ id: data.id, revision: data.revision, issues, checked });
  } catch {
    // Do not log, persist, or transmit input text, model outputs, or model errors.
    self.postMessage({
      id: data.id,
      revision: data.revision,
      error:
        "Local ML is unavailable or could not load its same-origin model. Harper remains active.",
    });
  }
};
