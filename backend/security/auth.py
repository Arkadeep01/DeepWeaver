"""Explicit local development, bearer-token, or external JWT access-token authentication."""
import hashlib
import os
import secrets
from urllib.parse import urlsplit

from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer


def _https_url(value, name):
    p = urlsplit(value)
    if p.scheme != "https" or not p.hostname or p.username or p.password or p.fragment:
        raise RuntimeError(f"{name} must be a configured HTTPS URL")
    return value


def _unauthorized():
    return HTTPException(status_code=401, detail="Invalid or missing API token",
                         headers={"WWW-Authenticate": "Bearer"})


def build_auth():
    """Return dependency and startup validator for static, DB-backed, or JWT bearer auth."""
    mode = os.getenv("DEEPWEAVER_AUTH_MODE", "local").strip().lower()
    environment = os.getenv("DEEPWEAVER_ENV", "development").strip().lower()
    if mode not in {"local", "jwt", "bearer"}:
        raise RuntimeError("DEEPWEAVER_AUTH_MODE must be local, bearer, or jwt")
    if environment == "production" and mode not in {"jwt", "bearer"}:
        raise RuntimeError("Production requires JWT or bearer authentication")
    bearer = HTTPBearer(auto_error=False, scheme_name="DeepWeaverBearer")
    local_token = os.getenv("DEEPWEAVER_API_TOKEN", "")
    local_owner = os.getenv("DEEPWEAVER_OWNER_ID", "local-user").strip()
    jwt_client = None
    if mode == "jwt":
        import jwt
        issuer = _https_url(os.getenv("DEEPWEAVER_JWT_ISSUER", ""), "JWT issuer")
        jwks_url = _https_url(os.getenv("DEEPWEAVER_JWKS_URL", ""), "JWKS URL")
        audience = os.getenv("DEEPWEAVER_JWT_AUDIENCE", "").strip()
        scope = os.getenv("DEEPWEAVER_JWT_SCOPE", "deepweaver:access").strip()
        if not audience or not scope:
            raise RuntimeError("JWT audience and API scope are required")
        jwt_client = jwt.PyJWKClient(jwks_url, cache_jwk_set=True, lifespan=300, timeout=5)

    def validate_startup():
        if mode == "local" and not (len(local_token) >= 32 and local_owner):
            raise RuntimeError("Configure local API token (32+ characters) and owner")
        if mode == "bearer" and local_token and (len(local_token) < 32 or not local_owner):
            raise RuntimeError("Configured static owner token must be 32+ characters with owner")

    def _resolve_db_owner(token: str):
        from backend.repositories.token_repository import resolve_active_owner
        return resolve_active_owner(token)

    def current_user(credentials: HTTPAuthorizationCredentials | None = Depends(bearer)):
        if credentials is None or credentials.scheme.lower() != "bearer":
            raise _unauthorized()
        token = credentials.credentials
        if not token or len(token) > 4096:
            raise _unauthorized()
        if mode in {"local", "bearer"}:
            if local_token and secrets.compare_digest(token.encode(), local_token.encode()):
                if not local_owner:
                    raise _unauthorized()
                return local_owner
            owner = _resolve_db_owner(token)
            if owner:
                return owner
            raise _unauthorized()
        try:
            header = jwt.get_unverified_header(token)
            if header.get("alg") != "RS256" or not isinstance(header.get("kid"), str) or not header["kid"]:
                raise _unauthorized()
            key = jwt_client.get_signing_key_from_jwt(token)
            claims = jwt.decode(
                token, key.key, algorithms=["RS256"], issuer=issuer, audience=audience,
                options={"require": ["exp", "iat", "iss", "aud", "sub"]},
            )
            sub = claims.get("sub")
            if not isinstance(sub, str) or not sub.strip() or len(sub) > 1024:
                raise _unauthorized()
            scopes = claims.get("scope", "")
            if not isinstance(scopes, str) or scope not in scopes.split():
                raise HTTPException(status_code=403, detail="Required API scope missing")
            # Stable owner identity from a verified issuer/sub; no client user ID.
            return "jwt:" + hashlib.sha256((issuer + "\0" + sub).encode()).hexdigest()
        except jwt.exceptions.PyJWKClientConnectionError:
            raise HTTPException(status_code=503, detail="Identity provider unavailable") from None
        except (jwt.exceptions.PyJWTError, ValueError, TypeError):
            raise _unauthorized() from None

    return current_user, validate_startup
