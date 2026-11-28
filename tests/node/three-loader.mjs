const STUB = new URL('./three-stub.mjs', import.meta.url).href;
const ADDONS = new URL('./three-addons-stub.mjs', import.meta.url).href;
export async function resolve(specifier, context, next) {
  if (specifier === 'three') return { url: STUB, shortCircuit: true };
  if (specifier.startsWith('three/addons/')) return { url: ADDONS, shortCircuit: true };
  return next(specifier, context);
}
