// Ambient declaration for the world-atlas topojson asset.
// Typed as `unknown` so TypeScript doesn't deep-infer the large JSON;
// the import is narrowed via topojson's own parameter types at the call site.
declare module 'world-atlas/countries-110m.json' {
  const value: unknown;
  export default value;
}
