"""Runs only the Trackers API, without PostgreSQL or Redis.

From apps/api:  python -m uvicorn --app-dir src trackers_server:app --port 8000
The full app (main.py) serves the same routes.
"""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from config.settings import get_settings
from routes.trackers import router

app = FastAPI(title="Sentinel Trackers")
app.add_middleware(
    CORSMiddleware,
    allow_origins=get_settings().CORS_ORIGINS,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)
app.include_router(router, prefix="/trackers", tags=["Trackers"])
