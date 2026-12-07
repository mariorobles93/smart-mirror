# Contracts

models.ts (CT-1), services.ts (CT-2), openapi.yaml (CT-3), remote.ts (CT-4).
Rules for change (CT-6): contracts change first, in their own commit, additively only within v1.
Both the app and the proxy type-check against this folder; CI validates proxy responses against openapi.yaml.
