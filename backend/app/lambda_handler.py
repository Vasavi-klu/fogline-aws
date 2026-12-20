"""API Gateway (HTTP API) -> Lambda entry point."""
from mangum import Mangum

from .main import app

handler = Mangum(app, lifespan="off")
