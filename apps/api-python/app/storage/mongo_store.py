from __future__ import annotations

"""
MongoDB AtsStore placeholder for the upcoming MongoDB integration step.
Designed for Motor (AsyncIOMotorClient) with collections:
  - jobs, board_sessions, posting_runs, fill_telemetry, candidates, email_imports
"""


class MongoNotConfiguredError(RuntimeError):
    pass
