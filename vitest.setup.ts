// Tests never reach the real catalogs. One that needs an answer stubs fetch itself.
globalThis.fetch = async (input) => {
  throw new Error(`Tests cannot reach the network: ${input instanceof Request ? input.url : input}`)
}
