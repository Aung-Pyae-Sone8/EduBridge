from fastapi import FastAPI, Response

app = FastAPI(title="EduBridge Recommendations", version="0.0.0")


@app.get("/health")
def health(response: Response) -> dict[str, str]:
    response.headers["Cache-Control"] = "no-store"
    return {"status": "ok", "service": "recommendation-service"}
