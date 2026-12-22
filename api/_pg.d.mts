/** Types for _pg.mjs: the part of neon()'s tagged template that the code uses. */
export type Row = Record<string, any>;
export interface SqlQuery extends Promise<Row[]> {
  readonly text: string;
  readonly params: unknown[];
}
export interface TransactionOptions {
  isolationLevel?: 'ReadUncommitted' | 'ReadCommitted' | 'RepeatableRead' | 'Serializable';
  readOnly?: boolean;
}
export interface Sql {
  (strings: TemplateStringsArray, ...values: unknown[]): SqlQuery;
  query(text: string, params?: unknown[]): Promise<Row[]>;
  transaction(queries: Promise<Row[]>[], opts?: TransactionOptions): Promise<any[][]>;
  end?(): Promise<void>;
}
export function tls(url: string, ca?: string): { connectionString: string; ssl?: { ca: string; rejectUnauthorized: true; checkServerIdentity?: () => undefined } };
export function compose(strings: TemplateStringsArray | readonly string[], values: unknown[]): { text: string; params: unknown[] };
export function pgSql(url: string, options?: { max?: number }): Sql;
