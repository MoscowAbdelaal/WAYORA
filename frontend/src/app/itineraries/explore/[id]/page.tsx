import { PublicItineraryDetailView } from '../../../../features/itineraries/public-itinerary-detail-view';

export default async function PublicItineraryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PublicItineraryDetailView id={id} />;
}
