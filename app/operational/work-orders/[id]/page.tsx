import { WorkOrderForm } from "../form";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <WorkOrderForm key={id} id={id} />;
}
