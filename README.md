# QueryLab

A browser-native SQLite workbench for writing and executing SQL, exploring relational databases, and exporting results. Built in React and TypeScript; the database executes locally using SQLite compiled to WebAssembly.

**Live application:** https://querylab-workbench.vercel.app

## Features

- Real SQLite SQL execution, including joins, CTEs, window functions, DDL and DML
- CodeMirror editor with SQL syntax highlighting, schema-aware completion, selectable query tabs and Ctrl/Cmd + Enter execution
- Dedicated Web Worker for non-blocking query execution and cancellation
- Five interrelated commerce tables, a view, and six example queries
- Schema explorer, result sets, sortable/filterable grid and bar chart visualization
- Import SQLite 3 files up to 20 MB; export SQLite databases and CSV results
- Local query history and mobile-responsive interface

## Architecture

```
React / TypeScript UI
       │ typed request / response messages
       ▼
Dedicated Web Worker
       │
       ▼
sql.js (SQLite + WebAssembly)
       │
       ▼
In-memory relational database
```

The React UI owns query tabs, browsing state and rendering. The worker owns SQL execution, schema introspection and database import/export. No data is uploaded to a backend service. Database changes live in memory until exported, while query history is stored locally in the browser.

## Run locally

```bash
npm ci
npm run dev
npm test
npm run build
```

Node.js 22+ is recommended. Vercel is linked to the main branch and runs `npm test && npm run build` before publishing to `dist`. No paid database or API key is required.

## Constraints

Query result display is capped at 500 rows per result set; SQLite executes the full query. Cancelling a long-running query terminates the worker and restores the original sample or imported database. Multi-statement SQL follows SQLite semantics: prior statements may complete before a later error. Imported files are restricted to SQLite 3 databases under 20 MB. Result export includes displayed rows only and protects CSV cells from spreadsheet-formula injection.

## Tech stack

React, TypeScript, Vite, CodeMirror 6, sql.js, SQLite, WebAssembly, Web Workers, Lucide, Vitest, Vercel.
