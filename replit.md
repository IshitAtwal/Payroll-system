# Workspace

## Overview

pnpm workspace monorepo using TypeScript. Each package manages its own dependencies.

## Stack

- **Monorepo tool**: pnpm workspaces
- **Node.js version**: 24
- **Package manager**: pnpm
- **TypeScript version**: 5.9
- **API framework**: Express 5
- **Database**: PostgreSQL + Drizzle ORM
- **Validation**: Zod (`zod/v4`), `drizzle-zod`
- **API codegen**: Orval (from OpenAPI spec)
- **Build**: esbuild (CJS bundle)
- **Frontend**: React + Vite + Tailwind CSS + shadcn/ui + wouter

## Applications

### Auto Payroll (`artifacts/auto-payroll`)
A full-stack HR and payroll management system.
- **Frontend**: React + Vite, served at `/`
- **Backend**: Express API server at `/api`
- **Auth**: Cookie-based session (username: `admin`, password: `admin123`)
- **Features**: Employees, Attendance tracking, Payroll generation, Payslips, Dashboard

## Database Schema

- `users` — admin accounts (default: admin/admin123)
- `employees` — employee records with salary info
- `attendance` — daily attendance records per employee
- `payroll` — monthly payroll records with salary calculations

## Key Commands

- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- `pnpm --filter @workspace/api-server run dev` — run API server locally

See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details.
