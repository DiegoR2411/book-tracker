from app.services.reviews import ReviewService


def get_review_service() -> ReviewService:
    return ReviewService()
