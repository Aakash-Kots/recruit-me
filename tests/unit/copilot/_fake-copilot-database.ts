import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import type { DbOrTransaction } from "@/server/db/client";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** One `select` chain the fake saw: the table it read and the clauses it carried. */
export type RecordedCopilotQuery = {
  from: unknown;
  joins: unknown[];
  where: SQL | undefined;
  limit: number | undefined;
};

/** One `insert` the fake saw: the table and the values written. */
export type RecordedCopilotInsert = {
  table: unknown;
  values: Record<string, unknown>;
};

/** One `update` the fake saw: the table, the columns set and the condition. */
export type RecordedCopilotUpdate = {
  table: unknown;
  set: Record<string, unknown>;
  where: SQL | undefined;
};

// A function answers a table read by more than one query shape, told apart by its joins.
/** The rows a table answers every read with, or a function choosing them per query. */
export type StagedCopilotRows =
  | unknown[]
  | ((query: RecordedCopilotQuery) => unknown[]);

/** Rows staged for reads, and what each `update ... returning` answers, in call order. */
export type FakeCopilotDatabaseInput = {
  rowsByTable: ReadonlyMap<unknown, StagedCopilotRows>;
  /** Consumed one per update; an update past the end returns its `set` as one row. */
  updateResults?: unknown[][];
};

/** A fake database and the queries and writes it has answered, in call order. */
export type FakeCopilotDatabase = {
  database: DbOrTransaction;
  queries: RecordedCopilotQuery[];
  inserts: RecordedCopilotInsert[];
  updates: RecordedCopilotUpdate[];
  /** How many transactions were opened. */
  transactions: number;
  /** How many transactions ended by throwing, which a real database would roll back. */
  failedTransactions: number;
};

/** The SQL text and bound params of a recorded `where`, for asserting on scoping. */
export type RenderedCondition = {
  sql: string;
  params: unknown[];
};

type QueryBuilder = PromiseLike<unknown[]> & Record<string, unknown>;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The staged rows a recorded query resolves to. */
function stagedRowsFor(
  rowsByTable: ReadonlyMap<unknown, StagedCopilotRows>,
  query: RecordedCopilotQuery,
): unknown[] {
  const staged = rowsByTable.get(query.from) ?? [];
  return typeof staged === "function" ? staged(query) : staged;
}

// Drizzle's builder is a chain ending in an await, so the fake is one thenable that
// records each clause and resolves to the rows staged for the table it selected from.
/** A stand-in for drizzle chains that answers reads with staged rows and records writes. */
export function fakeCopilotDatabase(
  input: ReadonlyMap<unknown, StagedCopilotRows> | FakeCopilotDatabaseInput,
): FakeCopilotDatabase {
  const { rowsByTable, updateResults = [] }: FakeCopilotDatabaseInput =
    "rowsByTable" in input ? input : { rowsByTable: input };
  const queries: RecordedCopilotQuery[] = [];
  const inserts: RecordedCopilotInsert[] = [];
  const updates: RecordedCopilotUpdate[] = [];
  const pendingUpdateResults = [...updateResults];
  const fake: FakeCopilotDatabase = {
    database: {} as DbOrTransaction,
    queries,
    inserts,
    updates,
    transactions: 0,
    failedTransactions: 0,
  };

  function select(): QueryBuilder {
    const query: RecordedCopilotQuery = {
      from: undefined,
      joins: [],
      where: undefined,
      limit: undefined,
    };
    const builder: QueryBuilder = {
      from: (table: unknown) => {
        query.from = table;
        queries.push(query);
        return builder;
      },
      innerJoin: (table: unknown) => {
        query.joins.push(table);
        return builder;
      },
      leftJoin: (table: unknown) => {
        query.joins.push(table);
        return builder;
      },
      where: (condition: SQL | undefined) => {
        query.where = condition;
        return builder;
      },
      limit: (value: number) => {
        query.limit = value;
        return builder;
      },
      groupBy: () => builder,
      orderBy: () => builder,
      offset: () => builder,
      then: (resolve, reject) =>
        Promise.resolve(stagedRowsFor(rowsByTable, query)).then(resolve, reject),
    };
    return builder;
  }

  function insert(table: unknown): QueryBuilder {
    const write: RecordedCopilotInsert = { table, values: {} };
    const builder: QueryBuilder = {
      values: (values: Record<string, unknown>) => {
        write.values = values;
        inserts.push(write);
        return builder;
      },
      returning: () => builder,
      then: (resolve, reject) =>
        Promise.resolve([{ id: `inserted_${inserts.length}`, ...write.values }]).then(
          resolve,
          reject,
        ),
    };
    return builder;
  }

  function update(table: unknown): QueryBuilder {
    const write: RecordedCopilotUpdate = { table, set: {}, where: undefined };
    updates.push(write);
    const builder: QueryBuilder = {
      set: (values: Record<string, unknown>) => {
        write.set = values;
        return builder;
      },
      where: (condition: SQL | undefined) => {
        write.where = condition;
        return builder;
      },
      returning: () => builder,
      then: (resolve, reject) =>
        Promise.resolve(pendingUpdateResults.shift() ?? [write.set]).then(
          resolve,
          reject,
        ),
    };
    return builder;
  }

  async function transaction<T>(
    run: (database: DbOrTransaction) => Promise<T>,
  ): Promise<T> {
    fake.transactions += 1;
    try {
      return await run(fake.database);
    } catch (error: unknown) {
      fake.failedTransactions += 1;
      throw error;
    }
  }

  fake.database = {
    select,
    insert,
    update,
    transaction,
  } as unknown as DbOrTransaction;
  return fake;
}

/** Render a recorded `where` to SQL text and params. */
export function renderCondition(condition: SQL | undefined): RenderedCondition {
  if (condition === undefined) throw new Error("expected a where clause");
  const { sql, params } = new PgDialect().sqlToQuery(condition);
  return { sql, params };
}
