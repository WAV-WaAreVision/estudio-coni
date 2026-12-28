/** What supabase-js answers when the database refuses. Its `details` can quote the whole row: a text or a name in it. */
const esErrorDeLaBase = (error: unknown): error is { code: string; message: string; details: unknown } =>
  typeof error === "object" &&
  error !== null &&
  "details" in error &&
  "code" in error &&
  typeof error.code === "string" &&
  "message" in error &&
  typeof error.message === "string"

/**
 * An error as the log may keep it: of a database error, here or as a cause, only its code and its message. With an
 * empty code supabase-js never reached the database: its `details` hold the network cause and no row.
 */
export function paraElRegistro(error: unknown): unknown {
  if (esErrorDeLaBase(error)) {
    const { code, message, details } = error
    return code === "" ? { code, message, details } : { code, message }
  }
  if (!(error instanceof Error) || error.cause === undefined) return error
  const cause = paraElRegistro(error.cause)
  if (cause === error.cause) return error
  const { name, stack } = error
  return Object.assign(new Error(error.message), error, { name, stack, cause })
}
