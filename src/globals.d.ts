// Filled in by build.mjs.
declare const __CLIENT_ID__: string;
declare const __CLIENT_SECRET__: string;

declare module '*.css' {
  const text: string;
  export default text;
}
