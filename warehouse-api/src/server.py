from datetime import datetime, timezone

from fastapi import FastAPI, Response, status

from .database import is_database_healthy
from .transactions import router


application = FastAPI(
    title="InventoryPro8",
    description="Warehouse inventory management API",
    version="0.1.0",
)


@application.get("/health")
async def check_health(response: Response) -> dict:
    database_healthy = await is_database_healthy()

    if database_healthy:
        response.status_code = status.HTTP_200_OK
    else:
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE

    return {
        "service": "InventoryPro8",
        "status": "healthy" if database_healthy else "unhealthy",
        "database": "connected" if database_healthy else "unavailable",
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }

application.include_router(router)
