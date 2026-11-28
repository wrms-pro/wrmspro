# ADR-038: 6-Stage Work Order Lifecycle Architecture (Superseded by ADR-039)

## Status
Superseded by [ADR-039: Work Order Stage Architecture, Custom Status Inheritance, and Lifecycle Invariants](ADR-039-work-order-stages-and-custom-statuses.md)

## Historical Summary
This document originally explored mapping external 6-stage models to WRMS Pro. The architecture was fully reconciled and ratified in ADR-039, which preserves the native 7-status transition machine as the source of truth, nests custom workshop statuses under 3 macro stages (`pending`, `in-progress`, `completed`), and enforces stage-level transition inheritance and portal/queue separation.
