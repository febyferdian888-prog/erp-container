import { VendorPaymentForm } from "../form";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <VendorPaymentForm key={id} id={id} />;
}
