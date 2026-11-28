# ADR-041: Cross-Instance Realtime Architecture for Serverless AWS Amplify

## Status
Accepted

## Context
WRMS Pro is deployed on AWS Amplify Hosting using serverless Next.js SSR (AWS Lambda execution environments in `ap-southeast-2`). In a serverless container environment:
1. Individual Lambda execution environments do not share memory. An in-memory event emitter (such as the default `notificationBus`) only delivers events to clients connected to that exact same execution instance.
2. WebSockets (`next-ws`) require node server patching in `package.json` (`"prepare": "next-ws patch --yes"`), but clients connecting across distinct Lambda containers need a broadcast mechanism so workboard moves, job status updates, and timer clocks synchronize across all technician screens in the workshop.
3. In previous implementations, an event bus was implemented using local Node event streams. In WRMS Pro, we require a serverless-safe architecture that works seamlessly on AWS Amplify with automatic fallback.

## Decision
1. **Multi-Tier Event Transport**:
   - **Tier 1 (In-Process / WebSocket)**: Local in-memory `notificationBus` immediately fans out events to active websocket clients connected to the current node instance.
   - **Tier 2 (Database State Synchronization)**: Realtime updates write optimistic timestamps (`customStatusSince`, `updatedAt`, `clockedAt`) to PostgreSQL with tenant scoping.
   - **Tier 3 (Client SWR Polling / Invalidation)**: Client interfaces (Work Board, Service Record, Customer Portal) implement window-focus revalidation and interval polling (15-30s) as an automatic fallback when WebSockets are disconnected or running across distributed Lambda containers.
2. **PostgreSQL Event Storage & Realtime Activity Bus**:
   - Introduce `RealtimeActivity` model and `src/lib/realtime/bus.ts` to log lightweight ephemeral activity events scoped by `organizationId`.
   - Workboard and active technician queues subscribe to activity channels (`workboard:orgId`, `job:recId`) with cursor-based event replay.

## Consequences
- Guaranteed message delivery across disparate Lambda containers without requiring persistent redis infrastructure.
- Zero extra operational costs; completely multi-tenant isolated with PostgreSQL Row Level Security.
