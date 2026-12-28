import { OrderNeeds } from "./sheet";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <OrderNeeds key={id} id={id} />;
}
