import { BomForm } from "../form";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <BomForm key={id} id={id} />;
}
