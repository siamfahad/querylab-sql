import {beforeAll,describe,expect,it} from 'vitest'
import initSqlJs,{type SqlJsStatic} from 'sql.js'
import {createSample,EXAMPLES} from '../src/sample'
import {execute,isSQLite,quoteIdentifier,readSchema,resultToCsv,MAX_ROWS} from '../src/database'
let SQL:SqlJsStatic
beforeAll(async()=>{SQL=await initSqlJs()})
describe('SQLite query engine',()=>{
  it('seeds five related tables and one view',()=>{const db=createSample(SQL);expect(readSchema(db).map(t=>t.name)).toContain('order_totals');expect(readSchema(db)).toHaveLength(6);expect(execute(db,'SELECT COUNT(*) AS n FROM orders').sets[0]?.values[0]).toEqual([84]);db.close()})
  it('runs every example against the real database',()=>{const db=createSample(SQL);for(const example of EXAMPLES)expect(execute(db,example.sql).sets[0]!.rowCount).toBeGreaterThan(0);db.close()})
  it('executes DDL and DML with updated schema',()=>{const db=createSample(SQL);execute(db,'CREATE TABLE notes(id INTEGER PRIMARY KEY, body TEXT); INSERT INTO notes VALUES (1,\'test\')');expect(readSchema(db).some(t=>t.name==='notes')).toBe(true);expect(execute(db,'SELECT body FROM notes').sets[0]?.values).toEqual([['test']]);db.close()})
  it('supports multiple result sets and caps displayed rows',()=>{const db=createSample(SQL);const r=execute(db,'SELECT 1; SELECT 2; WITH RECURSIVE n(x) AS (SELECT 1 UNION ALL SELECT x+1 FROM n WHERE x<600) SELECT * FROM n;');expect(r.sets.length).toBe(3);expect(r.sets[2]?.rowCount).toBe(600);expect(r.sets[2]?.values.length).toBe(MAX_ROWS);db.close()})
  it('rejects malformed SQL and verifies exported SQLite database',()=>{const db=createSample(SQL);expect(()=>execute(db,'SELEC x')).toThrow();expect(isSQLite(db.export())).toBe(true);expect(isSQLite(new Uint8Array(100))).toBe(false);db.close()})
  it('protects CSV formula cells and quotes text',()=>{const csv=resultToCsv({columns:['name','count'],values:[['=SUM(1,2)',2],['a"b',3]],rowCount:2});expect(csv).toContain('"\'=SUM(1,2)"');expect(csv).toContain('"a""b"');expect(quoteIdentifier('a"b')).toBe('"a""b"')})
})
