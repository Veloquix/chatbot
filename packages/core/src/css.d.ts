// Lets the tests read the stylesheet as text (Vite's `?raw`).
declare module "*.css?raw" {
  const text: string;
  export default text;
}
