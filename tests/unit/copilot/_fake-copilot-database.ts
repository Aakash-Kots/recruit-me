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

/** A fake database and the queries it has answered, in call order. */
export type FakeCopilotDatabase = {
  database: DbOrTransaction;
  queries: RecordedCopilotQuery[];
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

// Drizzle's builder is a chain ending in an await, so the fake is one thenable that
// records each clause and resolves to the rows staged for the table it selected from.
/** A stand-in for `select()...` chains that answers each table with staged rows. */
export function fakeCopilotDatabase(
  rowsByTable: ReadonlyMap<unknown, unknown[]>,
): FakeCopilotDatabase {
  const queries: RecordedCopilotQuery[] = [];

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
        Promise.resolve(rowsByTable.get(query.from) ?? []).then(resolve, reject),
    };
    return builder;
  }

  return { database: { select } as unknown as DbOrTransaction, queries };
}

/** Render a recorded `where` to SQL text and params. */
export function renderCondition(condition: SQL | undefined): RenderedCondition {
  if (condition === undefined) throw new Error("expected a where clause");
  const { sql, params } = new PgDialect().sqlToQuery(condition);
  return { sql, params };
}
