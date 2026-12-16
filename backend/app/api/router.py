from fastapi import APIRouter

from app.modules.news.router import router as news_router
from app.modules.projects.router import router as projects_router
from app.modules.sources.router import router as sources_router
from app.modules.trends.router import router as trends_router
from app.modules.users.router import router as users_router

api_router = APIRouter()
api_router.include_router(users_router)
api_router.include_router(projects_router)
api_router.include_router(sources_router)
api_router.include_router(news_router)
api_router.include_router(trends_router)
