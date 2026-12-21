from app.services.recommendations import RecommendationService


def get_recommendation_service() -> RecommendationService:
    return RecommendationService()
