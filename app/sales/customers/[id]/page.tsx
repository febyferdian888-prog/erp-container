import { CustomerForm } from "../form";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <CustomerForm key={id} id={id} />;
}
