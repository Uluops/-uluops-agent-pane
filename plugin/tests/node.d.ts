// The core's declarations name Node's environment type, which a hooks module has no types for (`sessions.d.ts`). With it
// named here, `tsc -p plugin` checks every declaration file, `../types/index.d.ts` included: skipped, a misspelled type
// there was `any` without a word (ship run #75).
declare namespace NodeJS {
  interface ProcessEnv {
    readonly [name: string]: string | undefined
  }
}
