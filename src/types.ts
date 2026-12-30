export type SqlCell = string | number | null | Uint8Array
export interface Column { name: string; type: string; notnull: boolean; primary: boolean }
export interface TableInfo { name: string; kind: 'table' | 'view'; columns: Column[]; sql: string }
export interface QueryResult { columns: string[]; values: SqlCell[][]; rowCount: number }
export interface RunResult { sets: QueryResult[]; duration: number; changes: number; schema: TableInfo[] }
export interface HistoryEntry { id: string; sql: string; date: string; duration: number; ok: boolean }
export interface QueryTab { id:string; name:string; sql:string }
export type EngineRequest = {id:number;type:'init'|'reset'|'export'} | {id:number;type:'run';sql:string} | {id:number;type:'import';bytes:Uint8Array}
export type EngineResponse =
  | {id:number;type:'ready';schema:TableInfo[]}
  | {id:number;type:'result';data:RunResult}
  | {id:number;type:'export';bytes:Uint8Array}
  | {id:number;type:'error';message:string;schema?:TableInfo[]}
