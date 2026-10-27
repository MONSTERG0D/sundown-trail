// Maps the bare 'three' import to a tiny stub so pure engine logic can be unit-tested in Node without a GPU or network.
import { register } from 'node:module';
register('./three-loader.mjs', import.meta.url);
