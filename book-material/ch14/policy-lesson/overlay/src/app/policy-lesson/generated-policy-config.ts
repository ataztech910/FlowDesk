// Generated from inputs by tools/generate.mjs. Do not edit.
export const policyConfig = {
  "cache": {
    "method": "GET",
    "pattern": "GET /api/*",
    "ttlMs": 30000,
    "allowedPaths": [
      "/api/tasks"
    ],
    "maxEntries": 32,
    "origin": "http://localhost"
  },
  "auth": {
    "route": "/tasks",
    "fallback": "/",
    "roles": []
  },
  "throttle": {
    "windowMs": 750,
    "tool": "task_ingest",
    "leading": true,
    "trailing": false
  }
} as const;
export const operatorPolicyConfig = {
  "cache": {
    "method": "GET",
    "pattern": "GET /api/*",
    "ttlMs": 30000,
    "allowedPaths": [
      "/api/tasks"
    ],
    "maxEntries": 32,
    "origin": "http://localhost"
  },
  "auth": {
    "route": "/tasks",
    "fallback": "/",
    "roles": [
      "operator"
    ]
  },
  "throttle": {
    "windowMs": 750,
    "tool": "task_ingest",
    "leading": true,
    "trailing": false
  }
} as const;
