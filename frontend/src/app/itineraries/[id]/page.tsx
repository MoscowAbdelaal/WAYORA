import { ItineraryEditorView } from '../../../features/itineraries/itinerary-editor-view';

export default async function ItineraryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ItineraryEditorView id={id} />;
}
