// Synthetic-only, disposable model-compatibility probe. No manuscript data.
import { env, pipeline } from "@huggingface/transformers";
env.allowLocalModels = false;
const model = "Meyssa/gector-base-2020";
const pipe = await pipeline("token-classification", model, { device: "cpu", dtype: "q8" });
for (const sample of [
  "The samples was analyzed by ELISA.",
  "The results indicates toxicity.",
  "The mice were exposed at1.0 mg/kg.",
  "TNF-α was measured at 2.0 mg/L."
]) {
  const result = await pipe(sample);
  console.log(JSON.stringify({ sample, result: result.slice(0, 15) }));
}
