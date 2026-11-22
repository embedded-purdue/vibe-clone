# =============================================================================
# main.py — Entry Point for the Document Ingestion API
# =============================================================================

# Import FastAPI — this is the web framework we use to build our API.
# Think of it like a toolbox that makes it easy to create web endpoints.
from fastapi import FastAPI

# Import uvicorn — this is the actual web server that listens for requests.
# FastAPI defines HOW to respond; uvicorn is what actually runs and listens.
import uvicorn

# Import the `router` object we defined in routes/upload.py.
# This brings in all the endpoints defined in that file so we can register them.
from routes.upload import router as upload_router

# Create an instance of the FastAPI application.
# This `app` object is the core of our API — all endpoints are attached to it.
app = FastAPI()

# Register the upload router with the main app.
# `prefix="/api"` means every route in the router gets "/api" added to the front.
# So our POST "/upload" endpoint becomes reachable at: POST /api/upload
# `tags=["upload"]` groups these endpoints together in the auto-generated docs.
app.include_router(upload_router, prefix="/api", tags=["upload"])

# Import and register the mock processing router to unblock Person 3
from routes.mock_processing import router as mock_router
app.include_router(mock_router, prefix="/api/mock", tags=["mock", "processing"])


# Define a route (endpoint) using a decorator.
# @app.get("/") means: "When someone visits http://localhost:8000/ with a GET
# request, run the function below and send back whatever it returns."
@app.get("/")
def read_root():
    # This function is called automatically when the "/" endpoint is hit.
    # It returns a Python dictionary, which FastAPI automatically converts
    # to JSON format before sending it back to the browser or client.
    return {"message": "Document Ingestion API is running"}


# This block only runs when you execute this file directly with Python
# (e.g., `python main.py`). It will NOT run if the file is imported
# as a module by another file.
if __name__ == "__main__":
    # Start the uvicorn web server.
    #   "main:app"  — tells uvicorn to look in this file ("main") for the
    #                  FastAPI instance named "app".
    #   host="0.0.0.0" — makes the server accessible from any network
    #                     interface (not just your own machine).
    #   port=8000   — the server listens on port 8000, so you visit
    #                  http://localhost:8000 in your browser.
    #   reload=True — automatically restarts the server whenever you save
    #                  a change to this file. Very handy during development!
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
