"""Public auth routes for dynamic bearer token generation."""
from fastapi import APIRouter, Request, Response, status

from backend.repositories.token_repository import generate_token_record
from backend.security.limits import enforce_token_generation_limit

router = APIRouter(prefix="/api/auth", tags=["Authentication"])


@router.post("/generate-token", status_code=status.HTTP_201_CREATED)
def generate_token(request: Request, response: Response):
    response.headers["Cache-Control"] = "no-store"
    enforce_token_generation_limit(request)
    return generate_token_record()
