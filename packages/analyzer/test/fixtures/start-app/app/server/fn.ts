export const saveNote = createServerFn().handler(async () => {
  return { ok: true };
});

function createServerFn() {
  return {
    handler(fn: () => Promise<{ ok: boolean }>) {
      return fn;
    },
  };
}
