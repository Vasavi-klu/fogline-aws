"""FastAPI application. Deployed to Lambda via Mangum (see lambda_handler.py); run locally with uvicorn."""
from __future__ import annotations

import logging

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .api.errors import install_error_handlers
from .api.routes import router
from .config import get_settings
from .utils import redact

MAX_BODY_BYTES = 32 * 1024


class RedactingFilter(logging.Filter):
    def filter(self, record: logging.LogRecord) -> bool:
        try:
            record.msg = redact(record.getMessage())
            record.args = ()
        except Exception:
            pass
        return True


def create_app() -> FastAPI:
    s = get_settings()
    logging.basicConfig(level=s.log_level)
    for h in logging.getLogger().handlers:
        h.addFilter(RedactingFilter())
    app = FastAPI(title="FogLine API", version="1.0.0", docs_url="/docs" if s.app_env == "dev" else None,
                  redoc_url=None, openapi_url="/openapi.json" if s.app_env == "dev" else None)
    app.add_middleware(CORSMiddleware, allow_origins=list(s.allowed_origins), allow_credentials=False,
                       allow_methods=["GET", "POST", "OPTIONS"],
                       allow_headers=["Content-Type", "X-Trip-Token", "X-Admin-Key"], max_age=600)

    @app.middleware("http")
    async def limit_body(request: Request, call_next):
        cl = request.headers.get("content-length")
        if cl and cl.isdigit() and int(cl) > MAX_BODY_BYTES:
            return JSONResponse(status_code=413, content={"error": {"code": "payload_too_large",
                                                                   "message": "Request body too large"}})
        return await call_next(request)

    install_error_handlers(app)
    app.include_router(router)
    return app


app = create_app()
