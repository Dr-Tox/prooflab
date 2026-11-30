# Third-party notices

ProofLab bundles Harper (`harper.js` 3.0.0), an on-device grammar checker by Elijah Potter and the Harper contributors, maintained in https://github.com/automattic/harper. Harper's package is licensed under Apache License 2.0. Its unmodified license is included in `LICENSES/Harper-Apache-2.0.txt`. ProofLab integrates Harper through its public JavaScript API and does not modify the packaged WebAssembly binary.

React/React DOM, Vite, Tailwind CSS, idb, Workbox, and their transitive dependencies retain their respective licenses in the npm packages. The lockfile records exact resolved versions. Development test tools include Vitest, Playwright, fake-indexeddb, TypeScript, and Prettier. Run `npm ls --all` to inspect the dependency graph.

Harper API/license verification uses the published package metadata, LICENSE, and `dist/*.d.ts`. Upstream documentation: https://writewithharper.com/docs/harperjs/introduction . No upstream documentation or external resources are fetched at application runtime.

The build generates `public/licenses/THIRD_PARTY_LICENSES.txt` from installed package licenses and includes it in the deployed static site and offline cache. `scripts/licenses.mjs` runs locally without network access.

## Optional GECToR local ML experiment (v3.2 beta)

The optional model is based on [Meyssa/gector-base-2020](https://huggingface.co/Meyssa/gector-base-2020), which lists the model and ONNX conversion as Apache-2.0; original GECToR research by Omelianchuk et al. and implementation attributed to Grammarly. It is downloaded by the GitHub Actions build from a pinned repository revision and served as static same-origin assets. Model provenance and training-data restrictions must be reviewed before declaring the experiment suitable for broad commercial redistribution. No model weights are committed to the ProofLab Git repository.

[Transformers.js](https://github.com/huggingface/transformers.js) and its ONNX Runtime dependency run the model in the browser and are installed through a pinned npm lockfile. Distribute third-party license notices as required by their respective licenses.
