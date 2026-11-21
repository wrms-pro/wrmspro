# Contributing to WRMS Pro

Thank you for contributing to WRMS Pro, the enterprise automotive workshop management platform.

---

## 1. Code Standards & Architecture
- **Framework**: Next.js 16 (App Router), React 19, TypeScript 5.
- **Styling**: Tailwind CSS 4 with shadcn/ui and semantic OKLCH color tokens.
- **Linter & Formatter**: Biome. We do not use Prettier or ESLint. Run `npm run check` or `npm run check:fix`.
- **Database & Multi-Tenancy**: Prisma 7 with PostgreSQL adapter. All tenant queries must enforce `organizationId` scoping (ADR-001 & ADR-013).
- **Financial Calculations**: Integer cents only with exact Australian 10% GST compliance (ADR-010).

---

## 2. Development Setup
1. Clone the repository:
   ```bash
   git clone https://github.com/wrms-pro/wrmspro.git
   cd wrms-pro
   ```
2. Install dependencies:
   ```bash
   npm ci
   ```
3. Prepare database and environment:
   ```bash
   cp .env.example .env
   npx prisma generate
   ```
4. Start development server:
   ```bash
   npm run dev
   ```

---

## 3. Pull Request Requirements
Before submitting a PR:
1. Ensure all quality gates pass:
   - `npm run check:env`
   - `npm run check`
   - `npm run typecheck`
   - `npm test`
   - `npm run check:tenancy`
   - `npm run check:network-in-tx`
   - `npm run check:deps`
   - `npm run build`
2. No direct commits to `main`. Create a feature branch: `feat/<feature-name>` or `fix/<bug-name>`.
3. Include clear commit messages following Conventional Commits (`feat:`, `fix:`, `chore:`, `test:`).
4. Include test coverage for all new actions and mutations.
