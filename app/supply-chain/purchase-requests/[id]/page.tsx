import { PurchaseRequestForm } from "../form";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PurchaseRequestForm key={id} id={id} />;
}
