import { PriceInquiryForm } from "../form";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PriceInquiryForm key={id} id={id} />;
}
