type Row = { _id: string } & Record<string, unknown>;
type Match = [field: string, value: unknown];
type Range = (q: { eq: (field: string, value: unknown) => Match }) => Match;

export type ConvexHandler = (ctx: unknown, args: Record<string, unknown>) => Promise<unknown>;

/** The handler of a Convex function when its builder is mocked to return its definition. */
export const handlerOf = (fn: unknown) => (fn as { handler: ConvexHandler }).handler;

/** In-memory tables behind the part of ctx.db that the event functions use. */
export class ConvexTables {
  rows: Record<string, Row[]> = {};
  private inserted = 0;

  table(name: string): Row[] {
    this.rows[name] ??= [];
    return this.rows[name];
  }

  find(id: unknown): Row | undefined {
    return Object.values(this.rows)
      .flat()
      .find((row) => row._id === id);
  }

  db = {
    get: async (id: string) => {
      const row = this.find(id);
      return row ? { ...row } : null;
    },
    insert: async (table: string, row: object) => {
      this.inserted += 1;
      const _id = `${table}:${this.inserted}`;
      this.table(table).push({ ...row, _id });
      return _id;
    },
    patch: async (id: string, patch: object) => {
      Object.assign(this.find(id) as Row, patch);
    },
    delete: async (id: string) => {
      for (const table of Object.keys(this.rows)) {
        this.rows[table] = this.rows[table].filter((row) => row._id !== id);
      }
    },
    query: (table: string) => {
      const read = (match?: Match) => {
        const matching = () =>
          this.table(table)
            .filter((row) => !match || row[match[0]] === match[1])
            .map((row) => ({ ...row }));
        return {
          collect: async () => matching(),
          first: async () => matching()[0] ?? null,
        };
      };
      return {
        ...read(),
        withIndex: (_index: string, range?: Range) =>
          read(range?.({ eq: (field, value) => [field, value] })),
      };
    },
  };
}
