import asyncio

from httpx import ASGITransport, AsyncClient

from edubridge_recommendations.app import app


def test_health() -> None:
    async def request_health():
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://testserver"
        ) as client:
            return await client.get("/health")

    response = asyncio.run(request_health())
    assert response.status_code == 200
    assert response.headers["cache-control"] == "no-store"
    assert response.json() == {"status": "ok", "service": "recommendation-service"}
