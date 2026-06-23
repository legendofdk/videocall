import { VideoRoom } from "@/components/video-room";

export default async function RoomPage({
  params,
}: {
  params: Promise<{ roomId: string }>;
}) {
  const { roomId } = await params;

  return <VideoRoom roomId={roomId} />;
}
