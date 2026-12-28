import { WarehouseForm } from "../form";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <WarehouseForm key={id} id={id} />;
}
