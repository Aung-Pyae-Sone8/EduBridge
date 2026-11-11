import argparse
import os

import uvicorn
from dotenv import load_dotenv


def main() -> None:
    load_dotenv(".env")
    parser = argparse.ArgumentParser(description="Run the EduBridge recommendation service.")
    parser.add_argument("--reload", action="store_true")
    args = parser.parse_args()
    uvicorn.run(
        "edubridge_recommendations.app:app",
        host=os.getenv("RECOMMENDATION_HOST", "127.0.0.1"),
        port=int(os.getenv("RECOMMENDATION_PORT", "8000")),
        log_level=os.getenv("RECOMMENDATION_LOG_LEVEL", "info"),
        reload=args.reload,
    )


if __name__ == "__main__":
    main()
