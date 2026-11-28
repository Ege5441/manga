import {copyFile,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
const deps=join(root,'node_modules');
const folder=join(root,'public','ocr');
await mkdir(folder,{recursive:true});
const files={
  'tesseract.min.js':'tesseract.js/dist/tesseract.min.js',
  'worker.min.js':'tesseract.js/dist/worker.min.js',
  'tesseract-core-lstm.wasm.js':'tesseract.js-core/tesseract-core-lstm.wasm.js',
  'tesseract-core-simd-lstm.wasm.js':'tesseract.js-core/tesseract-core-simd-lstm.wasm.js',
  'eng.traineddata.gz':'@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz',
  'tesseract-license.txt':'tesseract.js/dist/tesseract.min.js.LICENSE.txt',
  'worker-license.txt':'tesseract.js/dist/worker.min.js.LICENSE.txt',
  'core-license.txt':'tesseract.js-core/LICENSE'
};
await Promise.all(Object.entries(files).map(([name,source])=>copyFile(join(deps,source),join(folder,name))));
