// Vite's ?raw text imports, for the crafting fixtures in the main-process type config.
declare module '*.txt?raw' {
  const text: string
  export default text
}
