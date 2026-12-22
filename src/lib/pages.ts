import "server-only";

/** 자료가 아무리 많아도 빠뜨리지 않게 id 순서로 나눠서 끝까지 읽는다 (한 번에 메모리에 올리는 양을 묶는다) */
export async function* inPages<T extends { id: string }>(fetch: (q: { take: number; orderBy: { id: "asc" }; cursor?: { id: string }; skip?: number }) => Promise<T[]>, size = 1000) {
  let last: string | null = null;
  for (;;) {
    const rows: T[] = await fetch({ take: size, orderBy: { id: "asc" }, ...(last ? { cursor: { id: last }, skip: 1 } : {}) });
    if (rows.length) yield rows;
    if (rows.length < size) return;
    last = rows[rows.length - 1].id;
  }
}

export async function readAll<T extends { id: string }>(fetch: Parameters<typeof inPages<T>>[0], size?: number) {
  const out: T[] = [];
  for await (const rows of inPages(fetch, size)) out.push(...rows);
  return out;
}
